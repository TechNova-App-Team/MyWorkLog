// ═══ AIS LICHT MODULE ═══
// Das Polarlicht hinter dem Schreibfeld des Assistenten (#aicLicht in #aicView).
// Entwurf: Lokales/entwurf-chat/polarlicht.html, vom Nutzer gewaehlt am 19.12.2026
// ("Polarlicht, aber moderner, sanfter, eleganter"), am 22.12.2026 kraeftiger gestellt.
//
// 🔴 Kraeftiger heisst: heller, klarere Strahlen, volle Aufloesung. Ein Versuch mit harten weissen
// Kanten ("Klingen") kam am selben Tag nicht an: "sieht das fuer dich nach Polarlichtern aus?".
// Die Faeden bleiben deshalb weich auslaufend und duenn, der Schleier darueber ist das Polarlicht.
//
// Bewusst ein eigenes Modul neben ais-chat.js: es liest den Chat nur von aussen
// (Textfeld, Nachrichtenliste, hidden am Dialog) und schreibt nichts hinein.
// Faellt WebGL aus, bleibt ein ruhiger CSS-Schein (.ohne-gl) stehen.
//
// Kosten: bis 22.12.2026 wurde in 0,45 der Flaeche gerechnet und hochgezogen, das machte alles
// matschig. Damit die volle Aufloesung bezahlbar ist, rechnet der VERTEX-Shader, was nur von x
// abhaengt (Lage und Helligkeit der vier Faeden, 8 fbm), auf SPALTEN Stuetzstellen; je Bildpunkt
// bleiben 8 noise statt vorher 48. In Ruhe nur alle 33 ms, bei geschlossenem Dialog gar nicht.
(function () {
    'use strict';

    const SPALTEN = 240;
    const RAUSCHEN = [
        'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        // Bei (i + 1) * k kann die GPU i * k + k anders runden als am selben Gitterpunkt
        // der Nachbarzelle. hash verstärkt das zu sichtbaren Stufen. ceil vermeidet den Versatz.
        'float noise(vec2 p){ vec2 i = floor(p), j = ceil(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(hash(i), hash(vec2(j.x, i.y)), u.x), mix(hash(vec2(i.x, j.y)), hash(j), u.x), u.y); }',
        'float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }'
    ];
    const VERT = [
        'precision highp float;',
        'attribute vec2 aPos;',
        'varying vec2 vUv; varying vec4 vLage, vHell;',
        'uniform float uZeit, uEnergie, uAsp;',
        'uniform vec2 uWelle, uImpuls;'
    ].concat(RAUSCHEN, [
        'void main(){',
        '  vUv = aPos * 0.5 + 0.5;',
        '  float x = (vUv.x - 0.5) * max(uAsp, 2.4), t = uZeit;',
        '  vec2 abstand = (abs(vUv.x - 0.5) - 0.58 * uWelle) / 0.13;',
        '  float welle = dot(uImpuls, exp(-abstand * abstand));',
        '  for (int i = 0; i < 4; i++) {',
        '    float fi = float(i);',
        '    vLage[i] = 0.5 - (fi - 1.5) * (0.028 + 0.011 * uEnergie + 0.024 * welle) + 0.033 * welle',
        '      + 0.075 * sin(x * 0.85 + t * (1.0 + 0.25 * fi) + fi * 2.1)',
        '      + 0.032 * sin(x * 2.3 - t * 0.8 + fi * 1.3)',
        '      + 0.06 * (fbm(vec2(x * 0.5 + fi * 3.1, t * 0.35 + fi)) - 0.5);',
        '    vHell[i] = 0.34 + 0.66 * smoothstep(0.3, 0.72, fbm(vec2(x * 0.7 - t * 0.5 + fi * 7.0, fi * 1.7)));',
        '  }',
        '  gl_Position = vec4(aPos, 0.0, 1.0);',
        '}'
    ]).join('\n');

    // uKante/uWeich: wie weit das Licht seitlich auslaeuft. Schmal muss es bis an
    // den Rand duerfen, sonst bleibt am Handy nur ein Strich ueber dem Feld
    // (gemessen 384 px, 19.12.2026).
    const FRAG = [
        '#ifdef GL_FRAGMENT_PRECISION_HIGH',
        'precision highp float;',
        '#else',
        'precision mediump float;',
        '#endif',
        'varying vec2 vUv; varying vec4 vLage, vHell;',
        'uniform float uZeit, uEnergie, uDenken, uStaerke, uKraft, uAsp, uAuf, uKante, uWeich, uTag;',
        'uniform vec2 uWelle, uImpuls;',
        'uniform vec3 uFarbe, uHell;'
    ].concat(RAUSCHEN.slice(0, 3), [
        'void main(){',
        '  vec2 p = vUv;',
        '  float x = (p.x - 0.5) * max(uAsp, 2.4), t = uZeit;',
        '  vec2 abstand = (abs(p.x - 0.5) - 0.58 * uWelle) / 0.13;',
        '  float welle = dot(uImpuls, exp(-abstand * abstand));',
        '  vec3 col = vec3(0.0); float a = 0.0;',
        '  for (int i = 0; i < 4; i++) {',
        '    float fi = float(i), dy = p.y - vLage[i];',
        '    float s1 = 0.0068 + 0.003 * uEnergie + 0.003 * uDenken + 0.005 * welle;',
        '    float faden = exp(-dy * dy / (s1 * s1));',
        '    float schein = exp(-dy * dy / 0.0049) * 0.2;',
        // Der Schleier: Strahlen, die vom Faden nach oben ausgehen. Zwei Koernungen, die grobe
        // macht die Falten im Vorhang, die feine die einzelnen Strahlen.
        '    float falten = noise(vec2(x * 7.0 + fi * 5.0 + t * 0.6, dy * 1.5 - t * 0.2));',
        '    float strahlen = noise(vec2(x * 26.0 + fi * 11.0 - t * 0.9, dy * 2.2 + fi));',
        '    float hoehe = (0.085 + 0.03 * sin(x * 1.7 + t + fi)) * (0.6 + 0.9 * falten);',
        '    float vorhang = smoothstep(-0.004, 0.012, dy) * exp(-max(dy, 0.0) / hoehe) * (0.16 + 0.55 * falten + 0.5 * strahlen * falten) * 0.5;',
        '    float s = (faden * 1.02 + schein + vorhang) * vHell[i] * (0.96 - fi * 0.14);',
        '    col += mix(uFarbe, uHell, clamp(faden * 0.85 + 0.1 * fi, 0.0, 1.0)) * s;',
        '    a += s;',
        '  }',
        '  float halb = 0.12 + (uKante - 0.12) * uAuf;',
        '  float rx = 1.0 - smoothstep(halb - uWeich, halb, abs(p.x - 0.5));',
        '  float ry = smoothstep(0.0, 0.22, p.y) * (1.0 - smoothstep(0.72, 1.0, p.y));',
        '  float m = rx * ry * uAuf * (1.0 + 0.22 * uEnergie + 0.8 * welle) * uKraft;',
        // Dunkel darf der hellste Faden ins Weisse ueberstrahlen. Auf hellem Grund (uTag) waere das
        // ein weisser Strich im blauen Band, dort bleibt es bei der Farbe.
        '  vec3 rein = col / max(a, 0.0001);',
        '  a = clamp(a * m, 0.0, 1.0) * uStaerke;',
        '  col = mix(min(col * m * uStaerke, vec3(a)), rein * a, uTag);',
        // Rauschen gegen Stufen im Verlauf (8-Bit-Kanal, dunkler Grund)
        '  a = max(a + (hash(gl_FragCoord.xy + fract(uZeit)) - 0.5) / 180.0, 0.0);',
        '  gl_FragColor = vec4(col, a);',
        '}'
    ]).join('\n');

    const UNIFORMS = ['uZeit', 'uEnergie', 'uDenken', 'uStaerke', 'uKraft', 'uAsp', 'uAuf', 'uKante', 'uWeich', 'uTag', 'uFarbe', 'uHell', 'uWelle', 'uImpuls'];
    const ruhig = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    let el = null, canvas = null, gl = null, U = null, view = null;
    let laeuft = false, rafId = 0, letzte = 0, gezeichnet = 0, phase = 0.3, offenSeit = 0;
    const L = { energie: 0, fokus: 0, denken: 0, denkenZiel: 0, auf: 0, farbe: [0.47, 0.67, 0.93], hell: [0.81, 0.89, 1], staerke: 1, tag: 0, an: true, kraft: 1, tempo: 1 };
    let punkte = 0;

    function farbenLesen() {
        const rgb = getComputedStyle(document.documentElement).getPropertyValue('--primary-rgb').split(',').map(v => parseFloat(v) / 255);
        if (rgb.length !== 3 || rgb.some(isNaN)) return;
        // Hell: weisses Licht auf hellem Grund ist unsichtbar — dort leuchtet der
        // echte Akzent. Dunkel: Akzent auf volle Helligkeit gezogen, sonst gluehen
        // gedeckte Themes (graubraun) gar nicht.
        if (document.documentElement.getAttribute('data-theme') === 'light') {
            L.farbe = rgb.map(v => v * 0.9);
            L.hell = rgb.map(v => v + (1 - v) * 0.3);
            L.staerke = 0.9;
            L.tag = 1;
        } else {
            const m = Math.max.apply(null, rgb) || 1, v = rgb.map(c => c / m);
            L.farbe = v.map((c, i) => c * 0.8 + rgb[i] * 0.2);
            L.hell = v.map(c => c + (1 - c) * 0.62);
            L.staerke = 1;
            L.tag = 0;
        }
        if (ruhig) bild(performance.now());
    }

    function glStarten() {
        try { gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { gl = null; }
        if (!gl || gl.isContextLost()) { gl = null; el.classList.add('ohne-gl'); return false; }
        const sh = (typ, src) => { const s = gl.createShader(typ); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
        const v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, FRAG);
        if (!v || !f) { gl = null; el.classList.add('ohne-gl'); return false; }
        const pr = gl.createProgram();
        gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; el.classList.add('ohne-gl'); return false; }
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        const netz = new Float32Array((SPALTEN + 1) * 4);
        for (let i = 0; i <= SPALTEN; i++) {
            const x = i / SPALTEN * 2 - 1;
            netz.set([x, -1, x, 1], i * 4);
        }
        punkte = netz.length / 2;
        gl.bufferData(gl.ARRAY_BUFFER, netz, gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, 'aPos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        U = {};
        UNIFORMS.forEach(n => { U[n] = gl.getUniformLocation(pr, n); });
        el.classList.remove('ohne-gl');
        return true;
    }

    function schmal() { return window.innerWidth < 640; }

    function groesse() {
        if (!canvas) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        // Volle Aufloesung, gedeckelt bei 1,5 Mio. Bildpunkten: ein 4K-Schirm rechnete sonst ein Vielfaches.
        const f = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.5e6 / (r.width * r.height)));
        const w = Math.max(200, Math.round(r.width * f)), h = Math.max(120, Math.round(r.height * f));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
    }

    // Das Band liegt mittig hinter dem Schreibfeld — im leeren Chat steht es in der
    // Mitte, im Gespraech unten. Der Wechsel gleitet per CSS-Transition (transform).
    // Bezug ist der Rahmen (.aic-licht-rahmen, absolut im Hauptbereich): er scrollt
    // im leeren Chat mit und schneidet das Licht ab, statt die Seite zu verlaengern.
    function platzieren() {
        if (!el || !view || view.hidden) return;
        const box = view.querySelector('.aic-box');
        const haupt = el.parentElement;
        if (!box || !haupt) return;
        // Waehrend das Feld gleitet (FLIP in ais-chat.js) misst getBoundingClientRect
        // die Startlage. Platziert wurde schon vor dem Start, also hier nichts tun.
        const form = box.closest('form');
        const gleiten = form && form.getAnimations?.()[0];
        if (gleiten) {
            // Ein Zeilenumbruch während des Gleitens ändert die endgültige Lage.
            gleiten.addEventListener('finish', platzieren, { once: true });
            return;
        }
        const b = haupt.getBoundingClientRect(), r = box.getBoundingClientRect();
        if (!r.height) return;
        const anteil = schmal() ? 0.12 : 0.42;
        const y = r.top + r.height * anteil - b.top - el.offsetHeight / 2;
        el.style.setProperty('--licht-y', Math.round(y) + 'px');
    }

    function denktGerade() {
        const n = document.getElementById('aicNachrichten');
        return !!(n && n.querySelector(':scope > .is-tippt'));
    }

    // Schnelles Abschicken darf die noch sichtbare Klickwelle nicht zurücksetzen.
    let klick = 1, versand = 1;
    function senden() {
        if (!ruhig && laeuft && versand === 1) versand = 0;
    }

    function bild(jetzt) {
        const dt = ruhig ? 0 : Math.max(0, Math.min(0.05, (jetzt - letzte) / 1000));
        letzte = jetzt;
        const k = ruhig ? 1 : Math.max(0, Math.min(1, (jetzt - offenSeit) / 1800));
        L.auf = 1 - Math.pow(1 - k, 3);
        klick = Math.min(1, klick + dt / 0.8);
        versand = Math.min(1, versand + dt / 0.95);
        L.energie += (L.fokus - L.energie) * (1 - Math.exp(-dt * 4));
        L.denken += (L.denkenZiel - L.denken) * (1 - Math.exp(-dt * 2));
        // Nur den neuen Zeitschritt skalieren. Laufzeit × aktuelles Tempo
        // versetzt die Fäden bei jedem Fokuswechsel und jeder Antwort.
        phase += dt * L.tempo * (0.05 + 0.035 * L.energie + 0.12 * L.denken);
        if (!gl || !U) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(U.uZeit, phase);
        gl.uniform2f(U.uWelle, klick, versand);
        gl.uniform2f(U.uImpuls, 0.45 * Math.sin(Math.PI * klick), Math.sin(Math.PI * versand));
        gl.uniform1f(U.uEnergie, L.energie);
        gl.uniform1f(U.uDenken, L.denken);
        gl.uniform1f(U.uStaerke, L.staerke);
        gl.uniform1f(U.uKraft, L.kraft);
        gl.uniform1f(U.uTag, L.tag);
        gl.uniform1f(U.uAsp, canvas.width / canvas.height);
        gl.uniform1f(U.uAuf, L.auf);
        gl.uniform1f(U.uKante, schmal() ? 0.62 : 0.5);
        gl.uniform1f(U.uWeich, schmal() ? 0.3 : 0.24);
        gl.uniform3fv(U.uFarbe, L.farbe);
        gl.uniform3fv(U.uHell, L.hell);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, punkte);
    }

    function schleife(jetzt) {
        if (!laeuft) return;
        rafId = requestAnimationFrame(schleife);
        if (document.hidden) { letzte = jetzt; return; }
        // In Ruhe reicht jedes zweite Bild: das Licht zieht so langsam, dass 30 Bilder
        // je Sekunde nicht zu sehen sind, aber die Haelfte der Rechenzeit sparen.
        const bewegt = klick < 1 || versand < 1 || Math.abs(L.fokus - L.energie) > 0.005 || L.denken > 0.04 || L.denkenZiel > 0 || L.auf < 1;
        if (!bewegt && jetzt - gezeichnet < 33) return;
        gezeichnet = jetzt;
        bild(jetzt);
    }

    // Was unter "Gestalten" gewaehlt ist (bh-gestaltung.js). Ohne das Modul gilt die Vorgabe.
    function wahlLesen() {
        const G = window.BHGestaltung;
        L.an = !G || G.wert('licht');
        L.kraft = G ? G.wert('lichtkraft') : 1;
        L.tempo = G ? G.wert('tempo') : 1;
        el.hidden = !L.an;
    }
    function neu() {
        if (!el || !view || view.hidden) return;
        const vorher = L.an;
        wahlLesen();
        if (!L.an) { stopp(); return; }
        if (!vorher) { start(); return; }
        platzieren();
        if (gl) bild(performance.now());
    }

    function start() {
        if (laeuft || !el) return;
        wahlLesen();
        if (!L.an) return;
        if (!gl && !glStarten()) { platzieren(); return; }
        laeuft = true;
        offenSeit = letzte = gezeichnet = performance.now();
        L.energie = 0; L.auf = 0; L.denken = 0;
        klick = versand = 1;
        L.fokus = document.activeElement === document.getElementById('aicText') ? 0.65 : 0;
        L.denkenZiel = denktGerade() ? 1 : 0;
        farbenLesen();
        requestAnimationFrame(() => { groesse(); platzieren(); });
        if (ruhig) { laeuft = false; requestAnimationFrame(() => bild(performance.now())); return; }
        rafId = requestAnimationFrame(schleife);
    }

    function stopp() {
        laeuft = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
    }

    function init() {
        view = document.getElementById('aicView');
        el = document.getElementById('aicLicht');
        canvas = el && el.querySelector('canvas');
        if (!view || !el || !canvas) return;

        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stopp(); gl = null; U = null; el.classList.add('ohne-gl'); });
        // Android nimmt der Seite den Grafikkontext beim App-Start und nach einem App-Wechsel oft kurz weg
        // (Emulator, 22.12.2026). Ohne Neustart blieb dann bis zum Neuladen nur der Ersatzschimmer.
        canvas.addEventListener('webglcontextrestored', () => { if (!view.hidden) start(); });

        new MutationObserver(() => { if (view.hidden) stopp(); else start(); })
            .observe(view, { attributes: true, attributeFilter: ['hidden'] });

        const nachrichten = document.getElementById('aicNachrichten');
        if (nachrichten) new MutationObserver(() => {
            // Beim Streaming wird die Antwort pro Textstück ersetzt. Nur im
            // leeren Chat verschieben Hinweise und Beispiele das Eingabefeld.
            L.denkenZiel = denktGerade() ? 1 : 0;
            if (view.classList.contains('is-leer')) requestAnimationFrame(platzieren);
        }).observe(nachrichten, { childList: true, subtree: true, attributeFilter: ['aria-expanded'] });

        new MutationObserver(farbenLesen).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });

        const feld = document.getElementById('aicText');
        if (feld) {
            feld.addEventListener('focus', () => { L.fokus = 0.65; });
            // Der Chat fokussiert das Feld schon beim Öffnen.
            feld.addEventListener('pointerdown', e => {
                if (!ruhig && laeuft && klick === 1 && e.button === 0) klick = 0;
            });
            feld.addEventListener('blur', () => { L.fokus = 0; });
        }
        const form = document.getElementById('aicEingabe');

        if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(() => { groesse(); platzieren(); if (ruhig) bild(performance.now()); });
            ro.observe(el.parentElement);
            if (form) ro.observe(form);
        } else {
            window.addEventListener('resize', () => { groesse(); platzieren(); });
        }
        // Erst nach dem Umbruch messen: "Gestalten" verschiebt auch das Schreibfeld, an dem das Licht haengt.
        document.addEventListener('bhgestaltung', () => requestAnimationFrame(neu));
        if (!view.hidden) start();
    }

    window.AISLicht = { platzieren, start, stopp, senden };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
