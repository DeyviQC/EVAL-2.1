// Sends stored files (materials, attachments, deliveries) from the proxy after PHP authorized them.
//
// PHP answers with headers only plus OFFLOAD_HEADER naming the file. Node streams the bytes
// asynchronously, so a 100 MB video watched over school Wi-Fi does not hold a single-threaded
// PHP worker for minutes. Only files inside the configured storage roots are ever sent.
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { sep } from 'node:path';

export const OFFLOAD_HEADER = 'x-eval-file';
const DROPPED = new Set([OFFLOAD_HEADER, 'content-length', 'content-range', 'transfer-encoding', 'connection', 'keep-alive']);

// Single byte range only. Anything we cannot honor is ignored (full 200), as RFC 9110 allows;
// a syntactically valid range that starts past the end is 416.
export function parseRange(header, size) {
  if (header === undefined) return { status: 200 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (match[1] === '' && match[2] === '')) return { status: 200 };
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0 || size === 0) return { status: 416 };
    return { status: 206, start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  const last = match[2] === '' ? size - 1 : Number(match[2]);
  if (match[2] !== '' && last < start) return { status: 200 };
  if (start >= size) return { status: 416 };
  return { status: 206, start, end: Math.min(last, size - 1) };
}

export function createStoredFileSender(roots) {
  const allowed = roots.map(root => realpathSync(root) + sep);

  function resolveStored(path) {
    if (typeof path !== 'string' || path === '') return null;
    try {
      const real = realpathSync(path);
      if (!allowed.some(root => real.startsWith(root))) return null;
      const stat = statSync(real);
      return stat.isFile() ? { path: real, size: stat.size } : null;
    } catch {
      return null;
    }
  }

  // Answers false, writing nothing, when the named file is not a regular file inside the roots;
  // the caller then lets PHP stream it as before. Answers true once it has taken the response.
  return function sendStoredFile(upstream, request, response) {
    const file = resolveStored(upstream.headers[OFFLOAD_HEADER]);
    if (!file) return false;
    const headers = {};
    for (const [name, value] of Object.entries(upstream.headers)) if (!DROPPED.has(name.toLowerCase())) headers[name] = value;
    const ifRange = request.headers['if-range'];
    const range = ifRange !== undefined && ifRange !== upstream.headers.etag ? { status: 200 } : parseRange(request.headers.range, file.size);
    if (range.status === 416) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${file.size}`, 'Content-Length': 0 });
      response.end();
      return true;
    }
    const start = range.status === 206 ? range.start : 0;
    const end = range.status === 206 ? range.end : file.size - 1;
    if (range.status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
    headers['Content-Length'] = file.size === 0 ? 0 : end - start + 1;
    response.writeHead(range.status, headers);
    if (request.method === 'HEAD' || file.size === 0) { response.end(); return true; }
    // pipeline destroys the file stream when the client leaves and respects backpressure.
    pipeline(createReadStream(file.path, { start, end }), response, () => {});
    return true;
  };
}
