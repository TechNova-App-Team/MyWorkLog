// ═══ I18N-RUNTIME (EN) MODULE ═══
// Übersetzt LAUFZEIT-generierten deutschen Text auf den /en/-Seiten.
// Die statische Pipeline (tools/i18n) übersetzt nur Text, der IM HTML steht.
// Alles was JS erst zur Laufzeit einfügt (Eintrag-Typen im <select>, Chart-
// Labels, History-Pills, Toasts …) bleibt sonst deutsch. Dieses Script fängt
// genau das ab — NUR wenn <html lang="en">. Auf der deutschen Seite passiert
// NICHTS (kein Overhead, kein Risiko).
//
// Neuer deutscher JS-String sichtbar auf /en/? → hier ins MAP eintragen. Fertig.
(function () {
  'use strict';
  if (document.documentElement.lang !== 'en') return; // nur englische Seiten

  // Deutsch → Englisch. Nur ANZEIGE-Strings (App-Logik keyt auf IDs, nicht Labels).
  var MAP = {
    // ── Halloween (31.10., components/halloween/halloween.js) ──
    'Geister machen keine Pause. Du schon: Ab sechs Stunden Arbeit stehen dir 30 Minuten zu, unter 18 schon ab viereinhalb.': 'Ghosts never take a break. You do: after six hours of work you are owed 30 minutes, under 18 already after four and a half.',
    'Untote arbeiten umsonst. Du nicht: Überstunden in der Ausbildung werden bezahlt oder mit Freizeit ausgeglichen.': 'The undead work for free. You do not: overtime during an apprenticeship is paid or made up with time off.',
    'Wer heute Nacht vergisst auszustempeln, hat morgen eine 30-Stunden-Schicht. Die Stempeluhr spukt nicht, sie zählt nur weiter.': 'Forget to clock out tonight and tomorrow you have a 30-hour shift. The time clock is not haunted, it just keeps counting.',
    'Das Gruseligste an Halloween ist ein Berichtsheft, das drei Wochen hinterherhängt.': 'The scariest thing about Halloween is a training log three weeks behind.',
    'Kürbis schnitzen zählt leider nicht als Arbeitszeit. Außer du lernst Gartenbau.': 'Carving pumpkins does not count as working time. Unless you are training in horticulture.',
    'Ausgeflogen. Angefasst haben sie nichts, deine Einträge sind alle noch da.': 'Flown off. They touched nothing, all your entries are still there.',
    // ── Geburtstag (12.09., components/geburtstag/geburtstag.js) ──
    'Die Kerze ist aus.': 'The candle is out.',
    'Der Mensch hinter MyWorkLog hatte gestern Geburtstag. Die Kerze brennt noch.': 'The person behind MyWorkLog had their birthday yesterday. The candle is still burning.',
    'Mikrofon an. Jetzt pusten.': 'Microphone on. Blow now.',
    'Stopp': 'Stop',
    'Mikrofon wieder aus. Ein Tippen auf die Flamme geht auch.': 'Microphone off again. Tapping the flame works too.',
    'Kein Mikrofon gefunden. Tipp stattdessen auf die Flamme.': 'No microphone found. Tap the flame instead.',
    'Kein Zugriff aufs Mikrofon. Tipp stattdessen auf die Flamme.': 'No access to the microphone. Tap the flame instead.',
    'Das Mikrofon geht gerade nicht. Tipp stattdessen auf die Flamme.': 'The microphone is not working right now. Tap the flame instead.',
    'Ein paar Worte brauche ich schon.': 'I do need a few words.',
    'Schickt …': 'Sending …',
    'Wunsch schicken': 'Send wish',
    'Zu viele Anfragen. Bitte in ein paar Minuten nochmal.': 'Too many requests. Please try again in a few minutes.',
    'Keine Verbindung zum Server. Versuch es gleich nochmal.': 'No connection to the server. Try again in a moment.',
    // ── Umfrage (umfrage.js setzt Knopf und Fehlertext per textContent) ──
    'Bitte wähle mindestens eine Antwort aus.': 'Please choose at least one answer.',
    'Wird gesendet …': 'Sending …',
    'Antwort senden': 'Send answer',
    'Keine Verbindung zum Server. Entweder bist du offline, ein Blocker ist dazwischen, oder es kamen gerade zu viele Anfragen.': 'No connection to the server. Either you are offline, a blocker is in the way, or there were too many requests just now.',
    'Konnte nicht gesendet werden.': 'Could not be sent.',
    // ── P2P Geräte-Sync (p2p-sync.js baut das komplett in JS) ──
    // Geprüft: 'Verbunden'/'Nicht verbunden' kommen NUR in p2p-sync.js vor,
    // 'Offline' ist in beiden Sprachen gleich. Keine Kollision mit anderen Modals.
    'Verbunden': 'Connected',
    'Nicht verbunden': 'Not connected',
    'Rolle wählen': 'Pick a role',
    'Sendet · Code weitergeben': 'Sending · pass the code on',
    'Empfängt · Code eingeben': 'Receiving · enter the code',
    'Verbindung herstellen': 'Connect',
    'Erneut versuchen': 'Try again',
    'Code verarbeiten': 'Use this code',
    'Verarbeite …': 'Working …',
    'Verbinde …': 'Connecting …',
    'Antwort-Code erzeugt': 'Reply code created',
    '1 Gerät': '1 device',
    'keine Netzwerkwege': 'no network routes',
    // ICE-Zustände NICHT hier: p2pIceLabel() liefert sie über p2pL() direkt
    // englisch, weil sie in längere Strings eingesetzt werden ("Netzwerk: …")
    // und ein MAP-Eintrag immer den ganzen Textknoten braucht.
    // Log- und Meldungstexte
    'Verbindung hergestellt': 'Connection established',
    'Verbindung getrennt': 'Connection closed',
    'Kein Relay verfügbar': 'No relay available',
    'Starte Übertragung …': 'Starting transfer …',
    'Führe Einträge zusammen …': 'Merging entries …',
    'Synchronisation abgeschlossen': 'Transfer complete',
    'Alle Daten gesendet, warte auf Bestätigung …': 'All data sent, waiting for confirmation …',
    'Keine Einträge vorhanden': 'No entries yet',
    'Abbruch: keine Netzwerkwege gefunden': 'Stopped: no network routes found',
    'Teste Relay-Server …': 'Testing relay servers …',
    'Getrennt': 'Disconnected',
    'Kopiert': 'Copied',
    'Code fehlt': 'Code missing',
    'Code ungültig': 'Invalid code',
    'Code fehlgeschlagen': 'Could not create code',
    'Schon verarbeitet': 'Already used',
    'Keine Verbindung möglich': 'Cannot connect',
    'Verbindung fehlgeschlagen': 'Connection failed',
    'Synchronisiert': 'Synced',
    'Übertragung bestätigt': 'Transfer confirmed',
    'Direkte Verbindung steht. Daten werden übertragen.': 'Direct connection is up. Data is being transferred.',
    'Die Verbindung wurde beendet.': 'The connection was closed.',
    'Einladungscode liegt in der Zwischenablage.': 'The invite code is on your clipboard.',
    'Antwort-Code liegt in der Zwischenablage.': 'The reply code is on your clipboard.',
    'Füge den Einladungscode vom anderen Gerät ein.': 'Paste the invite code from the other device.',
    'Füge den Antwort-Code vom anderen Gerät ein.': 'Paste the reply code from the other device.',
    'Stelle zuerst eine Verbindung zu einem Gerät her.': 'Connect to a device first.',
    // Eintrag-Typen (custom-types-fields.js DEFAULT_ENTRY_TYPES + typeLabels-Maps)
    'Arbeit': 'Work',
    'Schule': 'School',
    'Berufsschule': 'Vocational school',
    'Urlaub': 'Vacation',
    'Gleittag': 'Flex day',
    'Krank': 'Sick',
    'Krankheit': 'Sickness',
    'Feiertag': 'Holiday',
    'Korrektur': 'Correction',
    // Typ-Beschreibungen
    'Normale Arbeitszeit': 'Regular working time',
    'Berufsschule / Noten': 'Vocational school / grades',
    'Urlaubstage': 'Vacation days',
    // dashboard-ui.js schreibt das Prognose-Label zurueck, sobald genug Tage da sind
    'In 6 Wochen': 'In 6 weeks',
    'Gleittag (Überstundenabbau)': 'Flex day (overtime reduction)',
    'Krankheitstage': 'Sick days',
    'Offizielle Feiertage': 'Official public holidays',
    'Manuelle Saldo-Korrektur (z.B. Angleichung ans Firmen-System)': 'Manual balance correction (e.g. aligning with the company system)',
    // Häufige dynamische Kurz-Labels
    'Projekt': 'Project',
    'Notiz': 'Note',
    'Gesamt': 'Total',
    'Stunden': 'Hours',
    'Heute': 'Today',
    'Woche': 'Week',
    'Monat': 'Month',
    'Jahr': 'Year',
    'Keine Daten': 'No data',
    'Keine Einträge': 'No entries',
    'Wird geladen…': 'Loading…',
    'Wird geladen...': 'Loading...',
    'Soll': 'Target',
    'Ist': 'Actual',
    'Differenz': 'Difference',
    'Saldo': 'Balance',
    // Manuelles App-Update (updateManager.forceUpdate → showToast)
    'App wird aktualisiert': 'Updating app',
    'Neue Version wird geladen – die Seite lädt gleich neu.': 'Loading the new version – the page will reload shortly.',
    // Wochentage (Chart-Achsen, Tages-Labels, JS-generiert)
    'Montag': 'Monday', 'Dienstag': 'Tuesday', 'Mittwoch': 'Wednesday',
    'Donnerstag': 'Thursday', 'Freitag': 'Friday', 'Samstag': 'Saturday', 'Sonntag': 'Sunday',
    'Mo': 'Mon', 'Di': 'Tue', 'Mi': 'Wed', 'Do': 'Thu', 'Fr': 'Fri', 'Sa': 'Sat', 'So': 'Sun',
    // Monate (Charts, Datums-Labels)
    'Januar': 'January', 'Februar': 'February', 'März': 'March', 'April': 'April',
    'Mai': 'May', 'Juni': 'June', 'Juli': 'July', 'August': 'August',
    'September': 'September', 'Oktober': 'October', 'November': 'November', 'Dezember': 'December',
    // Kurzformen: stehen in 21 hartcodierten Arrays quer durch die Komponenten
    // (['Jan','Feb','Mär',…]). Nur diese vier unterscheiden sich vom Englischen.
    'Mär': 'Mar', 'Mrz': 'Mar', 'Okt': 'Oct', 'Dez': 'Dec',
    // Motivations-Hinweise (mobile-nav-extras.js showSmartNotification)
    '✨ Schönes Wochenende!': '✨ Have a great weekend.',
    'Dein Tag ist voll! Genieß die Freizeit! 🏖️': 'Your day is complete — enjoy the time off. 🏖️',
    // Motivations-Zeilen der Aufgaben-Seite (MOTS in pages/aufgaben/index.html)
    'Heute kann dein bester Tag werden.': 'Today can be your best day yet.',
    'Der erste Schritt zählt.': 'The first step is the one that counts.',
    'Du bist am Laufen — bleib dran.': "You're rolling — keep at it.",
    'Momentum aufgebaut.': 'Momentum built.',
    'Guter Start. Du bist auf Kurs.': 'Good start. You are on track.',
    'Ein Viertel geschafft.': 'A quarter done.',
    'Halbzeit. Du schaffst das.': 'Halfway there. You have got this.',
    'Die zweite Hälfte gehört dir.': 'The second half is yours.',
    'Fast geschafft — noch ein Push.': 'Almost there — one more push.',
    '75% durch — Endspurt.': '75% through — final stretch.',
    'Nur noch ein paar — fokussiert bleiben.': 'Just a few left — stay focused.',
    'So nah am Ziel.': 'So close to the finish.',
    'Perfekter Tag.': 'Perfect day.',
    'Alles erledigt.': 'All done.',

    // ─── Saldo-Korrektur-Dialog (dashboard.js, komplett JS-gebaut) ───
    'Saldo anpassen': 'Adjust balance',
    'Manuelle Korrektur, z.B. Angleichung ans Firmen-System':
      'Manual correction, e.g. to match the company system',
    'Aktueller Saldo': 'Current balance',
    'Methode': 'Method',
    'Ziel-Saldo': 'Target balance',
    '− Abziehen': '− Subtract',
    '+ Hinzufügen': '+ Add',
    'Minuten': 'Minutes',
    'Neuer Soll-Saldo (Stunden)': 'New target balance (hours)',
    'Korrektur-Buchung': 'Correction entry',
    'Neuer Saldo': 'New balance',
    'Grund': 'Reason',
    'Angleichung Firmen-System': 'Aligned with company system',
    'Buchen': 'Book',
    'Datum': 'Date',

    // ─── Sidebar- und Command-Palette-Labels ───
    // Die Sidebar wird aus data.settings.nav gerendert, die Labels liegen also
    // in den NUTZERDATEN und nicht im HTML — die statische Pipeline kann sie
    // gar nicht sehen. Deshalb hier.
    'Verlauf': 'History',
    'Bilanz': 'Summary',
    'Jahresansicht': 'Year view',
    'Monatsansicht': 'Month view',
    'Monatvergleich': 'Month comparison',
    'Neu': 'New',
    'Anleitung / Tour': 'Guide / tour',
    'NFC-Chip einrichten': 'Set up NFC chip',
    'Aufgaben Manager': 'Task manager',
    'Rechte-Checker': 'Rights checker',
    'Repo-Analyse': 'Repo analysis',
    'Backup / Export': 'Backup / export',
    'Schatten-Berichtsheft': 'Shadow logbook',
    'IHK-Berichtsheft endet 2026': 'IHK report book ends in 2026',
    'Ausbilder / Betrieb verbinden': 'Trainer / connect company',
    'Freunde einladen': 'Invite friends',
    'IT Professional Hub': 'IT professional hub',
    'IHK': 'IHK',

    // ─── Saldo-Trend-Karte (charts.js renderTrend: Richtung + Volatilitaet) ───
    'Steigend': 'Rising', 'Fallend': 'Falling', 'Stabil': 'Stable',
    'Leicht ↑': 'Slightly ↑', 'Leicht ↓': 'Slightly ↓',
    'Positiv': 'Positive', 'Negativ': 'Negative',
    'Niedrig': 'Low', 'Mittel': 'Medium', 'Hoch': 'High',
    // ─── Urlaubs-KPI (dashboard-ui.js) ───
    'Urlaubsstunden': 'Vacation hours',
    // ─── Settings: Typ-/Feld-Manager und Cloud-Tab (JS-gerendert) ───
    'Noch keine abgeschlossenen Jahre vorhanden.': 'No completed years yet.',
    'Deine Typen': 'Your types',
    'Noch keine eigenen Typen': 'No custom types yet',
    'Erstelle z.B. „Fitness", „Coaching" oder „Pendeln" für genauere Tracking-Kategorien.':
      'Create types like "fitness", "coaching" or "commuting" for more precise tracking categories.',
    'Neuer Eintrag-Typ': 'New entry type',
    'Du änderst einen Standard-Typ. Für einen zusätzlichen Typ nimm „Neuer Eintrag-Typ“ unter „Deine Typen“.':
      'You are changing a built-in type. To add another type, use "New entry type" under "Your types".',
    'Deine Felder': 'Your fields',
    'Neues Feld': 'New field',
    'Noch keine Custom Fields': 'No custom fields yet',
    'Erweitere Einträge um eigene Felder wie „Client", „Billable" oder „Projekt-Code".':
      'Extend entries with your own fields such as "client", "billable" or "project code".',
    'Vor 1 Stunde': '1 hour ago', 'Vor 24h': '24h ago',
    'Vor 7 Tagen': '7 days ago', 'Vor 30 Tagen': '30 days ago',
    'Nutze die Buttons um manuell hoch- oder runterzuladen.': 'Use the buttons to upload or download manually.',
    'Alle Systeme operational': 'All systems operational',

    // ─── Aufgaben-Seite ───
    'Einstellungen': 'Settings',
    'Ein-/Ausklappen': 'Expand / collapse',
    'Aufgabe hinzufügen…': 'Add task…',
    'Kategorie': 'Category',
    'Erinnerung': 'Reminder',


    // ─── Allgemeine Statuswörter (u. a. Einstellungen, Leistung, Datenschutz) ───
    'Läuft': 'Active',
    'Gehalt / Monat': 'Salary / month',
    '1. Jahr': 'Year 1', '2. Jahr': 'Year 2', '3. Jahr': 'Year 3', '4. Jahr': 'Year 4',
    'Position': 'Position',

    // ─── Berichtsheft ───
    // Häufige Toast-/Status-Wörter (JS-generiert quer über Tool-Seiten)
    'Gespeichert': 'Saved', 'Gespeichert!': 'Saved!', 'Gelöscht': 'Deleted', 'Kopiert': 'Copied',
    'Kopiert!': 'Copied!', 'Fehler': 'Error', 'Erfolg': 'Success', 'Fertig': 'Done',
    'Abgebrochen': 'Cancelled', 'Rückgängig': 'Undo', 'Vollständig': 'Complete',
    'Unvollständig': 'Incomplete', 'Unterschrieben': 'Signed', 'In Bearbeitung': 'In progress',
    'Offen': 'Open', 'Erledigt': 'Done', 'Alle': 'All',
    'Mehr': 'More', 'Weniger': 'Less', 'Aktiv': 'Active', 'Inaktiv': 'Inactive',
    'Keine': 'None', 'Ja': 'Yes', 'Nein': 'No', 'Speichern': 'Save', 'Abbrechen': 'Cancel',
    'Zurück': 'Back', 'Weiter': 'Next', 'Öffnen': 'Open',
    'Hinzufügen': 'Add', 'Entfernen': 'Remove',
    'Suchen': 'Search', 'Filtern': 'Filter', 'Sortieren': 'Sort',
    // Karten-Steuerung (/archflow/) und allgemeine Woerter
    'Besucher': 'Visitors',
    'Vergrößern': 'Zoom in',
    'Verkleinern': 'Zoom out',
    'Zurücksetzen': 'Reset',
    // Ereignisnamen — /analytics/ uebersetzt sie selbst (T() in insights.js), die DSGVO-Seite nennt einige davon im Text
    'Eintrag erstellt': 'Entry created',
    'Eintrag bearbeitet': 'Entry edited',
    'Timer benutzt': 'Timer used',
    'Daten exportiert': 'Data exported',
    'App installiert': 'App installed',
    // Auto-Recovery / Speicher-Toasts (state-config.js loadPersistedData, storage-save.js save).
    // Titel sind emoji-frei, weil showCustomMessage das Leading-Emoji strippt (cleanTitle).
    // Der „aus Backup wiederhergestellt"-Body interpoliert einen Zeitstempel → nicht exakt
    // matchbar → bleibt auf /en/ deutsch (seltener Recovery-Fall, Titel übersetzt trotzdem).
    'Daten wiederhergestellt': 'Data recovered',
    'Daten beschädigt': 'Data corrupted',
    'Deine lokal gespeicherten Daten konnten nicht gelesen werden und es war kein lokales Backup verfügbar. Lade deine Daten aus der Cloud, um sie wiederherzustellen.': 'Your locally stored data could not be read and no local backup was available. Load your data from the cloud to restore it.',
    'Speicher voll': 'Storage full',
    // Import-Menue (modals.js showBackupMenu) — die Fehlermeldung unten verweist auf „Full backup“
    'Vollständiges Backup': 'Full backup',
    'JSON-Datei (v2 oder Legacy)': 'JSON file (v2 or legacy)',
    'Verschlüsseltes Backup': 'Encrypted backup',
    'Mit Passwort geschützt': 'Protected with a password',
    'Aus Excel oder CSV übernehmen': 'Import from Excel or CSV',
    'Zeiten aus einer Tabelle oder anderen App': 'Times from a spreadsheet or another app',
    // Import eines verschluesselten Backups (encrypted-backup.js)
    'Das Backup ist beschädigt. Deine bisherigen Daten sind unverändert.': 'The backup is damaged. Your existing data has not been changed.',
    'Das Backup passt nicht in den Speicher dieses Browsers. Deine bisherigen Daten sind unverändert.': 'The backup does not fit into this browser\'s storage. Your existing data has not been changed.',
    'Falsches Passwort': 'Wrong password',
    'Import fehlgeschlagen': 'Import failed',
    'Das Passwort passt nicht zu dieser Datei. Achte auf Groß- und Kleinschreibung.': 'The password does not match this file. Check upper and lower case.',
    'Diese Datei ist kein verschlüsseltes MyWorkLog-Backup. Ein normales Backup spielst du unter Import über „Vollständiges Backup“ ein.': 'This file is not an encrypted MyWorkLog backup. Restore a normal backup under Import via “Full backup”.',
    'Deine Änderung konnte nicht gespeichert werden — der lokale Speicher ist voll. Bitte exportiere ein Backup und leere den Papierkorb.': 'Your change could not be saved — local storage is full. Please export a backup and empty the trash.',

    // ─── View-Titel (tab-navigation.js `titles` → .page-title + document.title) ───
    'Übersicht': 'Overview',
    'Daten-Analyse & Historie': 'Data analysis & history',
    'IHK / Karriere': 'IHK / career',
    'Berufsschule & Noten': 'Vocational school & grades',
    'Ziele & Fokus': 'Goals & focus',
    'Jahresübersicht & Insights': 'Year overview & insights',
    'Monats-Vergleich & Detailanalyse': 'Month comparison & detail analysis',
    'Wochenansicht': 'Week view',
    // Sidebar-Label + Command-Palette + Seitentitel. Steht in
    // data.settings.nav bzw. wird von tab-navigation.js erzeugt — die
    // statische Pipeline sieht davon nichts.
    'Urlaubsplaner': 'Vacation planner',
    'AI-Bot Assistent': 'AI bot assistant',
    'Aufgaben': 'Tasks',
    'Ziele': 'Goals',

    // ─── Geteilter Footer (wird per fetch nachgeladen → nie in der statischen Pipeline) ───
    'App öffnen': 'Open app',
    'Daten übernehmen': 'Import your data',
    'Anbieter-Vergleich': 'Compare providers',
    'Berichtsheft-Vorlage': 'Training log template',
    'Berichtsheft-Beispiele': 'Training log examples',
    'Arbeitszeitrechner': 'Working hours calculator',
    'Über uns': 'About us',
    'So funktioniert MyWorkLog': 'How MyWorkLog works',
    'Mein Reisetraum': 'My travel dream',
    'Für Berufsschulen': 'For vocational schools',
    'IHK-Berichtsheft endet 2026': 'IHK report book ends in 2026',
    'Für Ausbilder': 'For trainers',
    'Produkt': 'Product',
    'Ausbildungs-Pass': 'Training pass',
    'Mehrere Wochen auf einmal schreiben, diktieren, Prüfungs-Check und doppelt so viel KI am Tag. Einmal zahlen ab 9,99 €, kein Abo.': 'Write several weeks at once, dictate, run the exam check and get twice as much AI per day. Pay once from €9.99, no subscription.',
    'Pass ansehen': 'See the pass',
    'Ressourcen': 'Resources',
    'Berichtsheft': 'Report book',
    'Feedback & Support': 'Feedback & support',
    'Frage oder Problem melden': 'Ask a question or report a problem',
    'Preise': 'Pricing',
    'Was ist MyWorkLog?': 'What is MyWorkLog?',
    'Datenschutz': 'Privacy',
    'Impressum': 'Legal notice',
    'AGB': 'Terms',
    'Vertrag widerrufen': 'Withdraw from contract',
    'Navigation': 'Navigation',
    'Kontakt': 'Contact',
    'Die kostenlose Zeiterfassung für Auszubildende. Open Source, DSGVO-konform & offline-first.':
      'The free time tracker for apprentices. Open source, GDPR-compliant and offline-first.',

    // ─── Wetter-Karte (weather.js) ───
    'Klar': 'Clear', 'Überwiegend klar': 'Mostly clear', 'Bewölkt': 'Cloudy',
    'Teilweise bewölkt': 'Partly cloudy', 'Bedeckt': 'Overcast', 'Nebel': 'Fog',
    'Nieselregen': 'Drizzle', 'Regen': 'Rain', 'Leichter Regen': 'Light rain',
    'Starker Regen': 'Heavy rain', 'Schneefall': 'Snow', 'Schnee': 'Snow',
    'Gewitter': 'Thunderstorm', 'Schauer': 'Showers', 'Wind': 'Wind',
    'Stadt ändern': 'Change city', 'Schließen': 'Close',

    // ─── Kurz-Labels aus Karten/Charts/Tooltips ───
    'Kein Eintrag': 'No entry',
    'Keine Alerts – alles läuft perfekt!': 'No alerts — everything is running perfectly.',
    'Alle ausblenden': 'Hide all',
    'Alle einblenden': 'Show all',
    'Intervall (Wochen)': 'Interval (weeks)',
    'Über/Unterstunden': 'Over/under time',
    'Überstunden': 'Overtime',
    'Ø pro Tag': 'Avg. per day',
    'Stunden gesamt': 'Total hours',
    'Tage dabei': 'Days on board',
    'Einträge': 'Entries',
    'Bearbeiten': 'Edit',
    'Löschen': 'Delete',
    'Tracking': 'Tracking',
    'Sehr sparsam': 'Very economical',
    'Sehr gut!': 'Very good.',
    'Könnte besser sein': 'Could be better',
    'Neutral': 'Neutral',

    // ─── Allgemeine Woerter, die frueher auch die Diagramm-Dialoge trugen ───
    'Saldo Trend': 'Balance trend',
    'Linie': 'Line',
    'Fläche': 'Area',
    'Balken': 'Bars',
    'Farbe': 'Color',
    'Voll': 'Solid',
    'Effekte': 'Effects',
    'Regenbogen': 'Rainbow',
    'Nulllinie': 'Zero line',
    'Tempo': 'Speed',
    'Arbeitszeit-Verteilung': 'Working time distribution',
    'Vorschau': 'Preview',
    'Abspielen': 'Play',
    'Darstellung': 'Appearance',
    'Balkenhöhe': 'Bar height',
    'Optionen': 'Options',

    // ─── Deutsche Feiertage (vacation-holidays.js) ───
    'Neujahr': "New Year's Day",
    'Heilige Drei Könige': 'Epiphany',
    'Karfreitag': 'Good Friday',
    'Ostersonntag': 'Easter Sunday',
    'Ostermontag': 'Easter Monday',
    'Tag der Arbeit': 'Labour Day',
    'Christi Himmelfahrt': 'Ascension Day',
    'Pfingstsonntag': 'Whit Sunday',
    'Pfingstmontag': 'Whit Monday',
    'Fronleichnam': 'Corpus Christi',
    'Mariä Himmelfahrt': 'Assumption Day',
    'Tag der Deutschen Einheit': 'German Unity Day',
    'Reformationstag': 'Reformation Day',
    'Allerheiligen': "All Saints' Day",
    'Buß- und Bettag': 'Day of Repentance and Prayer',
    'Heiligabend': 'Christmas Eve',
    '1. Weihnachtsfeiertag': 'Christmas Day',
    '2. Weihnachtsfeiertag': 'Boxing Day',
    'Silvester': "New Year's Eve",
    'Weltkindertag': "World Children's Day",
    'Internationaler Frauentag': "International Women's Day",

    // ── IHK-PDF-Import (bh-ihk-import.js) ──
    // Der Name des Vordrucks bleibt deutsch: es ist die Bezeichnung eines
    // deutschen Behoerdenformulars, wie bei den IHK-Vordrucken.
    'Bitte eine PDF-Datei auswählen.': 'Please choose a PDF file.',
    'PDF-Engine wird noch geladen. Bitte einen Moment warten und erneut versuchen.':
      'The PDF engine is still loading. Please wait a moment and try again.',
    'Es konnten keine auswertbaren Tagesberichte in der PDF gefunden werden. Möglicherweise ist das Format abweichend.':
      'No readable daily reports were found in this PDF. The format may differ from the expected one.',
    'Geprüft & Unterschrieben': 'Checked & signed',
    'Fertiggestellt': 'Completed',
    'Bereits vorhanden': 'Already there'
  };

  // ─── Muster für Text mit eingesetzten Werten ───────────────────────────
  // Exakte Treffer deckt MAP ab. Alles, wo JS Zahlen/Daten hineinschreibt
  // ("vor 2d", "Ø Saldo: +1.5h"), braucht ein Muster. Reihenfolge zählt:
  // spezifische Regeln vor allgemeinen, sonst frisst die allgemeine zuerst.
  var RULES = [
    // ── Dashboard-Kacheln (dashboard-ui.js): Urlaub und Prognose ──
    [/^([\d.,]+) genommen$/g, '$1 taken'],
    [/^([\d.,]+) h genommen$/g, '$1 h taken'],
    [/^Prognose ab (\d+) Tagen:$/g, 'Forecast from $1 days:'],
    // Einrichtungs-Karte (app-startup.js, checkSetupHint)
    [/^Gerade gilt: ([\d.,]+) h pro Woche, ([\d.,]+) Urlaubstage\.$/g, 'Currently: $1 h per week, $2 vacation days.'],
    [/^Gerade gilt: ([\d.,]+) h pro Woche, ([\d.,]+) h Urlaub\.$/g, 'Currently: $1 h per week, $2 h vacation.'],
    // ── Geburtstag: Restzeit der Kerze und Server-Status tragen Zahlen ──
    [/^Die Kerze brennt herunter, noch (\d+) h (\d+) min\.$/g, 'The candle burns down, $1 h $2 min left.'],
    [/^Server antwortete mit (\d+)$/g, 'Server answered with $1'],
    // Pausen-Warnung der Stempeluhr (mobile-nav-extras.js)
    [/^([\d.,]+) h Arbeit – gesetzlich sind mindestens 45 Minuten Pause nötig\.$/g, '$1 h of work – the law requires a break of at least 45 minutes.'],
    [/^Du arbeitest seit ([\d.,]+) h – bitte mach eine Pause \(mindestens 30 Minuten\)\.$/g, 'You have been working for $1 h – please take a break (at least 30 minutes).'],
    // ── IHK-PDF-Import: Zahl steht vorne, deshalb kein MAP-Eintrag moeglich ──
    [/^(\d+) Wochen gefunden$/g, '$1 weeks found'],
    [/^(\d+) Wochen importieren$/g, 'Import $1 weeks'],
    [/^(\d+) Woche importieren$/g, 'Import $1 week'],
    [/^Fehler beim Lesen der PDF: (.*)$/g, 'Could not read the PDF: $1'],
    // Zwei Regeln statt einer Gruppe: das deutsche Plural-"e" ist nicht das
    // englische "s", ein $2-Durchreichen ergaebe "3 reporte imported".
    [/^(\d+) Berichte importiert$/g, '$1 reports imported'],
    [/^(\d+) Bericht importiert$/g, '$1 report imported'],

    // ── P2P Geräte-Sync: Texte mit eingesetzten Zahlen (können nicht ins MAP) ──
    // 🔴 Jede Zeile aus p2pLog() traegt ein Zeitstempel-Praefix "[HH:MM:SS] ".
    // Ein reines ^-Anker-Muster trifft deshalb NIE — die Gruppe (TS)? faengt es
    // ab und gibt es unveraendert zurueck. Gilt fuer jede neue Log-Regel hier.
    [/^(\[\d\d:\d\d:\d\d\] )?Verbindung hergestellt$/g, '$1Connection established'],
    [/^(\[\d\d:\d\d:\d\d\] )?Verbindung getrennt$/g, '$1Connection closed'],
    [/^(\[\d\d:\d\d:\d\d\] )?Per Link verbunden: erst Prüfziffer vergleichen, dann übertragen$/g, '$1Connected via link: compare the check code first, then transfer'],
    [/^(\[\d\d:\d\d:\d\d\] )?Starte Übertragung …$/g, '$1Starting transfer …'],
    [/^(\[\d\d:\d\d:\d\d\] )?Führe Einträge zusammen …$/g, '$1Merging entries …'],
    [/^(\[\d\d:\d\d:\d\d\] )?Synchronisation abgeschlossen$/g, '$1Transfer complete'],
    [/^(\[\d\d:\d\d:\d\d\] )?Alle Daten gesendet, warte auf Bestätigung …$/g,
      '$1All data sent, waiting for confirmation …'],
    [/^(\[\d\d:\d\d:\d\d\] )?Keine Einträge vorhanden$/g, '$1No entries yet'],
    [/^(\[\d\d:\d\d:\d\d\] )?Kein Relay verfügbar$/g, '$1No relay available'],
    [/^(\[\d\d:\d\d:\d\d\] )?Teste Relay-Server …$/g, '$1Testing relay servers …'],
    [/^(\[\d\d:\d\d:\d\d\] )?Abbruch: keine Netzwerkwege gefunden$/g,
      '$1Stopped: no network routes found'],
    [/^(\[\d\d:\d\d:\d\d\] )?Abbruch: Zeitüberschreitung nach (\d+)s$/g,
      '$1Stopped: timed out after $2s'],
    [/^(\[\d\d:\d\d:\d\d\] )?Gathering abgekürzt nach (\d+)s$/g,
      '$1Route search cut short after $2s'],
    [/^(\[\d\d:\d\d:\d\d\] )?Paket (\d+)\/(\d+) gesendet \((\d+) Einträge\)$/g,
      '$1Packet $2/$3 sent ($4 entries)'],
    [/^(\[\d\d:\d\d:\d\d\] )?Paket (\d+)\/(\d+) empfangen$/g, '$1Packet $2/$3 received'],
    [/^(\[\d\d:\d\d:\d\d\] )?Gegenstelle "(.+)" meldet (\d+) Einträge$/g,
      '$1Peer "$2" reports $3 entries'],
    [/^(\[\d\d:\d\d:\d\d\] )?Zusammengeführt: (\d+) neu, (\d+) aktualisiert, (\d+) unverändert$/g,
      '$1Merged: $2 new, $3 updated, $4 unchanged'],
    [/^(\[\d\d:\d\d:\d\d\] )?Gegenstelle bestätigt: (\d+) empfangen, (\d+) übernommen$/g,
      '$1Peer confirmed: $2 received, $3 applied'],
    [/^(\[\d\d:\d\d:\d\d\] )?(\d+) Relay-Weg\(e\) verfügbar$/g, '$1$2 relay route(s) available'],
    [/^(\[\d\d:\d\d:\d\d\] )?Kein Relay — Verbindung nur direkt oder im selben Netz$/g,
      '$1No relay — direct connection or same network only'],
    [/^(\[\d\d:\d\d:\d\d\] )?Relay OK: (\d+) Relay, (\d+) STUN, (\d+) lokal$/g,
      '$1Relay OK: $2 relay, $3 STUN, $4 local'],
    [/^(\[\d\d:\d\d:\d\d\] )?Kein Relay: (\d+) STUN, (\d+) lokal$/g,
      '$1No relay: $2 STUN, $3 local'],
    [/^(\[\d\d:\d\d:\d\d\] )?Netzwerk: (.+)$/g, '$1Network: $2'],
    [/^(\[\d\d:\d\d:\d\d\] )?Fehler: (.+)$/g, '$1Error: $2'],
    [/^(\[\d\d:\d\d:\d\d\] )?Relay-Test fehlgeschlagen: (.+)$/g, '$1Relay test failed: $2'],
    // Anmelde-Meldungen aus supabase-ui.js (authFehlerText). JS-generiert, also
    // hier und nirgends sonst - der i18n-Build sieht diese Zeichenketten nie.
    [/^Gerade wurden zu viele Anmelde-Mails verschickt\. Versuch es in etwa einer Stunde noch einmal — oder melde dich mit einem Google-Konto an, dafür braucht es keine E-Mail\.$/g,
      'Too many sign-in emails have just been sent. Try again in about an hour \u2014 or sign in with a Google account, which needs no email.'],
    [/^Dieser Anmelde-Link ist abgelaufen oder wurde schon benutzt\. Fordere einen neuen an\.$/g,
      'This sign-in link has expired or has already been used. Request a new one.'],
    [/^Diese E-Mail-Adresse sieht nicht gültig aus\. Bitte prüfe die Schreibweise\.$/g,
      'That email address does not look valid. Please check the spelling.'],
    [/^Neue Anmeldungen sind gerade abgeschaltet\.$/g, 'New sign-ups are currently disabled.'],
    [/^Keine Verbindung zum Server\. Prüfe deine Internetverbindung\.$/g,
      'No connection to the server. Check your internet connection.'],
    [/^Anmeldung fehlgeschlagen: (.+)$/g, 'Sign-in failed: $1'],
    [/^Einrichten abgebrochen[.] Es wurde kein Passkey angelegt[.]$/g, 'Setup cancelled. No passkey was created.'],
    [/^Anmeldung fehlgeschlagen\.$/g, 'Sign-in failed.'],
    [/^(Discord|GitHub|Google)-Anmeldung fehlgeschlagen: (.+)$/g, '$1 sign-in failed: $2'],
    [/^Anmeldelink verschickt\. Öffne deine E-Mail und tippe auf den Link\.$/g,
      'Sign-in link sent. Open your email and tap the link.'],
    // Passkey-Meldungen (supabase-ui.js / api-cloud-sync.js). Ebenfalls
    // JS-generiert und damit unsichtbar fuer den i18n-Build.
    [/^Die Passkey-Anmeldung wurde abgebrochen — oder auf diesem Gerät liegt noch keiner für MyWorkLog\. Richte ihn einmalig in den Einstellungen unter Cloud ein\.$/g,
      'Passkey sign-in was cancelled \u2014 or this device has no passkey for MyWorkLog yet. Set one up once under Settings \u2192 Cloud.'],
    [/^Dieser Passkey gehört zu keinem Konto hier\. Melde dich einmal anders an und richte ihn danach neu ein\.$/g,
      'This passkey does not belong to an account here. Sign in another way once, then set it up again.'],
    [/^Für dieses Gerät gibt es hier schon einen Passkey\.$/g, 'This device already has a passkey here.'],
    [/^Der Vorgang hat zu lange gedauert\. Versuch es noch einmal\.$/g, 'That took too long. Please try again.'],
    [/^Für dieses Konto sind bereits die maximal möglichen Passkeys eingerichtet\.$/g,
      'This account already has the maximum number of passkeys.'],
    [/^Passkeys sind für dieses Konto gerade nicht verfügbar\.$/g, 'Passkeys are currently unavailable for this account.'],
    [/^Passkeys werden auf diesem Gerät nicht unterstützt$/g, 'This device does not support passkeys'],
    [/^Zum Einrichten eines Passkeys musst du angemeldet sein$/g, 'You must be signed in to set up a passkey'],
    [/^Passkey eingerichtet: (.+)\. Beim nächsten Anmelden reicht jetzt Fingerabdruck oder Gesicht\.$/g,
      'Passkey set up: $1. Next time, your fingerprint or face is enough.'],
    [/^Passkey eingerichtet\. Beim nächsten Anmelden reicht jetzt Fingerabdruck oder Gesicht\.$/g,
      'Passkey set up. Next time, your fingerprint or face is enough.'],
    [/^Passkey entfernt\. Im Schlüsselbund deines Geräts liegt er weiterhin — dort musst du ihn getrennt löschen\.$/g,
      'Passkey removed. It still exists in your device keychain \u2014 delete it there separately.'],
    [/^Noch keiner eingerichtet\.$/g, 'None set up yet.'],
    [/^Warte auf Bestätigung…$/g, 'Waiting for confirmation\u2026'],
    [/^Entfernen$/g, 'Remove'],
    [/^seit (.+)$/g, 'since $1'],
    // Statuszeilen ausserhalb des Logs (kein Zeitstempel)
    [/^Suche Netzwerkwege …\s+([\d.,]+)s$/g, 'Looking for network routes …  $1s'],
    [/^Netzwerkwege gefunden: (\d+)\s+·\s+([\d.,]+)s$/g, 'Network routes found: $1  ·  $2s'],
    [/(\d+)× lokal/g, '$1× local'],
    [/(\d+)× über STUN/g, '$1× via STUN'],
    [/(\d+)× über Relay/g, '$1× via relay'],
    [/^Gegenstelle: (.+)$/g, 'Peer: $1'],
    [/^Letzte Übertragung:$/g, 'Last transfer:'],

    // ── Ganze Saetze zuerst ── sonst zerlegt eine Wort-Regel weiter unten den
    // Satz ("Saldo" → "balance") und das Satz-Muster trifft nicht mehr.
    [/Du arbeitest durchschnittlich ([\d.,]+) Stunden pro Monat\./g,
      'You work an average of $1 hours per month.'],
    [/Du arbeitest durchschnittlich ([\d.,]+)h pro Tag\. Überlege, Pausen einzulegen oder Urlaub zu planen\./g,
      'You work an average of $1h per day. Consider taking breaks or planning some time off.'],
    [/Dein Jahres-Saldo ist positiv\. Solltest du mehr arbeiten, um auszugleichen\?/g,
      'Your yearly balance is positive. Should you work more to even it out?'],
    [/Dein Jahres-Saldo ist negativ\. Solltest du mehr arbeiten, um auszugleichen\?/g,
      'Your yearly balance is negative. Should you work more to even it out?'],
    [/Dein Jahres-Saldo ist ausgeglichen\. Solltest du mehr arbeiten, um auszugleichen\?/g,
      'Your yearly balance is even. Should you work more to even it out?'],
    [/Du warst Sehr gut dabei\./g, 'You kept it up very well.'],
    [/Du warst Gut dabei\./g, 'You kept it up well.'],
    [/Du warst Könnte besser sein dabei\./g, 'Your consistency could be better.'],
    [/Versuche, regelmäßiger zu arbeiten!/g, 'Try to work more regularly.'],
    [/Großartig!/g, 'Great work.'],
    [/([\d.,]+)h Saldo in dieser Woche\. Das war ein Spitzenwert!/g,
      '$1h balance that week — your best result.'],
    [/Basierend auf deinem aktuellen Tempo wirst du mit einem Saldo von ([\d.,+-]+)h das Jahr beenden\./g,
      'At your current pace you will finish the year with a balance of $1h.'],
    [/([\d.,]+)h Arbeit, (\d+) Arbeitstage\./g, '$1h worked across $2 working days.'],
    [/Service Worker aktuell \((v[\d.]+)\) — Update vollständig geladen\./g,
      'Service worker up to date ($1) — update fully loaded.'],
    [/Du liegst aktuell extrem weit im unteren grünen Spektrum/g,
      'You are currently far down in the green range'],
    [/Überdurchschnittlich, aber IHK-technisch noch sicher/g,
      'Above average, but still safe for IHK purposes'],
    [/Keine Berufsschule \(Regulär\)/g, 'No vocational school (regular)'],
    [/Zuletzt geprüft:/g, 'Last checked:'],
    [/Zuletzt aktualisiert:/g, 'Last updated:'],
    [/Aktualisiert (\d{2}:\d{2})/g, 'Updated $1'],
    [/Erstellt am:/g, 'Created:'],
    // View-Titel auch innerhalb von document.title ("MyWorkLog | Übersicht")
    [/Daten-Analyse & Historie/g, 'Data analysis & history'],
    [/Monats-Vergleich & Detailanalyse/g, 'Month comparison & detail analysis'],
    [/Jahresübersicht & Insights/g, 'Year overview & insights'],
    [/Berufsschule & Noten/g, 'Vocational school & grades'],
    [/Ziele & Fokus/g, 'Goals & focus'],
    [/AI-Bot Assistent/g, 'AI bot assistant'],
    [/Wochenansicht/g, 'Week view'],
    [/Urlaubsplaner/g, 'Vacation planner'],
    [/IHK \/ Karriere/g, 'IHK / career'],
    [/Übersicht/g, 'Overview'],
    // Insight-Titel
    [/Durchschnittliche Monatsleistung/g, 'Average monthly output'],
    [/Dein stärkster Monat/g, 'Your strongest month'],
    [/Jahres-Saldo Trend/g, 'Yearly balance trend'],
    [/Konsistenz-Score/g, 'Consistency score'],
    [/Deine produktivste Woche/g, 'Your most productive week'],
    [/Jahresende Prognose/g, 'Year-end forecast'],
    // Begruessung im Dashboard-Kopf (weather.js updateGreetingWeather).
    // Muss eine Regel sein, kein MAP-Eintrag: der Nutzername haengt im selben
    // Textknoten ("Guten Abend, Sven") und darf natuerlich nicht angefasst werden.
    [/\bGuten Morgen\b/g, 'Good morning'],
    [/\bGuten Vormittag\b/g, 'Good morning'],
    [/\bGuten Nachmittag\b/g, 'Good afternoon'],
    [/\bGuten Abend\b/g, 'Good evening'],
    [/\bGute Nacht\b/g, 'Good night'],
    [/\bWetter anzeigen\b/g, 'Show weather'],
    // Eintragstypen NUR verankert ersetzen — hinter dem Typ-Emoji oder als
    // Segment zwischen Trennzeichen. Freistehend waeren sie zu gefaehrlich
    // (siehe Kommentar bei den geloeschten WORD_RULES).
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Berufsschule\b/gu, '$1Vocational school'],
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Feiertag\b/gu, '$1Holiday'],
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Urlaub\b/gu, '$1Vacation'],
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Arbeit\b/gu, '$1Work'],
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Schule\b/gu, '$1School'],
    [/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*)Krank\b/gu, '$1Sick'],
    [/([+\-][\d.,]+h) Saldo\b/g, '$1 balance'],
    // Wetter-Karte (weather.js)
    [/\bGefühlt ([\d.,-]+)°/g, 'Feels like $1°'],
    [/\bGefühlt\b/g, 'Feels like'],
    [/\bFeuchte\b/g, 'Humidity'],
    // Cloud-Buttons (api-cloud-sync.js)
    [/\bWiederherstellen…/g, 'Restoring…'],
    [/\bWiederherstellen\b/g, 'Restore'],
    // Export-Meldung (history-export.js)
    [/\bExport gestartet\b/g, 'Export started'],
    [/Export von (\d+) gefilterten Einträgen als (\w+) wird vorbereitet/g,
      'Preparing an export of $1 filtered entries as $2'],
    // Eintrag-Info-Texte: von der App erzeugt und im Eintrag gespeichert
    // (e.info), tauchen in Historie, Tooltips und Detail-Ansicht auf.
    [/\bManuell \(/g, 'Manual ('],
    [/\bKrankmeldung\b/g, 'Sick note'],
    [/\bKrankheit\b/g, 'Sickness'],
    [/\bUrlaubstag\b/g, 'Vacation day'],
    [/\bBerufsschule - /g, 'Vocational school – '],
    [/([\d.,]+)h Unterricht → ([\d.,]+)h angerechnet/g, '$1h of lessons → $2h credited'],
    [/\bUngerade\b/g, 'odd week'],
    [/\bGerade\b/g, 'even week'],
    [/inkl\. ([\d.,]+) Übertrag aus Vorjahr/g, 'incl. $1 carried over from last year'],
    [/([\d.,]+h) ungenutzt/g, '$1 unused'],
    [/Ø ([\d.,]+)h gearbeitet um/g, 'avg. $1h worked at'],
    [/\bHoch: /g, 'High: '],
    [/\bTief: /g, 'Low: '],
    [/\(Vormonat\)/g, '(previous month)'],
    [/\(Aktuell\)/g, '(current)'],
    [/\bAktuelle Streak\b/g, 'Current streak'],
    [/\bGearbeitet\b/g, 'Worked'],
    [/\bArbeitstage\b/g, 'Working days'],
    [/\bFortschritt\b/g, 'Progress'],
    [/\bWochenende\b/g, 'Weekend'],
    [/\bSupport & Community\b/g, 'Support & community'],
    [/\bAktualisieren\b/g, 'Refresh'],
    [/(\w{2}): Eingetragen/g, '$1: logged'],
    [/⚠️ Leicht negativ/g, '⚠️ Slightly negative'],
    [/\bLeicht positiv\b/g, 'Slightly positive'],
    [/\bSehr positiv\b/g, 'Very positive'],
    [/\bUnbekannt\b/g, 'Unknown'],
    // Wochentage und Monate auch INNERHALB laengerer Texte ("Berufsschule -
    // Mittwoch (…)", "Juni (Vormonat)"). Eindeutig deutsch, koennen also nicht
    // versehentlich englischen Text treffen — deshalb hier statt in WORD_RULES.
    [/\bMontag\b/g, 'Monday'], [/\bDienstag\b/g, 'Tuesday'], [/\bMittwoch\b/g, 'Wednesday'],
    [/\bDonnerstag\b/g, 'Thursday'], [/\bFreitag\b/g, 'Friday'],
    [/\bSamstag\b/g, 'Saturday'], [/\bSonntag\b/g, 'Sunday'],
    [/\bJanuar\b/g, 'January'], [/\bFebruar\b/g, 'February'], [/\bMärz\b/g, 'March'],
    [/\bJuni\b/g, 'June'], [/\bJuli\b/g, 'July'], [/\bOktober\b/g, 'October'],
    [/\bDezember\b/g, 'December'],
    // Relative Zeitangaben (utils.js formatRelativeTime & Co.)
    [/\bvor (\d+) Sekunden?\b/g, '$1s ago'],
    [/\bvor (\d+) Min\.?\b/g, '$1 min ago'],
    [/\bvor (\d+) Minuten?\b/g, '$1 min ago'],
    [/\bvor (\d+) Stunden?\b/g, '$1 h ago'],
    [/\bvor (\d+) Tagen?\b/g, '$1 d ago'],
    [/\bvor (\d+) Wochen?\b/g, '$1 w ago'],
    [/\bvor (\d+)([dhwm])\b/g, '$1$2 ago'],
    [/\bgerade eben\b/gi, 'just now'],
    // Eintrag-Info: "07:00 - 16:30 (30m Pause)"
    [/\((\d+)m Pause\)/g, '($1 min break)'],
    [/\((\d+) Min\.? Pause\)/g, '($1 min break)'],
    // Wochentags-Platzhalter im Berichtsheft
    [/\bMontag: Tätigkeiten beschreiben/g, 'Monday: describe your activities'],
    [/\bDienstag: Tätigkeiten beschreiben/g, 'Tuesday: describe your activities'],
    [/\bMittwoch: Tätigkeiten beschreiben/g, 'Wednesday: describe your activities'],
    [/\bDonnerstag: Tätigkeiten beschreiben/g, 'Thursday: describe your activities'],
    [/\bFreitag: Tätigkeiten beschreiben/g, 'Friday: describe your activities'],
    [/\bSamstag: Tätigkeiten beschreiben/g, 'Saturday: describe your activities'],
    // Saldo-/Kennzahl-Tooltips
    [/Ø Saldo:/g, 'Avg. balance:'],
    [/\bSaldo:/g, 'Balance:'],
    [/\bKein Eintrag\b/g, 'No entry'],
    [/\bvon ([\d.,]+)h Soll\b/g, 'of $1h target'],
    [/\b(\d+) Schule · (\d+) Krank\b/g, '$1 school · $2 sick'],
    [/\bin (\d+) Fächern\b/g, 'across $1 subjects'],
    [/\b(\d+) Tage absolviert\b/g, '$1 days completed'],
    [/\b(\d+) Arbeitstage?\b/g, '$1 working days'],
    [/\b(\d+) Tage Datenbasis\b/g, '$1 days of data'],
    [/\bØ ([+\-]?\d+) min\/Tag\b/g, 'avg. $1 min/day'],
    [/\bGenauigkeit: Hoch\b/g, 'Accuracy: high'],
    [/\bGenauigkeit: Mittel\b/g, 'Accuracy: medium'],
    [/\bGenauigkeit: Niedrig\b/g, 'Accuracy: low'],
    [/\bPrognose bis\b/g, 'Forecast to'],
    [/\bReferenz ([\d.,]+)h\/Tag\b/g, 'reference $1h/day'],
    [/\b(\d+) Requests — alles OK\b/g, '$1 requests — all OK'],
    [/\bKlick: Jetzt syncen — letzter Upload\b/g, 'Click: sync now — last upload'],
    [/\bKlick: Bei Cloud anmelden\b/g, 'Click: sign in to the cloud'],
    [/\bKlick: Erstes Mal in die Cloud hochladen\b/g, 'Click: upload to the cloud for the first time'],
    [/\bUpdate lädt noch: App (v[\d.]+), aktiver SW (v[\d.]+)\. Nach kurzem Warten oder Reload gleichen sie sich an\./g,
      'Update still loading: app $1, active SW $2. They line up after a short wait or a reload.'],
    // Wochen-/Monats-Labels
    [/\bWoche (\d+)\b/g, 'Week $1'],
    [/\bKW ?(\d+)\b/g, 'CW $1'],
    [/● Aktiv\b/g, '● Active'],
    [/\b1\. Weihnachtstag\b/g, 'Christmas Day'],
    [/\b2\. Weihnachtstag\b/g, 'Boxing Day'],
    [/\b(\d+) Krankheitstage?\b/g, '$1 sick days'],
    [/\b(\d+) Urlaubstage?\b/g, '$1 vacation days'],
    [/\b(\d+) Feiertage?\b/g, '$1 public holidays'],
    [/\b(\d+) Monate aktiv\b/g, '$1 months active'],
    [/\b(\d+) Monate\b/g, '$1 months'],
    [/\bGesamt \((\d+) J\.\)/g, 'Total ($1 yrs)'],
    [/\bVergünstigung\b/g, 'Discount'],
    [/\bLive aus Dashboard (\d+)\b/g, 'Live from dashboard $1'],
    [/\bhours-Modus\b/g, 'hours mode'],
    [/\bStunden-Modus\b/g, 'hours mode'],
    [/\bTage-Modus\b/g, 'days mode'],
    // Restliche Einheiten
    [/\/Tag\b/g, '/day'],
    [/\/Woche\b/g, '/week'],
    [/\/Monat\b/g, '/month'],
    [/\/Jahr\b/g, '/year'],
    [/\bpro Tag\b/g, 'per day'],
    [/\bpro Woche\b/g, 'per week'],
    [/\bpro Monat\b/g, 'per month'],
    [/\b(\d+) Tage\b/g, '$1 days'],
    [/\b(\d+) Einträge\b/g, '$1 entries'],
    [/\b(\d+) Aufgaben\b/g, '$1 tasks'],
    [/\b(\d+) Stunden\b/g, '$1 hours'],
    [/\b(\d+) von (\d+) Wochen dokumentiert\b/g, '$1 of $2 weeks documented'],
    [/\b(\d+)\/(\d+) heute\b/g, '$1/$2 today'],
    // Tempo-Label im Diagramm-Modal (speedLabel() in dashboard.js): "Schnell · 800ms".
    // Verankert an " · <n>ms", damit das nackte Wort nirgends sonst getroffen wird.
    // "Normal" braucht keine Regel — im Englischen identisch.
    [/\bSchnell · (\d+)ms/g, 'Fast · $1ms'],
    [/\bLangsam · (\d+)ms/g, 'Slow · $1ms']
  ];

  // ─── Einzelwort-Regeln: NUR fuer kurze Labels ──────────────────────────
  // Diese Woerter stehen auch mitten in langen deutschen Saetzen, die (noch)
  // keine Uebersetzung haben — z.B. im Rechte-Checker. Wuerde man sie dort
  // ersetzen, entstuende Denglisch ("Dein Vacation ist gestrichen!"), also
  // schlimmer als unuebersetzt. Deshalb greifen sie nur bei kurzen Labels
  // und Tooltips: hoechstens 6 Woerter, kein Satzzeichen am Ende.
  // ─── Frueher: WORD_RULES (freie Einzelwoerter, begrenzt auf kurze Labels) ───
  // Ersatzlos gestrichen. Die Laengenheuristik war nicht zu retten: "Saldo
  // anpassen" und "Zieladresse (Betrieb / Berufsschule)" sind kurze Labels und
  // wurden zu "balance anpassen" bzw. "Zieladresse (Betrieb / Vocational
  // school)" — halb uebersetzt ist schlechter als gar nicht. Ein Einzelwort
  // ohne Kontext laesst sich nicht sicher ersetzen; jeder Fall, der es
  // wirklich braucht, steht jetzt als VERANKERTE Regel in RULES (Emoji davor,
  // Trennzeichen, Zahl daneben). Was dort nicht steht, bleibt deutsch — das
  // ist die ehrlichere Anzeige und faellt beim DE/EN-Vergleich sofort auf.

  // Billiger Vorfilter, damit nicht jeder Textknoten durch alle Regeln muss.
  // Bewusst AUS DEN REGELN ABGELEITET statt handgepflegt: eine handgepflegte
  // Stichwortliste vergisst garantiert einen Trigger, und die betroffene Regel
  // feuert dann nie — genau daran blieb document.title ("MyWorkLog | Daten-
  // Analyse & Historie") deutsch. So ist der Filter per Konstruktion korrekt.
  // Achtung: Regeln mit \u{…}-Escapes brauchen das u-Flag. Ohne das Flag ist
  // \u{1F300} ein ungueltiger Quantifier — new RegExp wirft, und weil das auf
  // Modul-Ebene passiert, stirbt der komplette Uebersetzer lautlos (kein
  // Console-Fehler in der Seite, nur: nichts wird mehr uebersetzt).
  // Deshalb: erst mit u versuchen, dann ohne, im Zweifel Filter abschalten.
  var ALWAYS = { test: function () { return true; } };
  function buildTrigger(rules) {
    var src = rules.map(function (r) { return '(?:' + r[0].source + ')'; }).join('|');
    try { return new RegExp(src, 'u'); } catch (e) { /* weiter unten */ }
    try { return new RegExp(src); } catch (e) { return ALWAYS; }
  }
  var RULE_TRIGGER = buildTrigger(RULES);

  function applyRules(s) {
    if (!RULE_TRIGGER.test(s)) return s;
    for (var i = 0; i < RULES.length; i++) s = s.replace(RULES[i][0], RULES[i][1]);
    return s;
  }

  // Attribute, die ebenfalls Nutzertext tragen können
  var ATTRS = ['title', 'placeholder', 'aria-label'];
  var SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, TEXTAREA: 1 };

  function translate(str) {
    var key = str.trim();
    if (!key) return null;
    if (MAP.hasOwnProperty(key)) return MAP[key];
    var ruled = applyRules(key);
    return ruled === key ? null : ruled;
  }

  function translateTextNode(node) {
    var v = node.nodeValue;
    if (!v) return;
    var out = translate(v);
    if (out === null) return;
    var neu = v.match(/^\s*/)[0] + out + v.match(/\s*$/)[0];
    if (neu !== v) node.nodeValue = neu;
  }

  // Nur schreiben, wenn sich der Wert AENDERT. setAttribute mit demselben Wert
  // loest trotzdem eine Mutation aus; der Observer unten reiht das Element dann
  // wieder ein, und bei Woertern, die im Englischen gleich bleiben (MAP bildet
  // sie auf sich selbst ab), lief das ohne Ende — mit jeder Runde mehr
  // Eintraegen. Gemessen auf /en/ (v7.5.0): Hauptthread-Bloecke 96, 256, 589,
  // 1173, 2394, 4844 ms, ein 100-ms-Timer kam nach 1876 ms.
  function translateEl(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i];
      if (el.hasAttribute && el.hasAttribute(a)) {
        var val = el.getAttribute(a);
        if (!val) continue;
        var out = translate(val);
        if (out !== null && out !== val) el.setAttribute(a, out);
      }
    }
  }

  // ── Interne Links auf die englischen Seiten ziehen ──────────────────────
  // Links, die IM HTML stehen, biegt schon die statische Pipeline um. Was per
  // fetch nachkommt — vor allem der geteilte Footer — braucht denselben Griff
  // hier, sonst faellt man aus /en/ mit einem Klick zurueck ins Deutsche.
  // Die Zuordnung kommt aus dem vom Renderer eingebetteten JSON-Block, damit
  // es keine zweite, driftende Liste gibt.
  var LINKS = (function () {
    try {
      var el = document.getElementById('i18nLinkMap');
      return el ? JSON.parse(el.textContent) : null;
    } catch (e) { return null; }
  })();

  function localizeLink(el) {
    if (!LINKS || el.tagName !== 'A') return;
    var href = el.getAttribute('href');
    if (!href || href.charAt(0) !== '/' || href.charAt(1) === '/') return;
    if (href.slice(0, 4) === '/en/') return;
    if (el.hasAttribute('hreflang')) return;   // bewusster Sprachwechsel
    var cut = href.search(/[?#]/);
    var pathOnly = cut < 0 ? href : href.slice(0, cut);
    var target = LINKS[pathOnly];
    // Rechte-Checker-Faelle und Berichtsheft-Beispiele baut je ein eigener Generator
    // (tools/rechte-seiten.mjs, tools/beispiel-seiten.mjs) IMMER auch auf Englisch —
    // sie stehen aber nicht in pages.config.json und damit nicht in der Link-Karte.
    if (!target && (pathOnly.indexOf('/rechte-checker/') === 0 || pathOnly.indexOf('/berichtsheft-beispiele/') === 0)) target = '/en' + pathOnly;
    if (target) el.setAttribute('href', target + (cut < 0 ? '' : href.slice(cut)));
  }

  // translate="no" markiert Nutzertext (Schatten-Berichtsheft: Eintraege,
  // Zeugen, Dateinamen). Ohne diese Ausnahme stand auf /en/ in einem
  // gespeicherten Satz „Zweiter Saturday im Monat“ — die Regel fuer Wochentage
  // griff mitten im Beweistext. Der statische Build (phrasePass) achtet schon
  // darauf; die Laufzeit muss es auch, weil die Eintraege erst per JS kommen.
  function frozen(el) {
    return !!(el && el.closest && el.closest('[translate="no"]'));
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateTextNode(root); return; }
    if (root.nodeType !== 1) return;
    if (root.getAttribute('translate') === 'no') return;
    // TEXTAREA steht in SKIP, damit der vom Nutzer getippte INHALT unangetastet
    // bleibt. Das Attribut placeholder ist aber UI-Text und muss trotzdem
    // uebersetzt werden — sonst bleibt jedes Eingabefeld deutsch beschriftet.
    if (SKIP[root.tagName]) {
      if (root.tagName === 'TEXTAREA') translateEl(root);
      return;
    }
    translateEl(root);
    localizeLink(root);
    for (var n = root.firstChild; n; n = n.nextSibling) walk(n);
  }

  // rAF-gedrosselter Observer: fängt spät nachgeladene/aktualisierte Labels
  var queued = false;
  var pending = [];
  var pendingAttrs = [];
  function flush() {
    queued = false;
    var nodes = pending, attrs = pendingAttrs;
    pending = []; pendingAttrs = [];
    // Ein nachgeladener Knoten kann TIEF in einem translate="no"-Bereich haengen
    // (innerHTML einer Eintragskarte); walk() sieht nur sein eigenes Attribut.
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], typ;
      // Firefox: Knoten aus Erweiterungen werfen schon bei .nodeType — der Rest bliebe sonst deutsch
      try { typ = n.nodeType; } catch (e) { continue; }
      if (!frozen(typ === 1 ? n : n.parentElement)) walk(n);
    }
    // Attribut-Aenderungen brauchen nur das Element selbst, kein Subtree-Walk —
    // sonst kostet ein title-Update auf einem Container den ganzen Baum.
    for (var j = 0; j < attrs.length; j++) if (!frozen(attrs[j])) translateEl(attrs[j]);
  }
  // In einem versteckten Tab feuert requestAnimationFrame NICHT — die Queue
  // bliebe liegen und beim Zurueckwechseln stuende dort deutscher Text.
  // Deshalb im Hintergrund auf setTimeout ausweichen.
  function nextTick(fn) {
    if (document.hidden || typeof requestAnimationFrame !== 'function') setTimeout(fn, 16);
    else requestAnimationFrame(fn);
  }
  function enqueue() {
    if (!queued) { queued = true; nextTick(flush); }
  }
  function schedule(node) { pending.push(node); enqueue(); }
  function scheduleAttr(el) { pendingAttrs.push(el); enqueue(); }

  // document.title liegt ausserhalb von <body> und wird von switchTab() bei
  // jedem View-Wechsel neu gesetzt — der Body-Observer sieht das nie.
  var lastTitle = '';
  function translateDocTitle() {
    if (document.title === lastTitle) return;
    var out = translate(document.title);
    if (out !== null) document.title = out;
    // Auch der uebersetzte Wert wird gemerkt, sonst laeuft die Pruefung endlos.
    lastTitle = document.title;
  }

  function start() {
    walk(document.body);
    translateDocTitle();
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') { schedule(m.target); continue; }
        // Attribut in place geaendert (el.title = …): kein childList-Event,
        // deshalb muss der Knoten selbst nochmal durch translateEl.
        if (m.type === 'attributes') { scheduleAttr(m.target); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) schedule(m.addedNodes[j]);
      }
    });
    obs.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
    // <title> separat beobachten
    var t = document.querySelector('title');
    if (t) new MutationObserver(translateDocTitle).observe(t, { childList: true, characterData: true, subtree: true });
    // Nachzügler (App-Init füllt Selects/Charts leicht verzögert)
    setTimeout(function () { walk(document.body); translateDocTitle(); }, 400);
    setTimeout(function () { walk(document.body); translateDocTitle(); }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
