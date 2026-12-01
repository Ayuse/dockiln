import { cloudFile } from "./cloud/bucket.mjs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { root, db, Problem } from "./db.mjs";
import { seal, unseal } from "./webhooks.mjs";
import { mediaTypes } from "./output.mjs";

export async function destination(tenant) {
  return (
    await db
      .prepare("SELECT config FROM destinations WHERE tenant=?")
      .get(tenant)
  )?.config;
}
export function safeConfig(cipher) {
  if (!cipher) return null;
  const { bucket, region, prefix } = JSON.parse(unseal(cipher));
  return { bucket, region, prefix };
}
export async function configure(tenant, value) {
  const {
    bucket,
    region,
    prefix = "",
    accessKeyId,
    secretAccessKey,
  } = value || {};
  if (
    typeof bucket !== "string" ||
    !/^(?![\d.]+$)(?!.*\.\.)(?!.*\.-)(?!.*-\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(
      bucket,
    ) ||
    typeof region !== "string" ||
    !/^[a-z]{2}(-[a-z]+){1,2}-\d$/.test(region) ||
    typeof prefix !== "string" ||
    prefix.length > 128 ||
    !/^([\w-]+\/)*$/.test(prefix) ||
    typeof accessKeyId !== "string" ||
    !/^\w{16,128}$/.test(accessKeyId) ||
    typeof secretAccessKey !== "string" ||
    secretAccessKey.length < 32 ||
    secretAccessKey.length > 128
  )
    throw new Problem(
      422,
      "Check S3 bucket, region, slash-terminated prefix, access key and secret.",
    );
  let cipher;
  try {
    cipher = seal(
      JSON.stringify({ bucket, region, prefix, accessKeyId, secretAccessKey }),
    );
  } catch {
    throw new Problem(503, "Configure the workspace encryption key first.");
  }
  await db
    .prepare(
      "INSERT INTO destinations VALUES(?,?) ON CONFLICT(tenant) DO UPDATE SET config=excluded.config",
    )
    .run(tenant, cipher);
  return safeConfig(cipher);
}
function remote(tenant, id, format, cipher) {
  const c = cipher
    ? JSON.parse(unseal(cipher))
    : {
        bucket: process.env.S3_BUCKET,
        region: process.env.S3_REGION || "us-east-1",
        prefix: "",
      };
  const client = new S3Client({
    region: c.region,
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    maxAttempts: 2,
    ...(cipher
      ? {
          credentials: {
            accessKeyId: c.accessKeyId,
            secretAccessKey: c.secretAccessKey,
          },
        }
      : {}),
  });
  return {
    client,
    params: {
      Bucket: c.bucket,
      Key: c.prefix + tenant + "/" + id + "." + format,
    },
  };
}
export async function store(tenant, id, bytes, mode, format = "pdf", cipher) {
  if (mode === "object") {
    const { client, params } = remote(tenant, id, format, cipher);
    try {
      await client.send(
        new PutObjectCommand({
          ...params,
          Body: bytes,
          ContentType: mediaTypes[format],
        }),
        { abortSignal: AbortSignal.timeout(10000) },
      );
    } catch {
      throw new Error(
        "S3 delivery failed. Verify bucket, region and object permissions.",
      );
    } finally {
      client.destroy();
    }
    return "object";
  }
  if (process.env.GCS_BUCKET) {
    try {
      await cloudFile(tenant + "/" + id + "." + format).save(bytes, {
        resumable: false,
        validation: "crc32c",
        metadata: {
          contentType: mediaTypes[format],
          cacheControl: "private, no-store",
        },
      });
    } catch (cause) {
      const error = new Error("Private document storage unavailable.");
      error.transient =
        !cause.code ||
        Number(cause.code) >= 500 ||
        [408, 429].includes(Number(cause.code));
      throw error;
    }
    return "gcs";
  }
  const directory = join(root, "documents", tenant),
    target = join(directory, id + "." + format);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(target + ".tmp", bytes, { mode: 0o600 });
  await rename(target + ".tmp", target);
  return "local";
}
export async function load(row, signed = false) {
  const artifact = JSON.parse(row.source).fenced
    ? row.id + "-a" + row.attempts
    : row.id;
  if (row.storage === "gcs") {
    if (signed)
      throw new Problem(409, "Use the authenticated workspace download.");
    return (
      await cloudFile(row.tenant + "/" + artifact + "." + row.format).download()
    )[0];
  }
  if (row.storage === "object") {
    const { client, params } = remote(
      row.tenant,
      artifact,
      row.format,
      JSON.parse(row.source).destination,
    );
    try {
      const command = new GetObjectCommand(params);
      if (signed)
        return await getSignedUrl(client, command, { expiresIn: 300 });
      const result = await client.send(command, {
        abortSignal: AbortSignal.timeout(12000),
      });
      return Buffer.from(await result.Body.transformToByteArray());
    } finally {
      client.destroy();
    }
  }
  if (signed)
    throw new Problem(409, "Expiring links require completed S3 delivery.");
  return readFile(
    join(root, "documents", row.tenant, artifact + "." + row.format),
  );
}
