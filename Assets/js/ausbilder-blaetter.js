// ═══ AUSBILDER BLÄTTER MODULE ═══
// Das Berichtsheft eines Azubis als aufgefaecherte Blattreihe: eine Woche = ein Blatt.
// Loest das Lichtband (v10.3.0) ab, das der Nutzer als Neon-Deko abgelehnt hat.
//
// Was man sieht, ist gemessen, nichts davon ist Schmuck:
//   - Blatt ragt heraus und traegt einen Reiter = wartet auf den Ausbilder
//   - Blatt steht buendig = abgezeichnet (Stempel sichtbar, sobald es sich oeffnet)
//   - gestrichelter Umriss = Woche fehlt, Blatt fehlt im Heft
//   - blaue Zeilen auf dem Blatt = so viel hat der Azubi an dem Tag geschrieben
//
// Bauweise: 2D-Leinwand mit Parallelprojektion. Jedes Blatt ist ein Parallelogramm,
// also exakt eine affine Abbildung (setTransform) — Schrift und Linien bleiben scharf,
// WebGL braucht es nicht. Gemalt wird NUR, solange sich etwas bewegt.
//
// Kein Text in der Leinwand, der nicht auch als HTML danebensteht: ohne Canvas (und fuer
// Vorleseprogramme) bleibt die Auskunft vollstaendig.
(function () {
    'use strict';

    var SCHRAEG = 0.2;        // so stark laeuft die Blattkante nach hinten hoch
    var FEDER = 210, DAEMPF = 24;
    var RUHIG = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

    function klemm(v, a, b) { return v < a ? a : v > b ? b : v; }

    function farben(el) {
        var s = getComputedStyle(el);
        function f(name) { return s.getPropertyValue(name).trim(); }
        return {
            papier: f('--blatt'), ruhend: f('--blatt-ruhend'), still: f('--blatt-still'), papierTief: f('--blatt-tief'), kante: f('--blatt-kante'),
            rand: f('--blatt-rand'), kuli: f('--blatt-kuli'), druck: f('--blatt-druck'),
            wartet: f('--blatt-wartet'), alarm: f('--blatt-alarm'), stempel: f('--blatt-stempel'),
            ihk: f('--blatt-ihk'), luecke: f('--blatt-luecke'), schatten: f('--blatt-schatten'),
            schrift: f('--font-vordruck')
        };
    }

    /* wochen: [{ st, kw, zeilen:[0..1 je Tag], id } | null], null = vor dem ersten Blatt.
       st: approved | ihk | open | nachgebessert | geaendert | rejected | arbeit | luecke */
    function Reihe(wirt, opt) {
        opt = opt || {};
        var lw = document.createElement('canvas'), c = lw.getContext('2d');
        if (!c) return null;
        lw.setAttribute('aria-hidden', 'true');
        wirt.appendChild(lw);
        var F = farben(wirt), B = 0, H = 0, D = 1;
        var blaetter = [], aktiv = -1, zeiger = -1, lauf = 0, vor = 0, tot = false;
        var mass = { b: 0, h: 0, x0: 0, schritt: 0, boden: 0 };

        function messen() {
            var r = wirt.getBoundingClientRect();
            if (!r.width || r.height <= 10) { B = H = 0; return false; }
            B = r.width; H = r.height; D = Math.min(3, window.devicePixelRatio || 1);
            lw.width = Math.round(B * D); lw.height = Math.round(H * D);
            lw.style.width = B + 'px'; lw.style.height = H + 'px';
            // Oben Luft fuer herausragende Blaetter und die hochlaufende Hinterkante.
            mass.h = (H - 10) / (1.3 + SCHRAEG * 0.72);
            mass.b = mass.h * 0.72;
            mass.boden = H - 8;
            var n = Math.max(1, blaetter.length);
            mass.schritt = klemm((B - mass.b - 6) / Math.max(1, n - 1), 1, mass.b * 0.62);
            mass.x0 = 2;
            return true;
        }

        function hub(b) {
            if (!b || b.st === 'luecke' || b.st === 'vor') return 0;
            if (b.st === 'open' || b.st === 'nachgebessert' || b.st === 'geaendert') return 0.17;
            if (b.st === 'arbeit' || b.st === 'rejected') return -0.16;
            return 0;
        }

        // Ziel je Blatt: Hoehe und Zusatzabstand NACH dem Blatt. Das Blatt unter dem Zeiger
        // (sonst das offene) geht auf, die Nachbarn weichen mit abnehmender Kraft.
        function zielen() {
            var mitte = zeiger >= 0 ? zeiger : aktiv;
            var n = blaetter.length, auf = mass.b * (opt.auf || 0.62), summe = 0;
            var weite = Math.max(1.2, 26 / Math.max(3, mass.schritt));
            blaetter.forEach(function (b, i) {
                var d = mitte < 0 ? 99 : Math.abs(i - mitte);
                var g = Math.exp(-(d * d) / (2 * weite * weite));
                b.zh = hub(b) + (b.st === 'luecke' || b.st === 'vor' ? 0 : (i === mitte ? 0.12 : 0.045 * g) * (mitte < 0 ? 0 : 1));
                b.zu = mitte < 0 ? 0 : i === mitte ? Math.max(0, auf - mass.schritt) : i === mitte - 1 ? 2 : Math.max(0, (auf * 0.16) * g);
                if (i < n - 1) summe += b.zu;
            });
            // Breite bleibt gleich: was sich oeffnet, nimmt den anderen anteilig Platz weg.
            var frei = B - mass.b - 6 - mass.schritt * (n - 1) - summe;
            var eng = frei < 0 && n > 1 ? klemm((mass.schritt * (n - 1) + frei) / (mass.schritt * (n - 1)), 0.25, 1) : 1;
            var x = mass.x0;
            blaetter.forEach(function (b) { b.zx = x; x += mass.schritt * eng + b.zu; });
        }

        function rechnen(dt) {
            var ruhe = true;
            blaetter.forEach(function (b) {
                [['x', 'vx', 'zx', 1], ['h', 'vh', 'zh', 0.004]].forEach(function (k) {
                    var d = b[k[2]] - b[k[0]];
                    var a = d * FEDER - b[k[1]] * DAEMPF;
                    b[k[1]] += a * dt; b[k[0]] += b[k[1]] * dt;
                    if (Math.abs(d) > 0.15 * k[3] || Math.abs(b[k[1]]) > 2 * k[3]) ruhe = false;
                    else { b[k[0]] = b[k[2]]; b[k[1]] = 0; }
                });
                if (b.glanz > 0) { b.glanz = Math.max(0, b.glanz - dt * 1.4); ruhe = false; }
            });
            return ruhe;
        }

        function blattMalen(b, i) {
            if (b.st === 'vor') return;
            var w = mass.b, h = mass.h, k = w / 100;
            var danach = blaetter[i + 1], sicht = danach ? Math.min(w, danach.x - b.x + 1.5) : w;
            var y = mass.boden - b.h * h, tief = h + b.h * h;
            // Koordinaten auf dem Blatt: (0,0) links oben, w x h; schraeg nach hinten hoch.
            c.setTransform(D, -SCHRAEG * D, 0, D, b.x * D, (y - h) * D);

            if (b.st === 'luecke') {
                // Der Platz ist leer: alles dahinter weg, gestrichelt bleibt, wo ein Blatt fehlt.
                c.globalCompositeOperation = 'destination-out';
                c.fillStyle = '#000'; c.fillRect(-0.5, -h * 0.4, w + 40, h * 1.4 + 1);
                c.globalCompositeOperation = 'source-over';
                c.strokeStyle = F.luecke; c.lineWidth = 1; c.setLineDash([3, 3]);
                c.beginPath(); c.moveTo(2, h); c.lineTo(2, 3); c.lineTo(Math.max(5, Math.min(w, sicht - 2)), 3); c.stroke(); c.setLineDash([]);
                return;
            }

            var wartet = hub(b) > 0, beimAzubi = b.st === 'arbeit' || b.st === 'rejected';
            var davor = blaetter[i - 1];
            if (davor && davor.st !== 'luecke' && davor.st !== 'vor') {
                var sb = Math.min(15, 3 + (b.x - davor.x) * 0.34), oben = Math.max(0, (b.h - davor.h) * h);
                var sg = c.createLinearGradient(-sb, 0, 0, 0);
                sg.addColorStop(0, 'rgba(' + F.schatten + ',0)'); sg.addColorStop(1, 'rgba(' + F.schatten + ',.3)');
                c.fillStyle = sg; c.fillRect(-sb, oben, sb, tief - oben);
            }

            var g = c.createLinearGradient(0, 0, w, 0);
            g.addColorStop(0, beimAzubi ? F.still : b.st === 'ihk' ? F.ihk : wartet ? F.papier : F.ruhend);
            g.addColorStop(1, beimAzubi ? F.still : F.papierTief);
            c.fillStyle = g;
            c.beginPath(); c.roundRect(0, 0, w, tief, [1.5, 4, 0, 0]); c.fill();
            c.fillStyle = F.kante; c.globalAlpha = beimAzubi ? 0.25 : 0.9; c.fillRect(0, 1, 0.8, tief - 1); c.globalAlpha = 1;

            c.save();
            c.beginPath(); c.rect(0, 0, sicht, tief); c.clip();
            var kraft = beimAzubi ? 0.42 : 1;
            if (sicht > 13) { c.fillStyle = F.rand; c.globalAlpha = 0.5 * kraft; c.fillRect(10 * k, 0, Math.max(0.6, 0.8 * k), tief); }
            if (sicht > 20 * k) {
                c.fillStyle = F.druck; c.globalAlpha = 0.92 * kraft;
                var platz = sicht / k;
                if (platz > 33 && w > 44) {
                    c.font = '600 ' + (10.5 * k).toFixed(1) + 'px ' + F.schrift; c.textBaseline = 'alphabetic';
                    c.fillText(platz > 66 ? (opt.kw || 'KW') + ' ' + b.kw : String(b.kw), 17 * k, 18 * k);
                } else { c.globalAlpha = 0.45 * kraft; c.fillRect(17 * k, 11 * k, 22 * k, 5 * k); }
                (b.zeilen || []).forEach(function (z, t) {
                    var ty = (29 + t * 20.5) * k;
                    c.fillStyle = F.druck; c.globalAlpha = 0.34 * kraft; c.fillRect(17 * k, ty, 15 * k, 2 * k);
                    c.fillStyle = F.kuli; c.globalAlpha = 0.72 * kraft;
                    if (z > 0) c.fillRect(17 * k, ty + 5.6 * k, klemm(z, 0.12, 1) * 72 * k, 2.3 * k);
                    if (z > 0.34) c.fillRect(17 * k, ty + 10.6 * k, klemm(z - 0.2, 0.1, 0.8) * 72 * k, 2.3 * k);
                });
                if (b.st === 'approved' && platz > 44) {
                    c.save(); c.translate(64 * k, 112 * k); c.rotate(-0.14);
                    c.globalAlpha = 0.85; c.strokeStyle = F.stempel; c.fillStyle = F.stempel; c.lineWidth = Math.max(0.8, 1.6 * k);
                    c.beginPath(); c.roundRect(-24 * k, -8 * k, 48 * k, 16 * k, 2 * k); c.stroke();
                    c.font = '600 ' + (6.4 * k).toFixed(1) + 'px ' + F.schrift; c.textAlign = 'center'; c.textBaseline = 'middle';
                    c.fillText(opt.stempel || 'Geprüft', 0, 0.4 * k);
                    c.restore();
                }
            }
            if (b.glanz > 0) { c.globalAlpha = b.glanz * 0.5; c.fillStyle = F.kante; c.fillRect(0, 0, w, tief); }
            c.restore();

            // Reiter: nur, was eine Entscheidung braucht. Zurueckgegebenes traegt den Rotstift.
            if (wartet || b.st === 'rejected') {
                c.fillStyle = b.st === 'geaendert' ? F.alarm : wartet ? F.wartet : F.stempel;
                var rb = Math.min(26 * k, Math.max(3, sicht - 1.5)), rh = wartet ? 5.2 * k + 1 : 2 * k;
                c.beginPath(); c.roundRect(0, -rh, rb, rh + 0.6, [2, 2, 0, 0]); c.fill();
            }
            c.globalAlpha = 1;
        }

        function malen() {
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.clearRect(0, 0, lw.width, lw.height);
            blaetter.forEach(blattMalen);
            c.setTransform(1, 0, 0, 1, 0, 0);
        }

        function takt(t) {
            lauf = 0;
            if (tot || !B) return;
            var dt = vor ? Math.min(0.032, (t - vor) / 1000) : 0.016;
            vor = t;
            var ruhe = rechnen(dt / 2); ruhe = rechnen(dt / 2) && ruhe;
            malen();
            if (opt.beiBild) opt.beiBild();
            if (!ruhe) lauf = requestAnimationFrame(takt); else vor = 0;
        }
        function wecken() {
            if (tot || !B) return;
            zielen();
            if (RUHIG.matches) { blaetter.forEach(function (b) { b.x = b.zx; b.h = b.zh; b.vx = b.vh = 0; b.glanz = 0; }); malen(); if (opt.beiBild) opt.beiBild(); return; }
            if (!lauf) lauf = requestAnimationFrame(takt);
        }

        var api = {
            setzen: function (wochen, sanft) {
                var alt = {};
                blaetter.forEach(function (b) { if (b.id != null) alt[b.id] = b; });
                blaetter = wochen.map(function (w) {
                    var n = w ? { st: w.st, kw: w.kw, zeilen: w.zeilen, id: w.id } : { st: 'vor' };
                    var a = n.id != null && alt[n.id];
                    n.x = a ? a.x : null; n.h = a ? a.h : null; n.vx = a ? a.vx : 0; n.vh = a ? a.vh : 0;
                    n.glanz = a && a.st !== n.st && n.st === 'approved' ? 1 : 0;
                    return n;
                });
                if (!messen()) return;
                zielen();
                blaetter.forEach(function (b, i) {
                    if (b.x === null) { b.x = b.zx; b.h = sanft && b.st !== 'vor' && b.st !== 'luecke' ? -0.55 - i * 0.012 : b.zh; }
                });
                malen(); wecken();
            },
            aktiv: function (i) { if (i !== aktiv) { aktiv = i; wecken(); } },
            zeigen: function (i) { if (i !== zeiger) { zeiger = i; wecken(); } },
            // Welches Blatt liegt an dieser Stelle obenauf?
            treffer: function (clientX) {
                if (!B) return -1;
                var x = clientX - lw.getBoundingClientRect().left;
                for (var i = blaetter.length - 1; i >= 0; i--) {
                    if (x >= blaetter[i].x && x < blaetter[i].x + mass.b) return i;
                }
                return -1;
            },
            // Lage eines Blatts in der Seite, z. B. als Ziel fuer das wegfliegende Blatt.
            ort: function (i) {
                var b = blaetter[i], r = lw.getBoundingClientRect();
                if (!B || !b) return null;
                return { x: r.left + b.x, y: r.top + mass.boden - mass.h - b.h * mass.h, b: mass.b, h: mass.h, ziel: r.left + b.zx };
            },
            neuMessen: function () { if (messen()) { zielen(); blaetter.forEach(function (b) { b.x = b.zx; b.h = b.zh; }); malen(); } },
            neueFarben: function () { F = farben(wirt); malen(); },
            weg: function () { tot = true; if (lauf) cancelAnimationFrame(lauf); lw.remove(); }
        };
        return api;
    }

    window.AusbilderBlaetter = { reihe: Reihe };
})();
