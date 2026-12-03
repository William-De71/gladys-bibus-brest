import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  groupStops,
  findLine,
  findStop,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createBibusClient } from '../src/bibus-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  LAST_MODIFIED,
  fakeBibus,
  GTFS_URL,
  TRIP_UPDATES_URL,
  ALERTS_URL,
  storePath,
  silent,
} from './helpers/fixtures.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold('Gare Routière (Brest)'), 'gare routiere brest');
  assert.equal(fold("Pen ar Créac'h"), 'pen ar creac h');
  assert.equal(slug('Liberté Foyer du Marin'), 'liberte-foyer-du-marin');
  assert.equal(gtfsDate(NOW, TZ), '20261203');
});

test('lines: route id, public name, mode and colour, in the order of Bibus', () => {
  assert.deepEqual(
    lines.find((line) => line.id === '02'),
    {
      id: '02',
      // "02" reads "2".
      name: '2',
      longName: 'BREST Port de Commerce - BREST Fort Montbarey / PLOUZANÉ Technopôle',
      mode: MODES.BUS,
      color: '#FFE400',
      order: 20,
    },
  );
  // route_sort_order: the trams, the cable car, D, then the buses.
  assert.deepEqual(
    lines.map((line) => [line.id, line.name, line.mode]),
    [
      ['A', 'A', 'tram'],
      ['B', 'B', 'tram'],
      ['C', 'C', 'cable'],
      ['D', 'D', 'bus'],
      ['02', '2', 'bus'],
      ['N1', 'N1', 'bus'],
      ['N2', 'N2', 'bus'],
      ['13', '13', 'bus'],
      ['16', '16', 'bus'],
      ['19', '19', 'bus'],
      ['22', '22', 'bus'],
    ],
  );
  // Without route_sort_order: the trams, the cable car, the buses, by name.
  const plain = [
    { id: '12', shortName: '12', type: 3 },
    { id: 'C', shortName: 'C', type: 6 },
    { id: '02', shortName: '2', type: 3 },
    { id: 'B', shortName: 'B', type: 0 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    plain.map((line) => line.id),
    ['B', 'C', '02', '12'],
  );
});

test('a line is typed the way users read it', () => {
  const id = (typed) => findLine(lines, typed)?.id ?? null;
  assert.equal(id('A'), 'A');
  assert.equal(id('a'), 'A');
  assert.equal(id('tram a'), 'A');
  assert.equal(id('Tramway B'), 'B');
  assert.equal(id('ligne B'), 'B');
  assert.equal(id('C'), 'C');
  assert.equal(id('téléphérique'), 'C');
  assert.equal(id('Telepherique'), 'C');
  assert.equal(id('cable car'), 'C');
  assert.equal(id('2'), '02');
  assert.equal(id('02'), '02');
  assert.equal(id('bus 2'), '02');
  assert.equal(id('ligne 13'), '13');
  assert.equal(id('n1'), 'N1');
  assert.equal(id('D'), 'D');
  // On demand only (91), not in the fixture (5): unknown.
  assert.equal(id('91'), null);
  assert.equal(id('5'), null);
  assert.equal(id('tram'), null);
  assert.equal(id(''), null);
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 220);
  const moulin = stops.find((stop) => stop.name === 'Jean Moulin');
  assert.deepEqual(moulin, {
    code: 'jean-moulin',
    name: 'Jean Moulin',
    ids: ['J.MOULIN', 'MOULIN_1', 'MOULIN_2'],
    platforms: ['J.MOULIN', 'MOULIN_1', 'MOULIN_2'],
    lines: ['C', '02', 'N1', 'N2'],
    lat: 48.38632,
    lon: -4.4931,
  });
  assert.deepEqual(stops.find((stop) => stop.name === 'Liberté').ids, ['LIBE_TA', 'LIBE_TR']);
  // Every code is unique; a name in two places makes two stops.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
  assert.deepEqual(
    stops.filter((stop) => stop.name === 'Brasserie').map((stop) => [stop.code, stop.ids]),
    [
      ['brasserie', ['B_FER_1', 'B_FER_2']],
      ['brasserie-2', ['BRASSE_1', 'BRASSE_2']],
    ],
  );
  const twins = groupStops(
    [
      { id: '1', code: '', name: 'Château', lat: 0, lon: 0 },
      { id: '2', code: '', name: 'Chateau', lat: 0, lon: 0 },
    ],
    {},
  );
  assert.deepEqual(
    twins.map((stop) => stop.code),
    ['chateau'],
  );
});

test('a stop is typed by its name, a few of its words or a platform id', () => {
  const name = (typed) => findStop(stops, typed)?.name ?? null;
  assert.equal(name('liberte'), 'Liberté');
  assert.equal(name('LIBERTÉ'), 'Liberté');
  assert.equal(name('foyer marin'), 'Liberté Foyer du Marin');
  assert.equal(name('LIBE_TR'), 'Liberté');
  assert.equal(name('libe_ta'), 'Liberté');
  assert.equal(name('J.MOULIN'), 'Jean Moulin');
  assert.equal(findStop(stops, 'brasserie-2').ids.join(), 'BRASSE_1,BRASSE_2');
  // "Jean Moulin", "4 Moulins": the user says which.
  assert.equal(name('moulin'), null);
  assert.equal(name('Nulle part'), null);
  assert.equal(name(''), null);
  assert.deepEqual(
    searchStops(stops, 'liberte').map((stop) => stop.name),
    ['Liberté', 'Liberté Duquesne', 'Liberté Foyer du Marin', 'Liberté Quartz'],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake Bibus, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeBibus();
  const api = createBibusClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
    alertsUrl: ALERTS_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'bibus-brest-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, asked again daily (304)', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 11);
  assert.equal((await first.network.stops()).length, 220);
  await first.network.resolveStop('liberte');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.lastModified, LAST_MODIFIED);
  assert.ok(existsSync(join(dirname(first.path), 'bibus-brest-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('téléphérique')).id, 'C');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day: asked again with If-Modified-Since, unchanged.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(restart.fetch.calls, [{ path: GTFS_URL, since: LAST_MODIFIED }]);
  assert.equal(restart.api.requests.notModified, 1);
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 11);
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const liberte = await net.resolveStop('liberte');
  const moulin = await net.resolveStop('jean moulin');
  const first = await net.timetable([liberte]);
  assert.deepEqual(first.codes, ['liberte']);
  assert.equal(first.from, '20261202');
  assert.equal(first.to, '20261209');
  assert.ok(first.rows.length > 20);
  assert.ok(first.rows.every(([, stopId]) => liberte.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([liberte]), first);
  // Another stop: both.
  const both = await net.timetable([moulin]);
  assert.deepEqual(both.codes, ['liberte', 'jean-moulin']);
  assert.equal(net.describeTimetable().stops.length, 2);
  assert.deepEqual(net.linesOfPlatform('MOULIN_2'), ['C', '02', 'N1', 'N2']);
  assert.equal(net.peekLine('02').name, '2');
  assert.equal(net.peekLine('C').mode, 'cable');
});
