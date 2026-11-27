<?php
declare(strict_types=1);
namespace App\Infrastructure\Authentication;

use Illuminate\Database\Connection;

/**
 * Fixed-window failure counters in `local_login_limits` (sha256 ids). Only failures are counted,
 * so a classroom signing in at once never reaches a limit, and a key is named by what it limits
 * (an account, a device) so that one student's mistakes never lock out the others.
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

    /** Seconds until the window ends when `$key` already has `$max` failures in it; null when allowed. */
    public function retryAfter(string $key, int $max, int $window): ?int
    {
        $row = $this->db->table('local_login_limits')->where('id', $key)->first();
        if ($row === null) {
            return null;
        }
        $left = (int) $row->window_started + $window - ($this->clock)();
        return $left > 0 && (int) $row->attempts >= $max ? $left : null;
    }

    public function fail(string $key, int $window): void
    {
        $now = ($this->clock)();
        $this->db->transaction(function () use ($key, $window, $now): void {
            $table = $this->db->table('local_login_limits');
            $table->insertOrIgnore(['id' => $key, 'attempts' => 0, 'window_started' => $now]);
            $row = $this->db->table('local_login_limits')->where('id', $key)->lockForUpdate()->first();
            $expired = $now - (int) $row->window_started >= $window;
            $this->db->table('local_login_limits')->where('id', $key)
                ->update(['attempts' => $expired ? 1 : (int) $row->attempts + 1, 'window_started' => $expired ? $now : $row->window_started]);
        });
    }

    public function clear(string $key): void
    {
        $this->db->table('local_login_limits')->where('id', $key)->update(['attempts' => 0, 'window_started' => ($this->clock)()]);
    }
}
