// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The two widgets on a real Thursday evening in Brest: the open data of
// Bibus read on 2026-12-03 at 21:30 and kept in test/fixtures (the GTFS of
// Jean Moulin, the trip updates and the alerts of that minute) go through the
// real code (src/gtfs.js, src/departures.js, src/traffic.js) and the real
// widget builders (src/widgets.js). One thing is added to show what the
// departures widget does: the second bus 2 towards Technopôle is marked
// cancelled (no trip was cancelled at Jean Moulin that evening). The traffic
// widget shows the real alerts: the diversion of line 2 rue Anatole France,
// the lifting of the Recouvrance bridge on the tram A and the cable car C.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget, buildTrafficWidget } = await load('src/widgets.js');
const { parseTraffic, lineTraffic } = await load('src/traffic.js');
const { LANGUAGES } = await load('src/i18n.js');
const { NOW, TZ, fixturePassages, ALERTS } = await load('test/helpers/fixtures.js');
const { decodeFeed } = await load('src/gtfs-rt.js');
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));

const passages = await fixturePassages('Jean Moulin');
// The second bus 2 towards Technopôle cancelled (added, see above).
const technopole = passages.filter((p) => p.line === '2' && p.destination === 'Technopôle');
if (technopole[1]) {
  technopole[1].cancelled = true;
}
const traffic = parseTraffic(decodeFeed(ALERTS));
const LINES = [
  { id: 'A', name: 'A', mode: 'tram' },
  { id: 'B', name: 'B', mode: 'tram' },
  { id: 'C', name: 'C', mode: 'cable' },
  { id: '02', name: '2', mode: 'bus' },
  { id: '04', name: '4', mode: 'bus' },
  { id: '17', name: '17', mode: 'bus' },
];
const lines = LINES.map((line) => ({ line, traffic: lineTraffic(traffic, line.id, NOW) }));

const contents = {};
for (const language of LANGUAGES) {
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Jean Moulin',
      passages,
      readAt: NOW,
      count: 8,
      language,
      now: NOW,
      timeZone: TZ,
    }),
    traffic: buildTrafficWidget({
      lines,
      readAt: NOW - 2 * 60 * 1000,
      language,
      now: NOW,
      timeZone: TZ,
    }),
  };
}
const widgets = Object.fromEntries(
  manifest.widgets.map((w) => [w.key, { icon: w.icon, label: w.label }]),
);
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
