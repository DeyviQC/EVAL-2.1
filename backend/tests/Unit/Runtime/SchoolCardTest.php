<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Application\Accounts\StudentAccess\SchoolCardQrResolver;
use App\Application\Accounts\StudentAccess\SchoolRoster;
use App\Application\Accounts\StudentAccess\StudentQrResolvers;
use App\Infrastructure\Observability\EvalLog;
use Illuminate\Database\Connection;
use PHPUnit\Framework\TestCase;

/** The school's own ID card: its QR holds only the roster number (card "ID: 0724" scans as "724"). */
final class SchoolCardTest extends TestCase
{
    private ?string $logDir = null;

    protected function tearDown(): void
    {
        if ($this->logDir !== null) {
            array_map('unlink', glob($this->logDir.DIRECTORY_SEPARATOR.'*') ?: []);
            rmdir($this->logDir);
            putenv('EVAL_LOG_DIR');
        }
    }

    public function test_card_numbers_match_without_leading_zeros(): void
    {
        self::assertSame('724', SchoolCardQrResolver::number('724'));
        self::assertSame('724', SchoolCardQrResolver::number('0724'));
        self::assertSame('724', SchoolCardQrResolver::number(" 0724\n"));
        self::assertSame(SchoolCardQrResolver::hash('724'), SchoolCardQrResolver::hash('0724'));
        self::assertSame(hash('sha256', 'school:724'), SchoolCardQrResolver::hash('724'));
    }

    public function test_only_short_digit_codes_are_school_cards(): void
    {
        foreach (['', '0', '000', '12a', '1234567', '-1', '1 2', 'EVAL1:'.str_repeat('a', 43)] as $text) {
            self::assertNull(SchoolCardQrResolver::number($text), $text);
        }
        self::assertSame('999999', SchoolCardQrResolver::number('999999'));
    }

    public function test_school_cards_are_enabled_only_when_configured(): void
    {
        $db = new Connection(fn () => throw new \LogicException('no database in unit tests'));
        self::assertSame('eval', StudentQrResolvers::fromConfiguration($db)->source());
        self::assertSame('school,eval', StudentQrResolvers::fromConfiguration($db, 'school,eval')->source());
        $this->expectException(\InvalidArgumentException::class);
        StudentQrResolvers::fromConfiguration($db, 'carnet');
    }

    public function test_roster_rows_are_filtered_by_section_and_validated(): void
    {
        $csv = "\u{FEFF}ID;ALUMNO;GRADO;SECCION;DNI;ESTADO\n"
            ."724;CRUZ, J;CUARTO;A;71234567;MATRICULADO\n"
            ."0725;DIAZ, M;cuarto;a;71234568;MATRICULADO\n"
            ."726;ROJAS, P;CUARTO;B;71234569;MATRICULADO\n"
            ."x1;SIN NUMERO;CUARTO;A;71234570;MATRICULADO\n"
            ."727;SIN DNI;CUARTO;A;;MATRICULADO\n"
            ."728;ROJAS, P OTRA VEZ;CUARTO;A;71234569;MATRICULADO\n"
            ."0724;OTRA SECCION;QUINTO;C;71234571;MATRICULADO\n";
        $roster = SchoolRoster::parse($csv, ['CUARTO:A']);

        self::assertSame([
            ['line' => 3, 'number' => '725', 'dni' => '71234568', 'name' => 'DIAZ, M', 'grade' => 'cuarto', 'section' => 'a'],
        ], $roster['rows']);
        // A number held by two DNIs, or a DNI holding two numbers, is rejected even when the other row is in another class.
        self::assertSame([
            ['line' => 2, 'reason' => 'conflicting_number'],
            ['line' => 5, 'reason' => 'invalid_number'],
            ['line' => 6, 'reason' => 'invalid_dni'],
            ['line' => 7, 'reason' => 'conflicting_dni'],
        ], $roster['rejected']);
    }

    public function test_roster_grades_match_eval_grade_names(): void
    {
        self::assertTrue(SchoolRoster::sameClass('CUARTO', 'A', '4.º', 'A'));
        self::assertTrue(SchoolRoster::sameClass('cuarto', 'a', 'Cuarto', 'A'));
        self::assertTrue(SchoolRoster::sameClass('PRIMERO', 'B', '1', 'b'));
        self::assertFalse(SchoolRoster::sameClass('CUARTO', 'A', '5.º', 'A'));
        self::assertFalse(SchoolRoster::sameClass('CUARTO', 'A', '4.º', 'B'));
    }

    public function test_roster_accepts_comma_separated_files_and_requires_the_columns(): void
    {
        $roster = SchoolRoster::parse("ID,ALUMNO,GRADO,SECCION,DNI,ESTADO\n10,\"A, B\",PRIMERO,A,12345678,X\n", ['PRIMERO:A']);
        self::assertSame([['line' => 2, 'number' => '10', 'dni' => '12345678', 'name' => 'A, B', 'grade' => 'PRIMERO', 'section' => 'A']], $roster['rows']);
        $this->expectException(\InvalidArgumentException::class);
        SchoolRoster::parse("NUMERO;NOMBRE\n1;A\n", ['PRIMERO:A']);
    }

    public function test_audit_events_are_written_to_their_own_log(): void
    {
        $this->logDir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-audit-'.bin2hex(random_bytes(4));
        mkdir($this->logDir);
        putenv('EVAL_LOG_DIR='.$this->logDir);

        EvalLog::audit('school_card_login', ['student_id' => '42', 'client_ip' => '192.168.100.151']);

        $line = json_decode(trim((string) file_get_contents($this->logDir.DIRECTORY_SEPARATOR.'audit-'.gmdate('Y-m-d').'.log')), true);
        self::assertSame('audit', $line['channel']);
        self::assertSame('school_card_login', $line['event']);
        self::assertSame('42', $line['student_id']);
        self::assertSame('192.168.100.151', $line['client_ip']);
    }
}
