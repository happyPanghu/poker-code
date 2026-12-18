import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function seal(key, value, context = "") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function unseal(key, bytes, context = "") {
  const raw = Buffer.from(bytes);
  const dec = createDecipheriv("aes-256-gcm",key,raw.subarray(0,12));
  dec.setAAD(Buffer.from(context));
  dec.setAuthTag(raw.subarray(12,28));
  return JSON.parse(Buffer.concat([dec.update(raw.subarray(28)),dec.final()]));
}
