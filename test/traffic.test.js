import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  plainText,
  withoutPictographs,
  titleOf,
  linkOf,
  readableHeader,
  alertState,
  messageOf,
  parseTraffic,
  messageAt,
  lineTraffic,
  seriousMessages,
} from '../src/traffic.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import { ALERTS, NOW, rawAlert } from './helpers/fixtures.js';

const HOUR = 3600;
const now = NOW / 1000;

test('texts: plain, a title, a link', () => {
  assert.equal(plainText(' Ligne 6 <br/>déviée\r\n\n  ce soir '), 'Ligne 6\ndéviée\nce soir');
  assert.equal(
    titleOf('', 'La ligne 2 est déviée par le pont de l’Harteloire. Arrêts non desservis…'),
    'La ligne 2 est déviée par le pont de l’Harteloire.',
  );
  assert.equal(
    linkOf('https://www.bibus.fr/deviation/a b.pdf'),
    'https://www.bibus.fr/deviation/a%20b.pdf',
  );
  assert.equal(linkOf('http://insecure.fr'), '');
  // A header that reads as an internal code gives way to the text; dates do not.
  assert.equal(readableHeader('    TR/L17/Dev/ TRL17Dev- 17DEV  2 SENSRUGBY'), false);
  assert.equal(readableHeader('Ligne S66 - Travaux secteur Keraudren du 23/11 au 4/12'), true);
});

test('the pictographs of Bibus leave the titles', () => {
  assert.equal(
    withoutPictographs('🚍 Ligne 16 - Déviation de nuit - secteur Prat Pip '),
    'Ligne 16 - Déviation de nuit - secteur Prat Pip',
  );
  assert.equal(
    withoutPictographs('🔄️Maj à 7h10 🚌Ligne 2 - Déviation prolongée 4 moulins'),
    'Maj à 7h10 Ligne 2 - Déviation prolongée 4 moulins',
  );
  assert.equal(
    withoutPictographs('🌉🚌Ligne 2 : levée du Pont Recouvrance'),
    'Ligne 2 : levée du Pont Recouvrance',
  );
  assert.equal(withoutPictographs('🚧 - Travaux'), 'Travaux');
  // Digits, letters and accents stay.
  assert.equal(withoutPictographs('Ligne A : 4/12, 10h30'), 'Ligne A : 4/12, 10h30');
  // In the text, they stay: they mark the lines.
  const message = messageOf(rawAlert());
  assert.equal(message.title, 'Ligne B - Travaux secteur Gares');
  assert.match(message.text, /^🚋 Ligne B\n🚧 Travaux secteur Gares\n/);
});

test('the weight of an alert: its effect, its severity, else its words', () => {
  const state = (fields, text = '') => alertState(rawAlert(fields), text);
  assert.equal(state({ effect: 1 }), 'major');
  assert.equal(state({ effect: 4 }), 'disrupted');
  assert.equal(state({ effect: 6 }), 'info');
  assert.equal(state({ severity: 4 }), 'major');
  // An interruption sent as a detour or a reduced service is major.
  assert.equal(state({ effect: 4 }, 'Service interrompu entre Recouvrance et Château.'), 'major');
  assert.equal(state({ effect: 2 }, 'Le téléphérique est indisponible.'), 'major');
  assert.equal(state({ effect: 2 }, 'La ligne 6 est limitée à Fort Montbarey.'), 'disrupted');
  // A short break announced over two days (MODIFIED_SERVICE) stays information.
  assert.equal(state({ effect: 6 }, '❌ Service interrompu de 10h45 à 11h45'), 'info');
  assert.equal(state({}, 'Aucun tram entre Recouvrance et Château.'), 'major');
  assert.equal(state({}, 'Pas de téléphérique ce matin.'), 'major');
  assert.equal(state({}, 'La ligne 2 est déviée.'), 'disrupted');
  assert.equal(state({}, 'Arrêts non desservis dans les 2 sens.'), 'disrupted');
  assert.equal(state({}, 'Nouvel arrêt Kerbonne Eglise.'), 'info');
});

test('the real alerts of Bibus: the bridge lifted, works under way', () => {
  const traffic = parseTraffic(decodeFeed(ALERTS));
  assert.equal(traffic.messages.length, 30);
  // The cable car stops one hour on Friday: information, no emoji in the title.
  assert.deepEqual(
    traffic.messages.find((message) => message.id.startsWith('7da0aa4f')),
    {
      id: '7da0aa4f-0381-4932-bed7-affc1124109d',
      lineIds: ['C'],
      state: 'info',
      title: 'Ligne C - Levée du Pont de Recouvrance le vendredi 4/12',
      text: traffic.messages.find((message) => message.id.startsWith('7da0aa4f')).text,
      url: '',
      periods: [{ start: 1796206800000, end: 1796382000000 }],
      hours: '',
    },
  );
  assert.ok(traffic.messages.every((message) => !/\p{Extended_Pictographic}/u.test(message.title)));
  const cableCar = lineTraffic(traffic, 'C', NOW);
  assert.deepEqual([cableCar.state, cableCar.since], ['info', null]);
  const line2 = lineTraffic(traffic, '02', NOW);
  assert.deepEqual([line2.state, line2.since], ['disrupted', 1795681740000]);
  assert.deepEqual(
    line2.messages.map((message) => message.title),
    [
      'Ligne 2 - Prolongation - Déviation rue Anatole France',
      'Ligne 2 - Arrêt Duquesne',
      'Maj à 7h10 Ligne 2 - Déviation prolongée 4 moulins',
      'Ligne 2 : levée du Pont Recouvrance le vendredi 4/12',
    ],
  );
  // The map of the diversion: a PDF on bibus.fr.
  const night = lineTraffic(traffic, 'N1', NOW);
  assert.equal(night.state, 'disrupted');
  assert.match(night.messages[0].url, /^https:\/\/www\.bibus\.fr\/deviation\/.+\.pdf$/);
  assert.deepEqual(night.messages[0].lineIds, ['N1', 'N2']);
  // The B is normal tonight; the end-of-year message starts in two days.
  const tramB = lineTraffic(traffic, 'B', NOW);
  assert.deepEqual(
    [tramB.state, tramB.messages, tramB.upcoming.map((m) => [m.title, m.start])],
    ['normal', [], [['Fêtes de fin d’année : profitez du réseau Bibus !', 1796441400000]]],
  );
  assert.deepEqual(lineTraffic(traffic, '22', NOW), {
    state: 'normal',
    since: null,
    messages: [],
    upcoming: [],
  });
});

test('a platform alert concerns the lines calling there', () => {
  const message = messageOf(rawAlert({ routeIds: [], stopIds: ['MOULIN_2'] }), (stopId) =>
    stopId === 'MOULIN_2' ? ['02', 'N1', 'N2'] : [],
  );
  assert.deepEqual(message.lineIds, ['02', 'N1', 'N2']);
  // No line at all: dropped.
  assert.deepEqual(parseTraffic({ alerts: [rawAlert({ routeIds: [] })] }).messages, []);
});

test('periods: under way, coming, over; the state of a line', () => {
  const base = messageOf(rawAlert());
  assert.equal(messageAt(base, NOW).coming, false);
  assert.equal(messageAt({ ...base, periods: [] }, NOW).start, null);
  assert.equal(
    messageAt(
      { ...base, periods: [{ start: (now - 5 * HOUR) * 1000, end: (now - HOUR) * 1000 }] },
      NOW,
    ),
    null,
  );
  const traffic = parseTraffic({
    alerts: [
      rawAlert({ id: 'detour' }),
      rawAlert({ id: 'cut', effect: 1, periods: [{ start: now - 600, end: null }] }),
      rawAlert({
        id: 'soon',
        header: 'Concert à l’Arena',
        description: 'Desserte renforcée.',
        periods: [{ start: now + 24 * HOUR, end: now + 28 * HOUR }],
      }),
      rawAlert({ id: 'later', periods: [{ start: now + 5 * 24 * HOUR, end: null }] }),
    ],
  });
  const line = lineTraffic(traffic, 'B', NOW);
  assert.equal(line.state, 'major');
  assert.equal(line.since, NOW - 600000);
  assert.deepEqual(
    line.messages.map((m) => m.id),
    ['cut', 'detour'],
  );
  assert.deepEqual(
    line.upcoming.map((m) => m.id),
    ['soon'],
  );
  assert.equal(seriousMessages(line).length, 2);
  assert.equal(lineTraffic(traffic, 'A', NOW).state, 'normal');
  assert.equal(lineTraffic(null, 'B', NOW).state, 'unknown');
  const info = parseTraffic({ alerts: [rawAlert({ effect: 6 })] });
  assert.deepEqual(
    [lineTraffic(info, 'B', NOW).state, lineTraffic(info, 'B', NOW).since],
    ['info', null],
  );
});
