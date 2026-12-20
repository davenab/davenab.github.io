// Time-based one-time passwords (RFC 6238, SHA-1, 6 digits, 30 s) for administrator two-factor sign-in.
// Works with Google Authenticator, Microsoft Authenticator, 1Password, Authy and similar apps.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newSecret() {
  const b = crypto.getRandomValues(new Uint8Array(20));
  let bits = "", out = "";
  for (const x of b) bits += x.toString(2).padStart(8, "0");
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function decode(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const ch of clean) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return bytes;
}
async function hotp(secret, counter) {
  const key = await crypto.subtle.importKey("raw", decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}
export async function totpAt(secret, timeMs = Date.now()) { return hotp(secret, Math.floor(timeMs / 30000)); }
// Accepts the current code and one step either side (clock drift up to 30 s).
export async function verifyTotp(secret, code, timeMs = Date.now()) {
  const c = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c) || !secret) return false;
  const step = Math.floor(timeMs / 30000);
  for (const d of [-1, 0, 1]) if ((await hotp(secret, step + d)) === c) return true;
  return false;
}
export const otpauthUri = (secret, email) =>
  `otpauth://totp/${encodeURIComponent("DaveNab Academy:" + email)}?secret=${secret}&issuer=${encodeURIComponent("DaveNab Academy")}&algorithm=SHA1&digits=6&period=30`;
