import assert from 'node:assert/strict';
import test from 'node:test';

import {
  deriveMealTimesFromHours,
  MEAL_OPTIONS,
  parseHhmmMinutes,
} from '../src/utils/format.ts';
import { buildPaginationItems } from '../src/utils/pagination.ts';

test('MEAL_OPTIONS exposes full HH:MM ranges', () => {
  assert.deepEqual(
    MEAL_OPTIONS.map((o) => o.hours),
    ['05:00 – 10:59', '11:00 – 15:59', '16:00 – 21:59', '22:00 – 04:59'],
  );
});

test('parseHhmmMinutes validates strict HH:MM', () => {
  assert.equal(parseHhmmMinutes('00:00'), 0);
  assert.equal(parseHhmmMinutes('11:30'), 690);
  assert.equal(parseHhmmMinutes('23:59'), 1439);
  assert.equal(parseHhmmMinutes('24:00'), null);
  assert.equal(parseHhmmMinutes('9:00'), null);
  assert.equal(parseHhmmMinutes('12:60'), null);
});

test('deriveMealTimesFromHours matches daytime, boundary, and overnight spans', () => {
  assert.deepEqual(deriveMealTimesFromHours('06:00', '11:00'), ['morning']);
  assert.deepEqual(deriveMealTimesFromHours('10:30', '14:00'), ['morning', 'noon']);
  assert.deepEqual(deriveMealTimesFromHours('18:00', '02:00'), ['evening', 'late']);
  assert.deepEqual(deriveMealTimesFromHours('07:00', '00:00'), [
    'morning',
    'noon',
    'evening',
    'late',
  ]);
  assert.deepEqual(deriveMealTimesFromHours('22:00', '04:00'), ['late']);
  assert.deepEqual(deriveMealTimesFromHours('08:00', '08:00'), []);
});

test('buildPaginationItems stays compact and includes edges', () => {
  assert.deepEqual(buildPaginationItems(1, 0), []);
  assert.deepEqual(buildPaginationItems(2, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPaginationItems(1, 10), [1, 2, 'ellipsis', 10]);
  assert.deepEqual(buildPaginationItems(5, 10), [
    1,
    'ellipsis',
    4,
    5,
    6,
    'ellipsis',
    10,
  ]);
  assert.deepEqual(buildPaginationItems(10, 10), [1, 'ellipsis', 9, 10]);
});
