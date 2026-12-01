// Select the minimum missing sections needed for the fixed load workload.
export function assignmentsToActivate(assignments, students, deliveryTarget, viewerTarget) {
  const activeSections = new Set(assignments.filter(a => a.state === 'active').map(a => a.section_id));
  let available = [...activeSections].reduce((total, id) => total + (students[id]?.length ?? 0), 0);
  let maxViewers = Math.max(0, ...[...activeSections].map(id => students[id]?.length ?? 0));
  const needed = [];
  for (const assignment of assignments) {
    if (available >= deliveryTarget && maxViewers >= viewerTarget) break;
    if (assignment.state !== 'planned' || activeSections.has(assignment.section_id)) continue;
    activeSections.add(assignment.section_id);
    needed.push(assignment);
    const count = students[assignment.section_id]?.length ?? 0;
    available += count;
    maxViewers = Math.max(maxViewers, count);
  }
  return needed;
}
