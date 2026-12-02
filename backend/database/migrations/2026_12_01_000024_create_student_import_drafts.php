<?php
declare(strict_types=1);
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
return new class extends Migration {
 public function up():void{DB::schema()->create('student_import_drafts',function(Blueprint $table){$table->char('id',32)->primary();$table->foreignId('actor_id')->constrained('retained_identities')->restrictOnDelete();$table->foreignId('period_id')->nullable()->constrained('academic_periods')->restrictOnDelete();$table->string('name');$table->json('payload');$table->unsignedInteger('version');$table->unsignedInteger('row_count');$table->dateTime('updated_at');});}
 public function down():void{throw new RuntimeException('Import drafts must be retained.');}
};
