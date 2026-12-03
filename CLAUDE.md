# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for Bibus, the trams (A, B),
cable car (C) and buses of Brest métropole (operated by RD Brest, RATP Dev):
a Node.js service (Node 22+, ESM, no
build step) that runs in its own sandboxed Docker container and talks to
Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It reads the official open data of Bibus (no
key, Licence Ouverte 2.0): the timetable (GTFS zip, through the stable link
of data.gouv.fr, kept in /data and asked again daily with
If-Modified-Since), the GTFS-RT trip updates of the whole network
(`proxy.transport.data.gouv.fr/resource/bibus-brest-gtfs-rt-trip-update`, one
request for every followed stop) and the GTFS-RT service alerts
(`notify.ratpdev.com/api/networks/RD%20BREST/alerts/gtfsrt`). The passages of the followed stops —
three in the form, up to 10 more added with the "Add a stop" button — come
from the timetable corrected by the real time.
Transport: cloud only.
Dataset: https://transport.data.gouv.fr/datasets/horaires-theoriques-et-temps-reel-des-bus-et-tramways-circulant-sur-le-territoire-de-brest-metropole

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the timers
src/bibus-api.js      HTTP client of the open data of Bibus: GTFS (304), feeds, errors
src/gtfs.js             the GTFS zip (central directory + zlib, stop_times streamed) and its CSV
src/gtfs-rt.js          a GTFS Realtime (Protocol Buffers) decoder, without dependency
src/network.js          lines (tram, cable car, bus), stops (platforms of one name in one place), the timetable
src/departures.js       timetable + trip updates -> passages (real time, delay, cancelled)
src/traffic.js          alerts -> messages (title, periods, weight), the state of a line
src/events.js           scene trigger transitions, payloads, scene action outputs
src/device.js           the stop and line devices and their states
src/widgets.js          departures and traffic dashboard widgets
src/store.js            /data/bibus-brest.json: network, `seen` (the zip: /data/bibus-brest-gtfs.zip)
src/time.js             Paris wall-clock times, times of day (TZ), the service day
src/config.js           configuration (three stops + `added_stops`, lines, interval, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/fixtures/          real open data of Bibus, reduced (Licence Ouverte 2.0): GTFS files, two feeds
test/helpers/           the fake Bibus: a zip writer, a GTFS-RT encoder, fetch
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids (`stop:<stop code>_<line name>_<direction>`, e.g.
  `stop:liberte_a_porte-gouesnou`, `line:<line name>`, e.g. `line:a`, `line:2`;
  the stop code is the slug of the stop name, another place of the same slug
  gets "-2", "-3"… in the order of its smallest platform id),
  feature `category` / `type` / `unit` / `min` / `max` / `step`, the keys of
  `config_schema`, `actions`, the widgets and their settings, scene triggers
  (fields, options, variables) and scene actions (fields, outputs), and the
  internal config keys `added_stops` (`[{ stop, line, direction }]`, stored as
  stop codes and route ids) and `last_language`. `test/structure.test.js`
  compares them to `test/fixtures/discovery.baseline.json`: never update the
  baseline to make a test pass without a documented migration.
- **Category / type pairs.** The next passage and the line traffic are `text`
  / `text`, the waits and the delay `duration` / `integer` in minutes (0-180,
  0-120), the count of messages `counter-sensor` / `integer` (0-20). Without a
  passage the waits are not published (a 0 would announce a bus now); without
  real time the delay is not published.
- **`should_poll` stays false**: the integration reads on its own timer — the
  trip updates of the network in ONE request for every followed stop every
  `interval` (30 s to 5 min, 1 min by default; 10 min while no stop announces
  anything in the next half hour); the alerts every 5 min; the timetable
  daily after 04:00 (If-Modified-Since: 304 when unchanged). A widget or a
  scene action reuses a reading of less than 90 s.
- **Memory.** The container has 256 MB: stop_times.txt (8 MB inflated, from a 2.1 MB zip) is
  inflated as a stream and scanned line by line, never held whole, and only
  the rows of the followed platforms are kept; the heap is bounded in the
  Dockerfile (measure a real reading: `docker run -m 256m`).
  The timetable of the stops lives in memory only (eight service days),
  rebuilt from the zip each day and when a stop is added.
- **Times.** GTFS times count from the noon of the service day in Paris minus
  12 hours (`serviceStart()`), beyond 24:00 after midnight; GTFS-RT times are
  Unix seconds. Never parse a GTFS time as a wall-clock time.
- **Real time.** A trip update is matched by trip id (the GTFS and the
  GTFS-RT share them; the feed has no start_date), a platform by its id and
  the estimate closest to the timetable: the stop_sequence of Bibus cannot be
  trusted (a platform comes back several times under other numbers). Bibus
  sends times without `delay`: the delay is the estimate minus the timetable.
  Bibus drops the platforms a vehicle has left: a platform missing from a trip
  update of the same run is `passed` (the passage is left out, an early
  vehicle is not announced again). A platform without an estimate otherwise
  takes the delay of the platform before it when the feed sends delays. A
  cancelled trip or a skipped platform is a cancelled passage (left out of the
  waits, shown in the widget, fired once by `departure_cancelled`). Without a
  trip update, the timetable only (say it: "(timetable)"); the cable car C
  has no real time. Never invent a delay.
- **Traffic.** The state of a line is its heaviest alert under way: by its
  effect when set, else by its words (`traffic.js`); `normal` without one.
  Words of a stop ("interrompu", "hors service") raise a disrupted effect to
  major; MODIFIED_SERVICE (6) stays information: Bibus sends it for the
  lifting of the Recouvrance bridge, announced over two days for a one-hour
  break. The emojis of Bibus leave the titles (they stay in the texts); the
  alerts often link a PDF of the diversion on bibus.fr. An alert counts during one of its periods; one
  starting in the next three days is "coming". A header that reads as a code
  gives way to the first sentence of the description.
- **Lines and headsigns.** Route types 0 tram (A, B), 6 the cable car (C), 3
  bus; the lines follow the `route_sort_order` of Bibus (A, B, C, D, 2…). A
  call with pickup_type 2 is on demand (TAD Bibus: the rider phones first): it
  is never a departure, and a line on demand only (91 to 97) is left out.
  Headsigns "Aller" / "Retour" become the last stop (`gtfs.js`). Lines are
  typed "A", "tram A", "2", "02", "ligne 2", "N1", "S40", "téléphérique".
  Route ids are "A", "02": devices use the line name ("2"), never the route
  id. The traffic widget shows the trams and the cable car by default.
- **Events once.** `seen` (in /data) remembers the reminders fired and the
  cancellations reported per stop, the state and messages of each followed
  line. The first reading of a stop or a line is a baseline: nothing fires. A
  scene action or a widget never fires an event.
- **Data licence.** Licence Ouverte 2.0: keep "Bibus" and the time of the
  reading visible in the widgets, and the credit (Bibus, Brest métropole) in
  the README, the docs and NOTICE.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Names of stops, destinations and the
  traffic messages stay in French.
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `gladys_version` is `>=5.3.0` (widgets, scene triggers, catalog
  `keywords` and `countries`). Transport: `["cloud"]`. No permission, no
  secret.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (the fake API of
  `test/helpers/fixtures.js`).
