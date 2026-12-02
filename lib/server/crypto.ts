import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto"

// Raw text at rest: AES-256-GCM, stored as version (1 byte) || iv (12) || ciphertext || tag (16).
const VERSION = 1
const AAD = Buffer.from("samelight:raw:v1")

export function rawTextKey(base64: string): Buffer {
  const key = Buffer.from(base64, "base64")
  if (key.length !== 32) throw new Error("RAW_TEXT_KEY must be 32 bytes, base64-encoded")
  return key
}

export function encryptRaw(text: string, key: Buffer): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  cipher.setAAD(AAD)
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()])
  return Buffer.concat([Buffer.from([VERSION]), iv, body, cipher.getAuthTag()])
}

export function decryptRaw(blob: Uint8Array, key: Buffer): string {
  const buf = Buffer.from(blob)
  if (buf[0] !== VERSION) throw new Error("Unknown raw_text version")
  const iv = buf.subarray(1, 13)
  const tag = buf.subarray(buf.length - 16)
  const body = buf.subarray(13, buf.length - 16)
  const decipher = createDecipheriv("aes-256-gcm", key, iv)
  decipher.setAAD(AAD)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")
}

export function hmac(secret: string, ...parts: string[]): Buffer {
  return createHmac("sha256", secret).update(parts.join("\u0000")).digest()
}

export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url")
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

/** 10 base62 characters (about 59 bits), drawn without modulo bias. */
export function newShareId(length = 10): string {
  let out = ""
  while (out.length < length) {
    for (const b of randomBytes(16)) {
      if (b < 248) out += BASE62[b % 62]
      if (out.length === length) break
    }
  }
  return out
}

export const SHARE_ID = /^[0-9A-Za-z]{10}$/

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export function nextUtcMidnight(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  return d.toISOString()
}
