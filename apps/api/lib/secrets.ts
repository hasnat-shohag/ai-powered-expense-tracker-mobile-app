import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env.js";

/**
 * AES-256-GCM encryption for secrets stored in Postgres (provider API keys).
 *
 * Blob format: `v1:<iv b64>:<tag b64>:<ciphertext b64>` with a random 12-byte
 * IV per call, so the same input never encrypts to the same blob. The key is
 * env `SETTINGS_ENCRYPTION_KEY` (base64 of exactly 32 bytes). It is read only
 * here, at use time, so the API boots without it until an admin stores a key.
 *
 * Errors never include the plaintext or the key.
 */
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer {
  const b64 = env().SETTINGS_ENCRYPTION_KEY;
  if (!b64) {
    throw new Error(
      "SETTINGS_ENCRYPTION_KEY is not set (generate with `openssl rand -base64 32`)",
    );
  }
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) {
    throw new Error(
      `SETTINGS_ENCRYPTION_KEY must be base64 of exactly 32 bytes (got ${key.length})`,
    );
  }
  return key;
}

export function encryptSecret(plain: string): string {
  const key = encryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(blob: string): string {
  const key = encryptionKey();
  const parts = blob.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("decryptSecret: unsupported secret format");
  }
  const iv = Buffer.from(parts[1]!, "base64");
  const tag = Buffer.from(parts[2]!, "base64");
  const ct = Buffer.from(parts[3]!, "base64");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("decryptSecret: unsupported secret format");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key or tampered blob. Keep the message generic.
    throw new Error("decryptSecret: authentication failed (wrong key or tampered data)");
  }
}
