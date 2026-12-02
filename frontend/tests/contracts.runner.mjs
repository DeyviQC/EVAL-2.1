import {studentTaskFlowCases} from '../.test-build/features/academic-foundation/student-task-flow.test.js';
for(const [name,run] of studentTaskFlowCases)test(name,run);
import {weeklyNavigationCases} from '../.test-build/features/academic-foundation/weekly-navigation.test.js';
import {sharedCourseCases} from '../.test-build/features/academic-foundation/shared-course.test.js';
for(const [name,run] of sharedCourseCases)test(name,run);
for(const [name,run] of weeklyNavigationCases)test(name,run);
import {sessionRecoveryCases} from '../.test-build/features/academic-foundation/session-recovery.test.js';
for(const [name,run] of sessionRecoveryCases)test(name,run);
import {roleDashboardCases} from '../.test-build/features/academic-foundation/role-dashboards.test.js';
for(const [name,run] of roleDashboardCases)test(name,run);
import {historyChoiceCases} from '../.test-build/features/academic-foundation/history-choice.test.js';
for(const [name,run] of historyChoiceCases)test(name,run);
import {integratedActivityCases} from '../.test-build/features/academic-foundation/integrated-activities.test.js';
for(const [name,run] of integratedActivityCases)test(name,run);
import { weekCases } from '../.test-build/features/academic-foundation/weeks.test.js';
import {calendarCases} from '../.test-build/features/academic-foundation/calendars.test.js';
import {materialFileCases} from '../.test-build/features/academic-foundation/material-files.test.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('classroom CSP permits same-origin frames without relaxing scripts or defaults',()=>{
 const proxy=readFileSync('../backend/dev-runtime/https-proxy.mjs','utf8');
 for(const directive of ["frame-src 'self'","default-src 'none'","script-src 'self'","frame-ancestors 'none'"])assert.ok(proxy.includes(directive));
 assert.doesNotMatch(proxy,/frame-src[^;"\n]*(?:https?:|\*|blob:|data:)/);
});
test('classroom inherits institutional tokens and keeps both motion paths progressive',()=>{
 // Compare without whitespace so formatting (for example Prettier's "a: b") does not break the contract.
 const css=readFileSync('src/styles.css','utf8').replace(/\s+/g,'');
 for(const value of ['var(--eval-paper)','var(--primary)','var(--eval-accent)','var(--text)','var(--surface)','var(--border)','@supports (animation-timeline:view())','::view-transition-old(eval-projection-resource)','prefers-reduced-motion:reduce'])assert.ok(css.includes(value.replace(/\s+/g,'')),value);
});
import {classroomPresentationCases} from '../.test-build/features/academic-foundation/classroom-presentation.test.js';
for(const [name,run] of classroomPresentationCases)test(name,run);
import {courseClassroomCases} from '../.test-build/features/academic-foundation/course-classrooms.test.js';
for(const [name,run] of courseClassroomCases)test(name,run);
import {directoryFilterCases} from '../.test-build/features/academic-foundation/directory-filters.test.js';
for(const [name,run] of directoryFilterCases)test(name,run);
import { cases } from '../.test-build/features/academic-foundation/contracts.test.js';
import { uiCases } from '../.test-build/features/academic-foundation/ui.test.js';
import { studentShellCases } from '../.test-build/features/academic-foundation/layout/student-shell.test.js';
import { navigationCases } from '../.test-build/features/academic-foundation/navigation.test.js';
import { directoryCases } from '../.test-build/features/academic-foundation/directory.test.js';
import { courseCases } from '../.test-build/features/academic-foundation/courses.test.js';
import { materialCases } from '../.test-build/features/academic-foundation/materials.test.js';
import { enrollmentCases } from '../.test-build/features/academic-foundation/enrollments.test.js';
import { assignmentCases } from '../.test-build/features/academic-foundation/assignments.test.js';
import { accountCases } from '../.test-build/features/academic-foundation/accounts.test.js';
import { studentDashboardCases } from '../.test-build/features/academic-foundation/student-dashboard.test.js';
import { studentTasksCases } from '../.test-build/features/academic-foundation/student-tasks.test.js';
import { activityCases } from '../.test-build/features/academic-foundation/activities.test.js';
import { assessmentCases } from '../.test-build/features/academic-foundation/assessments.test.js';
import { reportCases } from '../.test-build/features/academic-foundation/reports.test.js';
import { notificationCases } from '../.test-build/features/academic-foundation/notifications.test.js';
import { historyCases } from '../.test-build/features/academic-foundation/history.test.js';
import { recordedTimeCases } from '../.test-build/features/academic-foundation/recorded-time.test.js';
import { materialMaintenanceCases } from '../.test-build/features/academic-foundation/material-maintenance.test.js';
import { observationCases } from '../.test-build/features/academic-foundation/material-observations.test.js';
import { bulkImportCases } from '../.test-build/features/academic-foundation/bulk-import.test.js';
import { auditCases } from '../.test-build/features/academic-foundation/audit.test.js';
import {supervisionNavigationCases} from '../.test-build/features/academic-foundation/supervision-navigation.test.js';
import {catalogWorkspaceCases} from '../.test-build/features/academic-foundation/catalog-workspace.test.js';
for(const [name,run] of catalogWorkspaceCases)test(name,run);
for(const [name,run] of supervisionNavigationCases)test(name,run);
for (const [name, run] of [...cases,...uiCases,...studentShellCases,...navigationCases,...directoryCases,...courseCases,...materialCases,...enrollmentCases,...assignmentCases,...accountCases,...studentDashboardCases,...studentTasksCases,...bulkImportCases,...activityCases,...assessmentCases,...reportCases,...notificationCases,...historyCases,...recordedTimeCases,...materialMaintenanceCases,...observationCases,...materialFileCases,...calendarCases,...weekCases,...auditCases]) test(name, run);

import {vicePrincipalFlowCases} from '../.test-build/features/academic-foundation/vice-principal-workspace.test.js';
for(const [name,run] of vicePrincipalFlowCases)test(name,run);
import {viewHistoryCases} from '../.test-build/features/academic-foundation/view-history.test.js';
for(const [name,run] of viewHistoryCases)test(name,run);
import {workflowGateCases} from '../.test-build/features/academic-foundation/workflow-gates.test.js';
for(const [name,run] of workflowGateCases)test(name,run);
import {monitoringActivity} from '../.test-build/features/academic-foundation/DirectorMonitoring.js';
test('director monitoring rejects inconsistent counts and invalid activity states',()=>{
 const row={id:'1',title:'Actividad',instructions:'Consultar',due_on:null,state:'open',received:3,graded:1,pending:2};
 assert.equal(monitoringActivity(row).pending,2);
 for(const change of [{pending:3},{received:-1},{state:'draft'},{graded:0.5}])assert.throws(()=>monitoringActivity({...row,...change}));
});
import {consultationMatch} from '../.test-build/features/academic-foundation/consultation-search.js';
test('consultation search matches accents and terms across course and teacher fields',()=>{
 assert.equal(consultationMatch('matematica mercedes','Matemática','María Mercedes'),true);
 assert.equal(consultationMatch('CIENCIAS','Ciencias Sociales'),true);
 assert.equal(consultationMatch('historia','Matemática'),false);
 assert.equal(consultationMatch('   ','Matemática'),true);
});
import {privacyCases} from '../.test-build/features/privacy/privacy.test.js';
for(const [name,run] of privacyCases)test(name,run);
import {privacyNotice} from '../.test-build/features/privacy/privacyNotice.js';
test('the app shows the same privacy notice as docs/privacidad, section by section',()=>{
 const plain=value=>value.replace(/\*\*/g,'').replace(/`/g,'').trim();const doc=new Map();let current=null;
 for(const line of readFileSync('../docs/privacidad/aviso-de-privacidad.md','utf8').split(/\r?\n/)){
  if(line.startsWith('## '))doc.set(line.slice(3).trim(),current=[]);else if(current&&line.trim())current.push(plain(line.replace(/^- /,'')));
 }
 assert.deepEqual([...doc.keys()],privacyNotice.sections.map(s=>s.heading));
 for(const s of privacyNotice.sections)assert.deepEqual(doc.get(s.heading),[...s.paragraphs,...s.items.map(i=>i.label?`${i.label}: ${i.text}`:i.text),...(s.after??[])],s.heading);
});
import {labCases} from '../.test-build/features/academic-foundation/labs.test.js';
for(const [name,run] of labCases)test(name,run);
import {labCatalog} from '../.test-build/features/academic-foundation/labs.js';
import {readdirSync} from 'node:fs';
test('the shipped lab catalog lists every simulator file and nothing else',()=>{
 const shipped=labCatalog(JSON.parse(readFileSync('public/simuladores/catalog.json','utf8')));
 assert.deepEqual(shipped.map(lab=>lab.file).sort(),readdirSync('public/simuladores').filter(name=>name.endsWith('.html')).sort());
});
import {studentRegressionCases} from '../.test-build/features/academic-foundation/student-regressions.test.js';
for(const [name,run] of studentRegressionCases)test(name,run);
import {studentPolishCases} from '../.test-build/features/academic-foundation/student-polish.test.js';
for(const [name,run] of studentPolishCases)test(name,run);
