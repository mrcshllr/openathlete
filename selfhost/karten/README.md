# Karten für die Watch-App

Baut aus OpenStreetMap und den Höhendaten von [Mapterhorn](https://mapterhorn.com)
die Vektorkarte, die die Uhr selbst zeichnet. Das rechnet GitHub
([`karten.yml`](../../.github/workflows/karten.yml): jeden Monat, bei Änderungen
hier und von Hand), nicht das NAS. Das Ergebnis liegt als Dateien im Release
[`karten`](https://github.com/mrcshllr/openathlete/releases/tag/karten).

| Datei | Inhalt |
| --- | --- |
| `<gebiet>-map.pmtiles` | Vektorkacheln (MVT, gzip), Zoom 8 bis 14; die Uhr vergrößert Zoom 14 |
| `<gebiet>-height.pmtiles` | Höhen (Terrarium, PNG, 512 px) bis Zoom 12, rund 13 m je Pixel, für Hangneigung und Schummerung; Mapterhorn liefert WebP, das nicht jedes watchOS liest |
| `alpen.json` | alle Pakete mit Ausschnitt, Größe und Prüfsumme, Stand der Daten, Quellen |

`gebiete.json` legt die Gebiete fest: Ausschnitt (West, Süd, Ost, Nord), Dateien
von Geofabrik (`osm`) und als Ersatz von openstreetmap.fr (`osm_fallback`, falls
Geofabrik den Rechner von GitHub abweist), Quellen der Höhen und kleinere Ausschnitte (`cuts`). Ein weiteres
Gebiet kommt dort und unter `matrix` im Workflow dazu.

## Ebenen der Karte

Was die Uhr liest, prüft `check.py` vor jeder Veröffentlichung. `name` ist
`name:de`, sonst `name`; fehlt ein Wert, fehlt das Attribut.

| Ebene | Attribute |
| --- | --- |
| `land` (Flächen) | `kind`: forest, scrub, grass, farmland, rock, scree, glacier, wetland, residential |
| `water` (Flächen) | |
| `waterway` | `kind`: river, stream; `name` |
| `contour` | `ele` in Metern: alle 100 m ab Zoom 11, alle 20 m ab Zoom 13 |
| `building` (Flächen, Zoom 14) | |
| `way` | `kind`: motorway, major, minor, service, track, path, footway (Geh- und Radwege ohne Bergwegskala), via_ferrata, rail, lift, piste; `sac` 1 bis 6; `name`, `ref`, `tunnel`; für Räder `surface` (paved, unpaved), `bike` (yes: Radweg oder dafür ausgewiesen, no: verboten) und `mtb` 0 bis 6 (`mtb:scale`); bei Pisten `type` (downhill, nordic, skitour, sled) und `difficulty` |
| `trail` | markierte Wanderrouten: `color` (Name oder `#rrggbb`), `ref` |
| `cycle` | markierte Radrouten: `kind`: cycle, mtb; `ref` |
| `boundary` | `level`: 2 Staat, 4 Land |
| `poi` (Punkte) | `kind`: peak, saddle, hut, shelter, water, spring, parking, viewpoint, food, shop (Lebensmittel), station, tram, bus, lift, camp, toilets, hospital; `name`, `ele`, `rank` |
| `place` (Punkte) | `kind`: city, town, village, hamlet, locality, lake, glacier; `name`, `rank` |

`rank` geht von 1 (am wichtigsten) bis 5. `water` ist als Trinkwasser
eingetragen, `spring` ist eine Quelle, bei der das niemand sagt.

## Namensnennung

| Quelle | Lizenz | Was sie verlangt |
| --- | --- | --- |
| OpenStreetMap | ODbL 1.0 | Nennung auf der Karte, daneben oder beim Start; ausblenden nach fünf Sekunden ist erlaubt, wenn sie auffindbar bleibt ([Leitlinie](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)). Die Datei selbst steht unter der ODbL und muss darauf verweisen |
| Bayern, Österreich (BEV), Salzburg, Kärnten, Lombardei, TINITALY | CC BY 4.0 | Name, Lizenz, Hinweis auf Änderungen |
| Trient | CC BY 2.5 | Name, Lizenz |
| Schweiz | swisstopo, Open Government Data | „©swisstopo“ |
| Copernicus GLO-30 | Copernicus | fester Wortlaut, siehe `alpen.json` |
| Südtirol | CC0 | nichts, wird trotzdem genannt |

Mapterhorn veröffentlicht nicht, welche Quelle in welcher Kachel steckt. Genannt
werden deshalb alle, die im Ausschnitt vorkommen können.

Für die Uhr heißt das: auf der Kartenseite kurz
**„© OpenStreetMap · Höhen: Mapterhorn“**, in den Einstellungen die volle Liste
aus `attribution` in `alpen.json`. Dieselbe Liste steht im Text des Releases.

## Von Hand

Braucht Java 25, `osmium`, GDAL, [`pmtiles`](https://github.com/protomaps/go-pmtiles)
und `planetiler.jar`:

```sh
pip install -r selfhost/karten/requirements.txt
export PLANETILER=~/Downloads/planetiler.jar
python3 selfhost/karten/build.py alpen /tmp/karten-arbeit /tmp/karten
python3 selfhost/karten/check.py /tmp/karten alpen
```

`--bbox 10.95,47.38,11.22,47.56` baut nur einen Teil, `--osm datei.osm.pbf`
nimmt vorhandene Daten.
