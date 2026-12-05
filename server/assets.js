import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const FILES = Object.freeze({
  "/": "index.html",
  "/app.js": "app.js",
  "/client.js": "client.js",
  "/views.js": "views.js",
  "/ui.js": "ui.js",
  "/recovery.js": "recovery.js",
  "/styles.css": "styles.css",
  "/favicon.svg": "favicon.svg",
});
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};

/** Cache only allowlisted assets; revalidate metadata so local edits stay visible. */
export function createAssetLoader(
  directory,
  { read = readFile, metadata = stat } = {},
) {
  const cache = new Map();
  return async (route) => {
    if (!Object.hasOwn(FILES, route)) return null;
    const filename = FILES[route];
    const filepath = path.join(directory, filename);
    const info = await metadata(filepath);
    const version = `${info.mtimeMs}:${info.ctimeMs}:${info.size}`;
    let entry = cache.get(filename);
    if (!entry || entry.version !== version) {
      const pending = read(filepath).then((bytes) => ({
        bytes,
        type: `${MIME[path.extname(filename)]}; charset=utf-8`,
        etag: `"${createHash("sha256").update(bytes).digest("base64url")}"`,
      }));
      entry = { version, pending };
      cache.set(filename, entry);
      pending.catch(() => {
        if (cache.get(filename) === entry) cache.delete(filename);
      });
    }
    return entry.pending;
  };
}
export function matchesETag(header, etag) {
  return (
    typeof header === "string" &&
    header.split(",").some((value) => {
      const candidate = value.trim().replace(/^W\//, "");
      return candidate === "*" || candidate === etag;
    })
  );
}
