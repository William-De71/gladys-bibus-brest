# Gladys Bibus Brest

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-bibus-brest?sort=semver)](https://github.com/William-De71/gladys-bibus-brest/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-bibus-brest/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-bibus-brest/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Bibus Brest für Gladys Assistant](cover.jpg)

Externe Integration für [Gladys Assistant](https://gladysassistant.com) für **Bibus**, die Trams, die Seilbahn und die Busse von Brest: die nächsten Abfahrten an deinen Haltestellen, in Echtzeit korrigiert, mit ihrer Verspätung und den ausgefallenen Fahrten, und die Verkehrslage deiner Linien, mit Szenen und Dashboard-Widgets. Sie liest die offiziellen Open Data von Bibus (GTFS und GTFS-RT), ohne Konto und ohne Schlüssel.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, weder mit Bibus, RATP Dev noch Brest métropole verbunden oder von ihnen unterstützt.

## Funktionen

- **Ein Gerät pro verfolgter Haltestelle** (drei im Formular, bis zu 10 weitere mit der Schaltfläche **Haltestelle hinzufügen**), per Name oder Bahnsteigkennung eingegeben und nach **Linie** und **Richtung** gefiltert: nächste Abfahrt, Wartezeit der nächsten zwei Abfahrten, Verspätung der nächsten.
- **Ein Gerät pro verfolgter Linie** (bis zu sechs), Trams, Seilbahn und Busse: ihr Verkehrszustand (normal, Verkehrsinformation, gestört, stark gestört) nach den Meldungen von Bibus und die laufenden Meldungen.
- **Echtzeit**: geschätzte Zeit und Verspätung kurz vor der Abfahrt der Fahrt, sonst der Fahrplan (als solcher gekennzeichnet), ausgefallene Fahrten und nicht bediente Haltestellen; ein Fahrzeug, das die Haltestelle verlassen hat, wird nicht mehr angekündigt. Die Seilbahn C hat keine Echtzeit (nur der Fahrplan); die Rufbuslinien (91 bis 97) werden nicht angeboten.
- **5 Szenen-Auslöser**, **2 Szenen-Aktionen** und **2 Dashboard-Widgets** (unten).
- **Eine einzige Anfrage für alle verfolgten Haltestellen**: die Echtzeit des ganzen Netzes standardmäßig jede Minute (30 s bis 5 min, nachts alle 10 min, wenn nichts angekündigt ist), die Meldungen alle 5 Minuten, der Fahrplan einmal am Tag und nur, wenn er sich geändert hat (in `/data` gespeichert).
- Konfigurationsschaltflächen: Verbindung testen, Haltestelle suchen (Bahnsteigkennungen, Linien), Haltestellen hinzufügen / entfernen / auflisten, Diagnose.
- Vier Sprachen überall: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der die Open Data von Bibus über das Internet liest (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-bibus-brest container]
  I -->|HTTPS, no key| A[www.data.gouv.fr<br/>GTFS zip]
  I -->|HTTPS, no key| R[proxy.transport.data.gouv.fr<br/>notify.ratpdev.com<br/>trip updates, alerts]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

Beim Start lädt die Integration den Fahrplan (das GTFS-Zip, 2,1 MB, über den festen Link von data.gouv.fr) herunter und speichert ihn in `/data`; an den folgenden Tagen fragt sie ihn mit `If-Modified-Since` erneut ab und lädt nur eine neue Version herunter. Sie liest die Linien (`routes.txt`: die Trams A und B, die Seilbahn C und die Busse, in der Reihenfolge von Bibus; die Rufbuslinien 91 bis 97 bleiben außen vor) und fasst die Bahnsteige eines Namens an einem Ort zu einer Haltestelle zusammen (`stops.txt`: „Liberté“ vereint die Bahnsteige beider Richtungen; „Brasserie“ gibt es an zwei Orten, also zwei Haltestellen). Dann löst sie deine Eingaben auf: „tram a“ ist die Linie `A`, „2“ der Bus `02`, „liberte“ die Haltestelle Liberté, „LIBE_TA“ die Haltestelle dieses Bahnsteigs. Aus dem Zip zieht sie die Abfahrten der verfolgten Haltestellen über acht Tage (`stop_times.txt` wird als Strom entpackt und Zeile für Zeile gelesen, ohne seine 8 MB je im Speicher zu halten). Mit ihrem eigenen Timer liest sie die Fahrtaktualisierungen des ganzen Netzes (eine Anfrage, egal wie viele Haltestellen) und korrigiert jede Abfahrt ihrer Fahrt mit der Schätzung des Bahnsteigs (Bibus sendet Zeiten ohne Verspätung und entfernt die schon bedienten Bahnsteige); alle 5 Minuten liest sie die Meldungen. Jede Lesung wird mit der vorherigen verglichen, um die Szenen-Auslöser zu feuern.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Open data of Bibus
  I->>A: GTFS zip (once a day, If-Modified-Since)
  I->>G: discovered devices (stops, lines)
  U->>G: creates "Bibus Liberté (A → Porte Gouesnou)"
  G->>I: device-created
  loop every minute (real time), 5 minutes (alerts)
    I->>A: trip updates (whole network), alerts
    A-->>I: GTFS-RT feeds
    I->>G: states (next departure, waits, delay, traffic)
    I->>G: scene events (leaving soon, cancelled, disrupted, new message…)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transport

Nur Cloud (`"transports": ["cloud"]`): Der Katalog zeigt das Cloud-Abzeichen. Die Integration kontaktiert `www.data.gouv.fr` und den Dateispeicher von RATP Dev (Fahrplan), `proxy.transport.data.gouv.fr` (Echtzeit) und `notify.ratpdev.com` (Meldungen). Es gibt keinen lokalen Zugang, daher keine Schaltfläche „Lokale Verbindung bevorzugen“.

## Geräte und Funktionen

| Gerät                         | Funktion                           | Kategorie / Typ              | Werte                                                       |
| ----------------------------- | ---------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| Bibus \<Haltestelle\>         | Nächste Abfahrt                    | `text` / `text`              | „A → Porte Gouesnou · 3 Min. (+2 Min. Verspätung)“          |
| Bibus \<Haltestelle\>         | Wartezeit, Wartezeit der folgenden | `duration` / `integer`       | 0 … 180 Min.                                                |
| Bibus \<Haltestelle\>         | Verspätung der nächsten Abfahrt    | `duration` / `integer`       | 0 … 120 Min.                                                |
| Bibus Tram / Seilbahn / Linie | Verkehrslage                       | `text` / `text`              | „Gestörter Betrieb: Ligne 2 - Déviation rue Anatole France“ |
| Bibus Tram / Seilbahn / Linie | Aktuelle Verkehrsmeldungen         | `counter-sensor` / `integer` | 0 … 20                                                      |

Ohne Abfahrt in den nächsten drei Stunden zeigt die Haltestelle die erste Abfahrt am Morgen, mit ihrem Tag („A → Porte Plouzané · morgen 05:10 (Fahrplan)“); die Verspätung wird nur für eine in Echtzeit verfolgte Abfahrt veröffentlicht.

## Szenen-Auslöser, Aktionen und Widgets

![Die zwei Widgets: die nächsten Abfahrten an Jean Moulin und die Verkehrslage der Trams, der Seilbahn und einiger Buslinien (generierte Illustration, kein Screenshot)](docs/assets/widgets.de.png)

**Szenen-Auslöser** (einmal pro Übergang; die erste Lesung ist eine Referenz und löst nichts aus):

- **Abfahrt bald**: Eine Abfahrt an einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab, nach ihrer Echtzeitschätzung. Filter: Haltestelle, Minuten.
- **Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle fällt aus oder bedient sie nicht. Filter: Haltestelle.
- **Linie gestört**: Eine verfolgte Linie wird gestört oder stark gestört. Filter: Linie.
- **Wieder normal**: Auf der Linie gibt es keine laufende Störung mehr. Filter: Linie.
- **Neue Verkehrsmeldung**: Bibus veröffentlicht eine Meldung zu einer verfolgten Linie, aktuell oder demnächst. Filter: Linie, Art (Information, Störung, starke Störung).

**Szenen-Aktionen**: **nächste Abfahrten** einer Haltestelle (Linie, Ziel, Wartezeit, Uhrzeit, Echtzeit oder nicht, Verspätung, die folgende, ein Satz) und **Verkehrslage einer Linie** (Zustand, Meldungen, letzte Meldung, ein Satz).

**Widgets**: **Bibus Abfahrten** (eine verfolgte Haltestelle, mehrere in einer Liste oder eine beliebige, in den Einstellungen eingegebene Haltestelle) und **Bibus Verkehrslage** (die verfolgten Linien, die eingegebenen oder standardmäßig die Trams und die Seilbahn).

Beispiele:

- Wenn **die Tram A Richtung Porte Plouzané in 10 Minuten an Liberté abfährt** → die Lampe im Flur grün schalten.
- Wenn **eine Abfahrt deiner Haltestelle entfällt** oder **die Linie 2 umgeleitet wird** → `{{triggerEvent.data.summary}}` aufs Handy schicken.
- Jeden Werktag um 7:30 → **die nächsten Abfahrten lesen** und die `summary` vom Küchenlautsprecher sprechen lassen.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (Widgets und Szenen-Auslöser externer Integrationen, Katalog-Schlüsselwörter und Länder von Gladys 5.3). Ältere Instanzen können die Integration nicht installieren.
- Sonst nichts: Die Open Data von Bibus brauchen weder Konto noch Schlüssel.

## Installation

- **Aus dem Store** von Gladys (Integrationen → Externe Integrationen), mit einem Klick, sobald indexiert.
- **Über die URL des Repositorys**: `https://github.com/William-De71/gladys-bibus-brest`.
- **Entwicklermodus**: Baue das Image lokal (`docker build -t gladys-bibus-brest .`) und installiere es aus Gladys.

## Konfiguration

| Feld                  | Beschreibung                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Haltestelle (1 bis 3) | Ein Name, wie er an der Haltestelle steht („Liberté“, „Jean Moulin“), oder eine Bahnsteigkennung („LIBE_TA“). |
| Linie                 | „A“, „tram B“, „2“, „N1“ oder „téléphérique“. Leer: alle Linien der Haltestelle.                              |
| Richtung              | Wörter des Ziels: „Plouzané“, „Gouesnou \| Guipavas“. Leer: beide.                                            |
| Verfolgte Linien      | Bis zu sechs, durch Kommas getrennt: „A, B, C, 2“.                                                            |
| Lesen der Echtzeit    | 30 s, 1 min (Standard), 2 min oder 5 min.                                                                     |
| Sprache der Texte     | Gerätenamen, Zusammenfassungen und Ausgaben der Szenen.                                                       |

Schaltflächen: **Verbindung testen**, **Haltestelle suchen** (Bahnsteigkennungen und Linien jeder gefundenen Haltestelle), **Haltestelle hinzufügen**, **Haltestelle entfernen**, **Haltestellen auflisten** (die Haltestellen über die drei des Formulars hinaus, in der Gladys-Konfiguration gespeichert) und **Diagnose** (schreibt Haltestellen, Linien, gespeicherten Fahrplan, letzte Abfahrten, Fehler und Anfragen in den Tab Protokolle).

## Verwendung

1. Gib eine bis drei Haltestellen ein — mehr mit **Haltestelle hinzufügen** — (auf Wunsch mit Linie und Richtung) sowie die zu verfolgenden Linien und speichere.
2. Erstelle im Tab **Entdecken** die Geräte „Bibus …“.
3. Füge die Widgets **Bibus Abfahrten** und **Bibus Verkehrslage** einem Dashboard hinzu und baue Szenen mit den Auslösern oben.

## Entwicklung

```bash
npm install
npm test                       # node --test, nie mit dem Netz
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR`; `BIBUS_GTFS_URL`, `BIBUS_TRIP_UPDATES_URL` und `BIBUS_ALERTS_URL` leiten die Integration auf andere Quellen um (eine Attrappe); `DEBUG=gladys-integration-sdk` zeigt die SDK-Protokolle und prüft jeden Widget-Inhalt. Die Tests nutzen echte, reduzierte Open Data von Bibus (`test/fixtures/`, Licence Ouverte 2.0): Das Zip wird von `test/helpers/fixtures.js` gebaut und die Feeds kodiert. Die Regeln des Projekts stehen in [CLAUDE.md](CLAUDE.md).

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (vor 1.0.0 ein Minor); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub Release wird erstellt, und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: Schreibe ihn auf Englisch, für die Nutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne etwas zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die `v*`-Tags; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starten Sie sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Mache nach dem ersten Release das Paket `ghcr.io` öffentlich (Package settings → Change visibility), sonst kann Gladys es nicht herunterladen.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys und der Integration, der betroffenen Haltestelle oder Linie und den Zeilen der Schaltfläche **Diagnose**.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe vor einem Pull Request `npm run format:check && npm run lint && npm test` aus und lass alle externen IDs und gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Melde Schwachstellen vertraulich. Die Integration braucht kein Geheimnis: Sie liest nur öffentliche Open Data und läuft schreibgeschützt, als Benutzer ohne Root-Rechte, in ihrem Container.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Fahrplan, Echtzeit und Meldungen sind Open Data von Bibus (Brest métropole, betrieben von RD Brest) unter der [Licence Ouverte 2.0 (Etalab)](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): Die Widgets zeigen die Quelle und die Uhrzeit jeder Lesung. Danke an die Dokumentation und das SDK von Gladys und an Brest métropole für die Veröffentlichung dieser Daten in Echtzeit.
