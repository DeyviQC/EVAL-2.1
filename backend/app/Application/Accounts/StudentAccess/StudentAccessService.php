<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\FoundationCommandChecks as Checks;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Observability\EvalLog;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use Illuminate\Database\Connection;

/**
 * Printable student access cards (QR + 4-digit PIN) per section.
 * Only vice principals manage student credentials.
 */
final class StudentAccessService
{
    public const REVOKED_PIN = 'revoked';

    public function __construct(private Connection $db) {}

    /** Sections the actor may print cards for. */
    public function sections(AuthenticatedActor $actor): array
    {
        $this->requireVicePrincipal($actor);
        $query = $this->db->table('sections as s')->join('grades as g', 'g.id', '=', 's.grade_id')->where('s.is_active', 1)
            ->select(['s.id', 's.name', 'g.name as grade_name'])->orderBy('g.id')->orderBy('s.name');

        return ['items' => array_map(fn ($s) => $this->sectionView($s), $query->get()->all())];
    }

    public function classroom(AuthenticatedActor $actor, string $sectionId): array
    {
        $this->requireVicePrincipal($actor);
        $section = $this->section($sectionId);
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
        return $this->db->transaction(function () use ($actor, $sectionId, $input) {
            $this->requireVicePrincipal($actor);
            $only = $this->requestedStudents($input);
            $section = $this->section($sectionId);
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

    /**
     * Registers the school's own ID cards (roster number) for the matched students, without a PIN.
     * Each row is matched by DNI to an active student currently enrolled; rows that do not match are reported, not
     * written. The student's previous card (EVAL or school) stops working. A dry run checks the same and writes nothing.
     *
     * @param  list<array{line:int, number:string, dni:string, name:string, grade?:string, section?:string}>  $rows  from SchoolRoster::parse()
     * @return array{issued: list<array{line:int, number:string, student_id:string, name:string}>, rejected: list<array{line:int, reason:string}>}
     */
    public function issueSchoolCards(AuthenticatedActor $actor, array $rows, bool $dryRun = false): array
    {
        $audit = [];
        $run = function () use ($actor, $rows, $dryRun, &$audit) {
            $this->requireVicePrincipal($actor);
            $now = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
            $issued = [];
            $rejected = [];
            $claimed = [];
            foreach ($rows as $row) {
                $number = SchoolCardQrResolver::number((string) $row['number']);
                $id = preg_match('/^\d{8}$/D', (string) $row['dni']) ? $this->db->table('local_credentials')->where('login', $row['dni'])->value('id') : null;
                $hash = $number === null ? null : SchoolCardQrResolver::hash($number);
                if ($id !== null && ! $dryRun) {
                    // Serializes imports touching the same student before reading the card state.
                    $this->db->table('retained_identities')->where('id', $id)->lockForUpdate()->value('id');
                }
                $holder = $hash === null ? null : $this->db->table('student_access_cards')->where('token_hash', $hash)->lockForUpdate()->first(['identity_id', 'revoked_at']);
                $class = $id === null ? null : $this->currentClassOf((string) $id);
                // A revoked card stays revoked: its number is printed on a card that may be in someone else's hands.
                $reason = match (true) {
                    $number === null => 'invalid_number',
                    $id === null => 'student_not_found',
                    ! $this->isStudentOnly((string) $id) => 'not_a_student',
                    $class === null => 'not_enrolled',
                    ! SchoolRoster::sameClass((string) ($row['grade'] ?? ''), (string) ($row['section'] ?? ''), $class->grade_name, $class->section_name) => 'wrong_section',
                    isset($claimed[$number]) && $claimed[$number] !== (string) $id,
                    $holder !== null && (string) $holder->identity_id !== (string) $id => 'number_in_use',
                    $holder !== null && $holder->revoked_at !== null => 'number_revoked',
                    default => null,
                };
                if ($reason !== null) {
                    $rejected[] = ['line' => (int) $row['line'], 'reason' => $reason];

                    continue;
                }
                $claimed[$number] = (string) $id;
                if (! $dryRun && $holder === null) {
                    $this->db->table('student_access_cards')->where('identity_id', $id)->whereNull('revoked_at')->update(['revoked_at' => $now]);
                    $cardId = $this->db->table('student_access_cards')->insertGetId(['identity_id' => $id, 'token_hash' => $hash, 'source' => SchoolCardQrResolver::SOURCE,
                        'issued_by' => $actor->identityId, 'issued_at' => $now]);
                    $audit[] = ['actor_id' => (string) $actor->identityId, 'student_id' => (string) $id, 'card_id' => (string) $cardId];
                }
                $issued[] = ['line' => (int) $row['line'], 'number' => $number, 'student_id' => (string) $id,
                    'name' => (string) ($this->db->table('retained_identity_profiles')->where('identity_id', $id)->value('display_name') ?? $row['name'])];
            }

            return ['issued' => $issued, 'rejected' => $rejected];
        };
        $result = $dryRun ? $run() : $this->db->transaction($run);
        // Logged only after the commit, so a rolled-back import leaves no issue records.
        foreach ($audit as $event) {
            EvalLog::audit('school_card_issued', $event);
        }

        return $result;
    }

    /** Current grade and section names of an actively enrolled student, or null. */
    private function currentClassOf(string $studentId): ?object
    {
        $sectionId = $this->currentSectionOf($studentId);

        return $sectionId === null ? null : $this->db->table('sections as s')->join('grades as g', 'g.id', '=', 's.grade_id')
            ->where('s.id', $sectionId)->first(['s.name as section_name', 'g.name as grade_name']);
    }

    private function isStudentOnly(string $id): bool
    {
        return $this->db->table('retained_identities')->where('id', $id)->value('credential_status') === 'active'
            && $this->db->table('local_role_grants')->where('identity_id', $id)->pluck('role')->all() === ['student'];
    }

    /** Lost card: the QR and the PIN stop working immediately; print a new one with issue(). */
    public function revoke(AuthenticatedActor $actor, string $studentId): array
    {
        return $this->db->transaction(function () use ($actor, $studentId) {
            $this->requireVicePrincipal($actor);
            try {
                $studentId = AcademicLockSet::id($studentId);
            } catch (\InvalidArgumentException) {
                throw new AcademicCommandFailure('invalid_input');
            }
            $sectionId = $this->currentSectionOf($studentId);
            if ($sectionId === null) {
                throw new AcademicCommandFailure('not_found');
            }
            $this->section($sectionId);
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

    /** @return list<string>|null */
    private function requestedStudents(array $input): ?array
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

        return $only;
    }

    private function requireVicePrincipal(AuthenticatedActor $actor): void
    {
        Checks::credentials($this->db, $actor);
        if ($this->db->table('retained_identities')->where('id', $actor->identityId)->value('credential_status') !== 'active') {
            throw new AcademicCommandFailure('actor_inactive');
        }
        if (! $this->db->table('local_role_grants')->where('identity_id', $actor->identityId)->where('role', 'vice_principal')->exists()) {
            throw new AcademicCommandFailure('forbidden');
        }
    }

    private function section(string $sectionId): object
    {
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

        return $section;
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
