# 3DViewer

Kleine Android-App zum Ansehen und Vermessen von STL- und 3MF-Dateien aus dem 3D-Druck.

**Stand:** v4, auf dem Galaxy S26 Ultra getestet (u. a. „Teilen“, „Speichern“, Fehlermeldung bei defekter Datei). Der Maßvergleich mit Bambu Studio steht noch aus.

**Installieren:** in [Obtainium](https://obtainium.imranr.dev/) `https://github.com/Blaintino/3DViewer` als App-Quelle hinzufügen (kein Token, kein Filter).

- Paketname: `de.blaintino.viewer3d`
- Zielgerät: Galaxy S26 Ultra
- Verteilung: GitHub-Releases, Installation und Updates mit Obtainium
- Slicer für die 3MF-Testdateien: Bambu Studio

## Bedienung

- **Öffnen:** STL (binär/ASCII), 3MF, OBJ; über „Öffnen“, „Öffnen mit“ aus dem Dateimanager oder „Teilen“ aus einer anderen App
- **Nur Modell:** ⤢ unten rechts in der Ansicht blendet Werkzeuge und Reiter aus und wieder ein
- **Farben:** unter „Modell“ auf das Farbfeld eines Objekts tippen, um es für die Anzeige umzufärben (die Datei bleibt unverändert)
- **Speichern:** Wurde die Datei von einer anderen App übergeben, legt „Speichern“ eine Kopie an einem selbst gewählten Ort ab
- **S Pen:** schwebend oder aufgesetzt zielen, beim Abheben wird der Punkt gesetzt. Sobald ein Stift erkannt ist, dreht der Finger nur noch (umschaltbar unter Modell → „Finger misst“). Mit dem Werkzeug „Drehen“ dreht auch der Stift.
- **Werkzeuge:** Punkt, Abstand, Winkel, Kreis aus 3 Punkten, ebene Fläche; Fang auf Ecke, Kante oder Fläche
- **Schnitt:** entlang X, Y oder Z mit Konturliste, Lochdurchmessern und 2D-Ansicht
- **Für Claude:** Bericht mit Punkten, Notizen und Maßen kopieren oder teilen, im Format des Mesh-Messwerkzeugs

## Bauen und testen

```bash
npm test
```

```bash
./gradlew assembleDebug
```

`node werkzeuge/testdaten.js` erzeugt die Dateien in `testdaten/`. Das Release läuft nur von Hand über den Workflow „Release“.

## Bibliotheken

three.js 0.188.0 (MIT) und fflate 0.8.4 (MIT) liegen mit Lizenztext unter `app/src/main/assets/web/vendor/`; AndroidX (Apache-2.0). STL-, OBJ- und 3MF-Leser sind selbst geschrieben.

## Grenzen

- Bemalte Flächen (Farbpinsel im Slicer) und Texturen werden nicht angezeigt
- Negativteile und Modifikatoren werden ausgeblendet, nicht abgezogen
- Höchstens 200 MB Dateigröße und 3 Millionen Dreiecke

## Technik

- Kotlin-App mit einer Activity und WebView, Anzeige mit three.js (Darstellung und OrbitControls; eigene Leser)
- Alle Web-Dateien mit fester Version in der APK, kein CDN; Laden über `WebViewAssetLoader`
- Keine INTERNET- und keine Speicherberechtigung; Dateien über „Öffnen mit“ (content-URI) und die System-Dateiauswahl. Das zusammengeführte Manifest der Release-APK wird darauf geprüft.
- minSdk 28, targetSdk aktuell

## Funktionen (Version 1)

1. STL (binär und ASCII) und 3MF öffnen
2. Drehen, zoomen, verschieben; Z zeigt nach oben; Ansicht zurücksetzen; Ansichten oben, vorne, seitlich
3. Abmessungen (X, Y, Z) in mm
4. Messen: zwei Punkte antippen, Fang auf Eckpunkte, Abstand sowie ΔX, ΔY, ΔZ
5. Punktkoordinaten anzeigen und als Text kopieren (Dateikoordinaten in mm, die Zentrierung für die Anzeige ändert die Werte nicht; bei 3MF Einheit und Transformationen berücksichtigen)
6. 3MF-Farben, soweit der Lader sie liefert
7. Verständliche Fehlermeldung bei defekten, zu großen oder nicht unterstützten Dateien

Nicht Teil von Version 1: Bearbeiten, Slicen, STEP.

## Arbeitsweise

- Es wird kein Code aus anderen Programmen übernommen (Bibliotheken sind erlaubt)
- Zuerst ein kurzer Plan, Code erst nach ausdrücklicher Freigabe
- Vor dem ersten Code-Push und vor jedem Release nachfragen
- Aussagen zu Bibliotheken und APIs an der offiziellen Dokumentation prüfen und die Quelle nennen
- Ungetestetes als ungetestet kennzeichnen

## Signatur und Release

- Release-APK mit dauerhaft gleichem Schlüssel signieren, kein Debug-Schlüssel
- Keystore und Passwörter nie committen, ausgeben oder loggen
- `versionCode` bei jedem Release erhöhen
- APK und SHA-256-Prüfsumme an ein normales Release (kein Prerelease) hängen

## Abnahme

- Testdateien: binäre STL, ASCII-STL, 3MF mit mehreren Objekten, mehrfarbige 3MF aus dem eigenen Slicer, defekte Datei
- Abmessungen und ein gemessener Abstand stimmen mit Slicer bzw. CAD überein
- „Öffnen mit“ funktioniert aus dem Dateimanager, auch bei bereits laufender App
- Ein Update über Obtainium installiert ohne vorherige Deinstallation

## Lizenz

[GPL-3.0](LICENSE). Verwendete Bibliotheken behalten ihre eigenen Lizenzhinweise.
