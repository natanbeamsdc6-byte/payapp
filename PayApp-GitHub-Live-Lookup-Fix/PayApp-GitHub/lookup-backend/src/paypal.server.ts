export type LookupResult =
  | { status: "found"; username: string; name: string; photoUrl: string | null; location: string | null; profileUrl: string }
  | { status: "not_found"; username: string }
  | { status: "error"; username: string };

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re) ?? html.match(re2);
  return m?.[1] ? decode(m[1]) : null;
}

type UserInfo = { displayName?: string; profilePhotoUrl?: string | null; displayAddress?: string | null };

// The page embeds the public profile as JSON: "slugDetails":{"userInfo":{...}}
export function userInfo(html: string): UserInfo | null {
  const i = html.indexOf('"userInfo":{');
  if (i < 0) return null;
  const start = i + '"userInfo":'.length;
  let depth = 0, inStr = false, esc = false;
  for (let j = start; j < html.length && j < start + 20000; j++) {
    const c = html[j];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, j + 1)) as UserInfo; } catch { return null; }
    }
  }
  return null;
}

// Pure parse step: turn a fetched PayPal.Me page into a lookup result.
export function profileFromHtml(html: string, username: string, profileUrl: string): LookupResult {
  const info = userInfo(html);
  const title = meta(html, "og:title") ?? "";
  const m = title.match(/^Pay\s+(.+?)\s+using PayPal\.Me$/i);
  const name = info?.displayName?.trim() || m?.[1]?.trim();
  if (!name) return { status: "not_found", username };
  const p = info?.profilePhotoUrl;
  const photoUrl = typeof p === "string" && p.startsWith("https://") ? p : null;
  const addr = info?.displayAddress;
  const location = typeof addr === "string" && addr.trim() ? addr.trim().slice(0, 100) : null;
  return { status: "found", username, name: name.slice(0, 100), photoUrl, location, profileUrl };
}

export async function lookupPayPalMe(username: string): Promise<LookupResult> {
  const profileUrl = `https://www.paypal.com/paypalme/${encodeURIComponent(username)}`;
  try {
    const res = await fetch(profileUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36", Accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 404) return { status: "not_found", username };
    if (!res.ok) return { status: "error", username };
    return profileFromHtml(await res.text(), username, profileUrl);
  } catch (e) {
    console.error("paypal lookup failed", e instanceof Error ? e.message : "unknown");
    return { status: "error", username };
  }
}
