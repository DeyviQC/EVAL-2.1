<?php

declare(strict_types=1);

// Daily maintenance, never a request-time session garbage collector.
if (getenv('EVAL_UNIT') !== 'Production' || getenv('EVAL_DB_ROLE') !== 'migration') {
    fwrite(STDERR, "Production migration binding required.\n");
    exit(2);
}

$database = require __DIR__.'/database.php';
$connection = $database->getConnection();
$cutoff = time() - 7 * 86400;
$deleted = [];
foreach (['local_sessions' => 'last_activity', 'local_login_limits' => 'window_started'] as $table => $column) {
    $total = 0;
    do {
        $count = $connection->table($table)->where($column, '<', $cutoff)->limit(1000)->delete();
        $total += $count;
    } while ($count === 1000);
    $deleted[$table] = $total;
}
echo json_encode(['removed' => $deleted], JSON_THROW_ON_ERROR).PHP_EOL;
