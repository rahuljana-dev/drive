import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { BUCKET, s3 } from "@/lib/b2";
import { folderId, register } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

const bad = (error: string) => Response.json({ error }, { status: 400 });
const clean = (p: string) => p.replace(/^\/+/, "");

// Direct-to-B2 upload, so file size is not limited by the serverless request body.
// step "sign": returns a presigned PUT URL. step "done": records the uploaded object as a file.
export async function POST(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    const b = await req.json();
    const name = String(b.name ?? "").replace(/\//g, "_");
    if (!name) return bad("Name required");
    const parent = await folderId(o, clean(String(b.prefix ?? "")));
    if (parent === undefined) return bad("Folder not found");

    if (b.step === "sign") {
      const storage = randomUUID(); // objects sit at the bucket root, named by id
      const type = String(b.type || "application/octet-stream");
      const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: storage, ContentType: type }), { expiresIn: 3600 });
      return Response.json({ url, storage, type });
    }

    const storage = String(b.storage ?? "");
    if (!/^[0-9a-f-]{36}$/.test(storage)) return bad("Invalid upload");
    // Trust B2's size, not the client's.
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: storage })).catch(() => null);
    if (!head) return bad("Upload not found");
    await register(o, parent, name, storage, head.ContentLength ?? 0);
    return Response.json({ ok: true });
  } catch (e) {
    const m = e instanceof Error ? e.message : "error";
    return Response.json({ error: m.includes("duplicate key") ? "That name is already taken" : m }, { status: m.includes("duplicate key") ? 409 : 500 });
  }
}
