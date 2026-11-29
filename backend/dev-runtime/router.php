<?php

declare(strict_types=1);
use App\Http\EvalHttpApplication;
use App\Http\ProxyClientAddress;
use App\Infrastructure\Observability\EvalLog;
use Illuminate\Http\Request;

// Development-only upstream. Never serve files or infer TLS from client forwarding headers.
$secret = getenv('EVAL_PROXY_KEY');
if (! in_array(getenv('EVAL_UNIT'), ['U11', 'Dev'], true) || getenv('EVAL_DB_ROLE') !== 'runtime' || $_SERVER['REMOTE_ADDR'] !== '127.0.0.1'
    || ! is_string($secret) || strlen($secret) !== 64 || ! hash_equals($secret, $_SERVER['HTTP_X_EVAL_PROXY_KEY'] ?? '')) {
    http_response_code(403);
    header('Content-Type: application/json');
    echo '{"error":"invalid_proxy_request"}';

    return;
}
try {
    require dirname(__DIR__).'/bootstrap.php';
    // The proxy key is valid, so the proxy-owned client address can replace the loopback peer.
    $_SERVER['REMOTE_ADDR'] = ProxyClientAddress::fromProxy($_SERVER) ?? '127.0.0.1';
    unset($_SERVER['HTTP_X_EVAL_CLIENT_IP']);
    // A4: the persistent dev runtime is fully migrated; skip per-request information_schema checks.
    if (getenv('EVAL_UNIT') === 'Dev') {
        putenv('EVAL_SCHEMA_COMPLETE=1');
    }
    $origin = getenv('EVAL_RUNTIME_ORIGIN') ?: '';
    $origins = array_values(array_filter(array_map('trim', explode(',', $origin))));
    if (empty($origins)) {
        throw new RuntimeException('Invalid isolated origin');
    }
    $parts = parse_url($origins[0]);
    if (($parts['scheme'] ?? null) !== 'https' || empty($parts['host']) || empty($parts['port'])) {
        throw new RuntimeException('Invalid isolated origin');
    }
    $reqHost = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? ($_SERVER['HTTP_HOST'] ?? ($parts['host'].':'.$parts['port']));
    // LAN hosts always carry the proxy port; the external teacher host arrives on 443 without one.
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['HTTP_HOST'] = $reqHost;
    $_SERVER['SERVER_PORT'] = preg_match('/:(\d+)$/', $reqHost, $m) ? $m[1] : '443';
    Request::setTrustedProxies([], 0);
    // Same composition as the production entry point (public/index.php).
    EvalHttpApplication::run(Request::capture(), $origin);
} catch (Throwable $e) {
    $correlation = bin2hex(random_bytes(16));
    if (class_exists(EvalLog::class)) {
        EvalLog::error($correlation, 'bootstrap_failed', $e);
    } else {
        error_log('EVAL bootstrap_failed '.$correlation.' '.get_class($e).': '.$e->getMessage());
    }
    http_response_code(503);
    header('Content-Type: application/json');
    foreach (['X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer', 'X-Frame-Options: SAMEORIGIN', 'Permissions-Policy: camera=(self), microphone=(), geolocation=()'] as $h) {
        header($h);
    }
    echo json_encode(['error' => 'local_runtime_unavailable', 'correlation_id' => $correlation, 'automatic_retry' => false]);
}
