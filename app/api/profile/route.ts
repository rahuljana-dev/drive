import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { BUCKET, removeKeys, s3 } from "@/lib/b2";
import { init, sql } from "@/lib/db";
import { rows } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

type Profile = { name: string; photo_key: string | null };
const get = async () => {
  await init();
  return (await rows<Profile>(sql`select name, photo_key from profile where id = 1`))[0] ?? { name: "Admin", photo_key: null };
};
const bad = (error: string) => Response.json({ error }, { status: 400 });

// GET -> { name, photo }  (photo is a cache-busting id or null); GET ?photo=1 -> redirect to the picture.
export async function GET(req: Request) {
  if (!(await owner())) return unauthorized();
  const p = await get();
  if (new URL(req.url).searchParams.get("photo")) {
    if (!p.photo_key) return Response.json({ error: "No photo" }, { status: 404 });
    return Response.redirect(await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: p.photo_key }), { expiresIn: 3600 }));
  }
  return Response.json({ name: p.name, photo: p.photo_key?.split("/")[1] ?? null });
}

// JSON { name } renames; multipart { photo } replaces the picture.
export async function POST(req: Request) {
  if (!(await owner())) return unauthorized();
  const old = await get();
  if (req.headers.get("content-type")?.includes("application/json")) {
    const name = String((await req.json()).name ?? "").trim().slice(0, 60);
    if (!name) return bad("Name required");
    await sql`insert into profile (id, name) values (1, ${name}) on conflict (id) do update set name = ${name}`;
    return Response.json({ ok: true });
  }
  const file = (await req.formData()).get("photo");
  if (!(file instanceof File) || !file.type.startsWith("image/")) return bad("Choose an image");
  if (file.size > 2_000_000) return bad("Image must be under 2 MB");
  const key = `profile/${randomUUID()}`;
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: Buffer.from(await file.arrayBuffer()), ContentType: file.type }));
  await sql`insert into profile (id, photo_key) values (1, ${key}) on conflict (id) do update set photo_key = ${key}`;
  if (old.photo_key) await removeKeys([old.photo_key]);
  return Response.json({ ok: true });
}

// Remove the picture.
export async function DELETE() {
  if (!(await owner())) return unauthorized();
  const old = await get();
  await sql`update profile set photo_key = null where id = 1`;
  if (old.photo_key) await removeKeys([old.photo_key]);
  return Response.json({ ok: true });
}
