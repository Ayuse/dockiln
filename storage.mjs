import { OAuth2Client } from "google-auth-library";
import { Storage } from "@google-cloud/storage";
import { createPrivateKey } from "node:crypto";
import { cloudFile } from "./cloud/bucket.mjs";
import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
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
  const { bucket, region, prefix, provider, accountId, projectId } = JSON.parse(
    unseal(cipher),
  );
  return { bucket, region, prefix, provider, accountId, projectId };
}
export async function configure(tenant, value) {
  const {
    bucket,
    region,
    prefix = "",
    accessKeyId,
    secretAccessKey,
  } = value || {};
  const provider = value?.provider ?? "s3";
  if (
    !["s3", "r2", "gcs"].includes(provider) ||
    typeof bucket !== "string" ||
    !/^(?![\d.]+$)(?!.*\.\.)(?!.*\.-)(?!.*-\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(
      bucket,
    ) ||
    typeof prefix !== "string" ||
    prefix.length > 128 ||
    !/^([\w-]+\/)*$/.test(prefix) ||
    value.endpoint !== undefined
  )
    throw new Problem(
      422,
      "Invalid provider, bucket or slash-terminated prefix.",
    );
  const config = { bucket, prefix };
  if (provider === "gcs") {
    const { projectId, clientEmail, privateKey } = value;
    if (
      typeof projectId !== "string" ||
      !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) ||
      typeof clientEmail !== "string" ||
      !/^[\w-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(clientEmail) ||
      typeof privateKey !== "string" ||
      privateKey.length > 8192
    )
      throw new Problem(
        422,
        "Use a Google service account and PEM private key.",
      );
    try {
      const key = createPrivateKey(privateKey);
      if (
        key.asymmetricKeyType !== "rsa" ||
        key.asymmetricKeyDetails.modulusLength < 2048
      )
        throw Error();
    } catch {
      throw new Problem(422, "Use an RSA private key of at least 2048 bits.");
    }
    Object.assign(config, { provider, projectId, clientEmail, privateKey });
  } else {
    if (
      typeof accessKeyId !== "string" ||
      !/^\w{16,128}$/.test(accessKeyId) ||
      typeof secretAccessKey !== "string" ||
      secretAccessKey.length < 32 ||
      secretAccessKey.length > 128
    )
      throw new Problem(422, "Check the object access key and secret.");
    Object.assign(config, { accessKeyId, secretAccessKey });
    if (provider === "r2") {
      if (
        typeof value.accountId !== "string" ||
        !/^[0-9a-f]{32}$/.test(value.accountId)
      )
        throw new Problem(422, "Use a 32-character Cloudflare account ID.");
      Object.assign(config, {
        provider,
        accountId: value.accountId,
        region: "auto",
      });
    } else {
      if (
        typeof region !== "string" ||
        !/^[a-z]{2}(-[a-z]+){1,2}-\d$/.test(region)
      )
        throw new Problem(422, "Invalid AWS region.");
      config.region = region;
    }
  }
  let cipher;
  try {
    cipher = seal(JSON.stringify(config));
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
  const key = c.prefix + tenant + "/" + id + "." + format;
  if (c.provider === "gcs") {
    const fixture =
      process.env.DOCKILN_LOCAL_GCS &&
      !process.env.K_SERVICE &&
      new URL(process.env.DOCKILN_LOCAL_GCS).hostname === "127.0.0.1";
    // Construct a service-account record from validated fields. Never pass through
    // a credential JSON supplied by a caller (it can contain alternate endpoints).
    const credentials = {
      type: "service_account",
      client_email: c.clientEmail,
      private_key: c.privateKey,
      project_id: c.projectId,
    };
    const storage = new Storage({
      projectId: c.projectId,
      credentials,
      retryOptions: { maxRetries: 1, totalTimeout: 10 },
    });
    // The emulator accepts unsigned HTTP; build V4 signatures with the same local RSA key as production.
    const emulatorAuth = fixture ? new OAuth2Client() : null;
    emulatorAuth?.setCredentials({ access_token: "fixture-only" });
    const io = fixture
      ? new Storage({
          apiEndpoint: process.env.DOCKILN_LOCAL_GCS,
          projectId: c.projectId,
          authClient: emulatorAuth,
        })
      : storage;
    return {
      file: io.bucket(c.bucket).file(key),
      signingFile: storage.bucket(c.bucket).file(key),
    };
  }
  const endpoint =
    c.provider === "r2"
      ? "https://" + c.accountId + ".r2.cloudflarestorage.com"
      : process.env.S3_ENDPOINT;
  const localR2 =
    c.provider === "r2" &&
    !process.env.K_SERVICE &&
    process.env.DOCKILN_LOCAL_R2 &&
    new URL(process.env.DOCKILN_LOCAL_R2).hostname === "127.0.0.1";
  const client = new S3Client({
    region: c.region,
    endpoint: localR2 ? process.env.DOCKILN_LOCAL_R2 : endpoint || undefined,
    forcePathStyle: Boolean(endpoint),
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
      Key: key,
    },
  };
}
export async function store(tenant, id, bytes, mode, format = "pdf", cipher) {
  if (mode === "object") {
    const { client, params, file } = remote(tenant, id, format, cipher);
    try {
      if (file)
        await file.save(bytes, {
          resumable: false,
          validation: "crc32c",
          metadata: {
            contentType: mediaTypes[format],
            cacheControl: "private, no-store",
          },
        });
      else
        await client.send(
          new PutObjectCommand({
            ...params,
            Body: bytes,
            ContentType: mediaTypes[format],
          }),
          { abortSignal: AbortSignal.timeout(10000) },
        );
    } catch (cause) {
      const provider = cipher
        ? JSON.parse(unseal(cipher)).provider || "s3"
        : "s3";
      const err = Error(
        provider.toUpperCase() +
          " delivery failed. Verify bucket, region and object permissions.",
      );
      const status = Number(cause.$metadata?.httpStatusCode || cause.code);
      err.transient = !status || status >= 500 || [408, 429].includes(status);
      throw err;
    } finally {
      client?.destroy();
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
    const { client, params, file, signingFile } = remote(
      row.tenant,
      artifact,
      row.format,
      JSON.parse(row.source).destination,
    );
    try {
      if (file)
        return signed
          ? (
              await signingFile.getSignedUrl({
                version: "v4",
                action: "read",
                expires: Date.now() + 300000,
              })
            )[0]
          : (await file.download())[0];
      const command = new GetObjectCommand(params);
      if (signed)
        return await getSignedUrl(client, command, { expiresIn: 300 });
      const result = await client.send(command, {
        abortSignal: AbortSignal.timeout(12000),
      });
      return Buffer.from(await result.Body.transformToByteArray());
    } finally {
      client?.destroy();
    }
  }
  if (signed)
    throw new Problem(409, "Expiring links require completed S3 delivery.");
  return readFile(
    join(root, "documents", row.tenant, artifact + "." + row.format),
  );
}

export async function removeOutput(row) {
  const { destination, fenced } = JSON.parse(row.source),
    id = fenced ? row.id + "-a" + row.attempts : row.id;
  const key = row.tenant + "/" + id + "." + row.format;
  if (row.storage === "gcs")
    return cloudFile(key).delete({ ignoreNotFound: true });
  if (row.storage === "object") {
    const { client, params, file } = remote(
      row.tenant,
      id,
      row.format,
      destination,
    );
    if (file) return file.delete({ ignoreNotFound: true });
    try {
      await client.send(new DeleteObjectCommand(params), {
        abortSignal: AbortSignal.timeout(5000),
      });
    } finally {
      client?.destroy();
    }
  } else await rm(join(root, "documents", key), { force: true });
}
