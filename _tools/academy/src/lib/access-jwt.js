// Verifies the Cloudflare Access token (Cf-Access-Jwt-Assertion) on staging, so the Worker itself checks what
// Access already enforced at the edge (defence in depth). RS256, audience ACCESS_AUD, issuer https://ACCESS_TEAM_DOMAIN.
let certCache = { at: 0, keys: [] };
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function keys(team) {
  if (Date.now() - certCache.at < 3600_000 && certCache.keys.length) return certCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) return [];
  certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return certCache.keys;
}

export async function verifyAccessJwt(token, env, nowSec = Math.floor(Date.now() / 1000), keyset) {
  try {
    if (!token || !env.ACCESS_AUD || !env.ACCESS_TEAM_DOMAIN) return null;
    const [h, p, s] = token.split(".");
    if (!h || !p || !s) return null;
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    if (head.alg !== "RS256") return null;
    const jwk = (keyset || (await keys(env.ACCESS_TEAM_DOMAIN))).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(`${h}.${p}`)))) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64u(p)));
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(env.ACCESS_AUD) || claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}` || !(claims.exp > nowSec) || (claims.nbf && claims.nbf > nowSec + 60)) return null;
    return claims;
  } catch { return null; }
}
