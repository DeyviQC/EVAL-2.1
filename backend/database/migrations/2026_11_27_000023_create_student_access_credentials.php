<?php
declare(strict_types=1);
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** Student quick access: printable QR card (random secret, stored as hash) and a 4-digit fallback PIN. */
return new class extends Migration {
    public function up():void
    {
        DB::schema()->create('student_access_cards',function(Blueprint $table){
            $table->id();
            $table->foreignId('identity_id')->constrained('retained_identities')->restrictOnDelete()->restrictOnUpdate();
            // SHA-256 of the card secret. The secret itself is only shown once, when the card is printed.
            $table->char('token_hash',64)->collation('ascii_bin')->unique();
            // Which QR resolver issued/understands this card (e.g. "eval"); lets a school QR source coexist later.
            $table->string('source',32)->collation('ascii_bin')->default('eval');
            $table->foreignId('issued_by')->constrained('retained_identities')->restrictOnDelete()->restrictOnUpdate();
            $table->dateTime('issued_at',6);
            $table->dateTime('revoked_at',6)->nullable();
        });
        // At most one usable card per student.
        DB::connection()->statement(<<<'SQL'
            ALTER TABLE student_access_cards
            ADD active_identity BIGINT UNSIGNED GENERATED ALWAYS AS
                (CASE WHEN revoked_at IS NULL THEN identity_id ELSE NULL END) STORED,
            ADD UNIQUE INDEX uq_student_access_card_active(active_identity)
            SQL);
        DB::schema()->create('student_access_pins',function(Blueprint $table){
            $table->foreignId('identity_id')->primary()->constrained('retained_identities')->restrictOnDelete()->restrictOnUpdate();
            $table->string('pin_hash',255);
            $table->unsignedInteger('failed_attempts')->default(0);
            $table->unsignedBigInteger('locked_until')->nullable();
            $table->foreignId('issued_by')->constrained('retained_identities')->restrictOnDelete()->restrictOnUpdate();
            $table->dateTime('issued_at',6);
        });
    }
    public function down():void
    {
        if(DB::table('student_access_cards')->exists())throw new RuntimeException('Revoke cards instead of deleting access evidence.');
        DB::schema()->drop('student_access_pins');DB::schema()->drop('student_access_cards');
    }
};
