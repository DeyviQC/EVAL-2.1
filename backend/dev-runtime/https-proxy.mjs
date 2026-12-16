import https from 'node:https';
import { readFileSync, existsSync, realpathSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { resolve, sep, dirname, join } from 'node:path';
import { createUpstreamPool } from './upstream-pool.mjs';
import { forwardToUpstream } from './upstream-forward.mjs';
import { createStoredFileSender } from './file-offload.mjs';

const [portText, upstreamText, certPath, keyPath] = process.argv.slice(2);
const port=Number(portText);
const upstreams = String(upstreamText).split(',').map(s => Number(s.trim())).filter(p => Number.isInteger(p) && p >= 1024 && p <= 65535);
if(!Number.isInteger(port)||port<1024||port>65535||upstreams.length===0||!process.env.EVAL_PROXY_KEY) throw new Error('Invalid isolated proxy configuration');
const allowedHosts = new Set([
  `127.0.0.1:${port}`,
  `localhost:${port}`,
  ...(process.env.EVAL_ALLOWED_HOSTS ? process.env.EVAL_ALLOWED_HOSTS.split(',').map(h => h.trim().includes(':') ? h.trim() : `${h.trim()}:${port}`) : [])
]);
// Teacher subdomain host names (EVAL_EXTERNAL_HOSTS), matched exactly and without a port.
const externalHosts=new Set(String(process.env.EVAL_EXTERNAL_HOSTS??'').split(',').map(h=>h.trim().replace(/:\d+$/,'').toLowerCase()).filter(Boolean));
// EVAL_UI_ROOT only lets tests point the proxy at a disposable build; deployments serve frontend/dist.
const uiRoot=process.env.EVAL_UI_ROOT?resolve(process.env.EVAL_UI_ROOT)+sep:fileURLToPath(new URL('../../frontend/dist/',import.meta.url));
const appCsp="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
// EVAL Lab simulators are single-file pages: they may run their own inline code and be framed by EVAL,
// but never reach the network or load other code. Same value as the IIS "EVAL lab policy" rule.
const labCsp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
// Same global headers as EvalHttpApplication::SECURITY_HEADERS (no HSTS on the LAN: self-signed certificate).
const securityHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Permissions-Policy':'camera=(self), microphone=(), geolocation=()'};
const pool = createUpstreamPool(upstreams);
// Stored files live under EVAL_MATERIAL_ROOT and its sibling `deliveries` (same layout as HealthCheck).
// Without those roots the proxy never offers to send files and PHP keeps streaming them itself.
const materialRoot=process.env.EVAL_MATERIAL_ROOT;
const fileRoots=materialRoot?[materialRoot,join(dirname(materialRoot),'deliveries')].filter(root=>existsSync(root)):[];
const sendStoredFile=fileRoots.length>0?createStoredFileSender(fileRoots):null;
// Compressed copies of UI files, invalidated when the file on disk changes (for example after a rebuild).
const uiAssetCache=new Map();
function loadUiAsset(target){
  const stat=statSync(target);
  const cached=uiAssetCache.get(target);
  if(cached && cached.mtimeMs===stat.mtimeMs && cached.size===stat.size) return cached;
  const raw=readFileSync(target);
  const entry={mtimeMs:stat.mtimeMs,size:stat.size,raw,gzip:/\.png$/.test(target)?null:gzipSync(raw,{level:9})};
  uiAssetCache.set(target,entry);
  return entry;
}
const server=https.createServer({cert:readFileSync(certPath),key:readFileSync(keyPath),minVersion:'TLSv1.2'},(request,response)=>{
  // The teacher subdomain comes through cloudflared, which adds its own forwarding headers: drop
  // them for exactly that host (PHP checks the Access token and uses the verified Cf-Connecting-IP).
  const externalHost=externalHosts.has(String(request.headers.host??'').toLowerCase());
  if(externalHost){
    request.headers.host=String(request.headers.host).toLowerCase();
    for(const name of Object.keys(request.headers)) if(name==='forwarded'||name==='cdn-loop'||name.startsWith('x-forwarded-')) delete request.headers[name];
  }
  if(!(externalHost||allowedHosts.has(request.headers.host)) || Object.keys(request.headers).some(name=>name==='forwarded'||name==='x-http-method-override'||name.startsWith('x-forwarded-')||name.startsWith('x-eval-')||name.includes('_'))){
    response.writeHead(400,{...securityHeaders,'Content-Type':'application/json'});response.end('{"error":"invalid_proxy_request"}');return;
  }
  if(process.env.EVAL_UI_ENABLED==='1' && request.method==='GET') {
    const path=new URL(request.url,`https://127.0.0.1:${port}`).pathname;
    // Browser auxiliary requests must not bootstrap a competing anonymous session.
    if(path==='/favicon.ico') { response.writeHead(204,{...securityHeaders,'Cache-Control':'no-store'});response.end();return; }
    const labFile=/^\/simuladores\/(laboratorio-[a-z0-9-]+\.html|catalog\.json)$/.test(path)?path.slice(1):null;
    const filename=path==='/'?'index.html':/^\/assets\/[A-Za-z0-9_-]+\.(js|css|png|webp|woff|woff2|svg)$/.test(path)?path.slice(1):labFile;
    if(filename!==null) {
      const target=resolve(uiRoot,filename);
      if(!existsSync(target)||!realpathSync(target).startsWith(realpathSync(uiRoot)+sep)) {
        response.writeHead(404,{...securityHeaders,'Content-Type':'application/json'});response.end('{"error":"ui_asset_unavailable"}');return;
      }
      const mime=filename.endsWith('.png')?'image/png':filename.endsWith('.webp')?'image/webp':filename.endsWith('.woff2')?'font/woff2':filename.endsWith('.woff')?'font/woff':filename.endsWith('.svg')?'image/svg+xml':filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':filename.endsWith('.json')?'application/json':'text/html';
      const contentType=/\.(webp|woff2?|svg)$/.test(filename)?mime:`${mime}; charset=utf-8`;
      const asset=loadUiAsset(target);
      const gzip=asset.gzip!==null && /\bgzip\b/i.test(String(request.headers['accept-encoding']??''));
      const body=gzip?asset.gzip:asset.raw;
      // Build output names under /assets/ are content-hashed, so they never change in place.
      // Lab files keep their names between builds, so the browser revalidates them.
      const cacheControl=filename==='index.html'?'no-store':labFile!==null?'no-cache':'public, max-age=31536000, immutable';
      response.writeHead(200,{...securityHeaders,'Content-Type':contentType,'Cache-Control':cacheControl,'X-Content-Type-Options':'nosniff',
        'Vary':'Accept-Encoding','Content-Length':body.length,...(gzip?{'Content-Encoding':'gzip'}:{}),
        'Content-Security-Policy':labFile!==null&&labFile.endsWith('.html')?labCsp:appCsp});
      response.end(body);return;
    }
  }
  dispatch(request,response,sendStoredFile!==null&&(request.method==='GET'||request.method==='HEAD'));
});
// Wait for a free PHP worker; a client that leaves while queued gives up its place.
function dispatch(request,response,offload){
  const left=new AbortController();
  response.on('close',()=>left.abort());
  pool.acquire(left.signal).then(lease=>{
    try{forward(request,response,lease,offload);}
    catch{lease.release();if(!response.headersSent){response.writeHead(503,{...securityHeaders,'Content-Type':'application/json'});response.end('{"error":"local_upstream_unavailable"}');}else response.destroy();}
  },()=>{});
}
// Node could not send an authorized file (outside its roots or gone): ask PHP again without offload.
function fallBackToPhp(request,response){
  process.stderr.write(`${new Date().toISOString()} stored file outside proxy roots; PHP streams it\n`);
  dispatch(request,response,false);
}
function forward(request,response,lease,offload){
  const upstream=lease.port;
  const headers={...request.headers,host:`127.0.0.1:${upstream}`,'x-eval-proxy-key':process.env.EVAL_PROXY_KEY,'x-forwarded-host':request.headers.host};
  for(const name of String(request.headers.connection??'').split(',')) delete headers[name.trim().toLowerCase()];
  delete headers.connection;delete headers['proxy-authorization'];delete headers['proxy-connection'];
  // Reinstall the server-owned secrets after removing client hop-by-hop headers (clients can never
  // send x-eval-* headers: those requests were refused above).
  headers['x-eval-proxy-key']=process.env.EVAL_PROXY_KEY;
  // The TCP peer, so PHP can limit logins per device instead of per proxy.
  headers['x-eval-client-ip']=request.socket.remoteAddress??'';
  if(offload) headers['x-eval-file-offload']='1';
  forwardToUpstream({request,response,lease,headers,errorHeaders:securityHeaders,
    sendStoredFile:offload?sendStoredFile:null,onStoredFileUnavailable:fallBackToPhp});
}
// A larger accept queue absorbs bursts (a whole classroom opening EVAL at once) instead of refusing connections.
server.listen(port,process.env.EVAL_BIND_ADDRESS??'127.0.0.1',4096,()=>process.stdout.write('READY\n'));
server.on('error',()=>{process.stderr.write('Isolated proxy listener failed\n');process.exitCode=1;});
