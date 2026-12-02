<?php

declare(strict_types=1);
use Illuminate\Database\Capsule\Manager;

$stage = 'binding';
try {
    require __DIR__.'/config.php';
    if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
        throw new RuntimeException;
    }
    $stage = 'connection';
    require dirname(__DIR__).'/bootstrap.php';
    $db = Manager::connection();
    $identity = $db->selectOne('SELECT CURRENT_USER() AS identity')->identity;
    $dbName = getenv('EVAL_DB_NAME') ?: 'eval_dev';
    $expectedUser = $dbName.'_runtime';
    if (! in_array($identity, [$expectedUser.'@127.0.0.1', $expectedUser.'@localhost', 'eval_dev_runtime@127.0.0.1', 'eval_dev_runtime@localhost'], true)) {
        throw new RuntimeException;
    }
    $stage = 'tls';
    $tls = $db->select("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (empty($tls[0]->Value)) {
        throw new RuntimeException;
    }
    $tables = $db->select('SHOW TABLES');
    $migrations = $db->table('migrations')->count();
    $stage = 'schema';
    if (! (($migrations === 12 && count($tables) === 23) || ($migrations === 13 && count($tables) === 24) || ($migrations === 14 && count($tables) === 25) || ($migrations === 15 && count($tables) === 27) || ($migrations === 16 && count($tables) === 30) || ($migrations === 17 && count($tables) === 31) || ($migrations === 18 && count($tables) === 34) || ($migrations === 19 && count($tables) === 38) || ($migrations === 20 && count($tables) === 39) || ($migrations === 22 && count($tables) === 40) || ($migrations === 23 && count($tables) === 42) || ($migrations === 24 && count($tables) === 43 && $db->getSchemaBuilder()->hasTable('student_import_drafts')))) {
        throw new RuntimeException;
    }
    $stage = 'privileges';
    foreach ($db->select('SHOW GRANTS FOR CURRENT_USER()') as $grant) {
        $text = array_values((array) $grant)[0];
        if (preg_match('/^GRANT .*\b(ALL PRIVILEGES|CREATE|DROP|ALTER|DELETE|GRANT OPTION)\b/', $text)) {
            throw new RuntimeException;
        }
    }
    echo json_encode(['database' => $dbName, 'tls' => true, 'runtime_restricted' => true, 'tables' => count($tables), 'migrations' => $migrations, 'accounts' => $db->table('local_credentials')->count(), 'periods' => $db->table('academic_periods')->count(), 'assignments' => $db->table('teaching_assignments')->count(), 'enrollments' => $db->table('student_enrollments')->count(), 'materials' => $db->table('course_materials')->count(), 'ordinal' => (string) $db->table('academic_write_guard')->value('last_ordinal')], JSON_THROW_ON_ERROR).PHP_EOL;
} catch (Throwable $error) {
    $detail = $error instanceof Error ? $error->getMessage() : get_class($error);
    fwrite(STDERR, "Development runtime/schema verification failed at $stage (".$detail.").\n");
    exit(2);
}
