import crypto from "node:crypto";

export function generateRoomCredentials() {
  return {
    roomId: crypto.randomUUID(),
    roomSecret: crypto.randomBytes(32).toString("hex"),
  };
}

/** Computes HMAC-SHA256 room auth tag so the relay never learns roomSecret. */
export function computeRoomAuthTag(roomSecretHex, roomId) {
  const key = Buffer.from(String(roomSecretHex || ""), "hex");
  return crypto
    .createHmac("sha256", key)
    .update(`mintu-relay-auth:${String(roomId || "")}`, "utf8")
    .digest("hex");
}

/** Encrypts JSON object with AES-256-GCM. Output `ct` has 16-byte GCM tag appended (Java/Kotlin compatible). */
export function encryptEnvelope(roomSecretHex, roomId, obj) {
  const key = Buffer.from(String(roomSecretHex || ""), "hex");
  if (key.length !== 32) throw new Error("Invalid 256-bit roomSecret");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(String(roomId || ""), "utf8"));
  const plaintext = Buffer.from(JSON.stringify(obj), "utf8");
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    type: "relay_enc",
    iv: iv.toString("base64"),
    ct: Buffer.concat([enc, tag]).toString("base64"),
  };
}

/** Decrypts and authenticates AES-256-GCM envelope. Throws if tampered or wrong key/roomId. */
export function decryptEnvelope(roomSecretHex, roomId, envelope) {
  const key = Buffer.from(String(roomSecretHex || ""), "hex");
  if (key.length !== 32) throw new Error("Invalid 256-bit roomSecret");
  const iv = Buffer.from(String(envelope?.iv || ""), "base64");
  const combined = Buffer.from(String(envelope?.ct || ""), "base64");
  if (iv.length !== 12 || combined.length < 16) {
    throw new Error("Malformed encrypted envelope");
  }
  const ciphertext = combined.subarray(0, combined.length - 16);
  const tag = combined.subarray(combined.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(String(roomId || ""), "utf8"));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plain.toString("utf8"));
}
