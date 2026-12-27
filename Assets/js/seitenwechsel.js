// ═══ SEITENWECHSEL MODULE ═══
// In der installierten App (TWA / PWA) öffnen Links auf die eigene Domain im
// SELBEN Fenster, auch wenn sie target="_blank" tragen oder per window.open(…,'_blank')
// kommen. Grund (gemessen 15.10.2026): Ein neues Fenster gibt Chrome als Intent an
// die Android-App zurück, die startet ihre LauncherActivity neu und zeigt dabei den
// Startbildschirm — jeder Wechsel auf eine Standalone-Seite sah aus wie ein Neustart.
// Im selben Fenster greift dagegen der Übergang aus seitenwechsel.css, und die
// Zurück-Geste führt zurück in die App. Im Browser-Tab bleibt alles wie es ist.
(function () {
  var app = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(function (m) {
    return window.matchMedia && matchMedia('(display-mode: ' + m + ')').matches;
  }) || document.referrer.indexOf('android-app://de.myworklog.app') === 0;   // Paketname noetig: die Google-Such-App schickt dasselbe Schema
  window.mwlInApp = app;

  // Womit die installierte App startet: 'berichtsheft' oder 'zeiterfassung', '' = nie entschieden.
  // Bewusst ein eigener Schluessel je Geraet statt data.settings: ausgewertet wird er im Kopf von
  // index.template.html, bevor irgendetwas laedt, und der Cloud-Sync soll ihn nicht auf andere Geraete tragen.
  // Die Sprache der Seite, auf der gewaehlt wurde, steht dabei ("en/berichtsheft").
  window.mwlAppStart = {
    lesen: function () { try { return (localStorage.getItem('mwl_app_start') || '').replace(/^en\//, ''); } catch (e) { return ''; } },
    // false = Speicher voll oder gesperrt. Wer eine Bestaetigung zeigt, muss das auswerten.
    setzen: function (ziel) {
      try { localStorage.setItem('mwl_app_start', (document.documentElement.lang === 'en' ? 'en/' : '') + ziel); } catch (e) { return false; }
      startAblegen();
      return true;
    }
  };
  // Kopie fuer den Service Worker: er leitet den App-Start um, bevor eine Seite entsteht. Leitete nur
  // index.template.html um, stand zwischen Startbild und Heft fast eine Sekunde Weiss (Emulator, 27.12.2026).
  // Der Weg dort bleibt als Rueckfall fuer den ersten Start ohne Worker.
  function startAblegen() {
    try {
      var wert = localStorage.getItem('mwl_app_start');
      caches.open('mwl-app-start').then(function (c) {
        return wert ? c.put('/app-start', new Response(wert)) : c.delete('/app-start');
      }).catch(function () { /* ohne Kopie leitet die Seite selbst um */ });
    } catch (e) { /* Cache oder Speicher gesperrt */ }
  }
  if (!app) return;

  // Auf jeder Seite nachziehen: Nach „Alle Daten loeschen“ und dem Einspielen einer Sicherung laedt die App
  // neu, und die Kopie im Worker haette sonst noch die alte Wahl.
  startAblegen();

  // Merken, dass das Startbild schon lief, sonst kaeme es beim ersten Wechsel zur Zeiterfassung noch einmal.
  if (/[?&]utm_source=(pwa|android)(&|$)/.test(location.search)) {
    try { sessionStorage.setItem('mwl_start', '1'); } catch (e) { /* Speicher gesperrt */ }
  }

  function eigen(url) {
    // blob:-Adressen (PDF-Vorschau, Export) haben dieselbe origin, bleiben aber im neuen Fenster.
    try { var u = new URL(url, location.href); return /^https?:$/.test(u.protocol) && u.origin === location.origin; }
    catch (e) { return false; }
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[target="_blank"][href]');
    if (!a || a.hasAttribute('download') || !eigen(a.href)) return;
    e.preventDefault();
    location.href = a.href;
  }, true);

  // Shortcut bei schon offener App: das Manifest sagt "focus-existing", damit ein Tipp auf das App-Symbol
  // nichts wegwirft, woran jemand gerade schreibt. Chrome holt dann nur das Fenster nach vorn und meldet
  // das Ziel hierher. Ohne Empfaenger taten Shortcuts bei offener App gar nichts.
  // Chrome meldet auch den Start dieser Seite selbst, und beim Neuladen noch einmal. Beides ist kein neuer
  // Tipp: erkannt am Ziel (Adresse dieser Seite oder zuletzt gemeldetes Ziel) in der ersten Sekunde.
  if ('launchQueue' in window) {
    var seit = Date.now(), anfang = location.href;
    window.launchQueue.setConsumer(function (start) {
      if (!start || !start.targetURL || !eigen(start.targetURL)) return;
      var ziel = start.targetURL, vorher = null;
      try { vorher = sessionStorage.getItem('mwl_launch'); sessionStorage.setItem('mwl_launch', ziel); } catch (e) { /* Speicher gesperrt */ }
      if (Date.now() - seit < 1000 && (ziel === anfang || ziel === vorher)) return;
      var u = new URL(ziel);
      if (/[?&]utm_source=(pwa|android)(&|$)/.test(u.search)) return;
      // Stempeluhr und Eintrag ohne Neuladen: sonst waere weg, was gerade offen und ungespeichert ist.
      if (/[?&]action=/.test(u.search) && typeof window.appShortcutPruefen === 'function') { window.appShortcutPruefen(u.search); return; }
      var rest = u.search.slice(1).split('&').filter(function (p) { return p && p.indexOf('utm_') !== 0; });
      if (u.pathname === location.pathname && !rest.length && !u.hash) return;
      var offen = document.getElementById('editEntryModal');
      if (!offen || !offen.classList.contains('active') || typeof window.appConfirm !== 'function') { location.href = ziel; return; }
      var en = document.documentElement.lang === 'en';
      window.appConfirm(en ? 'Discard changes?' : 'Änderungen verwerfen?',
        en ? 'The entry you are editing has not been saved yet.' : 'Der Eintrag, den du gerade bearbeitest, ist noch nicht gespeichert.',
        { danger: true, confirmText: en ? 'Discard' : 'Verwerfen' }).then(function (ja) { if (ja) location.href = ziel; });
    });
  }

  var original = window.open;
  window.open = function (url, ziel) {
    if (url && (ziel === '_blank' || ziel === undefined) && eigen(url)) {
      location.href = new URL(url, location.href).href;
      return window;
    }
    return original.apply(window, arguments);
  };
})();
