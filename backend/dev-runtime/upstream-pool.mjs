// One request in flight per PHP worker, first free worker first, FIFO queue for the rest.
//
// The PHP built-in server is single-threaded. When it holds several connections it reads a
// large request body in small slices between other requests, so a 5 MB upload can take tens
// of seconds although the application needs about 200 ms. Blind round-robin also queues
// requests behind a long download while other workers are idle. Keeping each worker to one
// request removes both effects.
export function createUpstreamPool(ports) {
  if (!Array.isArray(ports) || ports.length === 0) throw new Error('Pool needs at least one upstream');
  const idle = [...ports];
  const waiters = [];
  let busy = 0;

  function lease(port) {
    busy++;
    let released = false;
    return {
      port,
      release() {
        if (released) return;
        released = true;
        busy--;
        const next = waiters.shift();
        if (next) next.grant(port); else idle.push(port);
      },
    };
  }

  return {
    acquire(signal) {
      if (signal?.aborted) return Promise.reject(abortError());
      const port = idle.shift();
      if (port !== undefined) return Promise.resolve(lease(port));
      return new Promise((resolve, reject) => {
        const waiter = {
          grant(freePort) {
            signal?.removeEventListener('abort', onAbort);
            resolve(lease(freePort));
          },
        };
        function onAbort() {
          const index = waiters.indexOf(waiter);
          if (index !== -1) waiters.splice(index, 1);
          reject(abortError());
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        waiters.push(waiter);
      });
    },
    stats() {
      return { busy, idle: idle.length, queued: waiters.length };
    },
  };
}

function abortError() {
  const error = new Error('Request left before a worker was free');
  error.name = 'AbortError';
  return error;
}
