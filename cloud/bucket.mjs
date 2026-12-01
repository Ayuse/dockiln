import { Storage } from "@google-cloud/storage";
let gcs;
export function cloudFile(key) {
  return (gcs ??= new Storage({
    retryOptions: { maxRetries: 2, totalTimeout: 15 },
    ...(process.env.DOCKILN_LOCAL_GCS &&
    !process.env.K_SERVICE &&
    new URL(process.env.DOCKILN_LOCAL_GCS).hostname === "127.0.0.1"
      ? {
          apiEndpoint: process.env.DOCKILN_LOCAL_GCS,
          projectId: "dockiln-fixture",
        }
      : {}),
  }))
    .bucket(process.env.GCS_BUCKET)
    .file(key);
}
