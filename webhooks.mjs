import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from "node:crypto";
function key() {
  if (!/^[0-9a-f]{64}$/i.test(process.env.WEBHOOK_ENCRYPTION_KEY || "")) {
    throw new Error("Webhook encryption is not configured.");
  }
  return Buffer.from(process.env.WEBHOOK_ENCRYPTION_KEY, "hex");
}
export function seal(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  return [iv, cipher.update(value), cipher.final(), cipher.getAuthTag()]
    .map((part) => part.toString("hex"))
    .join(".");
}
export function unseal(value) {
  const [iv, part, final, tag] = value
    .split(".")
    .map((item) => Buffer.from(item, "hex"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(Buffer.concat([part, final])),
    decipher.final(),
  ]).toString();
}
export function sign(secret, timestamp, body) {
  return (
    "v1=" +
    createHmac("sha256", secret)
      .update(timestamp + "." + body)
      .digest("hex")
  );
}
