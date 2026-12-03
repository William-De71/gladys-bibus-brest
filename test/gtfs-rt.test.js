import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decodeFeed, readVarint } from '../src/gtfs-rt.js';
import { TRIP_UPDATES, ALERTS, NOW, encodeFeed, varint } from './helpers/fixtures.js';

test('varints, negative ones on 64 bits', () => {
  assert.deepEqual(readVarint(varint(300), 0), [300n, 2]);
  assert.equal(BigInt.asIntN(64, readVarint(varint(-44), 0)[0]), -44n);
  assert.throws(() => readVarint(Buffer.from([0x80]), 0), { kind: 'invalid' });
});

test('the real trip updates of Bibus', () => {
  const feed = decodeFeed(TRIP_UPDATES);
  // The trip updates and the time of the fixture are one reading.
  assert.equal(feed.timestamp, NOW / 1000);
  assert.equal(feed.tripUpdates.length, 86);
  const [first] = feed.tripUpdates;
  assert.deepEqual([first.tripId, first.routeId, first.startDate], ['18283726', '19', '']);
  // Times only: no delay, no start date.
  const events = feed.tripUpdates.flatMap((update) =>
    update.stops.flatMap((stop) => [stop.arrival, stop.departure].filter(Boolean)),
  );
  assert.ok(events.length > 1000);
  assert.ok(events.every((event) => event.delay === null && Number.isFinite(event.time)));
  assert.ok(feed.tripUpdates.every((update) => update.startDate === '' && update.delay === null));
  // The trams A repeat their platforms under other stop_sequence.
  const tram = feed.tripUpdates.find((update) => update.tripId === '18074351');
  const liberte = tram.stops.filter((stop) => stop.stopId === 'LIBE_TR');
  assert.deepEqual(
    liberte.map((stop) => [stop.sequence, stop.departure.time]),
    [
      [12, 1796329980],
      [23, 1796329980],
      [34, 1796329964],
    ],
  );
  // Runs of the night before, never removed: one platform, 21 hours ago.
  const stale = feed.tripUpdates.find((update) => update.tripId === '18075921');
  assert.equal(stale.stops.length, 1);
  assert.ok(feed.timestamp - stale.stops[0].departure.time > 20 * 3600);
});

test('the real alerts of Bibus: lines, periods, effects, texts', () => {
  const { alerts } = decodeFeed(ALERTS);
  assert.equal(alerts.length, 30);
  // The lifting of the Recouvrance bridge stops the cable car one hour.
  const cableCar = alerts.find((alert) => alert.routeIds.includes('C'));
  assert.deepEqual(
    [cableCar.id, cableCar.cause, cableCar.effect, cableCar.periods, cableCar.url],
    ['7da0aa4f-0381-4932-bed7-affc1124109d', 2, 6, [{ start: 1796206800, end: 1796382000 }], ''],
  );
  assert.match(cableCar.header, /^🚠Ligne C - Levée du Pont de Recouvrance/);
  assert.match(cableCar.description, /Service interrompu de 10h45 à 11h45/);
  const arsenal = alerts.find((alert) => /Arsenal/.test(alert.header));
  assert.deepEqual([arsenal.routeIds, arsenal.effect], [['26', '27', '28'], 4]);
  assert.match(arsenal.url, /^https:\/\/www\.bibus\.fr\/deviation\/[0-9a-f-]+\.pdf$/);
  const holidays = alerts.find((alert) => /Fêtes de fin d/.test(alert.header));
  assert.ok(holidays.routeIds.includes('A') && holidays.routeIds.includes('02'));
});

test('cancelled trips, skipped stops, effects; garbage refused', () => {
  const feed = decodeFeed(
    encodeFeed({
      tripUpdates: [
        { tripId: '1', routeId: 'A', cancelled: true },
        {
          tripId: '2',
          routeId: '02',
          directionId: 1,
          stops: [
            { stopId: 'MOULIN_1', time: 1796330100, delay: -30 },
            { stopId: 'MOULIN_2', skipped: true },
          ],
        },
      ],
      alerts: [{ id: 'a', routeIds: ['C'], stopIds: ['J.MOULIN'], effect: 1, url: 'https://x.fr' }],
    }),
  );
  assert.equal(feed.tripUpdates[0].cancelled, true);
  const [arrival, skipped] = feed.tripUpdates[1].stops;
  assert.deepEqual(arrival.departure, { delay: -30, time: 1796330100 });
  assert.equal(skipped.skipped, true);
  assert.equal(feed.tripUpdates[1].directionId, 1);
  assert.deepEqual(
    [feed.alerts[0].effect, feed.alerts[0].stopIds, feed.alerts[0].url],
    [1, ['J.MOULIN'], 'https://x.fr'],
  );
  assert.throws(() => decodeFeed(Buffer.from('<html>Bad Gateway</html>')), { kind: 'invalid' });
  assert.throws(() => decodeFeed(Buffer.alloc(0)), { kind: 'invalid' });
});
