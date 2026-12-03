# Bibus Brest

## Überblick

Diese Integration bringt das Netz **Bibus** in Gladys: die beiden Tramlinien (A und B), die Seilbahn (C) und die Busse von Brest métropole. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Sie verfolgt auch die **Verkehrslage** von bis zu sechs Linien (normal, Verkehrsinformation, gestört, stark gestört) nach den Meldungen von Bibus: Umleitungen, nicht bediente Haltestellen, Bauarbeiten, das Anheben der Recouvrance-Brücke. Jede Haltestelle und jede Linie wird ein Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst.

Die Daten stammen aus den **offiziellen Open Data von Bibus**, veröffentlicht auf `transport.data.gouv.fr` unter der Licence Ouverte 2.0 (Etalab): kein Konto, kein Schlüssel. Der **Fahrplan** (GTFS) wird einmal am Tag heruntergeladen, wenn er sich geändert hat, und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, solange keine Haltestelle in der nächsten halben Stunde etwas ankündigt, also nachts). Die Meldungen werden alle 5 Minuten gelesen.

Eine Abfahrt wird **in Echtzeit verfolgt**, kurz bevor sie ihre Endhaltestelle verlässt: Ihre geschätzte Zeit und ihre Verspätung werden angegeben. Davor gilt der **Fahrplan**, markiert mit „(Fahrplan)“. Die Seilbahn C hat keine Echtzeit: nur ihr Fahrplan. **Ausgefallene Fahrten** und **nicht bediente Haltestellen** (Umleitungen) werden gemeldet; eine Tram oder ein Bus, die die Haltestelle schon verlassen haben, werden nicht mehr angekündigt, auch wenn sie zu früh waren.

Dies ist eine **Cloud**-Integration: Sie kontaktiert `www.data.gouv.fr` und den Dateispeicher von RATP Dev (Fahrplan), `proxy.transport.data.gouv.fr` (Echtzeit, über den nationalen Zugangspunkt) und `notify.ratpdev.com` (Meldungen, der Server von RATP Dev, dessen Tochter RD Brest das Netz betreibt). Sonst verlässt nichts dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data von Bibus brauchen weder Konto noch Schlüssel.

## Konfiguration

| Feld                | Was einzugeben ist                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Liberté“, „Jean Moulin“), oder die Kennung eines Bahnsteigs („LIBE_TA“).    |
| Linie               | Nur diese Linie: „A“, „tram B“, „2“ oder „téléphérique“. Leer: alle Linien der Haltestelle.                               |
| Richtung            | Nur die Ziele, die diese Wörter enthalten: „Plouzané“, „Gouesnou \| Guipavas“. Leer: beide Richtungen.                    |
| Verfolgte Linien    | Die Linien, deren Verkehrslage du verfolgst, höchstens sechs: „A, B, C, 2“.                                               |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                        |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Verkehrsmeldungen bleiben Französisch. |

Eine Haltestelle fasst die Bahnsteige eines Namens an einem Ort zusammen: „Liberté“ liefert beide Richtungen der Trams, die dort halten. Gibt es denselben Namen an zwei Orten („Brasserie“), ergibt das zwei Haltestellen: Gib dann die Kennung eines ihrer Bahnsteige ein. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Kennungen ihrer Bahnsteige und ihren Linien („Jean Moulin [J.MOULIN, MOULIN_1, MOULIN_2] → C, 2, 25, N1, N2“). Einige Wörter genügen, wenn nur eine Haltestelle sie enthält. Die Tramstationen haben eigene Bahnsteige („LIBE_TA“, „LIBE_TR“); die Seilbahn verbindet „Jean Moulin“ und „Ateliers“. **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle und jede Linie sofort.

Eine Linie wird geschrieben wie auf dem Fahrzeug: „A“, „B“ („tram A“ geht auch), „D“, „2“ (oder „02“), „N1“, „S40“… Die Seilbahn heißt „C“ („téléphérique“ oder „Seilbahn“ gehen auch). Die Schullinien („S40“…) bleiben erhalten. Die Rufbuslinien (91 bis 97) werden nicht angeboten, und Halte, die nur auf Bestellung bedient werden (TAD Bibus), werden nicht angekündigt: Nichts sagt, dass der Bus kommt.

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen, nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert und sind so in seinen Sicherungen enthalten.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an:

- **Bibus \<Haltestelle\>**: die nächste Abfahrt als Text („A → Porte Gouesnou · 3 Min. (+2 Min. Verspätung)“), die Wartezeit der nächsten Abfahrt und der folgenden (Minuten) und die Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird);
- **Bibus Tram A**, **Bibus Seilbahn C**, **Bibus Linie 2**…: die Verkehrslage als Text („Gestörter Betrieb: Ligne 2 - Déviation rue Anatole France“) und die Zahl der laufenden Verkehrsmeldungen.

Nachts, ohne Abfahrt in den nächsten drei Stunden, zeigt das Gerät die erste Abfahrt am Morgen.

### Verkehrslage

Bibus veröffentlicht **Meldungen**: einen Titel, einen Text, die betroffenen Linien, ihre Zeiträume und oft den Plan der Umleitung (ein PDF auf bibus.fr). Die Emojis der Titel werden entfernt; die des Textes bleiben (❌ nicht bediente Haltestellen, ✅ Ersatzhaltestellen). Der Zustand einer Linie ergibt sich aus ihrer schwersten laufenden Meldung: **stark gestört** bei einer Unterbrechung oder Schließung, **gestört** bei einer Umleitung, nicht bedienten Haltestellen oder Verspätungen, sonst **Verkehrsinformation** (Feiertagsfahrpläne, das Anheben der Recouvrance-Brücke, für eine Stunde Unterbrechung über zwei Tage angekündigt); **normal** ohne Meldung. Eine Meldung, die in den nächsten drei Tagen beginnt, wird als „demnächst“ gezeigt. Die Zeiträume sind die, die Bibus veröffentlicht: Eine Meldung „in den Nächten von Mittwoch 2., Donnerstag 3. und Montag 7. Dezember“ zählt über ihre ganze Dauer.

### Dashboard-Widgets

![Das Widget der Bibus-Abfahrten an Jean Moulin und das Widget der Bibus-Verkehrslage der Trams, der Seilbahn und von Buslinien (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-bibus-brest/main/docs/assets/widgets.de.png)

- **Bibus Abfahrten**: die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit ihren nächsten zwei Abfahrten, jeweils mit Einheit („2 Min. · 17 Min.“; die Uhrzeit ab einer Stunde Wartezeit: „23:55 · 00:05“). Eine Abfahrt an einem anderen Tag nennt ihren Tag („morgen 05:30“) und steht dann allein. Die in der nächsten Stunde ausgefallenen Fahrten und die nicht bedienten Haltestellen werden angezeigt („7 Min. · entfällt 22:58 · 22 Min.“) und färben die Zeile orange, wie eine Verspätung ab 5 Minuten. Ist eine Zeile zu lang, fällt zuerst die übernächste Abfahrt weg, dann die Ausfälle: Die nächste Abfahrt bleibt immer. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellengeräte: Die einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer Zeile mit ihrem Namen.
- **Bibus Verkehrslage**: der Zustand jeder Linie, dann die laufenden Meldungen und die der nächsten drei Tage, mit ihrem Zeitraum. Tippe auf eine Karte für den vollen Text. Die verfolgten Linien, die in den Einstellungen eingegebenen oder die Trams und die Seilbahn, wenn du keine verfolgst.

### Szenen

Auslöser, einmal pro Änderung (das erste Lesen dient nur als Ausgangswert):

- **Bibus: Abfahrt bald**: Eine Abfahrt an einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten, gezählt nach der Echtzeit-Schätzung.
- **Bibus: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht.
- **Bibus: Linie gestört**: Eine verfolgte Linie wird gestört oder stark gestört.
- **Bibus: wieder normal**: Keine laufende Störung mehr auf der Linie.
- **Bibus: neue Verkehrsmeldung**: Bibus veröffentlicht eine Meldung zu einer verfolgten Linie, aktuell oder demnächst.

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung, Titel, Text, Beginn und Ende…). Die Aktionen **Bibus: nächste Abfahrten** und **Bibus: Verkehrslage einer Linie** liefern dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn die Tram A Richtung Porte Plouzané in 10 Minuten an Liberté abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt oder Linie 2 umgeleitet wird → die Zusammenfassung vor dem Losgehen an dein Telefon schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage, die Meldungen alle 5 Minuten.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen oder eine Bahnsteigkennung (ein Name an zwei Orten braucht eine Bahnsteigkennung); bei einer Linie ihren Namen wie auf dem Fahrzeug („A“, „2“, „N1“).
- **„(Fahrplan)“ bei einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt, oder Bibus verfolgt sie nicht (die Seilbahn C, manche Buslinien); die Zeit ist die des Fahrplans.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die auf den Fahrzeugen („Porte Plouzané“, „Technopôle“, „P de Commerce via Liberté“); leere die Richtung, um alle zu sehen.
- **Eine Rufbuslinie fehlt**: Die Linien 91 bis 97 und die Halte auf Bestellung (TAD Bibus, +33 2 98 34 42 22) werden nicht verfolgt.
- **„Die Open Data von Bibus antworten nicht“**: Die Integration versucht es bei jedem Lesen erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose**, kopiere dann die Zeilen, die mit „Bibus diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
