// Relays one client request to the PHP worker held by `lease` and frees the worker exactly
// once, whatever happens: normal end, client gone (even before this runs), upstream error,
// silent upstream (timeout) or an answer cut short.
import http from 'node:http';
import { OFFLOAD_HEADER } from './file-offload.mjs';

export const UPSTREAM_TIMEOUT_MS = 180000;

export function forwardToUpstream({ request, response, lease, headers, errorHeaders, timeoutMs = UPSTREAM_TIMEOUT_MS, sendStoredFile = null, onStoredFileUnavailable = null }) {
  // The client may have left between the worker being granted and this call.
  if (response.destroyed || response.writableEnded) { lease.release(); return; }
  const [hostname, port] = [`127.0.0.1`, lease.port];
  const forwarded = http.request({ hostname, port, method: request.method, path: request.url, headers }, result => {
    result.on('error', () => response.destroy());
    result.on('aborted', () => response.destroy());
    if (sendStoredFile && result.headers[OFFLOAD_HEADER] !== undefined && result.statusCode === 200) {
      result.resume();   // empty body; lets the PHP exchange finish and free the worker now
      if (sendStoredFile(result, request, response)) return;
      // Node cannot send this file (outside its roots or gone): let PHP stream it instead.
      if (onStoredFileUnavailable) { onStoredFileUnavailable(request, response); return; }
      response.writeHead(502, { ...errorHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end('{"error":"stored_file_unavailable"}');
      return;
    }
    const relayed = { ...result.headers };
    delete relayed[OFFLOAD_HEADER];
    response.writeHead(result.statusCode ?? 503, relayed);
    result.pipe(response);
  });
  forwarded.setTimeout(timeoutMs, () => forwarded.destroy(new Error('upstream_timeout')));
  forwarded.on('error', () => {
    if (response.headersSent) { response.destroy(); return; }
    response.writeHead(503, { ...errorHeaders, 'Content-Type': 'application/json' });
    response.end('{"error":"local_upstream_unavailable"}');
  });
  forwarded.on('close', () => lease.release());
  request.on('aborted', () => forwarded.destroy());
  response.on('close', () => { if (!response.writableFinished) forwarded.destroy(); });
  request.pipe(forwarded);
}
