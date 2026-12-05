import { httpError } from "./store.js";

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};
export function setSecurityHeaders(res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS))
    res.setHeader(key, value);
}
export function sendJson(res, status, data) {
  if (status === 429) res.setHeader("Retry-After", "60");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
export function checkOrigin(req) {
  if (req.headers["sec-fetch-site"] === "cross-site")
    throw httpError(403, "Cross-site request rejected.");
  if (!req.headers.origin) return;
  try {
    const origin = new URL(req.headers.origin);
    const protocol =
      req.socket?.encrypted || req.headers["x-forwarded-proto"] === "https"
        ? "https:"
        : "http:";
    if (origin.host !== req.headers.host || origin.protocol !== protocol)
      throw new Error();
  } catch {
    throw httpError(403, "Origin mismatch.");
  }
}
export async function readJsonBody(req) {
  if (
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw httpError(415, "Send JSON.");
  let body;
  try {
    if (
      req.body !== undefined &&
      typeof req.body !== "string" &&
      !Buffer.isBuffer(req.body)
    ) {
      if (Buffer.byteLength(JSON.stringify(req.body)) > 32_000)
        throw httpError(413, "Request too large.");
      body = req.body;
    } else {
      let raw;
      if (req.body !== undefined) raw = Buffer.from(req.body);
      else {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          const bytes = Buffer.from(chunk);
          length += bytes.length;
          if (length > 32_000) throw httpError(413, "Request too large.");
          chunks.push(bytes);
        }
        raw = Buffer.concat(chunks);
      }
      if (raw.length > 32_000) throw httpError(413, "Request too large.");
      body = JSON.parse(raw.toString("utf8") || "{}");
    }
  } catch (error) {
    if (error.status) throw error;
    throw httpError(400, "Invalid JSON.");
  }
  if (!body || Array.isArray(body) || typeof body !== "object")
    throw httpError(400, "Expected a JSON object.");
  return body;
}
export function sessionId(req) {
  const value = req.headers.cookie
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("quest_session="))
    ?.slice(14);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value || "",
  )
    ? value
    : null;
}
export function setSessionCookie(req, res, id) {
  const secure =
    req.socket?.encrypted || req.headers["x-forwarded-proto"] === "https";
  res.setHeader(
    "Set-Cookie",
    `quest_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure ? "; Secure" : ""}`,
  );
}
