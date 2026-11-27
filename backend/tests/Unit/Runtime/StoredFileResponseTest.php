<?php
declare(strict_types=1);
namespace Tests\Unit\Runtime;

use App\Http\StoredFileResponse;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

final class StoredFileResponseTest extends TestCase
{
    private const PROXY_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    private string $file;
    private array $row;
    private string|false $savedKey;

    protected function setUp(): void
    {
        $this->file = tempnam(sys_get_temp_dir(), 'evalfile');
        file_put_contents($this->file, str_repeat('x', 1000));
        $this->row = ['sha256' => hash('sha256', str_repeat('x', 1000)), 'mime' => 'video/mp4', 'filename' => 'clase.mp4'];
        $this->savedKey = getenv('EVAL_PROXY_KEY');
        putenv('EVAL_PROXY_KEY='.self::PROXY_KEY);
    }

    protected function tearDown(): void
    {
        @unlink($this->file);
        putenv($this->savedKey === false ? 'EVAL_PROXY_KEY' : 'EVAL_PROXY_KEY='.$this->savedKey);
    }

    private function send(array $headers): \Symfony\Component\HttpFoundation\Response
    {
        $request = Request::create('/academic/materials/1/file', 'GET', server: array_combine(array_map(fn ($h) => 'HTTP_'.strtoupper(str_replace('-', '_', $h)), array_keys($headers)), $headers) ?: []);
        $response = StoredFileResponse::make($request, $this->file, $this->row, 'inline', 'material', "sandbox; default-src 'none'");
        $response->prepare($request);
        return $response;
    }

    public function testFullResponseHasStrongEtagAndLongPrivateCache(): void
    {
        $r = $this->send([]);
        $this->assertSame(200, $r->getStatusCode());
        $this->assertSame('"'.$this->row['sha256'].'"', $r->headers->get('ETag'));
        foreach (['private', 'immutable'] as $d) { $this->assertTrue($r->headers->hasCacheControlDirective($d)); }
        $this->assertSame('31536000', (string) $r->headers->getCacheControlDirective('max-age'));
        $this->assertSame('bytes', $r->headers->get('Accept-Ranges'));
        $this->assertSame('nosniff', $r->headers->get('X-Content-Type-Options'));
    }

    public function testRangeAnswers206WithContentRange(): void
    {
        $r = $this->send(['Range' => 'bytes=100-199']);
        $this->assertSame(206, $r->getStatusCode());
        $this->assertSame('bytes 100-199/1000', $r->headers->get('Content-Range'));
        $this->assertSame('100', $r->headers->get('Content-Length'));
    }

    public function testProxyOffloadAnswersHeadersAndPathWithoutBody(): void
    {
        $r = $this->send(['X-Eval-File-Offload' => '1', 'X-Eval-Proxy-Key' => self::PROXY_KEY, 'Range' => 'bytes=100-199']);
        $this->assertSame(200, $r->getStatusCode());
        $this->assertSame($this->file, $r->headers->get(StoredFileResponse::OFFLOAD_HEADER));
        $this->assertSame('', (string) $r->getContent());
        $this->assertFalse($r->headers->has('Content-Range'));
        $this->assertSame('"'.$this->row['sha256'].'"', $r->headers->get('ETag'));
        $this->assertSame('video/mp4', $r->headers->get('Content-Type'));
        $this->assertStringStartsWith('inline;', (string) $r->headers->get('Content-Disposition'));
        $this->assertSame('bytes', $r->headers->get('Accept-Ranges'));
    }

    public function testOffloadStillAnswers304AndOnlyAcceptsTheExactFlag(): void
    {
        $r = $this->send(['X-Eval-File-Offload' => '1', 'X-Eval-Proxy-Key' => self::PROXY_KEY, 'If-None-Match' => '"'.$this->row['sha256'].'"']);
        $this->assertSame(304, $r->getStatusCode());
        $this->assertFalse($r->headers->has(StoredFileResponse::OFFLOAD_HEADER));
        $plain = $this->send(['X-Eval-File-Offload' => 'yes', 'X-Eval-Proxy-Key' => self::PROXY_KEY, 'Range' => 'bytes=100-199']);
        $this->assertSame(206, $plain->getStatusCode());
        $this->assertFalse($plain->headers->has(StoredFileResponse::OFFLOAD_HEADER));
    }

    public function testOffloadNeedsTheProxyKeySoDirectClientsNeverSeeStoragePaths(): void
    {
        // Without the Node proxy in front (for example IIS), a client may send the flag itself.
        foreach ([[], ['X-Eval-Proxy-Key' => 'wrong'], ['X-Eval-Proxy-Key' => substr(self::PROXY_KEY, 1)]] as $extra) {
            $r = $this->send(['X-Eval-File-Offload' => '1', 'Range' => 'bytes=100-199'] + $extra);
            $this->assertSame(206, $r->getStatusCode());
            $this->assertFalse($r->headers->has(StoredFileResponse::OFFLOAD_HEADER));
        }
        putenv('EVAL_PROXY_KEY');
        $r = $this->send(['X-Eval-File-Offload' => '1', 'X-Eval-Proxy-Key' => '', 'Range' => 'bytes=100-199']);
        $this->assertSame(206, $r->getStatusCode());
        $this->assertFalse($r->headers->has(StoredFileResponse::OFFLOAD_HEADER));
    }

    public function testMatchingIfNoneMatchAnswers304WithoutBody(): void
    {
        $r = $this->send(['If-None-Match' => '"'.$this->row['sha256'].'"']);
        $this->assertSame(304, $r->getStatusCode());
        $this->assertSame('', (string) $r->getContent());
        $this->assertSame(200, $this->send(['If-None-Match' => '"other"'])->getStatusCode());
    }
}
