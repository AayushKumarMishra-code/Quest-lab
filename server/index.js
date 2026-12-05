import { createAssetLoader, matchesETag } from "./assets.js";
import http from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { MemoryStore } from "./store.js";
import { createApi } from "./api.js";
import { sendJson, setSecurityHeaders } from "./http.js";

const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
export function createApp(options = {}) {
  const store = options.store || new MemoryStore();
  const api = createApi({ ...options, store });
  const loadAsset = createAssetLoader(publicDir);
  const cleanup =
    store instanceof MemoryStore
      ? setInterval(() => store.prune(), 60_000)
      : null;
  cleanup?.unref();
  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    try {
      const route = new URL(req.url, "http://localhost").pathname;
      if (route.startsWith("/api/")) return await api(req, res, route.slice(5));
      if (!["GET", "HEAD"].includes(req.method))
        return sendJson(res, 405, { error: "Method not allowed." });
      const asset = await loadAsset(route);
      if (!asset) return sendJson(res, 404, { error: "Not found." });
      const headers = {
        "Content-Type": asset.type,
        "Cache-Control": "no-cache",
        ETag: asset.etag,
      };
      if (matchesETag(req.headers["if-none-match"], asset.etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : asset.bytes);
    } catch {
      sendJson(res, 500, { error: "Unable to serve this request." });
    }
  });
  server.on("close", () => clearInterval(cleanup));
  return server;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log(`Quest Lab is running at http://127.0.0.1:${port}`),
  );
}
