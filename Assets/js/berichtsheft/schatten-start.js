// ═══ SCHATTEN-START MODULE ═══
// Nur der gesperrte Zustand von /schatten-berichtsheft/: Einblenden beim
// Scrollen, die Neigung der Aufnahmen, das Chiffre-Feld hinter dem Tresor
// und die Verschluesselung zum Ausprobieren. Nichts hier fasst den Tresor
// an — kein derivedKey, kein IndexedDB, kein Netz.
//
// Nach dem Entsperren ist #lockScreen ausgeblendet (.hidden): der Observer
// meldet nichts mehr, das Chiffre-Feld haelt an, die Neigung misst nichts.
(function () {
    'use strict';
    var box = document.getElementById('lockScreen');
    if (!box) return;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function gesperrt() { return !box.classList.contains('hidden'); }

    // ── Einblenden: EIN Schreiber, der Observer setzt .is-in ──
    var els = box.querySelectorAll('[data-reveal]');
    if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (!e.isIntersecting) return;
                e.target.classList.add('is-in');
                io.unobserve(e.target);
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
        els.forEach(function (el) { io.observe(el); });
    }
    // Fallback: feuert der Observer nicht (Hintergrund-Tab, Automations-
    // Browser), bliebe der sichtbare Teil leer.
    setTimeout(function () { els.forEach(function (el) {
        if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in');
    }); }, 2500);

    // ── Neigung: --hp 0…1 je Buehne, beim Hereinscrollen kippt sie flach ──
    var tilts = Array.prototype.slice.call(box.querySelectorAll('[data-tilt]'));
    var pending = false;
    function neigen() {
        pending = false;
        if (!gesperrt()) return;
        var vh = window.innerHeight;
        tilts.forEach(function (t) {
            var hp = reduce ? 1 : Math.round(Math.min(1, Math.max(0, (vh - t.getBoundingClientRect().top) / (vh * 0.85))) * 1000) / 1000;
            if (t._hp !== hp) { t._hp = hp; t.style.setProperty('--hp', hp); }
        });
    }
    function plane() { if (!pending) { pending = true; requestAnimationFrame(neigen); } }
    if (tilts.length) {
        window.addEventListener('scroll', plane, { passive: true });
        window.addEventListener('resize', plane);
        neigen();
    }

    // Erst nach dem Laden: das LCP-Element ist der Titel, nicht das Feld.
    function spaeter(fn) {
        var los = function () { ('requestIdleCallback' in window) ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 200); };
        if (document.readyState === 'complete') los(); else window.addEventListener('load', los);
    }
    spaeter(chiffreFeld);
    spaeter(probeVerschluesseln);

    // ═════════════════════════════════════════
    //  CHIFFRE-FELD
    //  Ein ruhiges Raster aus Hex-Zeichen hinter dem Tresor — so sieht ein
    //  Eintrag fuer jeden aus, der kein Passwort hat. Ein paar Zellen
    //  wechseln, beim Tippen ins Passwortfeld laeuft eine Welle von der
    //  Eingabe aus. Gezeichnet werden nur geaenderte Zellen (gemessen
    //  1440 x 900: ~4.600 Zellen, je Takt 20–60 neu gemalt).
    // ═════════════════════════════════════════
    function chiffreFeld() {
        var hero = box.querySelector('.lock-hero');
        var cv = box.querySelector('.lock-cipher');
        if (!hero || !cv || !cv.getContext) return;
        var ctx = cv.getContext('2d');
        if (!ctx) return;
        var HEX = '0123456789abcdef';
        var TAKT = 70;                 // ms; ~14 Bilder/s reichen fuer Zeichenwechsel
        var css = getComputedStyle(document.documentElement);
        var prim = (css.getPropertyValue('--primary-rgb') || '96,165,250').trim();
        // Schriftfarbe der Seite statt fester Werte (Tokens, kein Hex im Code)
        var tinte = ((getComputedStyle(box).color.match(/[0-9.]+/g) || ['200', '200', '200']).slice(0, 3)).join(',');
        var font = (css.getPropertyValue('--font-mono') || 'monospace').trim();
        var cw = 0, ch = 0, cols = 0, rows = 0, dpr = 1;
        var zeichen, basis, glanz, aktiv, rand = [];
        var wellen = [];
        var sichtbar = true, timer = 0, letzte = 0;

        function aufbauen() {
            var r = hero.getBoundingClientRect();
            if (!r.width || !r.height) return false;
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            var w = Math.ceil(r.width), h = Math.ceil(r.height);
            cv.width = w * dpr; cv.height = h * dpr;
            cv.style.width = w + 'px'; cv.style.height = h + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var fs = w < 600 ? 11 : 12;
            ctx.font = fs + 'px ' + font;
            ctx.textBaseline = 'top';
            cw = Math.ceil(ctx.measureText('0').width) + (w < 600 ? 5 : 7);
            ch = Math.round(fs * 1.9);
            cols = Math.ceil(w / cw); rows = Math.ceil(h / ch);
            var n = cols * rows;
            zeichen = new Uint8Array(n); basis = new Float32Array(n); glanz = new Float32Array(n); aktiv = new Uint8Array(n);
            for (var i = 0; i < n; i++) zeichen[i] = (Math.random() * 16) | 0;
            helligkeit();
            return true;
        }
        // Am hellsten direkt am Rand der Tresor-Karte, nach aussen abfallend.
        // Hinter Titel und Text gedaempft, sonst konkurriert das Feld mit der
        // Schrift (am Handy liegt der Titel nah an der Karte). Eigene Funktion,
        // weil die Karte ihre Groesse wechselt (Anlegen → Entsperren, Urteil
        // unter dem Staerkebalken) — dann nur neu beleuchten, Zeichen bleiben.
        function helligkeit() {
            var r = hero.getBoundingClientRect();
            var w = Math.ceil(r.width), n = zeichen.length;
            var karte = box.querySelector('.lock-card');
            var kr = rel(karte ? karte.getBoundingClientRect() : r, r, 0);
            var reich = w < 600 ? 260 : 420;
            var texte = Array.prototype.map.call(box.querySelectorAll('.lock-title, .lock-lede, .lock-facts'), function (el) { return rel(el.getBoundingClientRect(), r, 14); });
            for (var i = 0; i < n; i++) {
                var x = (i % cols) * cw + cw / 2, y = ((i / cols) | 0) * ch + ch / 2;
                var dx = Math.max(kr.l - x, 0, x - kr.r), dy = Math.max(kr.t - y, 0, y - kr.b);
                var f = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / reich);
                var a = 0.02 + 0.1 * f * f;
                for (var t = 0; t < texte.length; t++) {
                    var q = texte[t];
                    if (x > q.l && x < q.r && y > q.t && y < q.b) { a *= 0.3; break; }
                }
                basis[i] = a;
            }
            ctx.clearRect(0, 0, cols * cw, rows * ch);
            for (var j = 0; j < n; j++) malen(j);
        }
        function rel(b, r, pad) { return { l: b.left - r.left - pad, r: b.right - r.left + pad, t: b.top - r.top - pad, b: b.bottom - r.top + pad }; }
        function malen(i) {
            var x = (i % cols) * cw, y = ((i / cols) | 0) * ch;
            ctx.clearRect(x, y, cw, ch);
            var g = glanz[i];
            if (g > 0.02) ctx.fillStyle = 'rgba(' + prim + ',' + Math.min(0.85, basis[i] + g).toFixed(3) + ')';
            else ctx.fillStyle = 'rgba(' + tinte + ',' + basis[i].toFixed(3) + ')';
            ctx.fillText(HEX[zeichen[i]], x + 2, y + 3);
        }
        function anstossen(i, staerke) {
            zeichen[i] = (Math.random() * 16) | 0;
            if (staerke > glanz[i]) glanz[i] = staerke;
            if (!aktiv[i]) { aktiv[i] = 1; rand.push(i); }
        }
        function takt() {
            timer = 0;
            if (!sichtbar || document.hidden || !gesperrt()) return;
            var jetzt = performance.now();
            var dt = letzte ? Math.min(200, jetzt - letzte) : TAKT;
            letzte = jetzt;
            var n = zeichen.length;
            // Grundrauschen: wenige Zeichen wechseln still
            var k = Math.max(4, (n * 0.0035) | 0);
            for (var a = 0; a < k; a++) {
                var i = (Math.random() * n) | 0;
                zeichen[i] = (Math.random() * 16) | 0;
                if (Math.random() < 0.08) anstossen(i, 0.18); else malen(i);
            }
            // Wellen vom Passwortfeld
            for (var w = wellen.length - 1; w >= 0; w--) {
                var wl = wellen[w];
                var r0 = wl.r, r1 = wl.r + dt * 0.75;
                wl.r = r1;
                if (r0 > wl.max) { wellen.splice(w, 1); continue; }
                var c0 = Math.max(0, ((wl.x - r1) / cw) | 0), c1 = Math.min(cols - 1, ((wl.x + r1) / cw) | 0);
                var z0 = Math.max(0, ((wl.y - r1) / ch) | 0), z1 = Math.min(rows - 1, ((wl.y + r1) / ch) | 0);
                for (var zy = z0; zy <= z1; zy++) for (var zx = c0; zx <= c1; zx++) {
                    var dx = zx * cw + cw / 2 - wl.x, dy = zy * ch + ch / 2 - wl.y;
                    var d = Math.sqrt(dx * dx + dy * dy);
                    if (d >= r0 && d < r1) anstossen(zy * cols + zx, 0.5 * (1 - r0 / wl.max) + 0.08);
                }
            }
            // Nachgluehen abklingen lassen
            for (var b = rand.length - 1; b >= 0; b--) {
                var c = rand[b];
                glanz[c] *= Math.pow(0.5, dt / 260);
                if (glanz[c] < 0.02) { glanz[c] = 0; aktiv[c] = 0; rand.splice(b, 1); }
                malen(c);
            }
            timer = setTimeout(function () { requestAnimationFrame(takt); }, TAKT);
        }
        function starten() { if (!reduce && !timer && sichtbar && !document.hidden && gesperrt()) { letzte = 0; timer = setTimeout(takt, TAKT); } }

        if (!aufbauen()) return;
        if (reduce) return;   // stehendes Feld, keine Bewegung

        // Welle: vom Eingabefeld, in das gerade getippt wird
        ['pwInput', 'newPwInput', 'confirmPwInput'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('input', function () {
                var r = hero.getBoundingClientRect(), e = el.getBoundingClientRect();
                if (wellen.length > 3) wellen.shift();
                wellen.push({ x: e.left - r.left + Math.min(e.width - 40, 30 + el.value.length * 9), y: e.top - r.top + e.height / 2, r: 0, max: 520 });
                starten();
            });
        });

        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (en) {
                sichtbar = en[0].isIntersecting;
                if (sichtbar) starten();
            }).observe(hero);
        }
        document.addEventListener('visibilitychange', starten);
        // Wieder sperren (lockApp) nimmt .hidden weg: dann weiterlaufen
        new MutationObserver(starten).observe(box, { attributes: true, attributeFilter: ['class'] });
        var rz = 0, rk = 0;
        window.addEventListener('resize', function () {
            clearTimeout(rz);
            rz = setTimeout(function () { rand = []; wellen = []; aufbauen(); }, 180);
        });
        var karte = box.querySelector('.lock-card');
        if (karte && 'ResizeObserver' in window) {
            new ResizeObserver(function () {
                clearTimeout(rk);
                rk = setTimeout(function () { if (gesperrt()) helligkeit(); }, 150);
            }).observe(karte);
        }
        starten();
    }

    // ═════════════════════════════════════════
    //  VERSCHLUESSELUNG ZUM AUSPROBIEREN
    //  Echte WebCrypto, derselbe Algorithmus wie der Tresor (AES-256-GCM,
    //  12 Byte Zufalls-IV, 16 Byte Pruefwert). Der Schluessel hier ist ein
    //  eigener Zufallsschluessel nur fuer diese Vorfuehrung — NICHT aus
    //  einem Passwort abgeleitet, nicht extrahierbar, nirgends gespeichert.
    //  Die Seite darf deshalb auch nichts anderes behaupten.
    // ═════════════════════════════════════════
    function probeVerschluesseln() {
        var ein = document.getElementById('sbCryptIn');
        var aus = document.getElementById('sbCryptOut');
        var ivEl = document.getElementById('sbCryptIv');
        var lenEl = document.getElementById('sbCryptLen');
        var neu = document.getElementById('sbCryptAgain');
        if (!ein || !aus) return;
        var s = window.crypto && window.crypto.subtle;
        if (!s) { aus.textContent = '—'; return; }
        var schluessel = null, lauf = 0, warte = 0, ani = 0;

        function hex(buf) {
            var b = new Uint8Array(buf), o = '';
            for (var i = 0; i < b.length; i++) o += (b[i] < 16 ? '0' : '') + b[i].toString(16);
            return o;
        }
        function gruppen(h) { return h.replace(/(.{4})/g, '$1 ').trim(); }

        // Neue Zeichen „rasten ein": von links nach rechts, vorher Zufall.
        function zeigen(text) {
            cancelAnimationFrame(ani);
            if (reduce) { aus.textContent = text; return; }
            var alt = aus.textContent, t0 = performance.now(), dauer = 420, HEX = '0123456789abcdef';
            (function bild(jetzt) {
                var p = Math.min(1, (jetzt - t0) / dauer), fest = Math.floor(text.length * p), o = '';
                for (var i = 0; i < text.length; i++) {
                    var c = text.charAt(i);
                    if (i < fest || c === ' ' || c === alt.charAt(i)) o += c;
                    else o += HEX.charAt((Math.random() * 16) | 0);
                }
                aus.textContent = o;
                if (p < 1) ani = requestAnimationFrame(bild);
            })(t0);
        }
        function rechnen() {
            var nr = ++lauf;
            var iv = crypto.getRandomValues(new Uint8Array(12));
            var klar = new TextEncoder().encode(ein.value);
            (schluessel ? Promise.resolve(schluessel) : s.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']).then(function (k) { return (schluessel = k); }))
                .then(function (k) { return s.encrypt({ name: 'AES-GCM', iv: iv }, k, klar); })
                .then(function (ct) {
                    if (nr !== lauf) return;
                    zeigen(gruppen(hex(ct)));
                    if (ivEl) ivEl.textContent = gruppen(hex(iv));
                    if (lenEl) lenEl.textContent = String(new Uint8Array(ct).length + 12);
                })
                .catch(function () { aus.textContent = '—'; });
        }
        ein.addEventListener('input', function () { clearTimeout(warte); warte = setTimeout(rechnen, 90); });
        if (neu) neu.addEventListener('click', rechnen);
        rechnen();
    }
})();
