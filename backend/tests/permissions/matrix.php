<?php

declare(strict_types=1);
/**
 * EVAL permission matrix: the reviewed decision of which roles may use each route.
 *
 * Read by dev-runtime/verify-permission-matrix-server.php, which calls every row as each role
 * and as an anonymous visitor. "Allowed" means any status except 401, 403 and 404; "denied"
 * means 401, 403 or 404. Anonymous visitors are denied on every row unless 'anonymous' is true.
 *
 * Row keys:
 *   method   HTTP method.
 *   path     Sample path; {placeholders} are fixture IDs resolved at run time (see the verifier).
 *   query    Optional query parameters (values may hold placeholders).
 *   body     Optional JSON body for writes (values may hold placeholders). Write bodies are valid
 *            enough that a denied role meets its role check, not a validation error.
 *   multipart Optional ['fields'=>[...], 'file'=>'pdf'] for upload routes.
 *   allowed  Roles that must NOT be denied.
 *   optional true when a fixture value may legitimately be missing for some roles (reported, not failed).
 *   note     Short rationale.
 *
 * Every route pattern in routes/academic.php and app/Http/Controllers must be matched by the
 * sample path of a row or of an 'excluded' entry, or the verifier fails.
 */
$D = 'director_admin';
$V = 'vice_principal';
$T = 'teacher';
$S = 'student';
$all = [$D, $V, $T, $S];
$mgmt = [$D, $V];

$rows = [
    // auth
    ['area' => 'auth', 'method' => 'GET', 'path' => '/auth/session', 'allowed' => $all, 'anonymous' => true, 'note' => 'Public session probe that issues the CSRF token'],

    // account
    ['area' => 'account', 'method' => 'GET', 'path' => '/account', 'allowed' => $all, 'note' => 'Own account'],
    ['area' => 'account', 'method' => 'GET', 'path' => '/account/bootstrap', 'allowed' => $all, 'note' => 'Single-role accounts'],
    ['area' => 'account', 'method' => 'GET', 'path' => '/account/role', 'allowed' => $all, 'note' => 'Single-role accounts'],
    ['area' => 'account', 'method' => 'GET', 'path' => '/account/overview', 'allowed' => $all, 'note' => 'Dashboard overview per role'],
    ['area' => 'account', 'method' => 'GET', 'path' => '/account/student-dashboard', 'allowed' => [$S], 'note' => 'Student home'],
    ['area' => 'account', 'method' => 'GET', 'path' => '/account/student-tasks', 'allowed' => [$S], 'note' => 'Student task list'],
    ['area' => 'account', 'method' => 'POST', 'path' => '/account/password', 'body' => ['current_password' => 'not-the-current-password', 'password' => 'PermissionMatrixProbe2026!'], 'allowed' => [$V, $T, $S], 'note' => 'Wrong current password: no change; director is read-only'],

    // users
    ['area' => 'users', 'method' => 'GET', 'path' => '/users', 'allowed' => $mgmt, 'note' => 'Account directory'],
    ['area' => 'users', 'method' => 'POST', 'path' => '/users', 'body' => ['name' => 'Permission matrix probe', 'username' => 'perm.matrix.{suffix}', 'role' => 'student'], 'allowed' => [$V], 'note' => 'Account creation'],
    ['area' => 'users', 'method' => 'POST', 'path' => '/users/{student}/reset-password', 'body' => [], 'allowed' => [$V], 'note' => 'Password reset'],
    ['area' => 'users', 'method' => 'POST', 'path' => '/users/{student}/deactivate', 'body' => [], 'allowed' => [$V], 'note' => 'Deactivation (rolled back)'],
    ['area' => 'users', 'method' => 'POST', 'path' => '/users/{student}/reactivate', 'body' => [], 'allowed' => [$V], 'note' => 'Reactivation'],

    // student access
    ['area' => 'student_access', 'method' => 'GET', 'path' => '/student-access/sections', 'allowed' => [$V, $T], 'note' => 'Teacher sees sections with an active assignment'],
    ['area' => 'student_access', 'method' => 'GET', 'path' => '/student-access/sections/{section}', 'allowed' => [$V, $T], 'note' => 'Section card status'],
    ['area' => 'student_access', 'method' => 'POST', 'path' => '/student-access/sections/{section}/issue', 'body' => ['student_ids' => ['{teacher}']], 'allowed' => [$V, $T], 'note' => 'Non-member id: scope_mismatch after the role check, nothing issued'],
    ['area' => 'student_access', 'method' => 'POST', 'path' => '/student-access/students/{student}/revoke', 'body' => [], 'allowed' => [$V, $T], 'note' => 'Card revocation (writes blocked by probe triggers)'],

    // catalog
    ['area' => 'catalog', 'method' => 'GET', 'path' => '/academic/catalog/entry', 'allowed' => $mgmt, 'note' => 'Catalog directory'],
    ['area' => 'catalog', 'method' => 'GET', 'path' => '/academic/catalog/grade', 'allowed' => $mgmt, 'note' => 'Catalog directory'],
    ['area' => 'catalog', 'method' => 'GET', 'path' => '/academic/catalog/section', 'allowed' => $mgmt, 'note' => 'Catalog directory'],
    ['area' => 'catalog', 'method' => 'POST', 'path' => '/academic/catalog/grade', 'body' => ['name' => 'Permission matrix {suffix}'], 'allowed' => [$V], 'note' => 'Catalog creation'],
    ['area' => 'catalog', 'method' => 'PATCH', 'path' => '/academic/catalog/grade/{grade}', 'body' => ['is_active' => true], 'allowed' => [$V], 'note' => 'Catalog correction'],

    // periods and bimesters
    ['area' => 'periods', 'method' => 'GET', 'path' => '/academic/periods', 'allowed' => $mgmt, 'note' => 'Period directory'],
    ['area' => 'periods', 'method' => 'GET', 'path' => '/academic/periods/{period}', 'allowed' => $mgmt, 'note' => 'AcademicAuthorization period.read'],
    ['area' => 'periods', 'method' => 'POST', 'path' => '/academic/periods', 'body' => ['name' => 'Permission matrix {suffix}', 'start_on' => '2031-01-01', 'end_on' => '2031-12-31'], 'allowed' => [$V], 'note' => 'Period creation'],
    ['area' => 'periods', 'method' => 'POST', 'path' => '/academic/periods/{period}/activate', 'body' => [], 'allowed' => [$V], 'note' => 'Active period: invalid_transition after the role check'],
    ['area' => 'periods', 'method' => 'POST', 'path' => '/academic/periods/{period}/close', 'body' => [], 'allowed' => [$V], 'note' => 'Period close (rolled back)'],
    ['area' => 'periods', 'method' => 'GET', 'path' => '/academic/bimesters', 'query' => ['period_id' => '{period}'], 'allowed' => [$D, $V, $T], 'note' => 'Bimester closures'],
    ['area' => 'periods', 'method' => 'POST', 'path' => '/academic/bimesters/close', 'body' => ['period_id' => '{period}', 'bimester_number' => 1], 'allowed' => [$V], 'note' => 'Grade lock (rolled back)'],
    ['area' => 'periods', 'method' => 'POST', 'path' => '/academic/bimesters/reopen', 'body' => ['period_id' => '{period}', 'bimester_number' => 1, 'justification' => 'Permission matrix probe'], 'allowed' => [$V], 'note' => 'Grade unlock'],

    // calendar
    ['area' => 'calendar', 'method' => 'GET', 'path' => '/academic/periods/{period}/calendar', 'allowed' => $mgmt, 'note' => 'Published calendar'],
    ['area' => 'calendar', 'method' => 'GET', 'path' => '/academic/periods/{period}/calendar-drafts', 'allowed' => $mgmt, 'note' => 'Draft list'],
    ['area' => 'calendar', 'method' => 'GET', 'path' => '/academic/calendar-drafts/{draft}', 'allowed' => $mgmt, 'note' => 'Draft detail'],
    ['area' => 'calendar', 'method' => 'GET', 'path' => '/academic/calendar-revisions/{revision}', 'allowed' => $mgmt, 'note' => 'Revision detail'],
    ['area' => 'calendar', 'method' => 'POST', 'path' => '/academic/periods/{period}/calendar-drafts', 'body' => ['blocks' => []], 'allowed' => [$V], 'note' => 'Empty plan: invalid_interval after the role check'],
    ['area' => 'calendar', 'method' => 'POST', 'path' => '/academic/calendar-drafts/{draft}/edit', 'body' => ['expected_version' => 2147483646, 'blocks' => []], 'allowed' => [$V], 'note' => 'Stale version'],
    ['area' => 'calendar', 'method' => 'POST', 'path' => '/academic/calendar-drafts/{draft}/publish', 'body' => ['expected_version' => 2147483646, 'source' => 'Permission matrix probe', 'confirmed' => true], 'allowed' => [$V], 'note' => 'Stale version'],

    // enrollments
    ['area' => 'enrollments', 'method' => 'GET', 'path' => '/academic/enrollments', 'allowed' => $mgmt, 'note' => 'Enrollment directory'],
    ['area' => 'enrollments', 'method' => 'GET', 'path' => '/academic/enrollment-students', 'allowed' => $mgmt, 'note' => 'Student directory'],
    ['area' => 'enrollments', 'method' => 'GET', 'path' => '/academic/enrollments/{enrollment}', 'allowed' => [$D, $V, $S], 'note' => 'Owning student only'],
    ['area' => 'enrollments', 'method' => 'GET', 'path' => '/academic/history', 'query' => ['kind' => 'enrollments'], 'allowed' => [$D, $V, $S], 'note' => 'Enrollment history'],
    ['area' => 'enrollments', 'method' => 'POST', 'path' => '/academic/enrollments', 'body' => ['student_id' => '{student}', 'academic_period_id' => '{period}', 'grade_id' => '{grade}', 'section_id' => '{section}', 'effective_from' => '{today}'], 'allowed' => [$V], 'note' => 'Enrollment creation'],
    ['area' => 'enrollments', 'method' => 'POST', 'path' => '/academic/enrollments/{enrollment}/close', 'body' => ['effective_until' => '{today}'], 'allowed' => [$V], 'note' => 'Enrollment close (rolled back)'],
    ['area' => 'enrollments', 'method' => 'POST', 'path' => '/academic/enrollments/{enrollment}/transfer', 'body' => ['grade_id' => '{grade}', 'section_id' => '{section}'], 'allowed' => [$V], 'note' => 'Transfer to the same section'],
    ['area' => 'enrollments', 'method' => 'POST', 'path' => '/academic/enrollments/{enrollment}/activate', 'body' => [], 'allowed' => [], 'note' => 'No enrollment activation route: 404 for everyone'],

    // assignments
    ['area' => 'assignments', 'method' => 'GET', 'path' => '/academic/assignment-workspace', 'query' => ['kind' => 'assignments'], 'allowed' => $mgmt, 'note' => 'Assignment directory'],
    ['area' => 'assignments', 'method' => 'GET', 'path' => '/academic/assignments/{assignment}', 'allowed' => [$D, $V, $T], 'note' => 'Owning teacher only'],
    ['area' => 'assignments', 'method' => 'GET', 'path' => '/academic/history', 'query' => ['kind' => 'assignments'], 'allowed' => [$D, $V, $T], 'note' => 'Assignment history'],
    ['area' => 'assignments', 'method' => 'GET', 'path' => '/academic/director-activities', 'query' => ['assignment_id' => '{assignment}'], 'allowed' => [$D], 'note' => 'Director monitoring'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignments', 'body' => ['teacher_id' => '{teacher}', 'academic_period_id' => '{period}', 'instructional_entry_id' => '{entry}', 'grade_id' => '{grade}', 'section_id' => '{section}', 'effective_from' => '{today}', 'effective_until' => '{period_end}'], 'allowed' => [$V], 'note' => 'Assignment creation'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignments/{assignment}/activate', 'body' => [], 'allowed' => [$V], 'note' => 'Active assignment: refused after the role check'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignments/{assignment}/close', 'body' => ['effective_until' => '{today}'], 'allowed' => [$V], 'note' => 'Assignment close (rolled back)'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignments/{assignment}/replace', 'body' => ['teacher_id' => '{teacher}'], 'allowed' => [$V], 'note' => 'Teacher replacement'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignments/{assignment}/transfer', 'body' => [], 'allowed' => [], 'note' => 'No assignment transfer route: 404 for everyone'],
    ['area' => 'assignments', 'method' => 'POST', 'path' => '/academic/assignment-support', 'body' => ['duty' => 'history', 'target' => ['assignment_id' => '{assignment}']], 'allowed' => [$V], 'note' => 'Read-only support lookup, but a POST: the director gate denies it before the query'],

    // courses (teacher and student views)
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/navigation', 'allowed' => $all, 'note' => 'Navigation per role'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-course-classrooms', 'allowed' => [$T, $S], 'note' => 'Own classrooms'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-courses', 'allowed' => [$T, $S], 'note' => 'Own courses'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}', 'allowed' => [$T, $S], 'note' => 'Course detail'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}/weeks', 'allowed' => [$T, $S], 'note' => 'Course weeks'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}/weeks/material', 'query' => ['bucket' => 'unassigned'], 'allowed' => [$T, $S], 'note' => 'Week materials'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}/weeks/activity', 'query' => ['bucket' => 'unassigned'], 'allowed' => [$T, $S], 'note' => 'Week activities'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/activities/{activity}', 'allowed' => [$D, $T, $S], 'note' => 'AcademicAuthorization activity.read: vice principal excluded'],
    ['area' => 'courses', 'method' => 'GET', 'path' => '/academic/submissions/{delivery}', 'allowed' => [$D, $T, $S], 'note' => 'Own historical submission: vice principal excluded'],
    ['area' => 'courses', 'method' => 'POST', 'path' => '/academic/activities', 'body' => ['assignment_id' => '{assignment}'], 'allowed' => [], 'note' => 'Reserved admission contract: never writes, 403/404 for everyone'],
    ['area' => 'courses', 'method' => 'POST', 'path' => '/academic/submissions', 'body' => ['activity_id' => '{activity}'], 'allowed' => [], 'note' => 'Reserved admission contract'],
    ['area' => 'courses', 'method' => 'POST', 'path' => '/academic/submissions/late', 'body' => ['activity_id' => '{activity}'], 'allowed' => [], 'note' => 'Reserved admission contract'],

    // materials
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}/materials', 'allowed' => [$T, $S], 'note' => 'Course materials'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/my-courses/{assignment}/library', 'allowed' => [$T, $S], 'note' => 'Material search'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/my-courses/{assignment}/materials', 'multipart' => ['fields' => ['title' => 'Permission matrix upload probe'], 'file' => 'pdf'], 'allowed' => [$T], 'note' => 'Owning teacher publishes (rolled back)'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/materials/{material}', 'allowed' => [$T, $S], 'note' => 'Material detail'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/materials/{material}/file', 'allowed' => [$T, $S], 'note' => 'Material file'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/materials/{material}/file-versions', 'allowed' => [$T], 'note' => 'File history: teacher only'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/materials/{material}/maintenance', 'allowed' => [$T], 'note' => 'Maintenance status: teacher only'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/materials/{material}/revisions', 'allowed' => [$T], 'note' => 'Revision history: teacher only'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/materials/{material}/replace-file', 'multipart' => ['fields' => ['expected_revision_id' => 'original'], 'file' => 'pdf'], 'allowed' => [$T], 'note' => 'File replacement'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/materials/{material}/edit', 'body' => ['expected_revision_id' => null, 'title' => 'Permission matrix edit probe', 'description' => null], 'allowed' => [$T], 'note' => 'Edit'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/materials/{material}/withdraw', 'body' => ['expected_revision_id' => null], 'allowed' => [$T], 'note' => 'Withdraw (rolled back)'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/materials/{material}/restore', 'body' => ['expected_revision_id' => null], 'allowed' => [$T], 'note' => 'Restore'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/resource-weeks/material/{material}', 'allowed' => [$T, $S], 'note' => 'Week association'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/resource-weeks/material/{material}/history', 'allowed' => [$T, $S], 'note' => 'Association history: any reader of the material, as the code does today (reported to the user 2026-11-28)'],
    ['area' => 'materials', 'method' => 'POST', 'path' => '/academic/resource-weeks/material/{material}', 'body' => ['expected_version' => 0, 'calendar_revision_id' => null, 'week_id' => null], 'allowed' => [$T], 'note' => 'Owning teacher sets the week'],
    ['area' => 'materials', 'method' => 'GET', 'path' => '/academic/resource-weeks/activity/{activity}', 'allowed' => [$T, $S], 'note' => 'Week association'],

    // education (activities and deliveries)
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/courses', 'allowed' => [$T, $S], 'note' => 'Courses with activities'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/classrooms', 'allowed' => [$T, $S], 'note' => 'Classrooms'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/courses/{assignment}/activities', 'allowed' => [$T, $S], 'note' => 'Course activities'],
    ['area' => 'education', 'method' => 'POST', 'path' => '/education/courses/{assignment}/activities', 'body' => ['title' => 'Permission matrix activity probe', 'instructions' => 'Probe only.'], 'allowed' => [$T], 'note' => 'Owning teacher publishes (rolled back)'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/activities/{activity}', 'allowed' => [$T, $S], 'note' => 'Activity view'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/activities/{activity}/attachments', 'allowed' => [$T, $S], 'note' => 'Attachments'],
    ['area' => 'education', 'method' => 'POST', 'path' => '/education/activities/{activity}/attachments', 'multipart' => ['fields' => [], 'file' => 'pdf'], 'allowed' => [$T], 'note' => 'Owning teacher attaches (rolled back)'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/activity-attachments/{attachment}/file', 'allowed' => [$T, $S], 'note' => 'Attachment file'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/activities/{activity}/pending-students', 'allowed' => [$T], 'note' => 'Owning teacher only'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/activities/{activity}/deliveries', 'allowed' => [$T, $S], 'note' => 'Teacher sees all, student own'],
    ['area' => 'education', 'method' => 'POST', 'path' => '/education/activities/{activity}/deliveries', 'multipart' => ['fields' => ['answer' => 'Permission matrix delivery probe']], 'allowed' => [$S], 'note' => 'Enrolled student submits (rolled back)'],
    ['area' => 'education', 'method' => 'POST', 'path' => '/education/activities/{activity}/close', 'body' => [], 'allowed' => [$T], 'note' => 'Owning teacher closes (rolled back)'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/deliveries/{delivery}/assessments', 'allowed' => [$T, $S], 'note' => 'Assessment history'],
    ['area' => 'education', 'method' => 'POST', 'path' => '/education/deliveries/{delivery}/assessments', 'body' => ['grade' => 'A', 'feedback' => 'Permission matrix probe', 'expected_version_id' => '{version}', 'expected_assessment_id' => null], 'allowed' => [$T], 'note' => 'Owning teacher assesses (rolled back)'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/deliveries/{delivery}/versions', 'allowed' => [$T, $S], 'note' => 'Delivery versions'],
    ['area' => 'education', 'method' => 'GET', 'path' => '/education/versions/{version}/file', 'allowed' => [$T, $S], 'note' => 'Version file (answer-only fixture may answer 404/409)', 'optional' => true],

    // supervision
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/courses', 'allowed' => [$V], 'note' => 'Supervised courses'],
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/courses/{assignment}/materials', 'allowed' => [$V], 'note' => 'Supervised materials'],
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/materials/{material}/file', 'allowed' => [$V], 'note' => 'Supervised file'],
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/materials/{material}/file-versions', 'allowed' => [$V], 'note' => 'Supervised file history'],
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/materials/{material}/observations', 'allowed' => [$V, $T], 'note' => 'Observation thread: owning teacher reads'],
    ['area' => 'supervision', 'method' => 'POST', 'path' => '/supervision/materials/{material}/observations', 'body' => ['expected_revision_id' => null, 'body' => 'Permission matrix probe'], 'allowed' => [$V], 'note' => 'Observe (rolled back)'],
    ['area' => 'supervision', 'method' => 'GET', 'path' => '/supervision/observations/{observation}', 'allowed' => [$V, $T], 'note' => 'Observation detail'],
    ['area' => 'supervision', 'method' => 'POST', 'path' => '/supervision/observations/{observation}/reply', 'body' => ['expected_event_id' => null, 'expected_revision_id' => null, 'body' => 'Permission matrix probe'], 'allowed' => [$T], 'note' => 'Only the recipient teacher replies (MaterialObservations.php:35; rolled back)'],
    ['area' => 'supervision', 'method' => 'POST', 'path' => '/supervision/observations/{observation}/review', 'body' => ['expected_event_id' => null], 'allowed' => [$V], 'note' => 'Review (rolled back)'],

    // reports
    ['area' => 'reports', 'method' => 'GET', 'path' => '/reports/verify', 'query' => ['code' => 'EVAL-2026-0000-0000-0000'], 'allowed' => $all, 'note' => 'Document verification for any signed-in role'],
    ['area' => 'reports', 'method' => 'GET', 'path' => '/reports/classroom', 'query' => ['period_id' => '{period}', 'grade_id' => '{grade}', 'section_id' => '{section}'], 'allowed' => $mgmt, 'note' => 'Classroom report (JSON only)'],

    // audit
    ['area' => 'audit', 'method' => 'GET', 'path' => '/academic/audit-ledger', 'allowed' => $mgmt, 'note' => 'Audit ledger'],

    // notifications
    ['area' => 'notifications', 'method' => 'GET', 'path' => '/notifications', 'allowed' => $all, 'note' => 'Own feed'],
    ['area' => 'notifications', 'method' => 'POST', 'path' => '/notifications/read', 'body' => ['up_to_id' => '{own_notification}'], 'allowed' => [$V, $T, $S], 'optional' => true, 'note' => 'Needs an own notification; director is read-only'],
];

/** Routes deliberately not probed; their sample paths still count as covered. */
$excluded = [
    ['method' => 'POST', 'path' => '/auth/login', 'reason' => 'Exercised by every session setup; failed probes would consume login limits'],
    ['method' => 'POST', 'path' => '/auth/logout', 'reason' => 'Ends the probing session'],
    ['method' => 'POST', 'path' => '/auth/qr-login', 'reason' => 'Student card sign-in; needs issued card secrets'],
    ['method' => 'POST', 'path' => '/auth/pin-login', 'reason' => 'Student PIN sign-in; needs issued card secrets'],
    ['method' => 'GET', 'path' => '/reports/classroom?format=official', 'reason' => 'Emits an official document event; covered by the JSON variant of the same route'],
];

return ['rows' => $rows, 'excluded' => $excluded];
