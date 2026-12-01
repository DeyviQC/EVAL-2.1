<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Http\ProxyClientAddress;
use PHPUnit\Framework\TestCase;

final class ProxyClientAddressTest extends TestCase
{
    public function test_uses_the_address_the_proxy_saw(): void
    {
        $this->assertSame('192.168.0.57', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => '192.168.0.57']));
        $this->assertSame('fe80::1', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => 'fe80::1']));
    }

    public function test_normalizes_ipv4_mapped_ipv6_from_node_sockets(): void
    {
        $this->assertSame('192.168.0.57', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => '::ffff:192.168.0.57']));
    }

    public function test_rejects_missing_lists_and_garbage(): void
    {
        foreach ([[], ['HTTP_X_EVAL_CLIENT_IP' => ''], ['HTTP_X_EVAL_CLIENT_IP' => '10.0.0.1, 10.0.0.2'], ['HTTP_X_EVAL_CLIENT_IP' => 'unknown'], ['HTTP_X_EVAL_CLIENT_IP' => '999.1.1.1']] as $server) {
            $this->assertNull(ProxyClientAddress::fromProxy($server));
        }
    }
}
