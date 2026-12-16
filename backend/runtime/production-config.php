<?php

declare(strict_types=1);
// Pure helpers for the production entry point; no I/O except reading eval.env.

/** KEY=VALUE lines, '#' comments; same rules as Read-EvalConfig. @return array<string,string> */
function evalReadConfig(string $path): array
{
    $text = @file_get_contents($path);
    if ($text === false) {
        throw new RuntimeException('EVAL configuration not readable.');
    }
    $config = [];
    foreach (preg_split('/\r\n|\n|\r/', $text) ?: [] as $number => $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) {
            continue;
        }
        $index = strpos($line, '=');
        if ($index === false || $index < 1) {
            throw new RuntimeException('Invalid EVAL configuration line '.($number + 1).'.');
        }
        $key = trim(substr($line, 0, $index));
        if (! preg_match('/^EVAL_[A-Z0-9_]+$/D', $key)) {
            throw new RuntimeException('Invalid EVAL configuration key on line '.($number + 1).'.');
        }
        $config[$key] = trim(substr($line, $index + 1));
    }

    return $config;
}

/** Process environment for the runtime role. @return array<string,string> */
function evalProductionEnvironment(array $config): array
{
    foreach (['EVAL_APP_ROOT', 'EVAL_RUNTIME_ROOT', 'EVAL_DATA_ROOT', 'EVAL_DB_NAME', 'EVAL_DB_USER_PREFIX', 'EVAL_DB_PORT',
        'EVAL_DB_RUNTIME_PASSWORD', 'EVAL_RUNTIME_KEY', 'EVAL_HTTPS_PORT'] as $required) {
        if (($config[$required] ?? '') === '') {
            throw new RuntimeException('EVAL configuration is missing '.$required.'.');
        }
    }
    $join = static fn (string $base, string $child): string => rtrim($base, '\\/').DIRECTORY_SEPARATOR.$child;
    $vendor = $join($config['EVAL_APP_ROOT'], 'backend'.DIRECTORY_SEPARATOR.'vendor');
    if (! is_dir($vendor)) {
        $vendor = $join($config['EVAL_RUNTIME_ROOT'], 'vendor');
    }
    $logDir = ($config['EVAL_LOG_DIR'] ?? '') !== '' ? $config['EVAL_LOG_DIR'] : (($config['EVAL_HOME'] ?? '') !== '' ? $join($config['EVAL_HOME'], 'logs') : '');
    $environment = [
        'EVAL_VENDOR_DIR' => $vendor,
        'EVAL_UNIT' => 'Production',
        'EVAL_APP_ENV' => 'production',
        'EVAL_APP_DEBUG' => '0',
        'EVAL_SCHEMA_COMPLETE' => '1',   // A4: production is fully migrated; no per-request schema checks
        'EVAL_DB_HOST' => '127.0.0.1',
        'EVAL_DB_PORT' => $config['EVAL_DB_PORT'],
        'EVAL_DB_NAME' => $config['EVAL_DB_NAME'],
        'EVAL_DB_USER' => $config['EVAL_DB_USER_PREFIX'].'runtime',
        'EVAL_DB_PASSWORD' => $config['EVAL_DB_RUNTIME_PASSWORD'],
        'EVAL_DB_CA' => $join($config['EVAL_RUNTIME_ROOT'], 'tls'.DIRECTORY_SEPARATOR.'ca.pem'),
        'EVAL_DB_SSL_VERIFY' => '0',
        'EVAL_DB_ROLE' => 'runtime',
        'EVAL_RUNTIME_KEY' => $config['EVAL_RUNTIME_KEY'],
        'EVAL_RUNTIME_ORIGIN' => implode(',', evalOrigins($config)),
        'EVAL_SESSION_MINUTES' => ($config['EVAL_SESSION_MINUTES'] ?? '') !== '' ? $config['EVAL_SESSION_MINUTES'] : '30',
        'EVAL_MATERIAL_ROOT' => $join($config['EVAL_DATA_ROOT'], 'materials'),
        'EVAL_LOG_DIR' => $logDir,
    ];
    foreach (['EVAL_LAN_CIDRS', 'EVAL_EXTERNAL_HOSTS', 'EVAL_ACCESS_TEAM_DOMAIN', 'EVAL_ACCESS_AUD', 'EVAL_LOG_RETENTION_DAYS', 'EVAL_HEALTH_MIN_FREE_BYTES',
        'EVAL_STUDENT_QR_SOURCES', 'EVAL_STUDENT_PASSWORD_LOGIN', 'EVAL_STUDENT_LOGIN_ORIGINS'] as $passThrough) {
        if (($config[$passThrough] ?? '') !== '') {
            $environment[$passThrough] = $config[$passThrough];
        }
    }

    return $environment;
}

/** Same order as Get-EvalOrigins: loopback first, then public hosts, then external hosts on 443. */
function evalOrigins(array $config): array
{
    $port = $config['EVAL_HTTPS_PORT'];
    $suffix = $port === '443' ? '' : ':'.$port;
    $origins = ['https://127.0.0.1'.$suffix];
    foreach (array_filter(array_map('trim', explode(',', $config['EVAL_PUBLIC_HOSTS'] ?? ''))) as $host) {
        $origins[] = 'https://'.$host.$suffix;
    }
    foreach (array_filter(array_map('trim', explode(',', $config['EVAL_EXTERNAL_HOSTS'] ?? ''))) as $host) {
        $origins[] = 'https://'.$host;
    }

    return array_values(array_unique($origins));
}

/** Host header values accepted by the entry point (lower case, as sent by browsers). */
function evalAllowedHosts(string $origins): array
{
    $hosts = [];
    foreach (array_filter(array_map('trim', explode(',', $origins))) as $origin) {
        $parts = parse_url($origin);
        if (! isset($parts['host'])) {
            continue;
        }
        $host = strtolower($parts['host']);
        $hosts[] = isset($parts['port']) ? $host.':'.$parts['port'] : $host;
        if (! isset($parts['port'])) {
            $hosts[] = $host.':443';
        }
    }

    return array_values(array_unique($hosts));
}

function evalPlainResponse(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    foreach (['X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer', 'X-Frame-Options: SAMEORIGIN',
        'Permissions-Policy: camera=(self), microphone=(), geolocation=()'] as $header) {
        header($header);
    }
    echo json_encode($body);
}
