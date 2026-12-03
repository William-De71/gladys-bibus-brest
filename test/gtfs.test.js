import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  zipEntries,
  readEntry,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Gare, Brest"\r\n\r\n2,Liberté\r\n'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Gare, Brest'],
    ['2', 'Liberté'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('the GTFS of Bibus: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  // The line 91 runs on demand only: left out.
  assert.deepEqual(
    reference.routes.map((route) => [route.id, route.type, route.sortOrder]),
    [
      ['A', 0, 1],
      ['B', 0, 3],
      ['C', 6, 5],
      ['D', 3, 6],
      ['02', 3, 20],
      ['N1', 3, 63],
      ['N2', 3, 64],
      ['13', 3, 130],
      ['16', 3, 160],
      ['19', 3, 190],
      ['22', 3, 220],
    ],
  );
  assert.equal(reference.stops.length, 415);
  assert.equal(reference.timetable, null);
  // Jean Moulin: the cable car, and the buses on the street.
  assert.deepEqual(reference.linesByStop['J.MOULIN'], ['C']);
  assert.deepEqual(reference.linesByStop.MOULIN_2, ['02', 'N1', 'N2']);
  // The stops of the line 91 have no line.
  assert.equal(reference.linesByStop.VALI_H_2, undefined);
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(['LIBE_TA', 'LIBE_TR', 'J.MOULIN']),
    from: '20261203',
    to: '20261204',
  });
  assert.equal(timetable.rows.length, 49);
  assert.equal(timetable.rows.filter((row) => row[1] === 'J.MOULIN').length, 22);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.ok(['LIBE_TA', 'LIBE_TR', 'J.MOULIN'].includes(stopId));
    assert.ok(seconds > 0 && seconds < 30 * 3600);
    const trip = timetable.trips[tripId];
    assert.ok(timetable.services[trip[1]].length > 0, tripId);
  }
  // A terminus is an arrival, never a departure.
  const files = gtfsFiles();
  const last = files['stop_times.txt'].trim().split('\n').at(-1).split(',');
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261202',
    to: '20261209',
  });
  assert.ok(!end.rows.some(([tripId]) => tripId === last[0]));
});

test('on demand (pickup_type 2): never a departure', async () => {
  // Sunday evening, the bus 16 runs on demand after 22:45: at Liberté Foyer
  // du Marin, only its two runs before.
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(['LIBFOY_1', 'LIBFOY_2']),
    from: '20261206',
    to: '20261206',
  });
  assert.deepEqual(timetable.rows.map((row) => row[0]).sort(), ['18159645', '18159648']);
  // Thursday, every bus 16 of the evening is a regular one.
  const { timetable: thursday } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(['LIBFOY_1', 'LIBFOY_2']),
    from: '20261203',
    to: '20261203',
  });
  assert.equal(thursday.rows.filter(([tripId]) => thursday.trips[tripId][0] === '16').length, 12);
});

test('headsigns: "Direction_X" loses its prefix, "Aller" / "Retour" take the last stop', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_type\nR,9,3\n',
    'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nS1,Un,48.4,-4.5\nS2,Deux,48.41,-4.5\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\nR,W,t1,Direction_Deux\nR,W,t2,Aller\nR,W,t3,\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'W,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type\n' +
      't1,08:00:00,08:00:00,S1,1,0\nt1,08:05:00,08:05:00,S2,2,0\n' +
      't2,09:00:00,09:00:00,S1,1,\nt2,09:05:00,09:05:00,S2,2,\n' +
      't3,10:00:00,10:00:00,S1,1,2\nt3,10:05:00,10:05:00,S2,2,2\n',
  };
  const zip = makeZip(files);
  const reference = await readGtfs(zip);
  assert.deepEqual(reference.linesByStop, { S1: ['R'], S2: ['R'] });
  const { timetable } = await readGtfs(zip, {
    stopIds: new Set(['S1']),
    from: '20261203',
    to: '20261203',
  });
  assert.deepEqual(
    timetable.rows.map(([tripId]) => [tripId, timetable.trips[tripId][2]]),
    [
      ['t1', 'Deux'],
      ['t2', 'Deux'],
    ],
  );
  // A line on demand everywhere is no line.
  const onDemand = await readGtfs(
    makeZip({
      ...files,
      'stop_times.txt': files['stop_times.txt'].replace(/,0\n/g, ',2\n').replace(/,\n/g, ',2\n'),
    }),
  );
  assert.deepEqual(onDemand.routes, []);
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\n1\n' })), {
    kind: 'invalid',
  });
});
