import test from 'node:test';
import assert from 'node:assert/strict';
import { isDate, addDays, monday, weekNo, weekStart } from '../server/dates.js';

test('isDate rejects impossible dates', () => {
  assert.equal(isDate('2026-12-27'), true);
  for (const d of ['2026-02-31', '2026-13-01', '27.12.2026', '', null]) assert.equal(isDate(d), false);
});
test('weeks start on Monday and count from the term start week', () => {
  assert.equal(monday('2026-12-27'), '2026-12-21');
  assert.equal(monday('2026-12-21'), '2026-12-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekNo('2026-09-30', '2026-09-28'), 1); // term starts midweek
  assert.equal(weekNo('2026-09-28', '2026-10-04'), 1);
  assert.equal(weekNo('2026-09-28', '2026-10-05'), 2);
  assert.equal(weekStart('2026-09-28', 5), '2026-10-26');
});
