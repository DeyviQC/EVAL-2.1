<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use PHPUnit\Framework\TestCase;
use RuntimeException;

require_once dirname(__DIR__, 3).'/runtime/production-config.php';

final class ProductionConfigTest extends TestCase
{
    private function config(array $overrides = []): array
    {
        return $overrides + [
            'EVAL_HOME' => 'C:\\EVAL', 'EVAL_APP_ROOT' => 'C:\\EVAL\\app', 'EVAL_RUNTIME_ROOT' => 'C:\\EVAL\\app\\.local\\runtime',
            'EVAL_DATA_ROOT' => 'C:\\EVAL\\data\\files', 'EVAL_DB_NAME' => 'eval_institucional', 'EVAL_DB_USER_PREFIX' => 'eval_institucional_',
            'EVAL_DB_PORT' => '3307', 'EVAL_DB_RUNTIME_PASSWORD' => 'pw', 'EVAL_RUNTIME_KEY' => 'key', 'EVAL_HTTPS_PORT' => '8443',
            'EVAL_PUBLIC_HOSTS' => '10.10.0.10, eval.mercedes.internal', 'EVAL_EXTERNAL_HOSTS' => '',
        ];
    }

    public function test_parses_env_file_like_read_eval_config(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'evalenv');
        file_put_contents($file, "# comment\r\nEVAL_DB_NAME = eval_institucional\r\n\r\nEVAL_EMPTY=\r\nEVAL_X=a=b\r\n");
        try {
            $this->assertSame(['EVAL_DB_NAME' => 'eval_institucional', 'EVAL_EMPTY' => '', 'EVAL_X' => 'a=b'], evalReadConfig($file));
            file_put_contents($file, "OTHER=1\n");
            $this->expectException(RuntimeException::class);
            evalReadConfig($file);
        } finally {
            unlink($file);
        }
    }

    public function test_passes_the_student_sign_in_settings_through(): void
    {
        $env = evalProductionEnvironment($this->config(['EVAL_STUDENT_QR_SOURCES' => 'school,eval', 'EVAL_STUDENT_PASSWORD_LOGIN' => 'until_card']));
        $this->assertSame('school,eval', $env['EVAL_STUDENT_QR_SOURCES']);
        $this->assertSame('until_card', $env['EVAL_STUDENT_PASSWORD_LOGIN']);
        $this->assertArrayNotHasKey('EVAL_STUDENT_QR_SOURCES', evalProductionEnvironment($this->config()));
    }

    public function test_passes_the_teacher_subdomain_access_settings_through(): void
    {
        $env = evalProductionEnvironment($this->config(['EVAL_EXTERNAL_HOSTS' => 'docentes.example.org',
            'EVAL_ACCESS_TEAM_DOMAIN' => 'mercedes.cloudflareaccess.com', 'EVAL_ACCESS_AUD' => 'aud-123']));
        $this->assertSame('docentes.example.org', $env['EVAL_EXTERNAL_HOSTS']);
        $this->assertSame('mercedes.cloudflareaccess.com', $env['EVAL_ACCESS_TEAM_DOMAIN']);
        $this->assertSame('aud-123', $env['EVAL_ACCESS_AUD']);
        $this->assertArrayNotHasKey('EVAL_ACCESS_AUD', evalProductionEnvironment($this->config()));
    }

    public function test_maps_runtime_role_like_get_eval_db_environment(): void
    {
        $env = evalProductionEnvironment($this->config());
        $this->assertSame('Production', $env['EVAL_UNIT']);
        $this->assertSame('production', $env['EVAL_APP_ENV']);
        $this->assertSame('0', $env['EVAL_APP_DEBUG']);
        $this->assertSame('eval_institucional_runtime', $env['EVAL_DB_USER']);
        $this->assertSame('runtime', $env['EVAL_DB_ROLE']);
        $this->assertSame('127.0.0.1', $env['EVAL_DB_HOST']);
        $this->assertSame('C:\\EVAL\\app\\.local\\runtime'.DIRECTORY_SEPARATOR.'tls'.DIRECTORY_SEPARATOR.'ca.pem', $env['EVAL_DB_CA']);
        $this->assertSame('C:\\EVAL\\data\\files'.DIRECTORY_SEPARATOR.'materials', $env['EVAL_MATERIAL_ROOT']);
        $this->assertSame('C:\\EVAL'.DIRECTORY_SEPARATOR.'logs', $env['EVAL_LOG_DIR']);
        $this->assertArrayNotHasKey('EVAL_PROXY_KEY', $env);
    }

    public function test_origins_follow_get_eval_origins_order(): void
    {
        $this->assertSame(['https://127.0.0.1:8443', 'https://10.10.0.10:8443', 'https://eval.mercedes.internal:8443', 'https://docentes.example.org'],
            evalOrigins($this->config(['EVAL_EXTERNAL_HOSTS' => 'docentes.example.org'])));
        $this->assertSame(['https://127.0.0.1', 'https://eval.mercedes.internal'],
            evalOrigins($this->config(['EVAL_HTTPS_PORT' => '443', 'EVAL_PUBLIC_HOSTS' => 'eval.mercedes.internal'])));
    }

    public function test_allowed_hosts_match_origins(): void
    {
        $this->assertSame(['127.0.0.1:8443', 'eval.mercedes.internal:8443', 'docentes.example.org', 'docentes.example.org:443'],
            evalAllowedHosts('https://127.0.0.1:8443,https://EVAL.mercedes.internal:8443,https://docentes.example.org'));
    }

    public function test_missing_secret_is_rejected(): void
    {
        $this->expectException(RuntimeException::class);
        evalProductionEnvironment($this->config(['EVAL_DB_RUNTIME_PASSWORD' => '']));
    }
}
