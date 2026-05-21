import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv } from "./env";

export function getS3Client(): S3Client {
  const env = getEnv();
  if (!env.S3_REGION || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    throw new Error("S3 env is not configured");
  }

  return new S3Client({
    region: env.S3_REGION,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    }
  });
}

export async function presignPutObject(input: {
  key: string;
  contentType: string;
  maxAgeSeconds?: number;
}): Promise<string> {
  const env = getEnv();
  if (!env.S3_BUCKET) throw new Error("S3_BUCKET is required");

  const client = getS3Client();
  const cmd = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: input.key,
    ContentType: input.contentType
  });

  return getSignedUrl(client, cmd, { expiresIn: input.maxAgeSeconds ?? 900 });
}

