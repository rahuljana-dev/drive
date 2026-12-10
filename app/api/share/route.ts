import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BUCKET, s3 } from "@/lib/b2";
import { mime } from "@/lib/file-types";
import { node } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

// Public link that expires; B2/S3 presigned URLs max out at 7 days.
export async function GET(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  const sp = new URL(req.url).searchParams;
  const row = await node(o, sp.get("key") ?? "");
  if (!row?.storage_key) return Response.json({ error: "Not found" }, { status: 404 });
  const days = Math.min(7, Math.max(1, Number(sp.get("days")) || 7));
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: BUCKET, Key: row.storage_key, ResponseContentType: mime(row.name) }),
    { expiresIn: days * 86400 },
  );
  return Response.json({ url, days });
}
