<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

use Illuminate\Database\Connection;

/** EVAL's own printable card: "EVAL1:" followed by 43 base64url characters (256 random bits). */
final class EvalCardQrResolver implements StudentQrResolver
{
    public const PREFIX = 'EVAL1:';

    public function __construct(private Connection $db) {}

    public function source(): string
    {
        return 'eval';
    }

    public static function newSecret(): string
    {
        return self::PREFIX.rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    public static function hash(#[\SensitiveParameter] string $secret): string
    {
        return hash('sha256', $secret);
    }

    public function resolve(#[\SensitiveParameter] string $scanned): ?string
    {
        $scanned = trim($scanned);
        if (! preg_match('/^EVAL1:[A-Za-z0-9_-]{43}$/D', $scanned)) {
            return null;
        }
        // Only the hash is stored, so a database copy cannot be turned back into working cards.
        $id = $this->db->table('student_access_cards')->where('token_hash', self::hash($scanned))
            ->where('source', $this->source())->whereNull('revoked_at')->value('identity_id');

        return $id === null ? null : (string) $id;
    }
}
