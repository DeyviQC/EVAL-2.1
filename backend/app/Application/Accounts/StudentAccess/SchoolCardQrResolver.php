<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

use Illuminate\Database\Connection;

/**
 * The school's own student ID card. Its QR holds only the roster number ("724" for card "ID: 0724").
 *
 * The number is printed on the card and sequential, so it identifies a student but does not prove who
 * holds the card: the school accepted that risk (openspec/changes/school-card-pin-login). Only cards issued
 * in EVAL for a roster number are accepted, every sign-in is audited, and EVAL_STUDENT_QR_SOURCES turns the
 * source off.
 */
final class SchoolCardQrResolver implements StudentQrResolver
{
    public const SOURCE = 'school';

    public function __construct(private Connection $db) {}

    public function source(): string
    {
        return self::SOURCE;
    }

    /** Roster number without leading zeros, or null when the text is not a school card (up to 6 significant digits, not zero). */
    public static function number(string $scanned): ?string
    {
        $scanned = trim($scanned);
        if (! preg_match('/^\d{1,8}$/D', $scanned)) {
            return null;
        }
        $number = ltrim($scanned, '0');

        return $number === '' || strlen($number) > 6 ? null : $number;
    }

    public static function hash(string $number): string
    {
        return hash('sha256', 'school:'.(self::number($number) ?? $number));
    }

    public function resolve(#[\SensitiveParameter] string $scanned): ?string
    {
        $number = self::number($scanned);
        if ($number === null) {
            return null;
        }
        // Only for a student enrolled in the active period: the card was issued for a class, not for life.
        $id = $this->db->table('student_access_cards as c')
            ->join('student_enrollments as e', 'e.student_id', '=', 'c.identity_id')
            ->join('academic_periods as p', 'p.id', '=', 'e.academic_period_id')
            ->where('c.token_hash', self::hash($number))->where('c.source', self::SOURCE)->whereNull('c.revoked_at')
            ->where('e.state', 'active')->where('p.state', 'active')->value('c.identity_id');

        return $id === null ? null : (string) $id;
    }
}
