<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\FoundationCommandChecks as Checks;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use Illuminate\Database\Connection;

/**
 * Printable student access cards (QR + 4-digit PIN) per section.
 * Vice principals manage every section; teachers only sections where they have an active assignment.
 */
final class StudentAccessService
{
    public const REVOKED_PIN = 'revoked';

    public function __construct(private Connection $db) {}

    /** Sections the actor may print cards for. */
    public function sections(AuthenticatedActor $actor): array
    {
        Checks::credentials($this->db, $actor);
        if ($this->db->table('retained_identities')->where('id', $actor->identityId)->value('credential_status') !== 'active') {
            throw new AcademicCommandFailure('actor_inactive');
        }
        $roles = $this->db->table('local_role_grants')->where('identity_id', $actor->identityId)->pluck('role')->all();
        $query = $this->db->table('sections as s')->join('grades as g', 'g.id', '=', 's.grade_id')->where('s.is_active', 1)
            // Each section joins exactly one grade and the teacher filter is an EXISTS, so rows never
            // repeat: no DISTINCT (MySQL rejects DISTINCT ordered by a column outside the select list).
            ->select(['s.id', 's.name', 'g.name as grade_name'])->orderBy('g.id')->orderBy('s.name');
        if (! in_array('vice_principal', $roles, true)) {
            if (! in_array('teacher', $roles, true)) {
                throw new AcademicCommandFailure('forbidden');
            }
            $query->whereExists(fn ($q) => $q->selectRaw('1')->from('teaching_assignments as a')->whereColumn('a.section_id', 's.id')
                ->where('a.teacher_id', $actor->identityId)->where('a.state', 'active'));
        }

        return ['items' => array_map(fn ($s) => $this->sectionView($s), $query->get()->all())];
    }

    public function classroom(AuthenticatedActor $actor, string $sectionId): array
    {
        $section = $this->authorizedSection($actor, $sectionId);
        $students = $this->students($section->id);
        $ids = array_map(fn ($s) => $s->id, $students);
        $cards = $ids === [] ? [] : $this->db->table('student_access_cards')->whereIn('identity_id', $ids)->whereNull('revoked_at')->pluck('issued_at', 'identity_id')->all();
        $pins = $ids === [] ? [] : $this->db->table('student_access_pins')->whereIn('identity_id', $ids)->pluck('pin_hash', 'identity_id')->all();

        return ['section' => $this->sectionView($section), 'students' => array_map(fn ($s) => [
            'id' => (string) $s->id, 'name' => $s->name, 'dni' => (string) $s->login,
            'card_issued_at' => isset($cards[$s->id]) ? substr((string) $cards[$s->id], 0, 19) : null,
            'has_pin' => str_starts_with((string) ($pins[$s->id] ?? ''), '$2y$'),
        ], $students)];
    }

    /** Issues new cards (and PINs) and returns the secrets once, for printing. Previous cards stop working. */
    public function issue(AuthenticatedActor $actor, string $sectionId, array $input): array
    {
        Checks::fields($input, ['student_ids']);
        $only = null;
        if (array_key_exists('student_ids', $input)) {
            if (! is_array($input['student_ids']) || ! array_is_list($input['student_ids']) || $input['student_ids'] === [] || count($input['student_ids']) > 200) {
                throw new AcademicCommandFailure('invalid_input');
            }
            try {
                $only = array_values(array_unique(array_map(fn ($id) => AcademicLockSet::id($id), $input['student_ids'])));
            } catch (\InvalidArgumentException) {
                throw new AcademicCommandFailure('invalid_input');
            }
        }

        return $this->db->transaction(function () use ($actor, $sectionId, $only) {
            $section = $this->authorizedSection($actor, $sectionId);
            $students = $this->students($section->id, true);
            if ($only !== null) {
                $byId = [];
                foreach ($students as $s) {
                    $byId[(string) $s->id] = $s;
                }
                if (array_diff($only, array_keys($byId))) {
                    throw new AcademicCommandFailure('scope_mismatch');
                }
                $students = array_map(fn ($id) => $byId[$id], $only);
            }
            $now = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
            $cards = [];
            foreach ($students as $s) {
                $secret = EvalCardQrResolver::newSecret();
                $pin = self::newPin();
                $this->db->table('student_access_cards')->where('identity_id', $s->id)->whereNull('revoked_at')->update(['revoked_at' => $now]);
                $this->db->table('student_access_cards')->insert(['identity_id' => $s->id, 'token_hash' => EvalCardQrResolver::hash($secret),
                    'source' => 'eval', 'issued_by' => $actor->identityId, 'issued_at' => $now]);
                $pinRow = ['pin_hash' => password_hash($pin, PASSWORD_BCRYPT, ['cost' => 10]), 'failed_attempts' => 0, 'locked_until' => null, 'issued_by' => $actor->identityId, 'issued_at' => $now];
                if ($this->db->table('student_access_pins')->where('identity_id', $s->id)->exists()) {
                    $this->db->table('student_access_pins')->where('identity_id', $s->id)->update($pinRow);
                } else {
                    $this->db->table('student_access_pins')->insert(['identity_id' => $s->id] + $pinRow);
                }
                $cards[] = ['id' => (string) $s->id, 'name' => $s->name, 'dni' => (string) $s->login, 'code' => $secret, 'pin' => $pin];
            }

            return ['section' => $this->sectionView($section), 'issued_at' => substr($now, 0, 19), 'cards' => $cards];
        });
    }

    /** Lost card: the QR and the PIN stop working immediately; print a new one with issue(). */
    public function revoke(AuthenticatedActor $actor, string $studentId): array
    {
        try {
            $studentId = AcademicLockSet::id($studentId);
        } catch (\InvalidArgumentException) {
            throw new AcademicCommandFailure('invalid_input');
        }

        return $this->db->transaction(function () use ($actor, $studentId) {
            $sectionId = $this->currentSectionOf($studentId);
            if ($sectionId === null) {
                throw new AcademicCommandFailure('not_found');
            }
            $this->authorizedSection($actor, $sectionId);
            $this->db->table('retained_identities')->where('id', $studentId)->lockForUpdate()->value('id');
            $now = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
            $revoked = $this->db->table('student_access_cards')->where('identity_id', $studentId)->whereNull('revoked_at')->update(['revoked_at' => $now]);
            $this->db->table('student_access_pins')->where('identity_id', $studentId)->update(['pin_hash' => self::REVOKED_PIN, 'failed_attempts' => 0, 'locked_until' => null]);

            return ['id' => $studentId, 'revoked' => $revoked > 0];
        });
    }

    /** Four digits, skipping the most guessable ones (0000, 1111, 1234, 4321...). */
    public static function newPin(): string
    {
        do {
            $pin = str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);
        } while (count(array_unique(str_split($pin))) === 1 || str_contains('0123456789', $pin) || str_contains('9876543210', $pin));

        return $pin;
    }

    private function authorizedSection(AuthenticatedActor $actor, string $sectionId): object
    {
        Checks::credentials($this->db, $actor);
        if ($this->db->table('retained_identities')->where('id', $actor->identityId)->value('credential_status') !== 'active') {
            throw new AcademicCommandFailure('actor_inactive');
        }
        try {
            $sectionId = AcademicLockSet::id($sectionId);
        } catch (\InvalidArgumentException) {
            throw new AcademicCommandFailure('invalid_input');
        }
        $section = $this->db->table('sections as s')->join('grades as g', 'g.id', '=', 's.grade_id')->where('s.id', $sectionId)
            ->first(['s.id', 's.name', 's.grade_id', 'g.name as grade_name']);
        if (! $section) {
            throw new AcademicCommandFailure('not_found');
        }
        $roles = $this->db->table('local_role_grants')->where('identity_id', $actor->identityId)->pluck('role')->all();
        if (in_array('vice_principal', $roles, true)) {
            return $section;
        }
        if (in_array('teacher', $roles, true) && $this->db->table('teaching_assignments')->where('teacher_id', $actor->identityId)
            ->where('section_id', $section->id)->where('state', 'active')->exists()) {
            return $section;
        }
        throw new AcademicCommandFailure('forbidden');
    }

    /** @return list<object{id:int,name:string,login:string}> */
    private function students(int|string $sectionId, bool $lock = false): array
    {
        $period = $this->db->table('academic_periods')->where('state', 'active')->value('id');
        if ($period === null) {
            return [];
        }
        $query = $this->db->table('student_enrollments as e')
            ->join('retained_identities as i', 'i.id', '=', 'e.student_id')
            ->join('local_credentials as c', 'c.id', '=', 'e.student_id')
            ->leftJoin('retained_identity_profiles as p', 'p.identity_id', '=', 'e.student_id')
            ->where('e.academic_period_id', $period)->where('e.section_id', $sectionId)->where('e.state', 'active')
            ->where('i.credential_status', 'active')
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('local_role_grants as r')->whereColumn('r.identity_id', 'e.student_id')->where('r.role', '<>', 'student'))
            ->orderBy('p.display_name')->orderBy('e.student_id');
        $rows = $query->get(['e.student_id as id', 'p.display_name as name', 'c.login'])->all();
        if ($lock && $rows !== []) {
            $this->db->table('retained_identities')->whereIn('id', array_map(fn ($r) => $r->id, $rows))->lockForUpdate()->pluck('id');
        }

        return array_map(function ($r) {
            $r->name = $r->name ?? 'Estudiante';

            return $r;
        }, $rows);
    }

    private function currentSectionOf(string $studentId): ?string
    {
        $period = $this->db->table('academic_periods')->where('state', 'active')->value('id');
        if ($period === null) {
            return null;
        }
        $id = $this->db->table('student_enrollments')->where('academic_period_id', $period)->where('student_id', $studentId)->where('state', 'active')->value('section_id');

        return $id === null ? null : (string) $id;
    }

    private function sectionView(object $section): array
    {
        return ['id' => (string) $section->id, 'name' => $section->name, 'grade' => $section->grade_name];
    }
}
