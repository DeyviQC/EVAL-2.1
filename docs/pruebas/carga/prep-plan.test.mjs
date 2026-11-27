import test from 'node:test';
import assert from 'node:assert/strict';
import { assignmentsToActivate } from './prep-plan.mjs';

test('enough active students and viewers require no further assignment mutation', () => {
  const assignments = [
    { id: 1, state: 'active', section_id: 11 },
    { id: 2, state: 'active', section_id: 12 },
    { id: 3, state: 'planned', section_id: 13 },
  ];
  const students = { 11: Array(100), 12: Array(30), 13: Array(20) };
  assert.deepEqual(assignmentsToActivate(assignments, students, 120, 30), []);
});

test('insufficient active students activates only sections needed for the workload', () => {
  const assignments = [
    { id: 1, state: 'active', section_id: 11 },
    { id: 2, state: 'planned', section_id: 12 },
    { id: 3, state: 'planned', section_id: 13 },
  ];
  const students = { 11: Array(30), 12: Array(30), 13: Array(70) };
  assert.deepEqual(assignmentsToActivate(assignments, students, 120, 30).map(a => a.id), [2, 3]);
});
