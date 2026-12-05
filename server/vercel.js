import { createApi } from "./api.js";
import { RedisStore } from "./store.js";
import { sendJson, setSecurityHeaders } from "./http.js";

let sharedApi;
export function createVercelHandler(routeName, options) {
  // Tests inject a store; production never silently falls back to per-instance memory.
  const injectedApi = options ? createApi(options) : null;
  return async (req, res) => {
    try {
      if (!injectedApi && !sharedApi)
        sharedApi = createApi({ store: new RedisStore() });
      return await (injectedApi || sharedApi)(req, res, routeName);
    } catch (error) {
      setSecurityHeaders(res);
      return sendJson(res, error.status || 503, {
        error: error.status ? error.message : "Session storage is unavailable.",
      });
    }
  };
}
