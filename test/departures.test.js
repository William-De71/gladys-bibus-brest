import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import { NOW, encodeFeed, paris, passage, fixturePassages } from './helpers/fixtures.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261203'), Date.parse('2026-12-02T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  assert.deepEqual(directionTerms('Porte Gouesnou | Guipavas'), ['porte gouesnou', 'guipavas']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform closest to the timetable', () => {
  const scheduled = paris('22:50');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const updates = index([
    {
      // Bibus repeats a platform under other stop_sequence, with close times.
      tripId: '1',
      stops: [
        { stopId: 'LIBE_TA', time: at(-40) },
        { stopId: 'SIAM_TA', time: at(-5) },
        { stopId: 'LIBE_TA', time: at(3) },
        { stopId: 'LIBE_TA', time: at(2) },
      ],
    },
    { tripId: '2', cancelled: true },
    { tripId: '3', stops: [{ stopId: 'LIBE_TA', skipped: true }] },
    // A feed that sends delays: the platform before gives its delay.
    { tripId: '4', stops: [{ stopId: 'SIAM_TA', time: at(-5), delay: 30 }] },
  ]);
  assert.deepEqual(applyRealtime(updates.get('1'), 'LIBE_TA', scheduled, NOW), {
    at: scheduled + 2 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  assert.equal(applyRealtime(updates.get('2'), 'LIBE_TA', scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('2'), 'LIBE_TA', scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(applyRealtime(updates.get('3'), 'LIBE_TA', scheduled + MINUTE, NOW).cancelled, true);
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, 'LIBE_TA', scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  assert.equal(
    applyRealtime(updates.get('1'), 'LIBE_TA', scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
  // Bibus sends no delay: a platform missing from the update of the run is
  // passed (the vehicle left it), not the timetable.
  assert.deepEqual(applyRealtime(updates.get('1'), 'CHAT_TA', scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: true,
  });
  // The run of another day (21 hours ago) says nothing of tonight.
  assert.equal(
    applyRealtime(updates.get('1'), 'CHAT_TA', scheduled + 21 * 60 * MINUTE, NOW).passed,
    false,
  );
  assert.deepEqual(applyRealtime(updates.get('4'), 'CHAT_TA', scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
    passed: false,
  });
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const moulin = await fixturePassages('Jean Moulin');
  assert.equal(moulin.length, 18);
  assert.ok(moulin.every((p, i) => i === 0 || moulin[i - 1].at <= p.at));
  // The bus 2 is followed: 21:32 towards Technopôle, 2 min 38 s late; the
  // cable car is not (the timetable).
  assert.deepEqual(
    moulin
      .slice(0, 3)
      .map((p) => [p.line, p.destination, p.realtime, p.delay, minutesLeft(p, NOW)]),
    [
      ['2', 'Technopôle', true, 3, 3],
      ['C', 'Ateliers', false, 0, 9],
      ['2', 'P de Commerce via Liberté', true, -3, 15],
    ],
  );
  assert.ok(moulin.filter((p) => p.line === 'C').every((p) => !p.realtime));
  assert.ok(moulin.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  // The night buses N1 and N2: their first run of the morning.
  assert.deepEqual(
    moulin.slice(-2).map((p) => [p.line, p.trip]),
    [
      ['N1', '18180687@20261204'],
      ['N2', '18180704@20261204'],
    ],
  );
  // The next three hours, eight per route at most.
  const routes = Map.groupBy(moulin, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  const timetable = await fixturePassages('Jean Moulin', { realtime: false });
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0));
  // The tram A at Liberté, its platforms repeated by the feed: one estimate
  // each, the runs of the night before ignored (00:25 stays the timetable).
  const tramA = await fixturePassages('Liberté', {
    lineId: 'A',
    direction: 'gouesnou|guipavas',
  });
  assert.deepEqual(
    tramA.map((p) => [p.destination, p.realtime]),
    [
      ['Porte Guipavas', true],
      ['Porte Gouesnou', true],
      ['Porte Guipavas', true],
      ['Porte Gouesnou', true],
      ['Porte Guipavas', true],
      ['Porte Gouesnou', true],
      ['Porte Guipavas', true],
      ['Porte Gouesnou', false],
    ],
  );
  // The trams that left Liberté before the reading are not listed.
  const liberte = await fixturePassages('Liberté');
  assert.equal(liberte.length, 16);
  assert.ok(
    !liberte.some((p) => ['18074209', '18074286', '18074350'].includes(p.trip.split('@')[0])),
  );
  // The bus 16, followed and 5 min late, at Liberté Foyer du Marin.
  const [foyer] = await fixturePassages('Liberté Foyer du Marin');
  assert.deepEqual([foyer.line, foyer.destination, foyer.delay], ['16', 'Brest Gare Routière', 5]);
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('an early vehicle gone from the platform is not announced', () => {
  const timetable = {
    services: { W: ['20261203'] },
    trips: { t1: ['A', 'W', 'Porte Plouzané', 0], t2: ['A', 'W', 'Porte Plouzané', 0] },
    rows: [
      ['t1', 'LIBE_TR', (21 * 60 + 32) * 60],
      ['t2', 'LIBE_TR', (21 * 60 + 47) * 60],
    ],
  };
  const realtime = index([
    // t1 is ahead of its time: Liberté is already left.
    { tripId: 't1', stops: [{ stopId: 'SIAM_TR', time: NOW / 1000 + 30 }] },
    { tripId: 't2', stops: [{ stopId: 'LIBE_TR', time: NOW / 1000 + 16 * 60 }] },
  ]);
  const list = buildPassages({ timetable, stop: { ids: ['LIBE_TR'] }, realtime, now: NOW });
  assert.deepEqual(
    list.map((p) => [p.trip, p.realtime, p.delay]),
    [['t2@20261203', true, 0]],
  );
  // Without real time, the timetable.
  assert.equal(buildPassages({ timetable, stop: { ids: ['LIBE_TR'] }, now: NOW }).length, 2);
});

test('a trip leaving from two platforms of one stop is listed once', () => {
  const timetable = {
    services: { W: ['20261203'] },
    trips: { t1: ['02', 'W', 'Technopôle', 0] },
    rows: [
      ['t1', 'MOULIN_2', (22 * 60 + 2) * 60],
      ['t1', 'MOULIN_1', (22 * 60 + 4) * 60],
    ],
  };
  const list = buildPassages({
    timetable,
    stop: { ids: ['MOULIN_1', 'MOULIN_2'] },
    now: NOW,
    lineName: (id) => id.replace(/^0/, ''),
  });
  assert.deepEqual(
    list.map((p) => [p.line, p.platform]),
    [['2', 'MOULIN_1']],
  );
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '21:30' }),
    passage({ time: '21:37', cancelled: true }),
    passage({ time: '21:42' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 11);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['A-21:42'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['A-21:37'],
  );
  assert.equal(routeOf(list[0]), 'A|porte plouzane');
  assert.equal(passage({ line: '2' }).lineId, '02');
});
