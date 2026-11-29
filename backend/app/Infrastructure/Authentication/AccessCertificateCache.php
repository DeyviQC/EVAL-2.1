<?php

declare(strict_types=1);

namespace App\Infrastructure\Authentication;

use Closure;

/**
 * The Access team's signing certificates (`/cdn-cgi/access/certs`, `public_certs`), cached in a
 * local file for one hour. A forced refresh (unknown key id) is allowed at most once a minute,
 * and a failed fetch keeps the last good certificates instead of locking teachers out.
 */
final class AccessCertificateCache
{
    private const TTL = 3600;

    private const MIN_REFRESH = 60;

    /** @var Closure(string): ?string */
    private Closure $fetch;

    /** @var Closure(): int */
    private Closure $clock;

    public function __construct(private string $teamDomain, private string $cacheFile, ?Closure $fetch = null, ?Closure $clock = null)
    {
        $this->fetch = $fetch ?? static function (string $url): ?string {
            $context = stream_context_create(['http' => ['timeout' => 5, 'ignore_errors' => false], 'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
            $body = @file_get_contents($url, false, $context);

            return is_string($body) ? $body : null;
        };
        $this->clock = $clock ?? static fn (): int => time();
    }

    /** @return array<string, string> kid => PEM certificate */
    public function __invoke(bool $refresh): array
    {
        $now = ($this->clock)();
        $cached = $this->read();
        if ($cached !== null && $now - $cached['fetched_at'] < self::TTL && ! $refresh) {
            return $cached['certs'];
        }
        // At most one call to Cloudflare a minute, whatever happened last time.
        if ($cached !== null && $now - $cached['attempted_at'] < self::MIN_REFRESH) {
            return $cached['certs'];
        }
        $fetched = $this->parse(($this->fetch)('https://'.$this->teamDomain.'/cdn-cgi/access/certs'));
        if ($fetched === null) {
            // Keep serving the last good set instead of locking teachers out.
            $this->write(['fetched_at' => $cached['fetched_at'] ?? 0, 'attempted_at' => $now, 'certs' => $cached['certs'] ?? []]);

            return $cached['certs'] ?? [];
        }
        $this->write(['fetched_at' => $now, 'attempted_at' => $now, 'certs' => $fetched]);

        return $fetched;
    }

    /** @return array<string, string>|null */
    private function parse(?string $body): ?array
    {
        $data = $body === null ? null : json_decode($body, true);
        if (! is_array($data) || ! is_array($data['public_certs'] ?? null)) {
            return null;
        }
        $certs = [];
        foreach ($data['public_certs'] as $entry) {
            if (is_array($entry) && is_string($entry['kid'] ?? null) && is_string($entry['cert'] ?? null) && openssl_pkey_get_public($entry['cert']) !== false) {
                $certs[$entry['kid']] = $entry['cert'];
            }
        }

        return $certs === [] ? null : $certs;
    }

    /** @return array{fetched_at: int, attempted_at: int, certs: array<string, string>}|null */
    private function read(): ?array
    {
        $data = is_file($this->cacheFile) ? json_decode((string) file_get_contents($this->cacheFile), true) : null;

        return is_array($data) && is_int($data['fetched_at'] ?? null) && is_int($data['attempted_at'] ?? null) && is_array($data['certs'] ?? null) ? $data : null;
    }

    /** @param array{fetched_at: int, attempted_at: int, certs: array<string, string>} $data */
    private function write(array $data): void
    {
        $temporary = $this->cacheFile.'.'.bin2hex(random_bytes(4)).'.tmp';
        if (@file_put_contents($temporary, json_encode($data)) !== false) {
            @rename($temporary, $this->cacheFile);
        }
    }
}
