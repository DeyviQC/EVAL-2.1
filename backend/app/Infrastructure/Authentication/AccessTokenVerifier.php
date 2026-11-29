<?php

declare(strict_types=1);

namespace App\Infrastructure\Authentication;

use Closure;

/**
 * Verifies the Cloudflare Access token (`Cf-Access-Jwt-Assertion`) of the external teacher host:
 * RS256 only, signed by a certificate of the configured team, `aud` containing this application,
 * `iss` equal to the team domain, and valid in time with 60 s of clock leeway. Any doubt fails.
 */
final class AccessTokenVerifier
{
    private const LEEWAY = 60;

    /** @var Closure(): int */
    private Closure $clock;

    /** @param Closure(bool $refresh): array<string, string> $certificates kid => PEM certificate */
    public function __construct(private string $teamDomain, private string $audience, private Closure $certificates, ?Closure $clock = null)
    {
        $this->clock = $clock ?? static fn (): int => time();
    }

    public function verify(string $token): bool
    {
        if ($this->teamDomain === '' || $this->audience === '') {
            return false;
        }
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return false;
        }
        [$head, $body, $signature] = $parts;
        $header = self::json($head);
        $claims = self::json($body);
        $raw = self::decode($signature);
        if ($header === null || $claims === null || $raw === null || $raw === ''
            || ($header['alg'] ?? null) !== 'RS256' || ! is_string($kid = $header['kid'] ?? null) || $kid === '') {
            return false;
        }
        $pem = ($this->certificates)(false)[$kid] ?? (($this->certificates)(true)[$kid] ?? null);
        if (! is_string($pem) || ($key = openssl_pkey_get_public($pem)) === false
            || openssl_verify($head.'.'.$body, $raw, $key, OPENSSL_ALGO_SHA256) !== 1) {
            return false;
        }

        return $this->claimsHold($claims);
    }

    /** @param array<string, mixed> $claims */
    private function claimsHold(array $claims): bool
    {
        $now = ($this->clock)();
        $audiences = is_array($claims['aud'] ?? null) ? $claims['aud'] : [$claims['aud'] ?? null];
        if (! in_array($this->audience, $audiences, true) || ($claims['iss'] ?? null) !== 'https://'.$this->teamDomain) {
            return false;
        }
        if (! is_int($claims['exp'] ?? null) || $now > $claims['exp'] + self::LEEWAY) {
            return false;
        }
        foreach (['nbf', 'iat'] as $name) {
            if (isset($claims[$name]) && (! is_int($claims[$name]) || $now < $claims[$name] - self::LEEWAY)) {
                return false;
            }
        }

        return true;
    }

    /** @return array<string, mixed>|null */
    private static function json(string $part): ?array
    {
        $raw = self::decode($part);
        if ($raw === null) {
            return null;
        }
        $value = json_decode($raw, true);

        return is_array($value) && ! array_is_list($value) ? $value : null;
    }

    private static function decode(string $part): ?string
    {
        if (! preg_match('/^[A-Za-z0-9_-]*$/D', $part)) {
            return null;
        }
        $raw = base64_decode(strtr($part, '-_', '+/').str_repeat('=', (4 - strlen($part) % 4) % 4), true);

        return $raw === false ? null : $raw;
    }
}
