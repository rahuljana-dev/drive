// Lets your browser upload straight to the B2 bucket. Run once per site address:
//   npm run setup:b2 -- https://drive.example.com
import { PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";

const origins = ["http://localhost:3000", ...process.argv.slice(2)];
const s3 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: { accessKeyId: process.env.B2_KEY_ID, secretAccessKey: process.env.B2_APP_KEY },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
await s3.send(new PutBucketCorsCommand({
  Bucket: process.env.B2_BUCKET,
  CORSConfiguration: { CORSRules: [{ AllowedOrigins: origins, AllowedMethods: ["PUT"], AllowedHeaders: ["*"], MaxAgeSeconds: 3600 }] },
}));
console.log("CORS set for:", origins.join(", "));
