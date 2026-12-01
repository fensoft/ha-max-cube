import test from 'node:test';
import assert from 'node:assert/strict';

import * as profile from '../frontend/max-schedule-profile.js?v=2';

test('pure schedule parser canonicalizes CSV and preserves full-day coverage', () => {
  const slots = profile.parseDay(' 017.0 , 06:00 , 21.50 , 22:00 , 4.5 ');
  assert.deepEqual(slots, [{temp:17,until:360},{temp:21.5,until:1320},{temp:4.5,until:1440}]);
  assert.equal(profile.encodeDay(slots), '17,06:00,21.5,22:00,4.5');
  assert.equal(profile.canonicalizeDay('30.50'), '30.5');
});

test('nullable parser and throwing canonicalizer agree on malformed complete days', () => {
  for (const [value,message] of [
    [undefined,'Invalid complete schedule day'], ['', 'Invalid schedule temperature'],
    ['unknown','Invalid schedule temperature'], ['unavailable','Invalid schedule temperature'],
    ['17,06:00','Invalid complete schedule day'],
    [Array(14).fill('17').join(',06:00,'),'Invalid complete schedule day'],
    ['31','Invalid schedule temperature'], ['4','Invalid schedule temperature'],
    ['20.1','Invalid schedule temperature'], ['2e1','Invalid schedule temperature'],
    ['+20','Invalid schedule temperature'],
    ['17,00:00,21','Invalid schedule time'], ['17,06:03,21','Invalid schedule time'],
    ['17,24:00,21','Invalid schedule time'], ['17,6:00,21','Invalid schedule time'],
    ['17,06:00,21,06:00,17','Invalid schedule time'],
    ['17,07:00,21,06:00,17','Invalid schedule time'],
  ]) {
    assert.equal(profile.parseDay(value), null, String(value));
    assert.throws(() => profile.canonicalizeDay(value), {message});
  }
});

test('thirteen periods and last five-minute boundary remain valid', () => {
  const csv='4.5,00:05,5,00:10,6,00:15,7,00:20,8,00:25,9,00:30,10,00:35,11,00:40,12,00:45,13,00:50,14,00:55,15,23:55,30.5';
  assert.equal(profile.parseDay(csv).length,13);
  assert.equal(profile.canonicalizeDay(csv),csv);
});

test('slot validation rejects partial days, invalid boundaries and invalid temperatures', () => {
  for (const slots of [[],Array(14).fill({temp:17,until:1440}),
    [{temp:17,until:1435}],[{temp:17,until:1445}], [{temp:17,until:0}],
    [{temp:17,until:363},{temp:21,until:1440}],
    [{temp:17,until:360},{temp:21,until:360}],
    [{temp:Infinity,until:1440}],[{temp:20.1,until:1440}],
  ]) assert.throws(() => profile.encodeDay(slots));
  const slots=[{temp:17,until:1440}];
  assert.equal(profile.validateDay(slots),slots);
});
