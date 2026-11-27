<?php
declare(strict_types=1);
namespace Tests\Unit\Runtime;

use App\Infrastructure\Persistence\SchemaPresence;
use Illuminate\Database\Connection;
use PHPUnit\Framework\TestCase;

final class SchemaPresenceTest extends TestCase
{
    protected function tearDown(): void { putenv('EVAL_SCHEMA_COMPLETE'); }

    public function testCompleteRuntimeSchemaNeverQueriesTheDatabase(): void
    {
        putenv('EVAL_SCHEMA_COMPLETE=1');
        $db = $this->createMock(Connection::class);
        $db->expects($this->never())->method('getSchemaBuilder');
        $this->assertTrue(SchemaPresence::has($db, 'local_account_events'));
    }

    public function testIsolatedUnitSchemasKeepTheRealCheck(): void
    {
        putenv('EVAL_SCHEMA_COMPLETE');
        $builder = $this->createMock(\Illuminate\Database\Schema\Builder::class);
        $builder->expects($this->once())->method('hasTable')->with('material_states')->willReturn(false);
        $db = $this->createStub(Connection::class);
        $db->method('getSchemaBuilder')->willReturn($builder);
        $this->assertFalse(SchemaPresence::has($db, 'material_states'));
    }
}
