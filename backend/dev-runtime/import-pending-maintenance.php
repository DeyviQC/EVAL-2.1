<?php
declare(strict_types=1);
try{
 require __DIR__.'/config.php';if(!evalDevBinding(getenv())||getenv('EVAL_DB_ROLE')!=='migration')throw new RuntimeException();
 $capsule=require dirname(__DIR__).'/scripts/database.php';$db=$capsule->getConnection();
 $repository=new Illuminate\Database\Migrations\DatabaseMigrationRepository($capsule->getDatabaseManager(),'migrations');
 $migrator=new Illuminate\Database\Migrations\Migrator($repository,$capsule->getDatabaseManager(),new Illuminate\Filesystem\Filesystem,$capsule->getEventDispatcher());
 $migrator->run([dirname(__DIR__).'/database/migrations/2026_12_01_000024_create_student_import_drafts.php']);
 $db->unprepared("GRANT SELECT, INSERT, UPDATE ON eval_dev.student_import_drafts TO 'eval_dev_runtime'@'127.0.0.1'");
 echo "Import pending storage ready; no accounts or academic data changed.\n";
}catch(Throwable $e){fwrite(STDERR,'Import pending maintenance failed: '.get_class($e).PHP_EOL);exit(1);}
