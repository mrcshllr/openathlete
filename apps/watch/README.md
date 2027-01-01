# OpenAthlete für die Apple Watch (Fork)

Eine watchOS-App (watchOS 10 oder neuer), die mit der iPhone-App kommt, aber ohne sie läuft und Aktivitäten aufzeichnet wie
eine Suunto- oder Garmin-Uhr: frei konfigurierbare Datenseiten, Runden, geplante Einheiten
mit Intervallen und Zielbereichen, Alarme und eine Karte mit der Spur.

Nur in diesem Fork: das Hauptprojekt hat eine eigene Watch-App vorerst zurückgestellt
(openathleteorg/openathlete#268).

## Was sie kann

- **Sportarten:** Laufen, Trailrunning, Skitour, Langlauf klassisch und Skating, Rennrad,
  Gravel, Mountainbike, Wandern, Bergsteigen.
- **Datenseiten:** 1 bis 5 Seiten je Sportart, jede mit 1 bis 8 Feldern. Eingestellt
  werden sie auf der Uhr unter „Datenseiten“: Seite antippen, dann ein Feld in der Vorschau
  lange drücken. Die Auswahl ist nach Rubriken gruppiert (Grafik, Zeit, Distanz, Pace,
  Geschwindigkeit, Höhe, Puls, Leistung, Kadenz & Laufstil, Runde, Intervall, Route, Wetter,
  Sonstiges).
  Ein Feld, das zu mehreren Rubriken passt (VAM etwa zu Höhe und Geschwindigkeit), steht
  in jeder davon. Die Ziffern werden so groß gezeichnet, wie es die Zahl der Felder zulässt;
  bei 5 und 7 Feldern steht das einzelne Feld groß unten in der Mitte.
- **Blättern:** seitlich wischen, durch Steuerung, Datenseiten, Intervall, auf einer Route
  ihr Profil und ihre Anstiege, und Karte. Mit
  Handschuhen oder nassen Fingern blättert auch die Digital Crown, nur auf der Karte zoomt sie.
- **Bezeichnungen:** Ø steht an jedem Durchschnitt, auch an den gewichteten (NGP Ø, NP Ø).
  Ohne Zusatz ist es der aktuelle Wert, „R-“ ist die laufende Runde, „LR-“ die letzte.
  „WP-“ zählt bis zum nächsten Wegpunkt der Route, „ENDE-“ bis zu ihrem Ende, „ANST-“ bis
  zum höchsten Punkt des Anstiegs.
- **Grafische Felder:** Zonenbogen (Puls, Leistung), Verlauf der letzten 5 Minuten (Puls,
  Pace oder Geschwindigkeit, NGP, Leistung), Pace gegen Ø, Zeit in Zonen, Höhenprofil,
  Rundenvergleich, Fortschritt der Runde, Steigung und Kadenz gegen Ø. In einer ganzen Zeile
  sind sie groß, in einer halben steht das Bild als Streifen unter der Zahl. Eine Grafik als
  letztes von 3 Feldern bekommt den Platz, die beiden anderen teilen sich die Zeile darüber.
  Dazu kommen Puls je Runde, Pace und Kadenz im geraden Zielband, Kilometer gegen Ø, VAM je
  Minute, Aufstieg und Wegpunkte der Route, beste Leistung heute neben der Bestmarke, das
  Rennen gegen die letzte Runde, Zielringe und Puls neben Pace (Entkopplung). Ihre Bilder
  stehen in `GraphicPictures.swift`, die Reihen dahinter in `GraphicHistory.swift`.
- **Zeilen und Darstellung:** In der App lässt sich eine Seite aus Zeilen mit 1 bis 3 Feldern
  und eigener Höhe (klein, mittel, groß) bauen (`DataPage.rows`), und je Feld Zahl oder Bild,
  Zeitraum, Wert, Farbe und Vergleichslinie wählen (`DataPage.styles`). Ohne beides gilt die
  übliche Aufteilung. Wählt man auf der Uhr eine andere Zahl von Feldern, gilt sie wieder.
- **Farbige Werte:** je Sportart einschaltbar (Anzeige). Puls ist dann immer rot, Pace blau,
  Zeit gelb, Leistung violett und Höhe grün; ein Zielbereich färbt weiter blau, grün und rot.
- **Einstellen in der OpenAthlete-App:** Alles unter „Datenseiten“ lässt sich auch in der App
  und im Browser ändern (*Einstellungen → Apple Watch*). Die Uhr gleicht beim Öffnen ab und
  kurz nach jeder Änderung; je Sportart gilt die letzte Änderung. Eine laufende Aufzeichnung
  behält ihre Einstellungen. Neue Felder gehören auch in `watch-settings.dto.ts`, ein Test
  vergleicht beide Listen.
- **Presets:** Seiten lassen sich in der App unter einem Namen speichern und bei jeder Sportart
  einsetzen. Auf der Uhr stehen sie unter „Datenseiten“ bei der Sportart, auch ohne Netz.
- **Vorschaubilder:** Editor und Auswahl zeichnen mit denselben Zellen und Maßen wie die
  Aufzeichnung. Die App zeichnet sie in `watch-face-cell.tsx` und `watch-graphic-pictures.tsx`
  nach: Ändert sich `FieldCell`, `GraphicCell` oder `GraphicPainter`, gehört die Änderung auch dorthin.
- **NGP:** die Pace, die in der Ebene genauso anstrengend wäre. Es gibt sie mit verschiedenen
  Zeitfenstern: „NGP aktuell“ ist der Wert von jetzt, „NGP Ø 5 min“ der Schnitt der letzten
  3, 5 oder 10 Minuten (je Sportart wählbar), „NGP Ø gesamt“ der Schnitt seit dem Start, dazu
  kommen die laufende und die letzte Runde. Gerechnet wird überall gleich: der
  Aufwand am Hang, einfach gemittelt wie bei der Suunto. Bergauf ist der Aufwand so gewählt, dass
  der Schnitt von fünf Läufen dem einer mitgetragenen Suunto gleicht, auf 5 s/km genau
  (Faktor 1,39 bei 10 %, 1,77 bei 20 %, 2,16 ab 30 %), bergab Stravas Kurve aus
  dem Puls von 6 Millionen Läufen (0,88 bei -10 %, 1 ab -20 %). Der Server rechnet mit
  derselben Kurve (`grade-adjusted-speed.ts`): beide nur zusammen ändern.
- **Stand der App:** Unter „Konto“ steht ganz unten, wann die App auf der Uhr gebaut wurde.
  So lässt sich prüfen, ob eine Änderung schon auf der Uhr ist.
- **Pace, die nicht springt:** Pace, Geschwindigkeit und NGP kommen aus der
  Geschwindigkeit, die das GPS selbst misst, nicht aus der Distanz (Apple Health liefert
  sie in Schüben). Gezeigt wird das Mittel der letzten 10 Sekunden (Rad: 5), bei
  gleichmäßigem Tempo bis zu 30 (Rad: 15). Die Steigung für die NGP kommt aus dem
  Barometer über 20 Sekunden, ihr Einfluss wird über rund 10 Sekunden geglättet. NGP aktuell
  wird über weitere 20 Sekunden geglättet und in Schritten gezeigt: 5 s/km bis 7:00 /km, 15 bis 10:00,
  30 bis 15:00, darüber 60, sonst flackert sie beim Gehen. Erst wenn sie
  8 Sekunden lang um mehr als 15 % abweicht, zieht sie schnell nach: Einen Antritt zeigt sie
  nach etwa 15 bis 20 Sekunden.
- **Runden:** Auto-Runde je Sportart und eine Rundentaste. Die Runden werden als Runden
  im Training gespeichert.
- **Geplante Einheiten:** Die Einheiten von heute und den nächsten 7 Tagen kommen von deinem
  Server (`GET /watch/today`) und bleiben auf der Uhr, auch ohne Netz. Vor dem Start zeigt sie
  das Profil und alle Schritte. Die Ziele werden wie beim Garmin-Export in feste Bereiche
  umgerechnet. Jeder Schritt wird zu einer Runde, mit Countdown und Vibration beim Wechsel.
- **Intervall-Seite:** Eine geplante Einheit beginnt auf ihr. Oben stehen Schritt und Ziel mit
  Zielbalken, darunter 1 bis 6 Werte je Sportart (auf der Uhr „Werte auf der
  Intervall-Seite“ oder in der App); vorgegeben sind Rest, Messwert, Puls und der
  Durchschnitt des Schritts.
  - In der Erholung zeigt sie den Countdown groß, dazu den nächsten Schritt.
  - Antippen öffnet die Liste aller Schritte; von dort springt man zu jedem Schritt.
  - „Schritt zurück“ in der Bilanz nach einem Schritt wiederholt ihn. Das beginnt eine neue
    Runde, die schon gespeicherten Runden bleiben.
- **Zielbereich bei geplanten Einheiten:**
  - Der Messwert ist eingefärbt: zu leicht in blau, im Ziel in grün, zu hart in rot.
  - Auf allen anderen Datenseiten zeigt ein farbiger Rand denselben Status.
  - Nach jedem Schritt erscheint 5 Sekunden lang dessen Bilanz: Durchschnitt, Anteil der
    Zeit im Ziel und der nächste Schritt.
  - In den letzten 3 Sekunden eines Schritts läuft ein Countdown.
  - Am Ende zeigt die Zusammenfassung, wie gut die Einheit umgesetzt wurde. Die Gewichtung
    folgt Garmin: Belastungen voll, Aufwärmen und Erholung halb, Auslaufen gar nicht.
  - Pace-Ziele werden an der aktuellen NGP gemessen, Watt über 3 Sekunden.
- **Alarme:** Vibration, wenn Puls, Pace oder Leistung länger als 8 Sekunden außerhalb
  des Zielbereichs liegen, aufsteigend für „schneller“ und absteigend für „langsamer“.
  Ohne geplante Einheit gelten die Puls- und Pace-Alarme der Sportart.
- **Höhe:** Gemessen wird mit dem Barometer der Uhr. Die absolute Höhe (Höhenmesser oder GPS)
  schwankt um mehrere Meter und bestimmt deshalb nur das Niveau. Aufstieg und Abstieg zählen
  auf dem Barometer, über 10 Sekunden gemittelt; die Richtung wechselt erst nach 3 m
  (`Metrics/Climb.swift`). Die gespeicherte GPS-Spur trägt dieselbe Höhe, also zählt
  OpenAthlete die Höhenmeter daraus. Die Steigrate ist die Ausgleichsgerade über 30 Sekunden,
  VAM Ø ihr Mittel über die Zeit, in der es mit mehr als 200 m/h bergauf geht.
- **Kadenz:** Schritte (beide Füße) pro Minute. Apple Health liefert die Schritte in Schüben;
  gerechnet wird deshalb über mindestens 15 Sekunden von einem Schub zum anderen.
- **Absturzsicherung:** Während der Aufzeichnung schreibt die Uhr jeden Punkt der Spur sofort und
  alles andere (Summen, Runden, Pausen, Schritt der Einheit, Stand auf der Route) spätestens
  alle 10 Sekunden auf ihren Speicher (`Workout/RecordingStore.swift`). Gelöscht wird es erst,
  wenn das Training in Apple Health steht.
  - Stürzt nur die App ab, läuft das Training beim Neustart von selbst weiter, mit Sportart,
    Einheit und Route. Die Zeit ohne App zählt mit; Aufstieg und Distanz in ihr werden aus
    Luftdruck und Position ergänzt.
  - Findet die App kein laufendes Training mehr (die Uhr ist neu gestartet oder war leer), steht es
    auf der Startseite unter „Unterbrochen“: fortsetzen (bis 6 Stunden danach, die Lücke ist eine
    Pause), speichern oder verwerfen. Dasselbe gilt, wenn das Speichern scheitert.
- **Aktionstaste (Apple Watch Ultra):** Einmal einrichten: *Einstellungen → Aktionstaste → Aktion:
  Training → App: OpenAthlete* und die Sportart wählen. Der erste Druck startet, jeder weitere ist
  die Rundentaste; bei einer geplanten Einheit führt er zum nächsten Schritt. Ist gerade eine
  Startseite offen, etwa die einer geplanten Einheit, startet der Druck genau diese.
- **Akku:** Während der Aufzeichnung gleicht die Uhr nichts mit dem Server ab, das holt sie danach
  nach. Nur die Seite, die du siehst, folgt den Werten im Sekundentakt; die anderen werden alle
  10 Sekunden gezeichnet. Bei gesenktem Handgelenk (gedimmtes Display) ändern sich die Werte alle
  5 Sekunden, bei einer neuen Runde oder einem neuen Schritt sofort, und die Karte zeigt nur Spur
  und Route auf Schwarz. Je Sportart gibt es unter „Akku“ den GPS-Sparmodus: Die Position wird mit
  weniger Aufwand bestimmt, Spur und Pace sind dann weniger genau. Er gilt nur auf der Uhr, wie
  „Karte über Mobilfunk laden“; wie viel er bringt, ist nicht gemessen.
- **Sensorausfall:** Kommt 30 Sekunden kein Puls oder 15 Sekunden keine Leistung, zeigt das
  Feld nichts mehr an, statt den letzten Wert stehen zu lassen.

### Sensoren (Laufsensor, HF-Gurt und Radsensor)

Unter „Sensoren“ koppelst du einen Laufsensor (Stryd oder einen anderen Footpod), einen HF-Gurt
und einen Radsensor direkt mit der App: Art wählen, in der Suche antippen, fertig. watchOS gibt
einer App zwei Bluetooth-Verbindungen, deshalb gibt es je einen: Jede Sportart nutzt den Gurt und
ihren eigenen Sensor. Sind alle drei gekoppelt, zeigt die Liste ihre Art statt der Verbindung.

- **Vor dem Start** verbinden sie sich von selbst; die Startseite zeigt für jeden, ob er bereit
  ist. Fehlt einer, startest du trotzdem, er verbindet sich auch noch unterwegs.
- **Laufsensor:** liefert Leistung, Pace, Distanz und Kadenz, jeder Wert einzeln abschaltbar. Er
  gilt beim Laufen, Wandern und Bergsteigen, der Gurt bei allen Sportarten. Ein Stryd hält nur eine
  Verbindung: Ist er mit einer anderen Uhr oder dem iPhone verbunden, findet ihn die Suche nicht.
- **Radsensor:** ein Wattmesser (Leistung, und Kadenz, wenn er sie sendet) oder ein
  Trittfrequenzsensor, bei Rennrad, Gravel und Mountainbike. Tempo und Distanz kommen weiter vom
  GPS, ein reiner Geschwindigkeitssensor bringt nichts. Reißt er ab, bleiben seine Felder leer.
- **Abriss:** Die Uhr vibriert und misst Pace, Distanz, Kadenz und Puls selbst weiter. Die Leistung
  bleibt leer, weil Apple sie anders berechnet als ein Stryd.
- **Apple Health:** Solange ein Sensor misst, speichert die App dessen Werte statt der eigenen der
  Uhr (`Workout/SensorRecorder.swift`). Dafür fragt sie nach dem Koppeln um Erlaubnis.
- **Letzte Aufzeichnung:** Beim Sensor stehen Verbindungsdauer, Abbrüche (mit Zeitpunkt und ob das
  Display an war) und die längste Stille. Ob watchOS die Verbindung bei gesenktem Arm hält, zeigt
  nur ein echter Lauf. `bluetooth-central` fehlt in der Info.plist mit Absicht, siehe
  `Sensors/SensorManager.swift`.

### Routen

Routen legst du in der OpenAthlete-App an (*Einstellungen → Routen*): GPX-Datei importieren,
Wegpunkte benennen und je Wegpunkt festlegen, ob dort eine Runde beginnt. Die Uhr holt sie
beim Öffnen und behält sie für unterwegs. Vor dem Start wählst du die Route unter
„Route wählen“ aus.

- **Linie:** magenta voraus, blass hinter dir, mit nummerierten Wegpunkten; deine Spur
  bleibt orange. Oben auf der Karte steht der nächste Wegpunkt mit Distanz.
- **Felder:** Distanz, Aufstieg, Abstieg, ETE (Restzeit) und ETA (Ankunft), je zum nächsten
  Wegpunkt (WP-) und zum Ende (ENDE-). Gemessen wird entlang der Route. Nach dem letzten
  Wegpunkt zeigen die WP-Felder das Ende.
- **Zeit:** Beim Laufen rechnet sie mit deinem Tempo je Steigung, das der Server aus deinen
  Läufen kennt, bei den anderen Sportarten mit einem Richtwert aus Distanz und Aufstieg.
  Je länger du unterwegs bist, desto mehr zählt dein Tempo von heute, Pausen nicht.
- **Auto-Runde am Wegpunkt:** ersetzt auf einer Route die Auto-Runde nach Distanz; 5 Sekunden
  lang erscheinen die Werte der Runde und der nächste Wegpunkt. Während einer geplanten
  Einheit machen deren Schritte die Runden, der Wegpunkt meldet sich dann nur.
- **Hin und zurück auf demselben Weg:** Wer vor dem geplanten Wendepunkt umkehrt, wird nach
  etwa 40 m auf dem Rückweg erkannt; die Werte bis zum Ende zählen dann wieder herunter. Der
  ausgelassene Wendepunkt gilt als nicht erreicht, es sei denn, er lag im eingestellten Umkreis.
- **Wegpunkt erreicht ab:** je Sportart 10, 25, 50 oder 100 m (Einstellungen > Sportart >
  Runden, oder in der App unter Apple Watch). Mit 10 m entscheidet die Linie der Route: 10 m
  vor dem Wegpunkt gilt er als erreicht. Ein größerer Wert ist ein Umkreis um den Wegpunkt
  und zählt auch, wenn du neben der Route an ihm vorbeigehst. Er gilt nur für den nächsten
  Wegpunkt und erst, wenn auf der Route höchstens noch der doppelte Radius bis zu ihm fehlt,
  damit Serpentinen und Rückwege nicht zu früh auslösen. Das Ende der Route zählt genauso.
- **Abseits der Route:** nach 10 Sekunden mit mehr als 40 m Abstand vibriert die Uhr und zeigt
  Entfernung und Richtung zurück. Beides ist je Sportart abschaltbar.
- **Profil der Route:** eine eigene Seite mit dem Höhenprofil der ganzen Route. Was hinter dir
  liegt, ist orange, der Rest grau, die Wegpunkte tragen ihre Nummern, der Punkt bist du.
  Darunter stehen Distanz, Aufstieg, ETE und ETA bis zum Ende.
- **Anstiege:** Die Uhr findet die Anstiege der Route selbst: mindestens 50 m Aufstieg auf
  mindestens 300 m Weg mit im Schnitt 3 % oder mehr. Eine Senke von weniger als 20 m (bei
  langen Anstiegen ein Zehntel des schon Gestiegenen) beendet einen Anstieg nicht; der flache
  Weg zum Fuß und hinter dem höchsten Punkt gehört nicht dazu. Die Seite „Anstieg“ zeigt den
  Anstieg, auf dem du bist, sonst den nächsten voraus mit der Distanz bis zu seinem Fuß:
  sein Profil nach Steilheit gefärbt (unter 8 %, 8 bis 14 %, 14 bis 20 %, über 20 %), den
  Teil hinter dir abgedunkelt, darunter Distanz, Aufstieg, Steigung Ø und ETE bis oben. Liegt
  ein Wegpunkt höchstens 150 m vom höchsten Punkt, heißt der Anstieg nach ihm („Anstieg bis
  Eckbauer“), sonst trägt er seine Nummer („Anstieg 2/3“). Die vier Werte gibt es auch als
  Felder für jede Datenseite (ANST-).
- **Anstieg zoomen:** Liegen Wegpunkte auf dem Anstieg (nicht erst an seinem höchsten Punkt),
  zoomt die Digital Crown auf der Seite „Anstieg“ einmal hinein, bevor sie weiterblättert:
  vom ganzen Anstieg auf den Abschnitt, in dem du bist, also vom Fuß oder vom letzten
  Wegpunkt bis zum nächsten Wegpunkt oder bis oben („Abschnitt bis Törlbach“). Führt der
  Abschnitt zum nächsten Wegpunkt, zeigen die Werte darunter Distanz, Aufstieg, ETE und ETA
  bis zu ihm (WP-). Zurückdrehen zeigt wieder den ganzen Anstieg. Die Wegpunkte auf dem
  Anstieg sind im Profil mit ihrer Nummer markiert.
- **Meldung am Anstieg:** Am Fuß vibriert die Uhr und zeigt 5 Sekunden lang, was kommt; oben
  meldet sie „Anstieg geschafft“ und den nächsten Anstieg. Erreichst du gleichzeitig einen
  Wegpunkt, bleibt dessen Meldung stehen. Wer mitten in einem Anstieg auf die Route kommt,
  bekommt keine Meldung zum Fuß. Seiten und Meldung sind je Sportart abschaltbar
  (Einstellungen > Sportart > „Profil und Anstiege der Route“ und unter Alarme „Anstiege der
  Route“, oder in der App unter Apple Watch).
- **Steiles Gelände:** Auf Wunsch (Alarme → „Steiles Gelände ab 35°“, oder in der App unter Apple
  Watch) vibriert die Uhr 100 m vor einem Abschnitt, neben dem das Gelände im Umkreis von 30 m 35°
  oder steiler ist, und nennt Steilheit und Länge. Abschnitte mit weniger als 150 m Abstand zählen
  als einer, jeder wird einmal gemeldet. Sie rechnet das aus den Höhen der Kartengebiete; wo sie
  fehlen, sagt sie es beim Start. Vorab zeigt die App dasselbe unter „Tour prüfen“ bei der Route.
  Beides ersetzt weder den Lawinenlagebericht noch den Blick ins Gelände.

**Offline-Karte:** In der App stellst du zu einer Route eine Karte bereit (Breite und
Feinheit wählbar), auf der Uhr lädst du sie mit „Karte laden“. Sie kommt von deinem eigenen
Server, der sie aus den amtlichen Karten baut: Bayern (DTK, Bayerische
Vermessungsverwaltung, CC BY 4.0) und Österreich (basemap.at, CC BY 4.0), an der Grenze
zusammengesetzt. Woanders gibt es keine. Beim Laden muss die App offen bleiben; unterbrochen
macht sie beim nächsten Öffnen weiter. Wo die Offline-Karte liegt, zeigt die Uhr immer sie.

### Wetter

Während der Aufzeichnung holt die Uhr alle 30 Minuten das Wetter für deinen Ort, deine Höhe und die
nächsten Wegpunkte der Route (nach 5 km oder 400 Höhenmetern schon früher). Es kommt über deinen
Server (`weather-forecast`) von [Open-Meteo](https://open-meteo.com) (CC BY 4.0, nur für nicht
kommerzielle Nutzung frei), amtliche Warnungen des Deutschen Wetterdienstes über Bright Sky. Die gibt
es nur für Deutschland; anderswo zählt für Gewitter allein die Vorhersage. Der Server braucht dafür
den Stand, der diese Schnittstelle kennt.

- **Zeile auf der Steuerungsseite:** Temperatur, wann es regnet oder schneit, Böen. Antippen öffnet
  die nächsten Stunden, daneben das Wetter an den Wegpunkten zu deiner Ankunftszeit und die Warnungen.
- **Wetterseite** vor der Karte: jetzt und die nächsten 2 Stunden in Schritten von 15 Minuten.
  Je Sportart abschaltbar („Wetterseite“), dann entfällt auch die Zeile.
- **Felder:** Temperatur, gefühlte Temperatur, Böen, Beginn des Niederschlags; als Bild Niederschlag,
  Wetter im Höhenprofil mit Nullgradgrenze und Wind zur Laufrichtung. Alle Werte sind Vorhersagen,
  die Uhr misst nur den Luftdruck.
- **Meldungen** (je Sportart „Wetterumschwung und Gewitter“): 20 Minuten vor Regen oder Schnee, vor
  Böen ab 60 km/h und bis 3 Stunden vor einem Gewitter, mit dem Vergleich zu deiner Ankunft. Jede
  Änderung wird einmal gemeldet. Ohne Netz kann eine Meldung ausbleiben.
- **Alter:** Nach 1 Stunde wird alles grau und trägt seine Uhrzeit, nach 6 Stunden erscheint kein
  Wetter mehr, nur noch der Trend des Luftdrucks der Uhr. Dafür rechnet sie die Höhe heraus; nach
  vielen Höhenmetern sagt sie „unklar“, statt zu raten.

`Weather/WeatherForecast.swift` rechnet aus der Vorhersage, was die Seiten zeigen,
`Weather/WeatherStore.swift` holt und behält sie, `Weather/WeatherNotice.swift` entscheidet, was
gemeldet wird, `Weather/PressureTrend.swift` wertet das Barometer aus.

### Karte

Die Kartenseite zeigt OpenTopoMap (Höhenlinien, Schummerung) mit deiner Spur und
darunter 1 bis 6 Werte. Anzahl und Felder wählst du je Sportart („Anzeige“ → „Werte auf der
Karte“ oder in der App); vorgegeben sind Distanz und Aufstieg. Die Karte bleibt immer gleich
groß, mehr Werte werden kleiner. Links neben der Uhrzeit läuft die Trainingszeit.

Norden ist oben, oder die Karte dreht sich mit dir („Anzeige“ → „Karte in Gehrichtung“, in der App
unter „Kartenseite“, oder während der Aufzeichnung auf der großen Karte der Kompass links). Dein
Standort ist ein schwarzer Kreis mit einem weißen Pfeil, der immer zeigt, wohin du gehst. Die
Richtung kommt vom GPS: Im Stehen bleibt die letzte. Namen der Vektorkarte bleiben beim Drehen
aufrecht, die der Bildkarte sind Teil des Bildes und drehen sich mit.

Die Digital Crown zoomt in kleinen Stufen von etwa 200 m bis 3,4 km Bildbreite; vier Stufen
verdoppeln den Maßstab. Dabei erscheinen kurz Maßstab und Zoomstufe. Mit dem Finger verschiebst du die Karte in alle
Richtungen, der Pfeil führt zur eigenen Position zurück. Deshalb blättert ein Wisch hier nur
über den Werten unter der Karte. Antippen vergrößert die Karte auf das ganze Display, der
Haken schließt sie wieder. Apples Karte nimmt auf der Uhr keine
fremden Kacheln an, deshalb zeichnet die App die Kacheln selbst.

Geladen wird nur, was die Karte gerade zeigt, über WLAN, iPhone oder Mobilfunk. Während einer
Aufzeichnung kommt über Mobilfunk nur etwas, wenn „Karte über Mobilfunk laden“ für die Sportart an
ist („Anzeige“), und alte Kacheln werden erst danach erneuert. Jede
Kachel bleibt im Cache der App (höchstens 150 MB, die ältesten gehen zuerst) und wird
nach 30 Tagen bei Netz erneuert. Ohne Netz erscheint, was schon einmal angezeigt wurde.
Fehlen Kacheln, steht auf der Karte der Grund („kein Netz“ oder der Fehler des Servers).
OpenTopoMap erlaubt nicht, Bereiche im Voraus herunterzuladen; für unterwegs ohne Netz gibt
es die Offline-Karte einer Route.

### Vektorkarte und Gebiete

Die Vektorkarte zeichnet die Uhr selbst aus Daten von OpenStreetMap: Wege, Höhenlinien,
Schummerung und Zeichen, von etwa 100 m bis 6,8 km Bildbreite. Namen und
Zeichen liegen aufrecht über der Karte und überdecken sich nicht. Trinkwasser erscheint schon ab
etwa 3,5 km Bildbreite, Quellen ohne Angabe zur Trinkbarkeit ab etwa 1,8 km.

Welche Gebiete auf die Uhr kommen, wählst du in der App unter *Einstellungen → Apple Watch →
Karten*: ein Rechteck bis 60 × 60 km oder einen Streifen entlang einer Route, mit eigenem Namen und
den Zeichen, die du sehen willst (Wasserstellen, Gipfel, Hütten und Einkehr, Haltestellen, weitere).
Dein Server schneidet das Gebiet zu, und die Uhr holt es, sobald du ihre App öffnest. Das Laden
läuft im Hintergrund weiter, auch bei geschlossener App. Name und Zeichen änderst du jederzeit ohne
neues Laden; nach einem neuen Zuschnitt bleibt die alte Karte, bis die neue da ist. Was du in der App
löschst, verschwindet auch von der Uhr.

Über der Vektorkarte kann die **Hangneigung** liegen: gelb ab 30°, orange ab 35°, rot ab 40°, violett ab
45°, grau ab 50°, wie auf der Karte von swisstopo. Du wählst sie je Sportart mit dem Ebenen-Knopf auf der
großen Karte, unter „Anzeige“ → „Kartenebene“ oder in der App unter „Kartenseite“. Die Uhr rechnet sie
aus den Höhen, die mit dem Gebiet schon geladen sind, auch ohne Netz. Fehlen dort Höhen, steht „hier
keine Daten“ auf der Karte. Die Felder „Hang hier“ und „Hang Umkreis 50 m“ zeigen die Neigung an deinem
Standort und die steilste Stelle ringsum. Die Höhen liegen etwa 13 m auseinander: Kleine Stufen und
Felsbänder fehlen. Die Ebene ersetzt weder den Lawinenlagebericht noch den Blick ins Gelände.

Die Vektorkarte gibt es als **Sommer-, Winter- und Bikekarte**. Jede Sportart beginnt mit der Karte, die
zu ihr passt. Im Winter ist sie hell wie Schnee und zeigt
Skitouren (violett), Pisten in der Farbe ihrer Schwierigkeit, Loipen (türkis), Rodelbahnen (orange) und
Lifte; Sommerwege treten zurück. Du wählst sie je Sportart an denselben Stellen wie die Ebenen, die auch
über der Winterkarte liegen können. Neu laden musst du die Gebiete dafür nicht. Winterwanderwege,
Schutzgebiete und Sperrungen sind in den Kartenpaketen noch nicht enthalten.

Die Bikekarte zeigt markierte Radrouten und Radwege (pink) und MTB-Routen (orange) mit ihrer Nummer,
unbefestigte Wege gestrichelt, schwere Trails ab S3 gepunktet und Wege mit Radverbot blass. Gebiete, die
vor dem 31.12.2026 erstellt wurden, enthalten die Routen nicht: Tippe beim Gebiet in der App auf „Karte aktualisieren“.

**Während der Aktivität** stellst du die Karte über „Karte“ auf der Steuerungsseite (ganz links) oder mit
dem Ebenen-Knopf auf der großen Karte ein: Kartenart, Kartenbild, was darauf zu sehen ist (Höhenlinien,
Routen, Skitouren, Pisten, Loipen, Orte), Hangneigung oder Lawinenhänge und die Ausrichtung. Jede Änderung
gilt sofort und auch für die nächste Aktivität dieser Sportart; sie steht danach auch in der App.

Die Ebene **Lawinenhänge** schraffiert die Hänge ab 30°, deren Höhe und Richtung der Lawinenlagebericht
nennt; die übrigen Hänge ab 30° sind blass. Eine Waldgrenze zählt vorsichtig ab 1600 m. Dein Server holt
die Berichte für die Regionen deiner Gebiete, die Uhr behält sie für unterwegs. Quelle ist
[lawinen.report](https://lawinen.report):

- Tirol, Südtirol, Trentino und Kärnten: auf Deutsch.
- Schweiz, Lombardei, Venetien und Friaul: aus der Sammlung von lawinen.report, Texte nur auf Englisch.
- Bayern, Salzburg und Vorarlberg: Die Sammlung hat sie nur auf Englisch, deshalb kommen sie auf Deutsch
  direkt vom Warndienst. Antwortet er nicht, springt die Sammlung ein.

Ob ein Bericht noch gilt, prüft die Uhr selbst:

- Gültig: rot schraffiert, auf der großen Karte mit Stufe und Ende der Gültigkeit.
- Abgelaufen, höchstens von vorgestern, und kein gültiger da: grau schraffiert, dazu dauerhaft in Rot
  „Lagebericht von vorgestern, abgelaufen“.
- Älter, noch nicht gültig oder keiner: nichts, und „Kein aktueller Lagebericht“ auf der Karte.

„Lawinenlagebericht“ auf der Startseite zeigt je Region die letzten 5 Berichte zum Nachlesen, abgelaufene
als solche. Während der Aktivität öffnest du sie mit „Lawinen“ auf der Steuerungsseite, in den
Einstellungen der Karte oder durch Antippen der Lawinenstufe auf der großen Karte.

Unter „Karten“ auf der Startseite der Uhr stehen die Gebiete mit ihrem Stand, Antippen zeigt eines
auch ohne Aufzeichnung. Dort (und in der App) wählst du zwischen Vektorkarte und Bildkarte; die
letzte Änderung gilt. Außerhalb deiner Gebiete erscheint die Bildkarte. Dieselbe Seite zeigt, wie
lange die Uhr für eine Kachel braucht.

- `Map/PMTiles.swift`, `Map/VectorTile.swift`: lesen das Paket (PMTiles 3 mit Vektorkacheln bis
  Zoom 14, dazu Höhendaten bis Zoom 12). Die Ebenen stehen in `VectorTile.Layer`.
- `Map/MapStyle.swift`: Farben, Breiten und ab welchem Zoom etwas erscheint.
- `Map/MapLabels.swift`: welche Namen und Zeichen Platz bekommen.
- `Map/Slope.swift`: Neigung aus den Höhen, ihre Klassen und Farben.
- `Map/AvalancheBulletin.swift`: welcher Bericht gezeigt werden darf und welche Hänge er nennt.
  `Map/AvalancheStore.swift` holt die Berichte vom Server (`avalanche-bulletin`).
- `Map/VectorMap.swift`: zeichnet Kacheln und Beschriftung aller Gebiete, neben dem Hauptthread.
- `Map/VectorMapStore.swift`: gleicht Gebiete und Kartenart mit dem Server ab (`map-area`) und meldet
  ihm, was auf der Uhr ist. `Map/MapDownloads.swift` lädt die Dateien im Hintergrund.

## Wie die Aufzeichnung nach OpenAthlete kommt

1. Die Uhr speichert das Training mit Spur in Apple Health.
2. Sie schickt es gleich danach selbst an den Server (`POST /activity-import/watch-app`), als TCX mit
   Runden und Intervallschritten, Sportart und Titel (`Workout/WorkoutFile.swift`,
   `Network/Outbox.swift`). Das läuft im Hintergrund weiter. Ohne Netz bleibt es auf der Uhr, bis
   der Server es hat, höchstens zwei Wochen; versucht wird es bei jedem Öffnen der App.
3. Dasselbe Training aus mehreren Quellen behält der Server einmal, egal was zuerst ankommt:
   **Watch-App vor Suunto, Coros, Garmin und Polar vor Apple Health**. Kommentare, Antworten und die geplante
   Einheit ziehen zur besseren Fassung um (`outranks` und `replaceCopies` im Server).
4. Als Reserve importiert die OpenAthlete-App auf dem iPhone das Training aus Apple Health, etwa bei
   einem Server ohne diese Schnittstelle. Apple Health kennt kein Trailrunning, keine Skitour, kein Skating, kein Gravel und kein
   MTB. Deshalb setzt die Uhr nach dem Import Sportart und Titel auf dem Server selbst.
   Das versucht sie bei jedem Öffnen erneut, bis zu zwei Wochen lang.

## Auf die Uhr spielen

Die Watch-App steckt in der iPhone-App: `apps/web/ios/App/App.xcodeproj` bindet das Watch-Projekt
ein, und das Schema „App“ baut beide.

1. Auf dem Mac `selfhost/xcode.sh` starten. Das Script gleicht Kennung und Team der Watch-App an
   die iPhone-App an (`apps/watch/match-iphone-app.sh`, die Kennung muss die der iPhone-App plus
   ein weiterer Teil sein), baut die Oberfläche und öffnet Xcode.
2. Schema „App“ und das iPhone wählen und ▶︎ drücken. Die Uhr muss mit diesem iPhone gekoppelt
   sein, und auf beiden muss der Entwicklermodus an sein (*Einstellungen → Datenschutz &
   Sicherheit → Entwicklermodus*).
3. Das iPhone gibt die Watch-App an die Uhr weiter, wenn in der Watch-App des iPhones
   *Allgemein → Automatische App-Installation* an ist, sonst dort unter „Verfügbare Apps“ auf
   *Installieren* tippen. Mit Xcode klappt die Weitergabe nicht immer. Dann im selben Fenster das
   Schema „OpenAthleteWatch“ und die Uhr wählen und ▶︎ drücken.
4. Auf der Uhr unter „Anmelden“ die Server-Adresse eingeben, z. B.
   `https://training.marcushaller.de` (das `/api` ergänzt die Uhr selbst), dann E-Mail und
   Passwort.

## Bauen ohne Uhr (nur prüfen)

```bash
xcodebuild -project apps/watch/OpenAthleteWatch.xcodeproj -scheme OpenAthleteWatch \
  -destination 'generic/platform=watchOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

Bei jeder Änderung unter `apps/watch` baut GitHub die App und prüft im Simulator die
Pace-Rechnung, die Datenseiten, das Blättern und die Karte (`.github/workflows/watch.yml`). Das
Testprojekt dafür entsteht aus `apps/watch/Tests/project.yml`; das Xcode-Projekt oben
bleibt davon unberührt.

Den Bau der iPhone-App mit der Watch-App darin prüft derselbe Workflow nur auf Wunsch
(*Run workflow*, unter „iphone“ einen Mac wählen), sinnvoll nach Änderungen an einem der beiden Xcode-Projekte.

Jeder Push startet dafür einen zweiten Lauf „Watch app on a Mac“ und wiederholt ihn, wenn kein Mac
frei war. Rot wird der Lauf des Pushs, und GitHub schickt eine Mail, nur wenn auf `selfhost` der Bau
oder ein Test scheitert. Sonst steht das als Warnung daran; der Lauf auf dem Mac zeigt den Fehler
immer, dort liegen auch die Bilder (`watch-screenshots`).
