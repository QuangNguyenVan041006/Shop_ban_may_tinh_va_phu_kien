import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
// Payloads remain encrypted at rest; only an explicitly configured delivery adapter may decrypt them.
const key = (secret) =>
  createHash("sha256")
    .update("pcshop:notification:v1:" + secret)
    .digest();
export function sealNotification(payload, secret) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}
export function openNotification(payload, secret) {
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key(secret),
    Buffer.from(payload.iv, "base64"),
  );
  cipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return JSON.parse(
    Buffer.concat([
      cipher.update(Buffer.from(payload.data, "base64")),
      cipher.final(),
    ]).toString("utf8"),
  );
}
