<?php
declare(strict_types=1);
namespace App\Application\Accounts;

use App\Application\Academic\AcademicCommandFailure;
use SimpleXMLElement;
use ZipArchive;

/** Read-only XLSX preview. No formulas are executed and no account or catalog rows are written. */
final class XlsxPreview
{
    public function read(string $path): array
    {
        if (!class_exists(ZipArchive::class)) throw new AcademicCommandFailure('xlsx_reader_unavailable');
        $zip = new ZipArchive();
        if ($zip->open($path) !== true) throw new AcademicCommandFailure('invalid_xlsx');
        try {
            if ($zip->numFiles > 2000) throw new AcademicCommandFailure('xlsx_limit_exceeded');
            $size = 0;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entry = $zip->statIndex($i);
                $size += $entry['size'];
                if ($entry['size'] > 32 * 1024 * 1024 || $size > 64 * 1024 * 1024) throw new AcademicCommandFailure('xlsx_limit_exceeded');
            }
            $workbook = $this->xml($zip, 'xl/workbook.xml');
            $relationships = $this->xml($zip, 'xl/_rels/workbook.xml.rels');
            $targets = [];
            foreach ($relationships->xpath('//*[local-name()="Relationship"]') as $rel) {
                if ((string)$rel['TargetMode'] === 'External') continue;
                $target = (string)$rel['Target'];
                if (str_starts_with($target, '/')) $target = ltrim($target, '/');
                else $target = 'xl/' . $target;
                if (str_contains($target, '..') || str_contains($target, '\\')) continue;
                $targets[(string)$rel['Id']] = $target;
            }
            $strings = [];
            if ($zip->locateName('xl/sharedStrings.xml') !== false) {
                foreach ($this->xml($zip, 'xl/sharedStrings.xml')->xpath('//*[local-name()="si"]') as $item) $strings[] = $this->text($item);
            }
            $formats = []; $styles = [];
            if ($zip->locateName('xl/styles.xml') !== false) {
                $styleXml = $this->xml($zip, 'xl/styles.xml');
                foreach ($styleXml->xpath('//*[local-name()="numFmt"]') as $format) $formats[(string)$format['numFmtId']] = (string)$format['formatCode'];
                foreach ($styleXml->xpath('//*[local-name()="cellXfs"]/*[local-name()="xf"]') as $style) $styles[] = $formats[(string)$style['numFmtId']] ?? '';
            }
            $sheets = []; $totalRows = 0;
            foreach ($workbook->xpath('//*[local-name()="sheets"]/*[local-name()="sheet"]') as $sheet) {
                if (count($sheets) >= 20) throw new AcademicCommandFailure('xlsx_limit_exceeded');
                $rid = (string)$sheet->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships')['id'];
                $target = $targets[$rid] ?? null;
                if (!$target || !str_starts_with($target, 'xl/worksheets/')) throw new AcademicCommandFailure('invalid_xlsx');
                $rows = []; $last = 0;
                foreach ($this->xml($zip, $target)->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') as $row) {
                    $number = (int)$row['r'];
                    if ($number <= $last || $number > 20001) throw new AcademicCommandFailure('xlsx_limit_exceeded');
                    while (count($rows) < $number) $rows[] = [];
                    $last = $number;
                    foreach ($row->xpath('./*[local-name()="c"]') as $cell) {
                        if (!preg_match('/^([A-Z]{1,3})[1-9][0-9]*$/D', (string)$cell['r'], $match)) throw new AcademicCommandFailure('invalid_xlsx');
                        $column = 0;
                        foreach (str_split($match[1]) as $letter) $column = $column * 26 + ord($letter) - 64;
                        if ($column > 100) throw new AcademicCommandFailure('xlsx_limit_exceeded');
                        $values = $cell->xpath('./*[local-name()="v"]'); $value = isset($values[0]) ? (string)$values[0] : '';
                        $type = (string)$cell['t'];
                        if ($type === 's') $value = $strings[(int)$value] ?? '';
                        elseif ($type === 'inlineStr') $value = $this->text($cell);
                        elseif ($type === 'e') $value = '';
                        elseif (preg_match('/^0{1,16}$/D', $styles[(int)$cell['s']] ?? '') && ctype_digit($value)) $value = str_pad($value, strlen($styles[(int)$cell['s']]), '0', STR_PAD_LEFT);
                        if (mb_strlen($value) > 4096) throw new AcademicCommandFailure('xlsx_limit_exceeded');
                        while (count($rows[$number-1]) < $column) $rows[$number-1][] = '';
                        $rows[$number-1][$column-1] = trim($value);
                    }
                }
                $totalRows += count($rows);
                if ($totalRows > 20001) throw new AcademicCommandFailure('xlsx_limit_exceeded');
                while ($rows && !array_filter($rows[0], static fn($v) => $v !== '')) array_shift($rows);
                $headers = $rows ? array_shift($rows) : [];
                $sheets[] = ['name'=>(string)$sheet['name'], 'table'=>['headers'=>$headers, 'rows'=>$rows]];
            }
            if (!$sheets) throw new AcademicCommandFailure('invalid_xlsx');
            return $sheets;
        } finally { $zip->close(); }
    }

    private function text(SimpleXMLElement $node): string
    {
        return implode('', array_map(static fn($text)=>(string)$text, $node->xpath('.//*[local-name()="t"]')));
    }

    private function xml(ZipArchive $zip, string $path): SimpleXMLElement
    {
        $text = $zip->getFromName($path);
        if ($text === false || preg_match('/<!\s*(DOCTYPE|ENTITY)/i', $text)) throw new AcademicCommandFailure('invalid_xlsx');
        $prior = libxml_use_internal_errors(true);
        try { $xml = simplexml_load_string($text, SimpleXMLElement::class, LIBXML_NONET); }
        finally { libxml_clear_errors(); libxml_use_internal_errors($prior); }
        if ($xml === false) throw new AcademicCommandFailure('invalid_xlsx');
        return $xml;
    }
}
