// Tiny HTTP client with a cookie jar, used by the seed script and the tests.
export function client(base) {
  let cookie = "";
  async function req(method, path, body, extra = {}) {
    const headers = { "X-DNA": "1", ...(process.env.STAGING_ACCESS ? { Authorization: "Basic " + Buffer.from("staging:" + process.env.STAGING_ACCESS).toString("base64") } : {}), ...(extra.headers || {}) };
    if (cookie) headers.Cookie = cookie;
    let payload = body;
    if (body !== undefined && !(body instanceof FormData) && typeof body !== "string") { payload = JSON.stringify(body); headers["Content-Type"] = "application/json"; }
    const res = await fetch(base + path, { method, headers, body: payload, redirect: "manual" });
    const sc = res.headers.get("set-cookie");
    if (sc) { const v = sc.split(";")[0]; cookie = v.endsWith("=") ? "" : v; }
    const type = res.headers.get("content-type") || "";
    const data = type.includes("json") ? await res.json() : new Uint8Array(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (p, o) => req("GET", p, undefined, o), post: (p, b, o) => req("POST", p, b, o), put: (p, b, o) => req("PUT", p, b, o),
    patch: (p, b, o) => req("PATCH", p, b, o), del: (p, o) => req("DELETE", p, undefined, o),
    raw: req, get cookie() { return cookie; }, set cookie(v) { cookie = v; },
    demo: (email) => req("POST", "/api/auth/demo", { email }),
  };
}
