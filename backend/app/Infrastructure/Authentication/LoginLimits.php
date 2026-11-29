<?php

declare(strict_types=1);

namespace App\Infrastructure\Authentication;

use Illuminate\Database\Connection;

/**
 * Fixed-window attempt counters in `local_login_limits` (sha256 ids), named by what they limit
 * (an account, a device) so that one student's mistakes never lock out the others.
 *
 * An attempt is reserved under a row lock before the credential check, so concurrent guesses can
 * never exceed the limit; a successful sign-in hands its place back with release(), so only
 * failures stay counted and a classroom signing in at once never reaches a limit.
 */
final class LoginLimits
{
    /** @var callable(): int */
    private $clock;

    public function __construct(private Connection $db, ?callable $clock = null)
    {
        $this->clock = $clock ?? static fn (): int => time();
    }

    public static function key(string $scope, string $subject): string
    {
        return hash('sha256', $scope.'|'.$subject);
    }

    /** Reserves one attempt; returns the seconds to wait instead when `$max` are already used. */
    public function attempt(string $key, int $max, int $window): ?int
    {
        $now = ($this->clock)();

        return $this->db->transaction(function () use ($key, $max, $window, $now): ?int {
            $this->db->table('local_login_limits')->insertOrIgnore(['id' => $key, 'attempts' => 0, 'window_started' => $now]);
            $row = $this->db->table('local_login_limits')->where('id', $key)->lockForUpdate()->first();
            if ($now - (int) $row->window_started >= $window) {
                $this->db->table('local_login_limits')->where('id', $key)->update(['attempts' => 1, 'window_started' => $now]);

                return null;
            }
            if ((int) $row->attempts >= $max) {
                return max(1, (int) $row->window_started + $window - $now);
            }
            $this->db->table('local_login_limits')->where('id', $key)->update(['attempts' => (int) $row->attempts + 1]);

            return null;
        });
    }

    /** Hands back an attempt that turned out not to be a failure (a successful sign-in, a refusal). */
    public function release(string $key): void
    {
        $this->db->table('local_login_limits')->where('id', $key)->where('attempts', '>', 0)->decrement('attempts');
    }

    /** A successful sign-in clears the account it proved. */
    public function clear(string $key): void
    {
        $this->db->table('local_login_limits')->where('id', $key)->update(['attempts' => 0, 'window_started' => ($this->clock)()]);
    }
}
