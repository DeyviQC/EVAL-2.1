# Phase 2 frontend asset preparation

| Referenced image | Original bytes | Optimized bytes | Saved | Decision |
| --- | ---: | ---: | ---: | --- |
| `frontend/public/assets/nsm.png` → `nsm.webp` | 966,516 | 88,782 | 877,734 (90.8%) | Updated four frontend references; kept original. |
| `frontend/public/assets/colegio-hero.png` | 50,219 | — | — | Already below 150 KB; no conversion needed. |
| `frontend/public/assets/vice-principal-school.png` | 391,750 | — | — | No frontend reference found; do not optimize unused assets. |

Total measured reduction for referenced transformed images: **877,734 bytes**.
Conversion used FFmpeg 9.1 libwebp quality 80. The original and optimized crest were
visually compared; the original is not deleted.

The existing crest contains the text “NSM AYACUCHO”. Its institutional accuracy
is **not confirmed** for EVAL. Keep the current source image until an approved
replacement is supplied; converting its format is not approval of its identity.

The frontend build produces six Latin WOFF2 files totaling 132,712 bytes, instead
of loading all font language subsets. Direct GET probes on the isolated local
proxy returned 200 with the expected MIME for WOFF, WOFF2, JS, CSS, and WebP.
The IIS static-file route and MIME mappings were checked structurally, not run
on a school IIS installation. Browser auxiliary HEAD requests remain handled by
the existing API path rather than the static proxy.
