<?php

declare(strict_types=1);

namespace App\Infrastructure\Authentication;

use Illuminate\Session\DatabaseSessionHandler;
use RuntimeException;

/** Revocation tombstones stop stale concurrent requests from restoring a logged-out session. */
final class LocalSessionHandler extends DatabaseSessionHandler
{
    /** A4: the row read by usable() is reused by read() in the same request (one query, not two). */
    private ?object $checked = null;

    public function usable(string $id): bool
    {
        $row = $this->connection->table($this->table)->where('id', $id)->first();
        $this->checked = $row !== null && $row->revoked_at === null && ! $this->expired($row) ? $row : null;

        return $this->checked !== null;
    }

    public function read($sessionId): string|false
    {
        $row = $this->checked;
        $this->checked = null;
        if ($row === null || $row->id !== $sessionId) {
            if (! $this->usable($sessionId)) {
                return '';
            }
            $row = $this->checked;
            $this->checked = null;
        }
        if (! isset($row->payload)) {
            return '';
        }
        $this->exists = true;   // same contract as DatabaseSessionHandler::read

        return base64_decode($row->payload);
    }

    public function write($sessionId, $data): bool
    {
        return $this->connection->transaction(function () use ($sessionId, $data) {
            $row = $this->connection->table($this->table)->where('id', $sessionId)->lockForUpdate()->first();
            if ($row && ($row->revoked_at !== null || $this->expired($row))) {
                throw new RuntimeException('Session was revoked or expired.');
            }
            $payload = $this->getDefaultPayload($data);
            if ($row) {
                $this->connection->table($this->table)->where('id', $sessionId)->update($payload);
            } else {
                $this->connection->table($this->table)->insert(['id' => $sessionId] + $payload);
            }

            return true;
        });
    }

    public function destroy($sessionId): bool
    {
        $this->connection->table($this->table)->upsert([
            'id' => $sessionId, 'payload' => '', 'last_activity' => time(), 'revoked_at' => gmdate('Y-m-d H:i:s'),
        ], ['id'], ['payload', 'revoked_at']);

        return true;
    }

    public function gc($lifetime): int
    {
        return 0;
    } // Cleanup policy is not silently selected.
}
