import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { lookupPayPalMe } from "./paypal.server";
import { usernameSchema } from "./username";

// Local/reference server. The deployed production API is hosted separately at
// https://paypal-me-profile-peek.lovable.app/lookup.
const PORT = Number(process.env["PORT"] ?? 8787);
const DEFAULT_ALLOWED_ORIGINS = ["http://localhost:8000", "http://127.0.0.1:8000"];
const configuredOrigins = (process.env["ALLOWED_ORIGINS"] ?? "")
  .split(",").map((value) => value.trim()).filter(Boolean);
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function isAllowedOrigin(origin: string): boolean {
  if (configuredOrigins.length) return configuredOrigins.includes(origin);
  if (DEFAULT_ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && (parsed.hostname === "github.io" || parsed.hostname.endsWith(".github.io"));
  } catch {
    return false;
  }
}

function send(res: ServerResponse, status: number, body: unknown, origin?: string) {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin",
    "x-content-type-options": "nosniff",
  };
  if (origin && isAllowedOrigin(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "POST, OPTIONS";
    headers["access-control-allow-headers"] = "Content-Type";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
      if (raw.length > 10_000) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    send(res, 403, { error: "Origin not allowed" });
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health" && req.method === "GET") {
    send(res, 200, { status: "ok" }, origin);
    return;
  }
  if (req.method === "OPTIONS") {
    const headers: Record<string, string> = {
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "Content-Type",
      "access-control-max-age": "600",
      "vary": "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    res.writeHead(204, headers);
    res.end();
    return;
  }
  if (url.pathname !== "/lookup") {
    send(res, 404, { error: 'Not found. POST /lookup with {"username":"..."}' }, origin);
    return;
  }
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST /lookup" }, origin);
    return;
  }

  const ip = req.socket.remoteAddress ?? "unknown";
  const now = Date.now();
  const bucket = requestCounts.get(ip);
  if (bucket && bucket.resetAt > now && bucket.count >= 30) {
    send(res, 429, { error: "Too many lookups. Try again shortly." }, origin);
    return;
  }
  if (!bucket || bucket.resetAt <= now) requestCounts.set(ip, { count: 1, resetAt: now + 60_000 });
  else bucket.count++;

  let raw = "";
  try {
    const body = JSON.parse((await readBody(req)) || "{}") as { username?: unknown };
    if (typeof body.username === "string") raw = body.username;
  } catch {
    send(res, 400, { error: 'Send JSON like {"username":"..."}' }, origin);
    return;
  }
  const parsed = usernameSchema.safeParse(raw);
  if (!parsed.success) {
    send(res, 400, { error: parsed.error.issues[0]?.message ?? "Invalid username" }, origin);
    return;
  }
  send(res, 200, await lookupPayPalMe(parsed.data), origin);
}

createServer((req, res) => {
  void handle(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: "Lookup service error" }, req.headers.origin);
    else res.destroy();
  });
}).listen(PORT, () => {
  console.log(`lookup server on http://localhost:${PORT}/lookup`);
});
