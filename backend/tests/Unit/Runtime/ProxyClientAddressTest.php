<?php
declare(strict_types=1);
namespace Tests\Unit\Runtime;

use App\Http\ProxyClientAddress;
use PHPUnit\Framework\TestCase;

final class ProxyClientAddressTest extends TestCase
{
    public function testUsesTheAddressTheProxySaw(): void
    {
        $this->assertSame('192.168.0.57', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => '192.168.0.57']));
        $this->assertSame('fe80::1', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => 'fe80::1']));
    }

    public function testNormalizesIpv4MappedIpv6FromNodeSockets(): void
    {
        $this->assertSame('192.168.0.57', ProxyClientAddress::fromProxy(['HTTP_X_EVAL_CLIENT_IP' => '::ffff:192.168.0.57']));
    }

    public function testRejectsMissingListsAndGarbage(): void
    {
        foreach ([[], ['HTTP_X_EVAL_CLIENT_IP' => ''], ['HTTP_X_EVAL_CLIENT_IP' => '10.0.0.1, 10.0.0.2'], ['HTTP_X_EVAL_CLIENT_IP' => 'unknown'], ['HTTP_X_EVAL_CLIENT_IP' => '999.1.1.1']] as $server) {
            $this->assertNull(ProxyClientAddress::fromProxy($server));
        }
    }
}
