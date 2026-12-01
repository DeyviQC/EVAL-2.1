<?php

declare(strict_types=1);

$pdo = new PDO('mysql:host=127.0.0.1;port=3307;dbname=eval_institucional', 'root', '', [
    PDO::MYSQL_ATTR_SSL_CA => 'C:/Users/kevin/Projects/mercedeseval/.local/runtime/tls/ca.pem',
    PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false,
]);

$report = [
    'roles' => $pdo->query('SELECT role, count(*) as c FROM local_role_grants GROUP BY role')->fetchAll(PDO::FETCH_KEY_PAIR),
    'accounts' => (int) $pdo->query('SELECT count(*) FROM local_credentials')->fetchColumn(),
    'grades' => (int) $pdo->query('SELECT count(*) FROM grades')->fetchColumn(),
    'sections' => (int) $pdo->query('SELECT count(*) FROM sections')->fetchColumn(),
    'areas' => $pdo->query('SELECT name FROM instructional_entries WHERE kind="area"')->fetchAll(PDO::FETCH_COLUMN),
    'periods' => $pdo->query('SELECT id, name, start_on, end_on, state FROM academic_periods')->fetchAll(PDO::FETCH_ASSOC),
    'calendar_drafts' => $pdo->query('SELECT id, period_id, state, version FROM school_calendar_drafts')->fetchAll(PDO::FETCH_ASSOC),
    'calendar_revisions' => (int) $pdo->query('SELECT count(*) FROM school_calendar_revisions')->fetchColumn(),
    'enrollments' => (int) $pdo->query('SELECT count(*) FROM student_enrollments')->fetchColumn(),
    'assignments' => (int) $pdo->query('SELECT count(*) FROM teaching_assignments')->fetchColumn(),
    'materials' => (int) $pdo->query('SELECT count(*) FROM course_materials')->fetchColumn(),
    'deliveries' => (int) $pdo->query('SELECT count(*) FROM activity_deliveries')->fetchColumn(),
    'assessments' => (int) $pdo->query('SELECT count(*) FROM delivery_assessments')->fetchColumn(),
];

echo json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE).PHP_EOL;
