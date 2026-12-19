// ═══ AIS LICHT MODULE ═══
// Das Polarlicht hinter dem Schreibfeld des Assistenten (#aicLicht in #aicView).
// Entwurf: Lokales/entwurf-chat/polarlicht.html, vom Nutzer gewaehlt am 19.12.2026
// ("Polarlicht, aber moderner, sanfter, eleganter").
//
// Bewusst ein eigenes Modul neben ais-chat.js: es liest den Chat nur von aussen
// (Textfeld, Nachrichtenliste, hidden am Dialog) und schreibt nichts hinein.
// Faellt WebGL aus, bleibt ein ruhiger CSS-Schein (.ohne-gl) stehen.
//
// Kosten: das Bild wird klein gerechnet (0,45 bzw. 0,6 der Flaeche, gedeckelt)
// und per CSS hochgezogen; in Ruhe nur alle 33 ms. Bei geschlossenem Dialog
// laeuft gar nichts.
(function () {
    'use strict';

    const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
    // uKante/uWeich: wie weit das Licht seitlich auslaeuft. Schmal muss es bis an
    // den Rand duerfen, sonst bleibt am Handy nur ein Strich ueber dem Feld
    // (gemessen 384 px, 19.12.2026).
    const FRAG = [
        '#ifdef GL_FRAGMENT_PRECISION_HIGH',
        'precision highp float;',
        '#else',
        'precision mediump float;',
        '#endif',
        'varying vec2 vUv;',
        'uniform float uZeit, uEnergie, uDenken, uStaerke, uAsp, uAuf, uKante, uWeich;',
        'uniform vec2 uWelle, uImpuls;',
        'uniform vec3 uFarbe, uHell;',
        'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }',
        'float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }',
        'void main(){',
        '  vec2 p = vUv;',
        '  float x = (p.x - 0.5) * max(uAsp, 2.4);',
        '  float t = uZeit;',
        '  vec2 abstand = (abs(p.x - 0.5) - 0.58 * uWelle) / 0.13;',
        '  float welle = dot(uImpuls, exp(-abstand * abstand));',
        '  vec3 col = vec3(0.0); float a = 0.0;',
        '  for (int i = 0; i < 4; i++) {',
        '    float fi = float(i);',
        '    float y0 = 0.5 - (fi - 1.5) * (0.028 + 0.011 * uEnergie + 0.024 * welle)',
        '      + 0.033 * welle',
        '      + 0.075 * sin(x * 0.85 + t * (1.0 + 0.25 * fi) + fi * 2.1)',
        '      + 0.032 * sin(x * 2.3 - t * 0.8 + fi * 1.3)',
        '      + 0.06 * (fbm(vec2(x * 0.5 + fi * 3.1, t * 0.35 + fi)) - 0.5);',
        '    float dy = p.y - y0;',
        '    float s1 = 0.009 + 0.004 * uEnergie + 0.003 * uDenken + 0.005 * welle;',
        '    float faden = exp(-dy * dy / (s1 * s1));',
        '    float schein = exp(-dy * dy / 0.0049) * 0.16;',
        '    float vorhang = 0.0;',
        '    if (dy > 0.0) vorhang = exp(-dy / (0.09 + 0.03 * sin(x * 1.7 + t + fi))) * (0.35 + 0.65 * fbm(vec2(x * 7.0 + fi * 5.0 + t * 0.6, dy * 1.5 - t * 0.2))) * 0.2;',
        '    float hell = 0.22 + 0.78 * smoothstep(0.3, 0.72, fbm(vec2(x * 0.7 - t * 0.5 + fi * 7.0, fi * 1.7)));',
        '    float s = (faden * 0.6 + schein + vorhang) * hell * (0.9 - fi * 0.16);',
        '    col += mix(uFarbe, uHell, clamp(faden * 0.85 + 0.1 * fi, 0.0, 1.0)) * s;',
        '    a += s;',
        '  }',
        '  float halb = 0.12 + (uKante - 0.12) * uAuf;',
        '  float rx = 1.0 - smoothstep(halb - uWeich, halb, abs(p.x - 0.5));',
        '  float ry = smoothstep(0.0, 0.22, p.y) * (1.0 - smoothstep(0.72, 1.0, p.y));',
        '  float m = rx * ry * uAuf * (1.0 + 0.22 * uEnergie + 0.8 * welle);',
        '  a = clamp(a * m, 0.0, 1.0) * uStaerke;',
        '  col = min(col * m * uStaerke, vec3(a));',
        // Rauschen gegen Stufen im Verlauf (8-Bit-Kanal, dunkler Grund)
        '  a = max(a + (hash(gl_FragCoord.xy + fract(uZeit)) - 0.5) / 180.0, 0.0);',
        '  gl_FragColor = vec4(col, a);',
        '}'
    ].join('\n');

    const UNIFORMS = ['uZeit', 'uEnergie', 'uDenken', 'uStaerke', 'uAsp', 'uAuf', 'uKante', 'uWeich', 'uFarbe', 'uHell', 'uWelle', 'uImpuls'];
    const ruhig = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    let el = null, canvas = null, gl = null, U = null, view = null;
    let laeuft = false, rafId = 0, letzte = 0, gezeichnet = 0, phase = 0.3, offenSeit = 0;
    const L = { energie: 0, fokus: 0, denken: 0, denkenZiel: 0, auf: 0, farbe: [0.47, 0.67, 0.93], hell: [0.81, 0.89, 1], staerke: 1 };

    function farbenLesen() {
        const rgb = getComputedStyle(document.documentElement).getPropertyValue('--primary-rgb').split(',').map(v => parseFloat(v) / 255);
        if (rgb.length !== 3 || rgb.some(isNaN)) return;
        // Hell: weisses Licht auf hellem Grund ist unsichtbar — dort leuchtet der
        // echte Akzent. Dunkel: Akzent auf volle Helligkeit gezogen, sonst gluehen
        // gedeckte Themes (graubraun) gar nicht.
        if (document.documentElement.getAttribute('data-theme') === 'light') {
            L.farbe = rgb.map(v => v * 0.9);
            L.hell = rgb.map(v => v + (1 - v) * 0.3);
            L.staerke = 0.85;
        } else {
            const m = Math.max.apply(null, rgb) || 1, v = rgb.map(c => c / m);
            L.farbe = v.map((c, i) => c * 0.8 + rgb[i] * 0.2);
            L.hell = v.map(c => c + (1 - c) * 0.62);
            L.staerke = 1;
        }
        if (ruhig) bild(performance.now());
    }

    function glStarten() {
        try { gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { gl = null; }
        if (!gl) { el.classList.add('ohne-gl'); return false; }
        const sh = (typ, src) => { const s = gl.createShader(typ); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
        const v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, FRAG);
        if (!v || !f) { gl = null; el.classList.add('ohne-gl'); return false; }
        const pr = gl.createProgram();
        gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; el.classList.add('ohne-gl'); return false; }
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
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
        const f = schmal() ? 0.6 : 0.45;
        const w = Math.max(200, Math.round(Math.min(960, r.width * f)));
        const h = Math.max(120, Math.round(Math.min(400, r.height * f)));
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
        phase += dt * (0.05 + 0.035 * L.energie + 0.12 * L.denken);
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
        gl.uniform1f(U.uAsp, canvas.width / canvas.height);
        gl.uniform1f(U.uAuf, L.auf);
        gl.uniform1f(U.uKante, schmal() ? 0.62 : 0.5);
        gl.uniform1f(U.uWeich, schmal() ? 0.3 : 0.24);
        gl.uniform3fv(U.uFarbe, L.farbe);
        gl.uniform3fv(U.uHell, L.hell);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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

    function start() {
        if (laeuft || !el) return;
        if (!gl && (el.classList.contains('ohne-gl') || !glStarten())) { platzieren(); return; }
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
        if (!view.hidden) start();
    }

    window.AISLicht = { platzieren, start, stopp, senden };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
