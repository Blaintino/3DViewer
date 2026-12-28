# 3DViewer

Kleine Android-App zum Ansehen und Vermessen von STL- und 3MF-Dateien aus dem 3D-Druck.

**Stand:** Planung. Es gibt noch keinen Code und kein Release.

- Paketname: `de.blaintino.viewer3d`
- Zielgerät: Galaxy S26 Ultra
- Verteilung: GitHub-Releases, Installation und Updates mit Obtainium
- Slicer für die 3MF-Testdateien: Bambu Studio

## Technik

- Kotlin-App mit einer Activity und WebView, Anzeige mit three.js (STLLoader, 3MFLoader, OrbitControls)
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

## Zuerst klären: 3MF-Kompatibilität

Vor dem App-Gerüst mit echten Dateien testen, ob der gewählte three.js-Stand sie vollständig lädt: Production Extension (Objekte in separaten `.model`-Dateien), Baugruppen, Transformationen, Einheiten, Farben.

- <https://threejs.org/docs/pages/ThreeMFLoader.html>
- <https://discourse.threejs.org/t/why-my-3mf-model-can-not-load-and-render-by-threemfloader-and-report-a-error-pls-help/73336> (Forenbeitrag, Stand möglicherweise veraltet)

Reicht der Lader nicht: Optionen mit Aufwand nennen und entscheiden lassen. Zum Vergleich (MIT): 3MF-Lader in C++ unter <https://github.com/Prj-m/fstl-e-android> (`src/core/loader.cpp`); bei Übernahme von Code den Lizenzhinweis beibehalten.

## Arbeitsweise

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
