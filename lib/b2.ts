import { DeleteObjectsCommand, S3Client } from "@aws-sdk/client-s3";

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

export async function removeKeys(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: BUCKET,
        Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }
}
