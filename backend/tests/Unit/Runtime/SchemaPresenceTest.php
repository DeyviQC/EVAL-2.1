<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Infrastructure\Persistence\SchemaPresence;
use Illuminate\Database\Connection;
use Illuminate\Database\Schema\Builder;
use PHPUnit\Framework\TestCase;

final class SchemaPresenceTest extends TestCase
{
    protected function tearDown(): void
    {
        putenv('EVAL_SCHEMA_COMPLETE');
    }

    public function test_complete_runtime_schema_never_queries_the_database(): void
    {
        putenv('EVAL_SCHEMA_COMPLETE=1');
        $db = $this->createMock(Connection::class);
        $db->expects($this->never())->method('getSchemaBuilder');
        $this->assertTrue(SchemaPresence::has($db, 'local_account_events'));
    }

    public function test_isolated_unit_schemas_keep_the_real_check(): void
    {
        putenv('EVAL_SCHEMA_COMPLETE');
        $builder = $this->createMock(Builder::class);
        $builder->expects($this->once())->method('hasTable')->with('material_states')->willReturn(false);
        $db = $this->createStub(Connection::class);
        $db->method('getSchemaBuilder')->willReturn($builder);
        $this->assertFalse(SchemaPresence::has($db, 'material_states'));
    }
}
