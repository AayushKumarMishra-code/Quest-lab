import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { newRun, publicRun, submit, requestHint } from './engine.js';
import { health } from './provider.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const MAX_SESSIONS = 500;
export function createApp({ evaluate, hintWriter, healthCheck = health } = {}) {
 const sessions = new Map();
 const cleanup = setInterval(() => { for (const [key,value] of sessions) if (Date.now() - value.touched > 60*60*1000 && !value.busy) sessions.delete(key); },60_000);
 cleanup.unref();
 const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const send = (status,data) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data)); };
  let route;
  try { route = new URL(req.url,'http://localhost').pathname; } catch { return send(400,{error:'Invalid URL'}); }
  const sid = req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('quest_session='))?.slice(14);
  let entry = sessions.get(sid);
  if (entry) entry.touched = Date.now();
  try {
   if (route === '/api/health' && req.method === 'GET') return send(200,await healthCheck());
   if (route === '/api/run' && req.method === 'GET') return entry ? send(200,{...publicRun(entry.state),pending:entry.busy}) : send(404,{error:'No active run. Start a fresh quest.'});
   if (route.startsWith('/api/') && req.method === 'POST') {
    // Same-origin only. No credentialed cross-origin API, even when placed behind a tunnel.
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403,{error:'Cross-site request rejected.'});
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(403,{error:'Origin mismatch.'});
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415,{error:'Send JSON.'});
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 32_000) return send(413,{error:'Request too large. Use at most 6,000 characters.'}); }
    let body;
    try { body = JSON.parse(raw || '{}'); } catch { return send(400,{error:'Invalid JSON.'}); }
    if (!body || Array.isArray(body) || typeof body !== 'object') return send(400,{error:'Expected a JSON object.'});
    if (route === '/api/run') {
     if (entry?.busy) return send(409,{error:'Please wait for the current response.'});
     if(body.hintMode!==undefined&&!['automatic','on_request'].includes(body.hintMode))return send(400,{error:'Invalid hint mode.'});
     if (entry) sessions.delete(sid);
     if (sessions.size >= MAX_SESSIONS) return send(503,{error:'The demo is busy. Please try again shortly.'});
     const state = newRun({hintMode:body.hintMode||'on_request',focus:['midpoint','boundaries','indexing','inspection_count','sortedness','termination','linear_search','incomplete_trace'].includes(body.focus)?body.focus:null});
     sessions.set(state.id,{state,busy:false,touched:Date.now()});
     const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
     res.setHeader('Set-Cookie',`quest_session=${state.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure?'; Secure':''}`);
     return send(201,publicRun(state));
    }
    if(route==='/api/hint'){
     if(!entry)return send(404,{error:'Your run expired. Start a new run.'});
     if(entry.busy)return send(409,{error:'A response is already being prepared.'});
     if(body.expectedTurn!==entry.state.turns||body.expectedHints!==entry.state.hints)return send(409,{error:'This run changed. Refresh to continue.',run:publicRun(entry.state)});
     entry.busy=true;try{await requestHint(entry.state,hintWriter);return send(200,publicRun(entry.state));}finally{entry.busy=false;}
    }
    if (route === '/api/turn') {
     if (!entry) return send(404,{error:'Your run expired or the server restarted. Start a new run.'});
     if (entry.busy) return send(409,{error:'A response is already being prepared.'});
     if (!['answer','solution'].includes(body.action || 'answer')) return send(400,{error:'Unknown action.'});
     // Revision check prevents duplicate network retries and stale tabs consuming extra turns.
     if (body.expectedTurn !== entry.state.turns) return send(409,{error:'This run changed. Refresh to continue.',run:publicRun(entry.state)});
     entry.busy = true;
     try { await submit(entry.state,body.message,body.action || 'answer',evaluate,body.choice); return send(200,publicRun(entry.state)); }
     finally { entry.busy = false; }
    }
    return send(404,{error:'Not found.'});
   }
   if (route.startsWith('/api/')) return send(405,{error:'Method not allowed.'});
   if (req.method !== 'GET' && req.method !== 'HEAD') return send(405,{error:'Method not allowed.'});
   const allowed = {'/':'index.html','/app.js':'app.js','/styles.css':'styles.css','/favicon.svg':'favicon.svg'};
   if (!allowed[route]) return send(404,{error:'Not found.'});
   const file = allowed[route];
   const bytes = await readFile(path.join(publicDir,file));
   const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[path.extname(file)];
   res.writeHead(200,{'Content-Type':`${mime}; charset=utf-8`,'Cache-Control':'no-cache'});
   res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) { send(error.status || 500,{error:error.status ? error.message : 'Something went wrong. Please retry or start a new run.'}); }
 });
 server.on('close',()=>clearInterval(cleanup));
 return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const port = Number(process.env.PORT) || 3000;
 createApp().listen(port,process.env.HOST || '127.0.0.1',()=>console.log(`Quest Lab is running at http://127.0.0.1:${port}`));
}
