import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Zip, ZipPassThrough } from "fflate";
import { BUCKET, s3 } from "@/lib/b2";
import { node, tree, type Row } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

const rfc5987 = (n: string) => encodeURIComponent(n).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// ?key=a.png&key=folder/ ... -> one zip (stored, not compressed) of the files and folders, streamed from B2.
export async function GET(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  const keys = new URL(req.url).searchParams.getAll("key");
  const rowsSel = (await Promise.all(keys.map((k) => node(o, k)))).filter((r): r is Row => !!r);
  if (!rowsSel.length) return Response.json({ error: "Not found" }, { status: 404 });

  const t = await tree(o);
  const kids = new Map<string, Row[]>();
  for (const r of t.all) if (r.parent_id) kids.set(r.parent_id, [...(kids.get(r.parent_id) ?? []), r]);

  // Zip entries: [path in zip, row]. Folders add "name/" entries so empty ones survive.
  const used = new Set<string>();
  const unique = (p: string) => {
    let q = p, i = 1;
    while (used.has(q)) q = p.replace(/(\.[^./]*)?(\/?)$/, ` (${i++})$1$2`);
    used.add(q);
    return q;
  };
  const entries: [string, Row][] = [];
  const walk = (r: Row, base: string, top: boolean) => {
    const p = r.is_folder ? `${base}/` : base;
    entries.push([top ? unique(p) : p, r]);
    if (r.is_folder) for (const c of kids.get(r.id) ?? []) if (!c.trashed_at || r.trashed_at) walk(c, `${base}/${c.name}`, false);
  };
  for (const r of rowsSel) walk(r, r.name, true);

  const single = rowsSel.length === 1 && rowsSel[0].is_folder ? rowsSel[0].name : "download";
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const zip = new Zip((err, chunk, final) => {
        if (err) return c.error(err);
        c.enqueue(chunk);
        if (final) c.close();
      });
      try {
        for (const [path, r] of entries) {
          const f = new ZipPassThrough(path);
          zip.add(f);
          if (r.is_folder || !r.storage_key) { f.push(new Uint8Array(0), true); continue; }
          const body = (await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: r.storage_key }))).Body as AsyncIterable<Uint8Array>;
          for await (const chunk of body) f.push(chunk);
          f.push(new Uint8Array(0), true);
        }
        zip.end();
      } catch (e) {
        c.error(e);
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="download.zip"; filename*=UTF-8''${rfc5987(single)}.zip`,
    },
  });
}
