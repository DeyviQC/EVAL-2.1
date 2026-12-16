<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

/**
 * The school's roster export (columns ID, ALUMNO, GRADO, SECCION, DNI, ESTADO; extra columns are ignored),
 * saved as CSV with "," or ";". Rows are kept only for the requested "GRADO:SECCION" pairs, compared without
 * case or surrounding spaces, so "CUARTO:A" selects the rows of fourth grade, section A.
 *
 * The whole roster is checked before filtering: a number that belongs to two DNIs, or a DNI with two numbers,
 * is ambiguous and every row involved is rejected, so a card is never bound to the wrong student.
 */
final class SchoolRoster
{
    private const COLUMNS = ['ID', 'ALUMNO', 'GRADO', 'SECCION', 'DNI'];

    private const ORDINALS = ['PRIMERO' => 1, 'SEGUNDO' => 2, 'TERCERO' => 3, 'CUARTO' => 4, 'QUINTO' => 5, 'SEXTO' => 6];

    /**
     * @param  list<string>  $sections  e.g. ["CUARTO:A"]
     * @return array{rows: list<array{line:int, number:string, dni:string, name:string, grade:string, section:string}>, rejected: list<array{line:int, reason:string}>}
     */
    public static function parse(string $csv, array $sections): array
    {
        $wanted = array_map(fn (string $s) => self::key(...explode(':', $s, 2) + [1 => '']), $sections);
        $lines = preg_split('/\r\n|\n|\r/', preg_replace('/^\x{FEFF}/u', '', $csv) ?? $csv) ?: [];
        $header = null;
        $delimiter = ',';
        $entries = [];
        $dnisByNumber = [];
        $numbersByDni = [];
        foreach ($lines as $index => $line) {
            if (trim($line) === '') {
                continue;
            }
            if ($header === null) {
                $delimiter = substr_count($line, ';') > substr_count($line, ',') ? ';' : ',';
                $header = array_flip(array_map(fn ($c) => strtoupper(trim((string) $c)), str_getcsv($line, $delimiter, '"', '')));
                foreach (self::COLUMNS as $column) {
                    if (! isset($header[$column])) {
                        throw new \InvalidArgumentException('The roster needs the columns '.implode(', ', self::COLUMNS).'.');
                    }
                }

                continue;
            }
            $cells = str_getcsv($line, $delimiter, '"', '');
            $cell = fn (string $column) => trim((string) ($cells[$header[$column]] ?? ''));
            $entry = ['line' => $index + 1, 'number' => SchoolCardQrResolver::number($cell('ID')), 'dni' => $cell('DNI'),
                'name' => $cell('ALUMNO'), 'grade' => $cell('GRADO'), 'section' => $cell('SECCION')];
            $entries[] = $entry;
            if ($entry['number'] !== null && preg_match('/^\d{8}$/D', $entry['dni'])) {
                $dnisByNumber[$entry['number']][$entry['dni']] = true;
                $numbersByDni[$entry['dni']][$entry['number']] = true;
            }
        }
        if ($header === null) {
            throw new \InvalidArgumentException('The roster is empty.');
        }
        $rows = [];
        $rejected = [];
        foreach ($entries as $entry) {
            if (! in_array(self::key($entry['grade'], $entry['section']), $wanted, true)) {
                continue;
            }
            $reason = match (true) {
                $entry['number'] === null => 'invalid_number',
                ! preg_match('/^\d{8}$/D', $entry['dni']) => 'invalid_dni',
                count($dnisByNumber[$entry['number']]) > 1 => 'conflicting_number',
                count($numbersByDni[$entry['dni']]) > 1 => 'conflicting_dni',
                default => null,
            };
            if ($reason !== null) {
                $rejected[] = ['line' => $entry['line'], 'reason' => $reason];

                continue;
            }
            $rows[] = $entry;
        }

        return ['rows' => $rows, 'rejected' => $rejected];
    }

    /** Whether a roster class ("CUARTO", "A") is the EVAL section (grade "4.º" or "Cuarto", section "A"). */
    public static function sameClass(string $rosterGrade, string $rosterSection, string $evalGrade, string $evalSection): bool
    {
        return mb_strtoupper(trim($rosterSection)) === mb_strtoupper(trim($evalSection))
            && self::gradeKey($rosterGrade) === self::gradeKey($evalGrade);
    }

    private static function gradeKey(string $grade): string
    {
        $grade = mb_strtoupper(trim($grade));
        if (preg_match('/\d+/', $grade, $digits)) {
            return $digits[0];
        }

        return isset(self::ORDINALS[$grade]) ? (string) self::ORDINALS[$grade] : $grade;
    }

    private static function key(string $grade, string $section): string
    {
        return mb_strtoupper(trim($grade)).':'.mb_strtoupper(trim($section));
    }
}
