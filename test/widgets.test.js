// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  buildTrafficWidget,
  messageContent,
  readCount,
  routeValue,
  shortDate,
  dateText,
  BOARD_COUNT,
} from '../src/widgets.js';
import { parseTraffic, lineTraffic } from '../src/traffic.js';
import { LANGUAGES } from '../src/i18n.js';
import { NOW, TZ, passage, rawAlert, fixturePassages } from './helpers/fixtures.js';

const MOULIN = await fixturePassages('Jean Moulin');
const GARES = await fixturePassages('Gares');
const line = (id, name, mode = 'bus') => ({ id, name, mode });

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

test('departures widget: one compact row per route, soonest first, in every language', () => {
  for (const language of LANGUAGES) {
    const content = buildDeparturesWidget({
      title: 'Jean Moulin',
      passages: MOULIN,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    });
    assertValid(content, language);
    const [heading, caption, status] = content.components;
    assert.equal(heading.text, 'Jean Moulin');
    assert.match(caption.text, /^Bibus · .*21:30/);
    assert.equal(status.items.length, 5);
  }
  const fr = buildDeparturesWidget({
    title: 'Jean Moulin',
    passages: MOULIN,
    readAt: NOW,
    count: 4,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    fr.components[2].items.map((item) => [item.label, item.value]),
    [
      ['2 → Technopôle', '3 min · 31 min'],
      ['C → Ateliers', '9 min · 19 min'],
      ['2 → P de Commerce via Liberté', '15 min · 47 min'],
      ['N1 → BREST Le Bergot', 'demain 04:49'],
    ],
  );
});

test('departures widget: a cancelled trip and a late one colour their row', () => {
  const passages = [
    passage({ time: '21:35', cancelled: true, trip: 'C1' }),
    passage({ time: '21:43', trip: 'C2' }),
    passage({ time: '21:33', line: 'B', destination: 'CHU La Cavale', delay: 6 }),
    passage({ time: '21:37', line: '2', destination: 'Technopôle' }),
  ].sort((a, b) => a.at - b.at);
  const content = buildDeparturesWidget({
    title: 'Liberté',
    passages,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'troubled');
  assert.deepEqual(
    content.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['2 → Technopôle', '6 min', 'success'],
      ['B → CHU La Cavale', '8 min', 'warning'],
      ['A → Porte Plouzané', 'supprimé 21:35 · 12 min', 'warning'],
    ],
  );
});

test('departures widget: the two next trips, the cancellations of the hour, the colour of what is shown', () => {
  const rows = (passages) =>
    buildDeparturesWidget({
      title: 'Liberté',
      passages: passages.sort((a, b) => a.at - b.at),
      readAt: NOW,
      count: 6,
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    }).components[2].items.map((item) => [item.label, item.value, item.color]);
  // A short destination: room for two trips and a cancellation.
  const short = (fields) => passage({ destination: 'Gares', ...fields });
  // A cancellation after the two next trips is shown: it explains the orange.
  assert.deepEqual(
    rows([
      short({ time: '21:37' }),
      short({ time: '21:47' }),
      short({ time: '21:57', cancelled: true }),
    ]),
    [['A → Gares', '6 min · 16 min · supprimé 21:57', 'warning']],
  );
  // A cancellation between two trips does not hide the second one.
  assert.deepEqual(
    rows([
      short({ time: '21:37' }),
      short({ time: '21:47', cancelled: true }),
      short({ time: '21:57' }),
    ]),
    [['A → Gares', '6 min · supprimé 21:47 · 26 min', 'warning']],
  );
  // Beyond the hour, the same service day: still two trips.
  assert.deepEqual(rows([short({ time: '23:55' }), short({ time: '24:05' })]), [
    ['A → Gares', '23:55 · 00:05', 'success'],
  ]);
  // Too long for one line: the trip after the next goes first, then the
  // latest cancellations; the next trip that runs always stays.
  const far = (fields) => passage({ destination: 'Porte Guipavas', ...fields });
  assert.deepEqual(
    rows([
      far({ time: '21:34', cancelled: true }),
      far({ time: '21:35', cancelled: true }),
      far({ time: '21:38' }),
      far({ time: '21:52' }),
    ]),
    [['A → Porte Guipavas', 'supprimé 21:34 · 7 min', 'warning']],
  );
  // A row cut down to its next trip is no longer orange for what it hides.
  const longest = (fields) =>
    passage({
      destination: 'LE RELECQ KERHUON Kerjean via Palaren et Zone de Kergaradec',
      ...fields,
    });
  assert.deepEqual(
    rows([longest({ time: '21:35', cancelled: true }), longest({ time: '21:38' })]).map(
      ([, value, color]) => [value, color],
    ),
    [['7 min', 'success']],
  );
});

test('departures widget: times beyond an hour, nothing announced', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const late = [passage({ time: '21:37' }), passage({ time: '24:10', realtime: false })];
  assert.equal(routeValue(late, options), '6 min · 00:10');
  // A night passage of the same service day stays a plain time; the next
  // service day says its day, and only the next passage is shown then.
  assert.equal(routeValue([passage({ time: '24:30' })], options), '00:30');
  const timetable = (time) => passage({ time, realtime: false });
  const morning = buildDeparturesWidget({
    title: 'Brasserie',
    passages: [timetable('28:50'), timetable('29:20')],
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(morning, 'tomorrow');
  assert.equal(morning.components[2].items[0].value, 'demain 04:50');
  assert.equal(routeValue([timetable('53:10')], options), 'Sat 05:10');
  const empty = buildDeparturesWidget({
    title: 'Brasserie',
    passages: [],
    readAt: NOW,
    count: 6,
    language: 'de',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(empty, 'empty');
  assert.equal(
    empty.components[1].text,
    'Keine Abfahrt angekündigt. Bibus · aktualisiert um 21:30.',
  );
  assert.equal(empty.ttl_seconds, 300);
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      { title: 'Jean Moulin', label: 'Jean Moulin', passages: MOULIN, readAt: NOW },
      { title: 'Gares', label: 'Gares', passages: GARES, readAt: NOW - 60000 },
      { title: 'Brasserie', label: 'Brasserie', passages: [], readAt: NOW },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  assert.equal(heading.text, 'Jean Moulin · Gares · Brasserie');
  assert.equal(caption.text, 'Bibus');
  assert.equal(status.items[0].icon, 'map-pin');
  assert.equal(status.items[0].value, 'lu à 21:30');
  const gares = status.items.findIndex((item) => item.label === 'Gares');
  assert.deepEqual(
    status.items.slice(gares, gares + 4).map((item) => [item.label, item.value]),
    [
      ['Gares', 'lu à 21:29'],
      ['B → CHU La Cavale', '10 min · 32 min'],
      ['D → Lambézellec', '14 min · 33 min'],
      ['Brasserie', 'Aucun passage annoncé'],
    ],
  );
  assert.equal(status.items.at(-1).value, 'Aucun passage annoncé');
  assert.ok(status.items.length <= 10);
});

test('traffic widget: states, messages under way and coming, in every language', () => {
  const traffic = parseTraffic({
    alerts: [
      rawAlert(),
      rawAlert({
        id: 'bridge',
        routeIds: ['C'],
        effect: 6,
        header: '🚠Ligne C - Levée du Pont de Recouvrance',
        description: '❌ Service interrompu de 10h45 à 11h45',
        url: 'https://www.bibus.fr/deviation/info.pdf',
      }),
      rawAlert({
        id: 'duquesne',
        routeIds: ['02'],
        header: 'TR/L02/Dev/ CODE',
        description:
          'Travaux rue Duquesne : la ligne 2 est déviée. Arrêts non desservis : "Duquesne" et "Jean Moulin".',
        periods: [{ start: NOW / 1000 + 2 * 86400, end: NOW / 1000 + 2 * 86400 + 5 * 3600 }],
      }),
      rawAlert({
        id: 'cut',
        routeIds: ['A'],
        effect: 1,
        header: '🚋 Ligne A - Interruption entre Recouvrance et Château',
        description: 'Aucun tram entre Recouvrance et Château.',
        periods: [{ start: 1796320800, end: 1796342400 }],
      }),
    ],
  });
  const lines = [
    line('A', 'A', 'tram'),
    line('B', 'B', 'tram'),
    line('C', 'C', 'cable'),
    line('02', '2'),
    line('D', 'D'),
  ].map((entry) => ({ line: entry, traffic: lineTraffic(traffic, entry.id, NOW) }));
  for (const language of LANGUAGES) {
    const content = buildTrafficWidget({ lines, readAt: NOW, language, now: NOW, timeZone: TZ });
    assertValid(content, language);
  }
  const fr = buildTrafficWidget({ lines, readAt: NOW, language: 'fr', now: NOW, timeZone: TZ });
  const [heading, status, cards, caption] = fr.components;
  assert.equal(heading.text, 'Trafic Bibus');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['Tram A', 'Trafic très perturbé', 'danger'],
      ['Tram B', 'Trafic perturbé', 'warning'],
      ['Téléphérique C', 'Info trafic', 'info'],
      ['Ligne 2', 'Trafic normal', 'success'],
      ['Ligne D', 'Trafic normal', 'success'],
    ],
  );
  // Under way, the heaviest first, then the coming ones, with their period.
  assert.deepEqual(
    cards.items.map((item) => [item.title, item.badge.text, item.subtitle]),
    [
      [
        'Ligne A - Interruption entre Recouvrance et Château',
        'Tram A',
        'Forte perturbation · 19:00 → 04/12 01:00',
      ],
      ['Ligne B - Travaux secteur Gares', 'Tram B', 'Perturbation · 20:30 → 04/12 00:30'],
      [
        'Ligne C - Levée du Pont de Recouvrance',
        'Téléphérique C',
        'Information · 20:30 → 04/12 00:30',
      ],
      [
        'Travaux rue Duquesne : la ligne 2 est déviée.',
        'Ligne 2',
        'À venir · 05/12 21:30 → 06/12 02:30',
      ],
    ],
  );
  assert.match(cards.items[1].description, /pas desservies/);
  assert.equal(cards.items[2].links[0].url, 'https://www.bibus.fr/deviation/info.pdf');
  assert.equal(caption.text, 'Bibus · mis à jour à 21:30');
  // Nothing to say.
  const calm = buildTrafficWidget({
    lines: [lines[4]],
    readAt: NOW,
    language: 'es',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(calm, 'calm');
  assert.equal(
    calm.components[2].text,
    'Ningún aviso de tráfico para estas líneas. Bibus · actualizado a las 21:30.',
  );
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
  assert.equal(shortDate(Date.parse('2026-12-31T22:59:00Z'), TZ), '31/12');
  assert.equal(shortDate(null, TZ), '');
  assert.equal(dateText(Date.parse('2026-12-03T15:48:00Z'), NOW, TZ), '16:48');
  assert.equal(dateText(Date.parse('2026-12-02T20:31:00Z'), NOW, TZ), '02/12 21:31');
  assert.equal(dateText(null, NOW, TZ), '');
});
