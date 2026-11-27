<?php
declare(strict_types=1);
// Usage: php new-certificate.php <cert.pem> <key.pem> <subjectAltName list> <days>
// Creates a stable self-signed certificate for the EVAL server (CA:TRUE so tablets can trust it).
[, $certPath, $keyPath, $san, $days] = $argv + [null, null, null, null, null];
if (!$certPath || !$keyPath || !is_string($san) || !preg_match('/^(IP|DNS):[A-Za-z0-9.\-]+(,(IP|DNS):[A-Za-z0-9.\-]+)*$/', $san) || (int)$days < 1) {
    fwrite(STDERR, "invalid arguments\n");
    exit(2);
}
$cnf = tempnam(sys_get_temp_dir(), 'evalcnf');
file_put_contents($cnf, "[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=EVAL I.E. Nuestra Senora de las Mercedes\nO=I.E. Nuestra Senora de las Mercedes\nC=PE\n[ext]\nsubjectAltName=$san\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\nextendedKeyUsage=serverAuth\n");
$options = ['config' => $cnf, 'private_key_bits' => 2048, 'digest_alg' => 'sha256'];
$key = openssl_pkey_new($options);
$csr = $key ? openssl_csr_new(['commonName' => 'EVAL'], $key, $options) : false;
$cert = $csr ? openssl_csr_sign($csr, null, $key, (int)$days, $options, random_int(1, PHP_INT_MAX)) : false;
$ok = $cert && openssl_x509_export($cert, $pem) && openssl_pkey_export($key, $private, null, $options);
unlink($cnf);
if (!$ok) { fwrite(STDERR, "certificate generation failed\n"); exit(2); }
file_put_contents($certPath, $pem);
file_put_contents($keyPath, $private);
echo "ok\n";
