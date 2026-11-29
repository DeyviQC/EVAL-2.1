<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Infrastructure\Authentication\AccessCertificateCache;
use App\Infrastructure\Authentication\AccessTokenVerifier;
use PHPUnit\Framework\TestCase;

/** Cloudflare Access tokens are checked locally with throwaway RSA keys; no network is used. */
final class CloudflareAccessTest extends TestCase
{
    private const TEAM = 'mercedes.cloudflareaccess.com';

    private const AUD = 'aud-teacher-app';

    private string $dir;

    /** @var array<string, array{private: \OpenSSLAsymmetricKey, cert: string}> */
    private array $keys = [];

    private int $now = 1_800_000_000;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-access-'.bin2hex(random_bytes(6));
        mkdir($this->dir);
        file_put_contents($this->dir.'/openssl.cnf', "[req]\ndistinguished_name=dn\n[dn]\n");
        foreach (['kid-1', 'kid-2'] as $kid) {
            $options = ['config' => $this->dir.'/openssl.cnf', 'private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA, 'digest_alg' => 'sha256'];
            $key = openssl_pkey_new($options);
            $cert = openssl_csr_sign(openssl_csr_new(['commonName' => $kid], $key, $options), null, $key, 1, $options);
            openssl_x509_export($cert, $pem);
            $this->keys[$kid] = ['private' => $key, 'cert' => $pem];
        }
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir.'/*') ?: [] as $file) {
            unlink($file);
        }
        rmdir($this->dir);
    }

    private static function b64(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private function token(array $claims = [], string $kid = 'kid-1', array $header = [], ?string $signWith = null): string
    {
        $head = self::b64(json_encode($header + ['alg' => 'RS256', 'kid' => $kid, 'typ' => 'JWT']));
        $body = self::b64(json_encode($claims + ['aud' => [self::AUD], 'iss' => 'https://'.self::TEAM, 'exp' => $this->now + 300, 'iat' => $this->now, 'nbf' => $this->now, 'email' => 'docente@example.test']));
        openssl_sign($head.'.'.$body, $signature, $this->keys[$signWith ?? $kid]['private'], OPENSSL_ALGO_SHA256);

        return $head.'.'.$body.'.'.self::b64($signature);
    }

    /** @param list<string> $published */
    private function verifier(array $published = ['kid-1'], ?int &$refreshes = null): AccessTokenVerifier
    {
        $refreshes = 0;
        $certs = function (bool $refresh) use ($published, &$refreshes): array {
            if ($refresh) {
                $refreshes++;
                $published = array_keys($this->keys);
            }

            return array_intersect_key(array_map(fn ($k) => $k['cert'], $this->keys), array_flip($published));
        };

        return new AccessTokenVerifier(self::TEAM, self::AUD, $certs, fn () => $this->now);
    }

    public function test_accepts_a_token_for_this_application(): void
    {
        $this->assertTrue($this->verifier()->verify($this->token()));
        $this->assertTrue($this->verifier()->verify($this->token(['aud' => self::AUD])));
    }

    public function test_rejects_wrong_audience_issuer_or_time(): void
    {
        $v = $this->verifier();
        $this->assertFalse($v->verify($this->token(['aud' => ['another-app']])));
        $this->assertFalse($v->verify($this->token(['iss' => 'https://evil.cloudflareaccess.com'])));
        $this->assertFalse($v->verify($this->token(['exp' => $this->now - 61])));
        $this->assertFalse($v->verify($this->token(['nbf' => $this->now + 61])));
        $this->assertFalse($v->verify($this->token(['iat' => $this->now + 61])));
        $this->assertTrue($v->verify($this->token(['exp' => $this->now - 30])), 'clock leeway of 60 s');
    }

    public function test_rejects_forged_or_malformed_tokens(): void
    {
        $v = $this->verifier(['kid-1', 'kid-2']);
        $this->assertFalse($v->verify($this->token(signWith: 'kid-2')), 'signed by another key');
        $this->assertFalse($v->verify($this->token(header: ['alg' => 'HS256'])));
        $this->assertFalse($v->verify($this->token(header: ['alg' => 'none'])));
        [$h, $b] = explode('.', $this->token());
        $this->assertFalse($v->verify($h.'.'.$b.'.'));
        $this->assertFalse($v->verify($h.'.'.self::b64(json_encode(['aud' => [self::AUD], 'iss' => 'https://'.self::TEAM, 'exp' => $this->now + 9999])).'.'.explode('.', $this->token())[2]), 'payload swapped');
        foreach (['', 'abc', 'a.b', 'a.b.c.d', '!!.??.**'] as $junk) {
            $this->assertFalse($v->verify($junk));
        }
    }

    public function test_an_unknown_key_id_refreshes_the_certificates_once(): void
    {
        $v = $this->verifier(['kid-1'], $refreshes);
        $this->assertTrue($v->verify($this->token(kid: 'kid-2')), 'rotated key published after a refresh');
        $this->assertSame(1, $refreshes);
        $this->assertFalse($v->verify($this->token(kid: 'kid-3', signWith: 'kid-1')));
    }

    public function test_missing_configuration_rejects_everything(): void
    {
        $certs = fn (bool $refresh): array => array_map(fn ($k) => $k['cert'], $this->keys);
        $this->assertFalse((new AccessTokenVerifier('', self::AUD, $certs, fn () => $this->now))->verify($this->token()));
        $this->assertFalse((new AccessTokenVerifier(self::TEAM, '', $certs, fn () => $this->now))->verify($this->token()));
    }

    public function test_certificate_cache_fetches_once_an_hour_and_survives_fetch_failures(): void
    {
        $fetches = 0;
        $body = json_encode(['public_certs' => [['kid' => 'kid-1', 'cert' => $this->keys['kid-1']['cert']]]]);
        $fetch = function (string $url) use (&$fetches, &$body): ?string {
            $fetches++;
            $this->assertSame('https://'.self::TEAM.'/cdn-cgi/access/certs', $url);

            return $body;
        };
        $cache = new AccessCertificateCache(self::TEAM, $this->dir.'/access-certs.json', $fetch, fn () => $this->now);
        $this->assertSame(['kid-1'], array_keys($cache(false)));
        $this->assertSame(['kid-1'], array_keys($cache(false)));
        $this->assertSame(1, $fetches, 'served from cache');
        $this->now += 3601;
        $body = null; // Cloudflare unreachable: keep the last good certificates.
        $this->assertSame(['kid-1'], array_keys($cache(false)));
        $this->assertSame(2, $fetches);
        $this->assertSame(['kid-1'], array_keys($cache(true)), 'refreshes are rate-limited to one a minute');
        $this->assertSame(2, $fetches);
        $this->now += 61;
        $body = json_encode(['public_certs' => [['kid' => 'kid-2', 'cert' => $this->keys['kid-2']['cert']]]]);
        $this->assertSame(['kid-2'], array_keys($cache(true)));
        $this->assertSame(3, $fetches);
    }
}
