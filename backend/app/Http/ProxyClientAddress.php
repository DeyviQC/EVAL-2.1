<?php

declare(strict_types=1);

namespace App\Http;

/**
 * Behind the local Node proxy every request reaches PHP from 127.0.0.1, so login limits keyed
 * by address would put the whole school in one bucket. The proxy sends the TCP peer it saw in
 * `x-eval-client-ip`; clients can never send `x-eval-*` headers (the proxy refuses them), and
 * router.php reads this only after checking the proxy key.
 */
final class ProxyClientAddress
{
    /** @param array<string, mixed> $server */
    public static function fromProxy(array $server): ?string
    {
        $value = $server['HTTP_X_EVAL_CLIENT_IP'] ?? null;
        if (! is_string($value) || $value === '') {
            return null;
        }
        if (str_starts_with(strtolower($value), '::ffff:') && filter_var(substr($value, 7), FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return substr($value, 7);
        }

        return filter_var($value, FILTER_VALIDATE_IP) === false ? null : $value;
    }
}
