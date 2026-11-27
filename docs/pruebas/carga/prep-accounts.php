<?php
// Load-test preparation on the DISPOSABLE eval_carga copy only: sets one load password for
// staff accounts (vice principals and teachers) and prints the data the API script needs.
// Env: EVAL_CARGA_MIGRATION_PASSWORD, EVAL_CARGA_LOAD_PASSWORD, EVAL_DB_CA.
declare(strict_types=1);
$db = 'eval_carga';
$pdo = new PDO("mysql:host=127.0.0.1;port=3307;dbname=$db;charset=utf8mb4", $db.'_migration', getenv('EVAL_CARGA_MIGRATION_PASSWORD'), [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::MYSQL_ATTR_SSL_CA => getenv('EVAL_DB_CA'), PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false]);
if ($pdo->query('SELECT DATABASE()')->fetchColumn() !== $db) { fwrite(STDERR, "refusing: not eval_carga\n"); exit(2); }
$hash = password_hash((string) getenv('EVAL_CARGA_LOAD_PASSWORD'), PASSWORD_BCRYPT, ['cost' => 10]);
$staff = $pdo->query("SELECT c.id, c.login, g.role FROM local_credentials c JOIN local_role_grants g ON g.identity_id = c.id WHERE g.role IN ('vice_principal','teacher')")->fetchAll(PDO::FETCH_ASSOC);
$update = $pdo->prepare('UPDATE local_credentials SET password = ? WHERE id = ?');
foreach ($staff as $s) { $update->execute([$hash, $s['id']]); }
$assignments = $pdo->query("SELECT t.id, t.state, t.section_id, t.teacher_id, c.login teacher_login,
    (SELECT COUNT(*) FROM student_enrollments e WHERE e.section_id = t.section_id AND e.state = 'active') students
    FROM teaching_assignments t JOIN local_credentials c ON c.id = t.teacher_id ORDER BY t.state = 'active' DESC, students DESC, t.id")->fetchAll(PDO::FETCH_ASSOC);
$students = [];
foreach ($pdo->query("SELECT e.section_id, c.login FROM student_enrollments e JOIN local_credentials c ON c.id = e.student_id WHERE e.state = 'active' ORDER BY e.section_id, c.id") as $r) {
    $students[$r['section_id']][] = $r['login'];
}
echo json_encode(['vice_principal' => current(array_column(array_filter($staff, fn ($s) => $s['role'] === 'vice_principal'), 'login')),
    'assignments' => $assignments, 'students' => $students], JSON_PRETTY_PRINT), PHP_EOL;
