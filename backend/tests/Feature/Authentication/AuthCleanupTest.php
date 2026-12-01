<?php

declare(strict_types=1);

namespace Tests\Feature\Authentication;

use Illuminate\Database\Capsule\Manager as DB;
use PHPUnit\Framework\TestCase;

final class AuthCleanupTest extends TestCase
{
    public function test_maintenance_command_rejects_runtime_binding_before_database_access(): void
    {
        self::assertSame('eval_carga', getenv('EVAL_DB_NAME'));
        $db = DB::connection();
        $id = bin2hex(random_bytes(20));
        $row = ['id' => $id, 'payload' => 'unchanged', 'last_activity' => time() - 9 * 86400,
            'revoked_at' => gmdate('Y-m-d H:i:s', time() - 9 * 86400)];
        $db->table('local_sessions')->insert($row);
        $command = escapeshellarg(PHP_BINARY).' -c '.escapeshellarg((string) php_ini_loaded_file())
            .' '.escapeshellarg(dirname(__DIR__, 3).'/scripts/cleanup-auth.php');
        try {
            $before = hash('sha256', json_encode($db->table('local_sessions')->where('id', $id)->first()));
            $process = proc_open($command, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, ['EVAL_UNIT' => 'Dev'] + getenv());
            self::assertIsResource($process);
            $stdout = stream_get_contents($pipes[1]);
            $stderr = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            self::assertSame(2, proc_close($process));
            self::assertSame('', $stdout);
            self::assertSame("Production migration binding required.\n", $stderr);
            self::assertSame($before, hash('sha256', json_encode($db->table('local_sessions')->where('id', $id)->first())));
        } finally {
            $db->table('local_sessions')->where('id', $id)->delete();
        }
    }

    public function test_maintenance_command_deletes_only_rows_older_than_seven_days(): void
    {
        self::assertSame('eval_carga', getenv('EVAL_DB_NAME'), 'Run this test only against disposable eval_carga.');
        self::assertSame('migration', getenv('EVAL_DB_ROLE'));
        $db = DB::connection();
        $now = time();
        $oldSession = bin2hex(random_bytes(20));
        $newSession = bin2hex(random_bytes(20));
        $revokedSession = bin2hex(random_bytes(20));
        $boundarySession = bin2hex(random_bytes(20));
        $oldLimit = hash('sha256', $oldSession);
        $newLimit = hash('sha256', $newSession);
        try {
            foreach ([[$oldSession, $now - 8 * 86400, null], [$newSession, $now - 60, null],
                [$revokedSession, $now - 8 * 86400, gmdate('Y-m-d H:i:s', $now - 8 * 86400)],
                [$boundarySession, $now - 7 * 86400 + 60, null]] as [$id, $timestamp, $revokedAt]) {
                $db->table('local_sessions')->insert(['id' => $id, 'payload' => '', 'last_activity' => $timestamp, 'revoked_at' => $revokedAt]);
            }
            foreach ([[$oldLimit, $now - 8 * 86400], [$newLimit, $now - 60]] as [$id, $timestamp]) {
                $db->table('local_login_limits')->insert(['id' => $id, 'attempts' => 1, 'window_started' => $timestamp]);
            }
            $command = escapeshellarg(PHP_BINARY).' -c '.escapeshellarg((string) php_ini_loaded_file())
                .' '.escapeshellarg(dirname(__DIR__, 3).'/scripts/cleanup-auth.php');
            exec($command.' 2>&1', $output, $code);
            self::assertSame(0, $code, implode("\n", $output));
            self::assertSame(0, $db->table('local_sessions')->where('id', $oldSession)->count());
            self::assertSame(1, $db->table('local_sessions')->where('id', $newSession)->count());
            self::assertSame(0, $db->table('local_sessions')->where('id', $revokedSession)->count());
            self::assertSame(1, $db->table('local_sessions')->where('id', $boundarySession)->count());
            self::assertSame(0, $db->table('local_login_limits')->where('id', $oldLimit)->count());
            self::assertSame(1, $db->table('local_login_limits')->where('id', $newLimit)->count());
        } finally {
            $db->table('local_sessions')->whereIn('id', [$oldSession, $newSession, $revokedSession, $boundarySession])->delete();
            $db->table('local_login_limits')->whereIn('id', [$oldLimit, $newLimit])->delete();
        }
    }
}
