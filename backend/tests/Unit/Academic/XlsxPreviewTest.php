<?php
declare(strict_types=1);
namespace Tests\Unit\Academic;
use App\Application\Accounts\XlsxPreview;
use App\Application\Academic\AcademicCommandFailure;
use PHPUnit\Framework\TestCase;
use ZipArchive;

final class XlsxPreviewTest extends TestCase
{
    private string $path;
    protected function setUp():void {$this->path=tempnam(sys_get_temp_dir(),'eval-xlsx-');}
    protected function tearDown():void {if(is_file($this->path))unlink($this->path);}
    private function workbook(string $sheet):void {
        $zip=new ZipArchive();$zip->open($this->path,ZipArchive::OVERWRITE);
        $zip->addFromString('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Alumnos" r:id="rId1"/></sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
        $zip->addFromString('xl/styles.xml','<styleSheet><numFmts><numFmt numFmtId="164" formatCode="00000000"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>');
        $zip->addFromString('xl/sharedStrings.xml','<sst><si><t>DNI</t></si></sst>');
        $zip->addFromString('xl/worksheets/sheet1.xml',$sheet);$zip->close();
    }
    public function testReadsHeadersLeadingZerosCachedValuesAndBlankRows():void {
        $this->workbook('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="3"><c r="A3" s="1"><v>1234567</v></c><c r="B3" t="inlineStr"><is><r><t>Nombre </t></r><r><t>Prueba</t></r></is></c><c r="C3"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>');
        $result=(new XlsxPreview())->read($this->path);
        self::assertSame('Alumnos',$result[0]['name']);self::assertSame(['DNI'],$result[0]['table']['headers']);self::assertSame([],$result[0]['table']['rows'][0]);self::assertSame(['01234567','Nombre Prueba','2'],$result[0]['table']['rows'][1]);
    }
    public function testRejectsExternalEntityDeclarations():void {
        $this->workbook('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///secret">]><worksheet><sheetData/></worksheet>');
        $this->expectException(AcademicCommandFailure::class);$this->expectExceptionMessage('invalid_xlsx');(new XlsxPreview())->read($this->path);
    }
    public function testRejectsOutOfBoundsRows():void {
        $this->workbook('<worksheet><sheetData><row r="20002"/></sheetData></worksheet>');
        $this->expectException(AcademicCommandFailure::class);$this->expectExceptionMessage('xlsx_limit_exceeded');(new XlsxPreview())->read($this->path);
    }
}
