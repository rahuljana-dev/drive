import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BUCKET, s3 } from "@/lib/b2";
import { mime } from "@/lib/file-types";
import { node } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

// encodeURIComponent leaves ! ' ( ) * alone, but B2 rejects them in Content-Disposition.
const rfc5987 = (n: string) => encodeURIComponent(n).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// Default: redirect to a short-lived presigned B2 URL (attachment).
// ?inline=1 -> same but renderable in the browser; ?text=1 -> first 512KB as text.
export async function GET(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  const sp = new URL(req.url).searchParams;
  const row = await node(o, sp.get("key") ?? "");
  if (!row?.storage_key) return Response.json({ error: "Not found" }, { status: 404 });
  const Key = row.storage_key;
  const name = row.name;

  if (sp.get("text")) {
    const r = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key, Range: "bytes=0-524287" }));
    return new Response(await r.Body!.transformToString(), { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const inline = sp.get("inline");
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: BUCKET,
      Key,
      ResponseContentDisposition: inline ? `inline; filename*=UTF-8''${rfc5987(name)}` : `attachment; filename*=UTF-8''${rfc5987(name)}`,
      ResponseContentType: inline ? mime(name) : undefined,
    }),
    { expiresIn: 300 },
  );
  return Response.redirect(url, 302);
}
