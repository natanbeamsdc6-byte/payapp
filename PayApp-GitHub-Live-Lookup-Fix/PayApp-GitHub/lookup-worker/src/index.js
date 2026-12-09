/**
 * PayApp public PayPal.Me lookup API for GitHub Pages.
 * Deploy with: npx wrangler deploy
 */
const corsHeaders = {
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
  "vary": "Origin",
};

function allowedOrigin(origin) {
  if (!origin) return true; // health checks / non-browser clients
  try {
    const u = new URL(origin);
    return u.protocol === "https:" &&
      (u.hostname === "github.io" || u.hostname.endsWith(".github.io"));
  } catch {
    return false;
  }
}

function json(data, status, origin) {
  const headers = { ...corsHeaders, "content-type": "application/json; charset=utf-8" };
  if (origin && allowedOrigin(origin)) headers["access-control-allow-origin"] = origin;
  return new Response(JSON.stringify(data), { status, headers });
}

function decodeHtml(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").trim();
}

function readMeta(html, prop) {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)["']`, "i");
  const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["']`, "i");
  const m = html.match(a) || html.match(b);
  return m ? decodeHtml(m[1]) : null;
}

function readUserInfo(html) {
  const marker = '"userInfo"';
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const colon = html.indexOf(":", at + marker.length);
  if (colon < 0) return null;
  let start = colon + 1;
  while (/\s/.test(html[start] || "")) start++;
  if (html[start] !== "{") return null;

  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < html.length && i < start + 30000; i++) {
    const c = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); }
        catch { return null; }
      }
    }
  }
  return null;
}

function parseProfile(html, username, profileUrl) {
  const info = readUserInfo(html);
  const title = readMeta(html, "og:title") || "";
  const titleName = title.match(/^Pay\s+(.+?)\s+using PayPal\.Me$/i)?.[1]?.trim();
  const name = (typeof info?.displayName === "string" && info.displayName.trim()) || titleName;
  if (!name) return { status: "not_found", username };

  const photo = info?.profilePhotoUrl;
  const address = info?.displayAddress;
  return {
    status: "found",
    username,
    name: String(name).slice(0, 100),
    photoUrl: typeof photo === "string" && photo.startsWith("https://") ? photo : null,
    location: typeof address === "string" && address.trim() ? address.trim().slice(0, 100) : null,
    profileUrl,
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    if (!allowedOrigin(origin)) return json({ error: "Origin not allowed" }, 403, "");

    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      const headers = { ...corsHeaders };
      if (origin) headers["access-control-allow-origin"] = origin;
      return new Response(null, { status: 204, headers });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ status: "ok" }, 200, origin);
    }
    if (url.pathname !== "/lookup") return json({ error: "Not found" }, 404, origin);
    if (request.method !== "POST") return json({ error: "Use POST /lookup" }, 405, origin);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 10000) return json({ error: "Request too large" }, 413, origin);
      body = JSON.parse(raw || "{}");
    } catch {
      return json({ error: 'Send JSON like {"username":"..."}' }, 400, origin);
    }

    let username = typeof body.username === "string" ? body.username.trim() : "";
    username = username.replace(/^@/, "")
      .replace(/^(https?:\/\/)?(www\.)?(paypal\.me\/|paypal\.com\/paypalme\/)/i, "")
      .split(/[/?#]/)[0];

    if (!/^[A-Za-z0-9]{1,20}$/.test(username)) {
      return json({ status: "error", username, error: "Use a PayPal.Me handle with 1–20 letters or digits." }, 400, origin);
    }

    const profileUrl = `https://www.paypal.com/paypalme/${encodeURIComponent(username)}`;
    try {
      const upstream = await fetch(profileUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(9000),
      });
      if (upstream.status === 404) return json({ status: "not_found", username }, 200, origin);
      if (!upstream.ok) return json({ status: "error", username, error: `PayPal returned HTTP ${upstream.status}` }, 502, origin);
      const html = await upstream.text();
      return json(parseProfile(html, username, profileUrl), 200, origin);
    } catch {
      return json({ status: "error", username, error: "PayPal profile lookup failed or timed out." }, 502, origin);
    }
  },
};
