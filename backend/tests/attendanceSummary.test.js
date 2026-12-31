import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAttendance } from '../src/utils/attendanceSummary.js';
const person = {_id: 'one', joiningDate: '2026-12-20'};
const summary = (extra = {}) => summarizeAttendance({employees: [person], records: [], from: '2026-12-20', to: '2026-12-31', asOf: '2026-12-22', ...extra});
test('Unmarked elapsed days are absent; future days and pre-joining days are excluded', () => {
  assert.equal(summary().absentTotal, 3);
  assert.equal(summary().total, 3);
  assert.equal(summary({employees: [{...person, joiningDate: '2026-12-22'}]}).absentTotal, 1);
  assert.equal(summary({from: '2026-12-23'}).total, 0);
  assert.equal(summary({employees: [{_id: 'one', createdAt: '2026-12-22T05:00:00Z'}]}).total, 1);
});
test('Late and Half Day are present once and immediately replace an inferred absence', () => {
  const records = [{employee: 'one', date: '2026-12-21', status: 'late'}, {employee: 'one', date: '2026-12-22', status: 'half_day'}];
  const before = summary({records});
  assert.equal(before.presentTotal, 2); assert.equal(before.absentTotal, 1); assert.equal(before.total, 3);
  const after = summary({records: [...records, {employee: 'one', date: '2026-12-20', status: 'present'}]});
  assert.equal(after.presentTotal, 3); assert.equal(after.absentTotal, 0); assert.equal(after.total, 3);
  assert.equal(after.counts.present + after.counts.late + after.counts.half_day, after.presentTotal);
});
test('Approved leave is separate from Present/Absent and attendance takes precedence', () => {
  const leaves = [{employee: 'one', startDate: '2026-12-20', endDate: '2026-12-20'}];
  const result = summary({leaves});
  assert.equal(result.counts.on_leave, 1); assert.equal(result.absentTotal, 2); assert.equal(result.total, 2);
  const admin = summary({leaves, includeLeaveInAbsent: true});
  assert.equal(admin.counts.on_leave, 1);
  assert.equal(admin.counts.absent, 2);
  assert.equal(admin.absentTotal, 3);
  assert.equal(admin.total, 3);
  const checked = summary({leaves, records: [{employee: 'one', date: '2026-12-20', status: 'late'}]});
  assert.equal(checked.counts.on_leave, 0); assert.equal(checked.presentTotal, 1); assert.equal(checked.absentTotal, 2);
});
test('Daily employee totals include each eligible employee exactly once', () => {
  const result = summary({employees: [person, {_id: 'two', joiningDate: '2026-12-20'}], from: '2026-12-22', to: '2026-12-22', records: [{employee: 'one', date: '2026-12-22', status: 'half_day'}, {employee: 'outsider', date: '2026-12-22', status: 'present'}]});
  assert.equal(result.total, 2); assert.equal(result.presentTotal, 1); assert.equal(result.absentTotal, 1);
});
