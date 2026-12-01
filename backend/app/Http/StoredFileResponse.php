<?php

declare(strict_types=1);

namespace App\Http;

use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * A6: responses for stored files (materials, attachments, delivery versions). The caller has
 * already authorized the actor for this exact file. The storage key content never changes for a
 * given SHA-256, so the hash is a strong ETag: the browser may keep a private copy (max-age one
 * year, immutable) and revalidations get 304 without a body. Range/206 is handled by
 * BinaryFileResponse::prepare() (also with If-Range against this ETag).
 */
final class StoredFileResponse
{
    public const CACHE_CONTROL = 'private, max-age=31536000, immutable';

    /** Response header naming the authorized file for the local proxy to send itself. */
    public const OFFLOAD_HEADER = 'X-Eval-File';

    /** Request header the local proxy adds (behind its shared key) when it can send files. */
    public const OFFLOAD_REQUEST_HEADER = 'X-Eval-File-Offload';

    public static function make(Request $request, string $path, array $row, string $disposition, string $fallbackName, string $csp): Response
    {
        $etag = '"'.strtolower((string) $row['sha256']).'"';
        $headers = ['Content-Type' => $row['mime'], 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => $csp, 'ETag' => $etag];
        if (self::matches($request->headers->get('If-None-Match'), $etag)) {
            $response = new Response('', 304, $headers);
        } elseif (self::offloadRequested($request)) {
            // The proxy streams the bytes (and answers Range) so a long download does not hold
            // a single-threaded PHP worker. Authorization already happened in the caller.
            $response = new Response('', 200, $headers + [self::OFFLOAD_HEADER => $path, 'Accept-Ranges' => 'bytes']);
            $response->headers->set('Content-Disposition', $response->headers->makeDisposition($disposition, $row['filename'], $fallbackName));
        } else {
            $response = new BinaryFileResponse($path, 200, $headers, false, null, false, false);
            $response->setContentDisposition($disposition, $row['filename'], $fallbackName);
            $response->headers->set('Accept-Ranges', 'bytes');
        }
        $response->headers->set('Cache-Control', self::CACHE_CONTROL);

        return $response;
    }

    /**
     * Only the local Node proxy may ask for offload: it sends the flag together with its shared
     * 64-character key. Without that proxy in front (for example IIS), a client could send the
     * flag itself, so a missing or wrong key keeps PHP streaming the file and hides the path.
     */
    private static function offloadRequested(Request $request): bool
    {
        if ($request->headers->get(self::OFFLOAD_REQUEST_HEADER) !== '1') {
            return false;
        }
        $key = getenv('EVAL_PROXY_KEY');

        return is_string($key) && strlen($key) === 64
            && hash_equals($key, (string) $request->headers->get('X-Eval-Proxy-Key', ''));
    }

    private static function matches(?string $header, string $etag): bool
    {
        if ($header === null || $header === '') {
            return false;
        }
        foreach (explode(',', $header) as $candidate) {
            $candidate = trim($candidate);
            if ($candidate === '*' || $candidate === $etag || $candidate === 'W/'.$etag) {
                return true;
            }
        }

        return false;
    }
}
