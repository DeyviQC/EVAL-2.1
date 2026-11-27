<?php
declare(strict_types=1);
// Usage: php new-internal-ca.php <tls-dir> <subjectAltName list> [leaf-days=825] [pfx-password]
// A8: an internal CA that the tablets install ONCE (valid 10 years) plus a server certificate signed
// by it. The server certificate can be renewed (new IP or name, expiry) without touching the tablets.
// Writes ca.pem, ca-key.pem (only if missing), cert.pem, key.pem and, with a password, server.pfx for IIS.
[, $dir, $san, $days, $pfxPassword] = $argv + [null, null, null, '825', null];
if (!$dir || !is_dir($dir) || !is_string($san) || !preg_match('/^(IP|DNS):[A-Za-z0-9.\-]+(,(IP|DNS):[A-Za-z0-9.\-]+)*$/D', $san) || (int) $days < 1 || (int) $days > 825) {
    fwrite(STDERR, "invalid arguments\n");
    exit(2);
}
$path = static fn (string $name): string => rtrim($dir, '\\/').DIRECTORY_SEPARATOR.$name;

function evalOpensslConfig(string $extensions): string
{
    $cnf = tempnam(sys_get_temp_dir(), 'evalcnf');
    file_put_contents($cnf, "[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=EVAL\n[ext]\n".$extensions);
    return $cnf;
}

$caCertPath = $path('ca.pem');
$caKeyPath = $path('ca-key.pem');
if (!is_file($caCertPath) || !is_file($caKeyPath)) {
    $cnf = evalOpensslConfig("basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n");
    $options = ['config' => $cnf, 'private_key_bits' => 3072, 'digest_alg' => 'sha256', 'x509_extensions' => 'ext'];
    $caKey = openssl_pkey_new($options);
    $csr = $caKey ? openssl_csr_new(['commonName' => 'EVAL CA I.E. Nuestra Senora de las Mercedes', 'organizationName' => 'I.E. Nuestra Senora de las Mercedes', 'countryName' => 'PE'], $caKey, $options) : false;
    $caCert = $csr ? openssl_csr_sign($csr, null, $caKey, 3650, $options, random_int(1, PHP_INT_MAX)) : false;
    $ok = $caCert && openssl_x509_export($caCert, $caPem) && openssl_pkey_export($caKey, $caPrivate, null, $options);
    unlink($cnf);
    if (!$ok) { fwrite(STDERR, "CA generation failed\n"); exit(2); }
    file_put_contents($caKeyPath, $caPrivate);
    file_put_contents($caCertPath, $caPem);
    echo "ca created\n";
} else {
    echo "ca kept\n";
}

$caCert = openssl_x509_read((string) file_get_contents($caCertPath));
$caKey = openssl_pkey_get_private((string) file_get_contents($caKeyPath));
if (!$caCert || !$caKey || !openssl_x509_check_private_key($caCert, $caKey)) { fwrite(STDERR, "existing CA is unreadable\n"); exit(2); }

$cnf = evalOpensslConfig("subjectAltName=$san\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\nsubjectKeyIdentifier=hash\n");
$options = ['config' => $cnf, 'private_key_bits' => 2048, 'digest_alg' => 'sha256', 'x509_extensions' => 'ext'];
$key = openssl_pkey_new($options);
$csr = $key ? openssl_csr_new(['commonName' => 'EVAL'], $key, $options) : false;
$cert = $csr ? openssl_csr_sign($csr, $caCert, $caKey, (int) $days, $options, random_int(1, PHP_INT_MAX)) : false;
$ok = $cert && openssl_x509_export($cert, $pem) && openssl_pkey_export($key, $private, null, $options);
if ($ok && is_string($pfxPassword) && $pfxPassword !== '') {
    $ok = openssl_pkcs12_export_to_file($cert, $path('server.pfx'), $key, $pfxPassword, ['extracerts' => [$caCert]]);
}
unlink($cnf);
if (!$ok) { fwrite(STDERR, "server certificate generation failed\n"); exit(2); }
file_put_contents($path('cert.pem'), $pem);
file_put_contents($path('key.pem'), $private);
echo "server certificate issued ($san, $days days)\n";
