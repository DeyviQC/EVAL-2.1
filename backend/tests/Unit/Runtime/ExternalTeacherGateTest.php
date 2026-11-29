<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Http\ExternalTeacherGate;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

final class ExternalTeacherGateTest extends TestCase
{
    private function gate(?bool $tokenValid = true): ExternalTeacherGate
    {
        $verify = $tokenValid === null ? null : fn (string $token): bool => $tokenValid && $token === 'signed-token';

        return new ExternalTeacherGate(ExternalTeacherGate::hostsFrom(' Docentes.Mercedes.edu.pe , '), $verify);
    }

    private function request(string $path, string $method = 'GET', array $headers = ['HTTP_CF_ACCESS_JWT_ASSERTION' => 'signed-token'], string $host = 'docentes.mercedes.edu.pe'): Request
    {
        return Request::create('https://'.$host.$path, $method, [], [], [], $headers);
    }

    public function test_recognizes_only_the_configured_external_host(): void
    {
        $this->assertSame(['docentes.mercedes.edu.pe'], ExternalTeacherGate::hostsFrom('docentes.mercedes.edu.pe:443, ,DOCENTES.mercedes.edu.pe'));
        $gate = $this->gate();
        $this->assertTrue($gate->isExternal($this->request('/auth/session')));
        $this->assertTrue($gate->isExternal($this->request('/auth/session', host: 'DOCENTES.mercedes.edu.pe')));
        $this->assertFalse($gate->isExternal($this->request('/auth/session', host: '127.0.0.1:8443')));
        $this->assertFalse((new ExternalTeacherGate([], null))->isExternal($this->request('/auth/session')));
    }

    public function test_requires_a_valid_access_token_before_any_route(): void
    {
        foreach ([$this->gate(false), $this->gate(null)] as $gate) {
            $refused = $gate->refuse($this->request('/auth/session'));
            $this->assertSame(403, $refused?->getStatusCode());
            $this->assertSame('{"error":"access_required"}', $refused?->getContent());
        }
        $this->assertSame(403, $this->gate()->refuse($this->request('/auth/session', headers: []))?->getStatusCode());
        $this->assertSame(403, $this->gate()->refuse($this->request('/auth/session', headers: ['HTTP_CF_ACCESS_JWT_ASSERTION' => 'forged']))?->getStatusCode());
        $this->assertNull($this->gate()->refuse($this->request('/auth/session')));
    }

    public function test_answers_only_teacher_routes(): void
    {
        $allowed = [['GET', '/auth/session'], ['POST', '/auth/login'], ['POST', '/auth/logout'], ['GET', '/account'], ['POST', '/account/password'],
            ['GET', '/academic/navigation'], ['GET', '/academic/my-courses'], ['GET', '/academic/my-courses/12/weeks'], ['POST', '/academic/my-courses/12/materials'],
            ['GET', '/academic/my-course-classrooms'], ['GET', '/academic/materials/7/file'], ['POST', '/academic/resource-weeks/material/7'],
            ['GET', '/education/courses'], ['POST', '/education/activities/3/close'], ['GET', '/education/versions/9/file'], ['GET', '/notifications'],
            ['POST', '/notifications/read'], ['POST', '/supervision/observations/4/reply'], ['GET', '/reports/classroom']];
        foreach ($allowed as [$method, $path]) {
            $this->assertNull($this->gate()->refuse($this->request($path, $method)), $method.' '.$path);
        }
        $denied = [['GET', '/users'], ['POST', '/users'], ['GET', '/academic/catalog'], ['GET', '/academic/enrollments'], ['GET', '/academic/assignments'],
            ['GET', '/academic/audit-ledger'], ['GET', '/academic/director-activities'], ['GET', '/student-access/sections/1'], ['POST', '/auth/qr-login'],
            ['POST', '/auth/pin-login'], ['GET', '/health'], ['GET', '/reports/verify'], ['GET', '/academic/periods/1/calendar'], ['GET', '/auth/login'],
            ['GET', '/academic/materials/x/file'], ['GET', '/accounts'], ['GET', '/academic/my-courses-extra']];
        foreach ($denied as [$method, $path]) {
            $refused = $this->gate()->refuse($this->request($path, $method));
            $this->assertSame(404, $refused?->getStatusCode(), $method.' '.$path);
            $this->assertSame('{"error":"not_found"}', $refused?->getContent());
        }
    }

    public function test_client_address_comes_from_cloudflare_only_when_valid(): void
    {
        $this->assertSame('190.42.1.7', ExternalTeacherGate::clientAddress($this->request('/auth/session', headers: ['HTTP_CF_CONNECTING_IP' => '190.42.1.7'])));
        // Only cloudflared on this server (a loopback peer) may name the visitor; a LAN device with a
        // copied Access cookie cannot rotate the address to escape its device limit.
        $this->assertNull(ExternalTeacherGate::clientAddress($this->request('/auth/session', headers: ['HTTP_CF_CONNECTING_IP' => '190.42.1.7', 'REMOTE_ADDR' => '192.168.0.50'])));
        $this->assertSame('190.42.1.7', ExternalTeacherGate::clientAddress($this->request('/auth/session', headers: ['HTTP_CF_CONNECTING_IP' => '190.42.1.7', 'REMOTE_ADDR' => '::1'])));
        $this->assertNull(ExternalTeacherGate::clientAddress($this->request('/auth/session', headers: ['HTTP_CF_CONNECTING_IP' => '1.1.1.1, 2.2.2.2'])));
        $this->assertNull(ExternalTeacherGate::clientAddress($this->request('/auth/session', headers: [])));
    }
}
