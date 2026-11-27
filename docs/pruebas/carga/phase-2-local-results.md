# Phase 2 local load results (2026-11-26, updated 2026-11-27)

These measurements ran **only** against the disposable `eval_carga` database on the
home laptop. The EVAL service on port 8443 was not stopped. The raw k6 summary is
**not included**: k6 2.4.0 exports `setup_data`, which contains authenticated session
cookies. Credentials, account fixture, upload files, and raw summaries remain in a
restricted local directory outside the repository.

| Run | Checkout | HTTPS port | 120 × 5 MB deliveries, p95 | 30 viewers of 100 MB video, p95 first byte | API p95 | HTTP errors | Custom errors | Failed checks | Requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | `0bc1614` | 8543 | 4,344.9 ms | 4,682.6 ms | 219.8 ms | 0 | 0 | 0 | 22,212 |
| Candidate | Phase 2 worktree, before A3 deployment | 8544 | 4,281.7 ms | 4,672.2 ms | 100.3 ms | 0 | 0 | 0 | 23,041 |

Both k6 runs exited with code **99** because delivery and video latency exceeded the
required p95 < 2,000 ms. The 120-delivery scenario ran at two arrivals per second
for 60 seconds; the video scenario completed 30 viewers, and 120 students browsed
concurrently. Both preparations used the same eight eligible sections and activated no
additional assignment. Differences in total navigation requests reflect achieved
throughput, not identical request counts. These numbers are local diagnostics, not
proof of school Wi-Fi or production IIS performance.

The earlier exploratory runs were not directly comparable because the preparation
script activated more sections on each run. `prep-plan.mjs` now activates only when
the load workload lacks enough eligible students/viewers. Refresh the private account
fixture after any assignment-state changes.

## Diagnosis (2026-11-27)

Isolated scenarios (`ONLY=` in `k6-fase2.js`) on port 8544 with 8 workers:

| Scenario | Delivery p95 | Video first byte p95 | API p95 |
| --- | ---: | ---: | ---: |
| Video only | — | 7,390 ms (median 86 ms) | — |
| Deliveries only | 421 ms | — | — |
| Navigation + deliveries | 30,120 ms | — | 944 ms |

The application access log measured deliveries at a median of 193 ms and a p95 of 236 ms.
The time was lost before PHP began processing: k6 `http_req_sending` reached 28.8 s. Two
causes:

- `php -S` is single-threaded. With several open connections it reads a large request body
  in small slices between other requests.
- The proxy used blind round-robin, so requests queued behind busy workers, for example one
  streaming a 100 MB video, while other workers were idle.

The global academic write guard and the upload copy/hash are not the bottleneck: deliveries
alone pass. The write guard is unchanged.

## Fix and results

1. `upstream-pool.mjs` and `upstream-forward.mjs`: one request in flight per PHP worker, a
   FIFO queue, the worker released exactly once, and a 180 s upstream timeout.
2. `file-offload.mjs`: after the controller authorizes the file, PHP answers with headers
   only, and the proxy streams the stored file itself. It supports a single range,
   If-Range, 416, and HEAD. Only files under `EVAL_MATERIAL_ROOT` or its sibling
   `deliveries` are sent. Without those roots, PHP streams the file as before; IIS is
   unaffected.

Full original mix, same fixture, port 8544, zero HTTP errors, custom errors, and failed checks:

| Run | Workers | Delivery p95 | Video first byte p95 | API p95 | Requests | k6 exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pool only | 14 | 3,056 ms | 2,793 ms | 1,027 ms | 16,770 | 99 |
| Pool + file offload | 14 | 819 ms | 230 ms | 938 ms | 18,978 | 0 |
| Pool + file offload | 8 | 1,212 ms | 668 ms | 707 ms | 18,763 | 0 |

The exit condition (p95 < 2 s for every request kind, zero errors) is met locally. k6 ran on
the same laptop as the server. Slow school Wi-Fi clients, tablets, and IIS remain unverified.

## Follow-up fixes and power check (2026-11-27)

- PHP offloads only when the request carries the proxy's 64-character key. Without the Node
  proxy in front (for example IIS), a client cannot obtain a storage path.
- If the proxy cannot send an authorized file (outside its roots or gone), it asks PHP again
  without offload and logs the event. The offload flag is sent only on GET and HEAD.

On battery power the laptop throttles. The same full mix with 8 workers failed for both the
previous and the fixed proxy (68 and 56 req/s), so those runs are invalid. On AC power, back to
back, same fixture:

| Checkout | Delivery p95 | Video first byte p95 | API p95 | Requests/s | Errors | k6 exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `5625b1c` (before follow-ups) | 315 ms | 154 ms | 59 ms | 148.3 | 0 | 0 |
| Follow-up fixes | 260 ms | 138 ms | 47 ms | 152.5 | 0 | 0 |

Run load comparisons only on AC power, and back to back.
