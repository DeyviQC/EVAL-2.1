<?php
declare(strict_types=1);
// Production entry point (IIS + FastCGI). No proxy key: IIS terminates TLS and serves static files.
// Configuration comes from eval.env (EVAL_CONFIG or C:\EVAL\config\eval.env) with the same mapping
// as Get-EvalDbEnvironment / Get-EvalOrigins in deploy\windows\EvalServer.psm1.

require dirname(__DIR__).'/runtime/production-config.php';

try {
    $config = evalReadConfig(getenv('EVAL_CONFIG') ?: 'C:\\EVAL\\config\\eval.env');
    $environment = evalProductionEnvironment($config);
    foreach ($environment as $name => $value) {
        putenv($name.'='.$value);
    }
    $allowedHosts = evalAllowedHosts($environment['EVAL_RUNTIME_ORIGIN']);
    $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
    // The teacher subdomain comes through cloudflared, which adds forwarding headers: drop them for
    // exactly that host. EvalHttpApplication then requires a valid Cloudflare Access token.
    $external = array_map(static fn ($h) => strtolower(preg_replace('/:\d+$/', '', trim($h)) ?? ''), explode(',', $environment['EVAL_EXTERNAL_HOSTS'] ?? ''));
    if (in_array(preg_replace('/:443$/', '', $host), array_filter($external), true)) {
        foreach (array_keys($_SERVER) as $name) {
            if (is_string($name) && ($name === 'HTTP_FORWARDED' || $name === 'HTTP_CDN_LOOP' || str_starts_with($name, 'HTTP_X_FORWARDED_'))) {
                unset($_SERVER[$name]);
            }
        }
    }
    $forwarded = array_filter(array_keys($_SERVER), static fn ($k) => is_string($k) && ($k === 'HTTP_FORWARDED' || str_starts_with($k, 'HTTP_X_FORWARDED_')));
    if (!in_array($host, $allowedHosts, true) || $forwarded !== []) {
        evalPlainResponse(400, ['error' => 'invalid_host']);
        return;
    }
    require dirname(__DIR__).'/bootstrap.php';
    \Illuminate\Http\Request::setTrustedProxies([], 0);
    \App\Http\EvalHttpApplication::run(\Illuminate\Http\Request::capture(), $environment['EVAL_RUNTIME_ORIGIN']);
} catch (\Throwable $e) {
    $correlation = bin2hex(random_bytes(16));
    if (class_exists(\App\Infrastructure\Observability\EvalLog::class, false)) {
        \App\Infrastructure\Observability\EvalLog::error($correlation, 'bootstrap_failed', $e);
    } else {
        error_log('EVAL bootstrap_failed '.$correlation.' '.get_class($e).': '.$e->getMessage());
    }
    evalPlainResponse(503, ['error' => 'local_runtime_unavailable', 'correlation_id' => $correlation, 'automatic_retry' => false]);
}
