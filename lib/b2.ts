import { DeleteObjectsCommand, ListObjectVersionsCommand, S3Client } from "@aws-sdk/client-s3";

// Backblaze B2 exposes an S3-compatible API; it only stores file bytes (names/folders live in Neon).
export const BUCKET = process.env.B2_BUCKET!;

export const s3 = new S3Client({
  endpoint: process.env.B2_ENDPOINT, // e.g. https://s3.us-west-004.backblazeb2.com
  region: process.env.B2_REGION, // e.g. us-west-004
  credentials: {
    accessKeyId: process.env.B2_KEY_ID!,
    secretAccessKey: process.env.B2_APP_KEY!,
  },
  // B2 rejects the newer default CRC32 checksum headers.
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});

// B2 buckets are versioned: deleting a key only adds a "hide" marker and keeps the bytes (and bills for them).
// Delete every version and marker of each key so the data is really gone.
export async function removeKeys(keys: string[]) {
  const objects: { Key: string; VersionId?: string }[] = [];
  for (const Key of keys) {
    for (let marker: string | undefined; ; ) {
      const r = await s3.send(new ListObjectVersionsCommand({ Bucket: BUCKET, Prefix: Key, KeyMarker: marker }));
      for (const v of [...(r.Versions ?? []), ...(r.DeleteMarkers ?? [])]) if (v.Key === Key) objects.push({ Key, VersionId: v.VersionId });
      if (!r.IsTruncated) break;
      marker = r.NextKeyMarker;
    }
    if (!objects.some((o) => o.Key === Key)) objects.push({ Key }); // not versioned / already gone
  }
  for (let i = 0; i < objects.length; i += 1000) {
    await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: objects.slice(i, i + 1000), Quiet: true } }));
  }
}
