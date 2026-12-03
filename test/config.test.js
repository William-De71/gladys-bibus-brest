import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeConfig,
  readLanguage,
  readInterval,
  parseLines,
  parseAddedStops,
  DEFAULT_INTERVAL,
  MAX_ADDED_STOPS,
} from '../src/config.js';

test('stops, lines, interval and language from the raw config', () => {
  const config = normalizeConfig({
    stop_1: ' Liberté ',
    stop_1_line: 'A',
    stop_1_direction: 'Porte Plouzané',
    stop_2: '',
    stop_3: 'jean moulin',
    lines: 'B, C ; n1, b',
    interval: '30',
    language: 'de',
  });
  assert.deepEqual(config, {
    stops: [
      { slot: 1, stop: 'Liberté', line: 'A', direction: 'Porte Plouzané' },
      { slot: 3, stop: 'jean moulin', line: '', direction: '' },
    ],
    addedStops: [],
    lines: ['B', 'C', 'n1'],
    interval: 30,
    language: 'de',
  });
  assert.deepEqual(normalizeConfig(null), {
    stops: [],
    addedStops: [],
    lines: [],
    interval: DEFAULT_INTERVAL,
    language: 'auto',
  });
});

test('bounds: six lines, the intervals offered, the stored language', () => {
  assert.equal(parseLines('1,2,3,4,5,6,7,8').length, 6);
  assert.deepEqual(parseLines(undefined), []);
  assert.equal(readInterval(45), DEFAULT_INTERVAL);
  assert.equal(readInterval(300), 300);
  assert.equal(readLanguage({ last_language: 'es' }, 'fr'), 'es');
  assert.equal(readLanguage({ last_language: 'español' }, 'fr'), 'fr');
  assert.equal(readLanguage(undefined, 'en'), 'en');
});

test('the stops added with the buttons follow the three of the form', () => {
  const added = [
    { stop: 'liberte', line: 'A', direction: '' },
    { stop: ' Brasserie-2 ', line: '', direction: 'Strasbourg' },
    { stop: '', line: '13' },
    'Gares',
  ];
  const config = normalizeConfig({ stop_2: 'Gares', added_stops: added });
  assert.deepEqual(config.stops, [
    { slot: 2, stop: 'Gares', line: '', direction: '' },
    { slot: null, added: 1, stop: 'liberte', line: 'A', direction: '' },
    { slot: null, added: 2, stop: 'Brasserie-2', line: '', direction: 'Strasbourg' },
  ]);
  assert.equal(config.addedStops.length, 2);
  // Stored as JSON text by an older core: read the same.
  assert.deepEqual(parseAddedStops(JSON.stringify(added)), config.addedStops);
  assert.deepEqual(parseAddedStops('not json'), []);
  assert.deepEqual(parseAddedStops(undefined), []);
  const many = Array.from({ length: 20 }, (_, n) => ({ stop: `S${n}` }));
  assert.equal(parseAddedStops(many).length, MAX_ADDED_STOPS);
});
