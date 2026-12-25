// ═══ AUSBILDER LICHT MODULE ═══
// Das Licht auf /ausbilder/: ein Faden je Azubi, eine Spalte je Kalenderwoche.
// Schema vom Assistenten (berichtsheft/ais-licht.js), Geschwister mit Daten: pass/js/bh-pruef-licht.js.
//   fertig  = ruhiger grüner Faden          wartet = gelb, das Hellste im Bild, Strahl nach oben
//   ihk     = helles Grau, durchgehend      alarm  = derselbe gelbe Strahl, roter Punkt am Kopf
//   azubi   = dunkleres Grau                arbeit = kurzer, sehr schwacher Stummel
//   fehlt   = feine Strichelung             ''     = nichts
//
// 🔴 Alle Strahlen sind exakt gleich hoch. Unterschiedliche Höhen liest man als Stundenmenge.
// 🔴 Eine fehlende Woche ist gestrichelt, kein Loch: ein gerissener Faden sah nach Darstellungsfehler aus.
// 🔴 Der Akzent (--primary) ist nur der kühle Hauch unter dem Grün, nie ein Zustand.
// 🔴 „Kräftiger" heißt heller und satter, nie dicker, und keine weißen Striche (Nutzer, 22.12.2026).
//
// Je Bahn ein eigener Streifen, nur so hoch wie sein Licht: bei 15 Bahnen rechnet ein Bildpunkt
// damit höchstens zwei, drei Bahnen statt aller. Lage und Atem der Fäden hängen nur von x ab und
// stehen deshalb im Vertex-Shader. Je Woche liegen drei Texel in der Textur (siehe hochladen()),
// JS lässt sie zum Ziel gleiten, der Shader kennt keine Zustände.
//
// Ohne WebGL malt malen2d() dieselben Zustände. Ganz ohne Canvas (jsdom) tut das Modul still nichts.

window.AusbilderLicht = (function () {
'use strict';

const SPALTEN = 160;
const WERTE = 12;              // je Woche: 3 Texel zu 4 Werten
const AUF_MS = 850, PULS_MS = 900;
const PULSE_JE_BAHN = 2;

const RAUSCHEN = [
    'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    // floor + ceil statt floor + 1: sonst Stufen auf Handy-GPUs (siehe ais-licht.js)
    'float noise(vec2 p){ vec2 i = floor(p), j = ceil(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(vec2(j.x, i.y)), u.x), mix(hash(vec2(i.x, j.y)), hash(j), u.x), u.y); }'
];
// Gemeinsam für beide Shader: der Impuls nach dem Abzeichnen. uPuls = (Startpunkt, Weg, Kraft, Blitz)
const IMPULS = [
    'uniform vec4 uPuls[' + PULSE_JE_BAHN + '];',
    'float impuls(float x){ float s = 0.0; for (int k = 0; k < ' + PULSE_JE_BAHN + '; k++) {',
    '  float q = uPuls[k].y - abs(x - uPuls[k].x);',
    '  s += uPuls[k].z * (q > 0.0 ? exp(-q / 70.0) : exp(-q * q / 160.0)); } return s; }'
];
const VERT = [
    'precision highp float;',
    'attribute vec2 aPos;',
    'varying vec2 vP; varying vec3 vW;',
    'uniform vec4 uBahn, uMass, uStreifen; uniform float uZeit, uAmp;'
].concat(RAUSCHEN, IMPULS, [
    'void main(){',
    '  float x = mix(uStreifen.z, uStreifen.w, aPos.x), y = uBahn.x + mix(-uStreifen.x, uStreifen.y, aPos.y), t = uZeit, b = uBahn.y;',
    '  vP = vec2(x, y);',
    '  vW.x = uAmp * (0.62 * sin(x * 0.0061 + t * 2.0 + b * 0.8) + 0.38 * sin(x * 0.0157 - t * 1.5 + b * 1.9)) - 1.6 * impuls(x);',
    '  vW.y = uAmp * (0.95 * sin(x * 0.0112 - t * 1.7 + b * 2.4) + 0.35 * sin(x * 0.0236 + t * 1.2));',
    '  vW.z = 0.68 + 0.6 * noise(vec2(x * 0.0055 - t * 0.7 + b * 7.0, b * 1.7 + t * 0.3));',
    '  gl_Position = vec4(x / uMass.z * 2.0 - 1.0, 1.0 - y / uMass.w * 2.0, 0.0, 1.0);',
    '}'
]).join('\n');

const FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 vP; varying vec3 vW;',
    // uBahn: Mitte y, Nummer, erste und letzte Woche mit Aussage. uRaum: x0, step, Fadenanfang, Fadenende.
    // uMass: Bahnabstand, Strahlhöhe, Breite, Höhe. uStreifen: wie weit gemalt wird (oben, unten, links, rechts).
    'uniform vec4 uBahn, uRaum, uMass, uStart, uStreifen;',
    'uniform float uZeit, uFront, uTag, uKraft, uSig, uDick, uTakt, uReihen, uN;',
    'uniform vec3 uGelb, uRot, uLuecke, uAkzent;',
    'uniform sampler2D uW;'
].concat(RAUSCHEN, IMPULS, [
    'vec4 woche(float i, float r){ return texture2D(uW, vec2((i + 0.5) / uN, (uBahn.y * 3.0 + r + 0.5) / uReihen)); }',
    'vec3 heiss(vec3 f, float k){ return mix(f, vec3(1.0), k * (1.0 - uTag)); }',
    'void main(){',
    '  float x = vP.x, t = uZeit, b = uBahn.y, step1 = uRaum.y, hoch = uMass.y;',
    '  float v = uBahn.x + vW.x - vP.y, vo = max(v, 0.0), v2 = v - vW.y;',
    '  float u = (x - uRaum.x) / step1, i = clamp(floor(u), uBahn.z, uBahn.w), d = u - i - 0.5;',
    '  float seite = d < 0.0 ? -1.0 : 1.0, j = clamp(i + seite, uBahn.z, uBahn.w), nb = step(0.5, abs(j - i));',
    '  vec4 A = woche(i, 0.0), B = woche(i, 1.0), C = woche(i, 2.0);',
    '  vec4 A1 = woche(j, 0.0), B1 = woche(j, 1.0) * nb, C1 = woche(j, 2.0);',

    // Übergang zur Nachbarwoche: weich, aber nie breiter als knapp die halbe Spalte
    '  float weich = min(0.45 * step1, 7.0), w = smoothstep(-weich, weich, (0.5 - abs(d)) * step1);',
    '  float anfang = smoothstep(uRaum.z - 1.0, uRaum.z + 1.5, x), raus = max(x - uRaum.w, 0.0);',
    '  float ende = exp(-raus / min(10.0, step1)) * (1.0 - smoothstep(14.0, 32.0, raus));',
    '  float rand = smoothstep(0.0, 14.0, x) * (1.0 - smoothstep(uMass.z - 16.0, uMass.z, x));',
    '  float kopf = 1.0 - smoothstep(uFront - 150.0, uFront, x);',
    // Stummel (arbeit) füllt nur die Mitte seiner Spalte
    '  float kurz = mix(1.0, 1.0 - smoothstep(0.16, 0.4, abs(d)), C.b), kurz1 = nb > 0.5 ? mix(1.0, 1.0 - smoothstep(0.16, 0.4, 1.0 - abs(d)), C1.b) : kurz;',
    '  float s0 = w * A.a * kurz, s1 = (1.0 - w) * A1.a * kurz1, S = (s0 + s1) * 2.0;',
    '  vec3 f = (s0 * A.rgb + s1 * A1.rgb) / max(s0 + s1, 0.0001);',
    '  S *= anfang * ende * vW.z;',
    // Das breite, matte Licht braucht einen längeren Übergang als der Faden, sonst steht unter ihm ein Kasten
    '  float wb = smoothstep(-0.5, 0.5, 0.5 - abs(d)), lang1 = max(24.0, step1);',
    '  float wm = mix(w, wb, nb), matt = smoothstep(uRaum.z - 2.0, uRaum.z + lang1, x) * exp(-raus * raus / 90.0);',
    '  float schleier = mix(C1.g * A1.a, C.g * A.a, wm) * 2.0 * matt;',
    // Der Hauch läuft unter einer fehlenden Woche durch, sonst steht um die Strichelung ein schwarzer Kasten
    '  float grund = mix(C1.g * max(A1.a * 2.0, B1.b), C.g * max(A.a * 2.0, B.b), wm) * matt;',
    '  float imp = impuls(x);',

    // ── Faden: Kern, eine zweite Faser, die sich darum legt, und der Schein ──
    '  float kern = exp(-v * v / (2.0 * uDick * uDick));',
    '  float faser = exp(-v2 * v2 / (1.1 * uDick * uDick));',
    '  float schein = exp(-v * v / 26.0);',
    '  float falten = noise(vec2(x * 0.021 + b * 5.0 + t * 1.5, v * 0.03 - t * 0.5));',
    '  float strahlen = noise(vec2(x * 0.09 + b * 11.0 - t * 2.0, v * 0.03 + b));',
    '  float vorhang = smoothstep(-1.5, 2.0, v) * exp(-vo / (uMass.x * (0.13 + 0.2 * falten))) * (0.08 + 0.6 * falten * falten + 0.75 * strahlen * falten);',
    '  float hell = 1.0 + 1.5 * imp;',
    // Sanft helle Stelle an der Woche
    '  float ort = d * step1, punkt = C.r * exp(-ort * ort / (2.0 * uSig * uSig));',
    '  float fk = S * hell * (kern * (0.72 + mix(0.6, 0.2, uTag) * punkt) + faser * 0.42);',
    '  float fs = S * hell * schein * (0.12 + 0.12 * punkt) + vorhang * (0.7 * schleier + 0.5 * imp * S) * vW.z;',
    '  vec3 col = heiss(f, clamp(kern * (0.28 + 0.5 * imp), 0.0, 0.8)) * fk + f * fs;',
    '  float a = fk + fs;',
    // Der kühle Hauch liegt UNTER dem Faden, sonst verfärbt er den Zustand
    '  float hauch = grund * exp(-(v + 5.0) * (v + 5.0) / 70.0) * mix(0.17, 0.08, uTag);',
    '  col += uAkzent * hauch; a += hauch;',

    // ── Startpunkt: davor war noch nichts ──
    '  float sx = x - uRaum.z - 1.5, sr = sqrt(sx * sx + v * v);',
    '  float st = uStart.a * ((1.0 - smoothstep(1.2, 2.3, sr)) + 0.22 * exp(-sr * sr / 26.0));',
    '  col += uStart.rgb * st; a += st;',

    // ── Fehlende Woche: Strichelung. Der Takt geht in der Spalte auf, damit auch 7 px einen ganzen Strich zeigen ──
    '  float takt = abs(fract((x - uRaum.x) / uTakt) - 0.5) * uTakt;',
    '  float dort = step(abs(d), 0.5);',
    '  float strich = B.b * dort * (1.0 - smoothstep(uTakt * 0.27 - 0.4, uTakt * 0.27 + 0.4, takt)) * (1.0 - smoothstep(0.35, 1.15, abs(v)));',
    '  col += uLuecke * strich; a += strich;',

    // ── Strahl: unten hell, oben auslaufend. Gleiche Höhe für alle, bewegt wird nur das Licht darin ──
    '  if (B.r + B1.r + B.a > 0.004) {',
    '    float q = vo / hoch, breit = uSig * (1.0 + 0.35 * q), neig = 1.1 * q * sin(t * 2.2 + i * 1.7 + b);',
    '    float z = ort + neig, z1 = (abs(d) - 1.0) * step1;',
    '    float k0 = exp(-z * z / (2.0 * breit * breit)) * B.r * (1.0 - smoothstep(0.75, 1.0, abs(d)));',
    '    float k1 = exp(-z1 * z1 / (2.0 * breit * breit)) * B1.r * (1.0 - smoothstep(0.75, 1.0, 1.0 - abs(d)));',
    '    float fein = noise(vec2(x * 0.42 + t * 1.6, v * 0.03 - t * 0.6));',
    '    float saeule = smoothstep(-1.5, 1.0, v) * pow(1.0 - clamp(q, 0.0, 1.0), 0.8) * (1.0 - 0.45 * q);',
    // Unter dem roten Kopf bleibt der Strahl stehen, sonst schwebt der Punkt wie ein i-Punkt in der Luft
    '    saeule = mix(saeule, smoothstep(-1.5, 1.0, v) * (1.0 - 0.6 * q) * (1.0 - smoothstep(0.7, 0.84, q)), B.g);',
    '    float r = (k0 + k1) * saeule * (0.8 + 0.4 * fein) * mix(0.92, 0.7, uTag);',
    // Oben satter statt matschig: Gelb mit wenig Deckung sieht auf Schwarz sonst olivbraun aus
    '    vec3 g = mix(uGelb, uGelb * uGelb, 0.55 * clamp(q, 0.0, 1.0) * (1.0 - uTag));',
    '    float glut = (k0 + k1) * exp(-(v - 0.5) * (v - 0.5) / 6.0) * 0.12 * (1.0 - uTag);',
    '    col += heiss(g, 0.3 * exp(-q * 5.0)) * r + uGelb * glut; a += r + glut;',
    // Roter Kopf: ein runder Punkt am Ende des Strahls, also eine zweite FORM, nicht nur eine Farbe
    '    float hy = v - hoch * 0.78, hr = sqrt(z * z + hy * hy);',
    '    float rk = B.g * ((1.0 - smoothstep(1.7, 3.0, hr)) + 0.4 * exp(-hr * hr / 22.0) * (1.0 - smoothstep(0.25, 0.5, abs(d))));',
    '    float weg = 1.0 - clamp(rk, 0.0, 1.0);',
    '    col = col * weg + uRot * rk; a = a * weg + rk;',
    // Hover: ein Lichtfleck, auch dort, wo kein Faden ist
    '    float hv = B.a * exp(-(ort * ort) / (3.4 * uSig * uSig) - v * v / 70.0) * 0.6;',
    '    col += mix(f, vec3(1.0), 0.45 * (1.0 - uTag)) * hv; a += hv;',
    '  }',
    // Schein der Strahlen in die Nachbarspalten hinein
    '  float hof = mix(C.a, C1.a, smoothstep(0.0, 1.0, abs(d))) * exp(-raus * raus / 160.0) * smoothstep(uRaum.z - 24.0, uRaum.z + 6.0, x);',
    '  hof *= exp(-(v - 0.25 * hoch) * (v - 0.25 * hoch) / (0.16 * hoch * hoch + 30.0)) * 0.17;',
    '  col += uGelb * hof; a += hof;',

    // ── Blitz am Ort des Abzeichnens ──
    '  for (int k = 0; k < ' + PULSE_JE_BAHN + '; k++) {',
    '    float bx = x - uPuls[k].x, bl = uPuls[k].w * exp(-(bx * bx + v * v * 2.2) / 260.0) * 0.6;',
    '    col += heiss(f, 0.4) * bl; a += bl;',
    '  }',

    // Beim ersten Einblenden trägt die Front ein helles Stück Licht vor sich her
    '  float spitze = 1.0 + 0.9 * exp(-pow((x - uFront + 90.0) / 46.0, 2.0));',
    // Weich aus dem Streifen und aus der Bühne heraus, sonst steht dort eine Kante
    '  float hier = uBahn.x - vP.y, saum = (1.0 - smoothstep(uStreifen.x - 9.0, uStreifen.x, hier)) * smoothstep(-uStreifen.y, 5.0 - uStreifen.y, hier);',
    '  float m = saum * rand * kopf * spitze * uKraft * smoothstep(0.0, 6.0, vP.y) * (1.0 - smoothstep(uMass.w - 5.0, uMass.w, vP.y));',
    '  vec3 rein = col / max(a, 0.0001);',
    '  a = clamp(a * m, 0.0, 1.0);',
    '  col = mix(min(col * m, vec3(a)), rein * a, uTag);',
    // Rauschen gegen Stufen, dreieckig verteilt und in FARBE und Deckung. Im Vorbild nur in der Deckung,
    // das wirkt auf fast schwarzem Grund nicht. Wo nichts ist, bleibt es aus, sonst grieselt die Bühne.
    '  float korn = (hash(gl_FragCoord.xy + fract(t) * 7.0) + hash(gl_FragCoord.yx + 31.7 + fract(t) * 5.0) - 1.0) / 255.0 * smoothstep(0.0, 0.01, a);',
    '  a = clamp(a + korn, 0.0, 1.0);',
    '  gl_FragColor = vec4(clamp(col + korn, 0.0, a), a);',
    '}'
]).join('\n');
const UNIFORMS = ['uBahn', 'uRaum', 'uMass', 'uStart', 'uStreifen', 'uZeit', 'uAmp', 'uFront', 'uTag', 'uKraft', 'uSig', 'uDick', 'uTakt',
    'uReihen', 'uN', 'uGelb', 'uRot', 'uLuecke', 'uAkzent', 'uW', 'uPuls'];

// Faden, Punkt an der Woche, Schleier, Stummel, Strahl, Kopf, Strichelung
const BILD = {
    fertig: [0.56, 0.5, 1, 0, 0, 0, 0],
    wartet: [0.86, 1, 0.35, 0, 1, 0, 0],
    alarm:  [0.86, 1, 0.35, 0, 1, 1, 0],
    ihk:    [0.72, 0, 0.2, 0, 0, 0, 0],
    azubi:  [0.5, 0, 0, 0, 0, 0, 0],
    arbeit: [0.42, 0, 0, 1, 0, 0, 0],
    fehlt:  [0, 0, 0.5, 0, 0, 0, 1],
    '':     [0, 0, 0, 0, 0, 0, 0]
};
const NICHTS = BILD[''];

const abfrage = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const ruhig = () => !!(abfrage && abfrage.matches);
const jetztMs = () => performance.now();
const klemm = (v, a, b) => Math.max(a, Math.min(b, v));

let rahmen = null, canvas = null, gl = null, U = null, zwei = false, punkte = 0, tot = false;
let masse = null, an = false, sichtbar = true, rafId = 0, letzte = 0, gemalt = 0, phase = 0.4;
let lage = { x0: 0, step: 10, y: [], hoch: 24, n: 0, abstand: 32 };
let bahnen = [], spanne = [], ist = new Float32Array(0), ziel = new Float32Array(0), bytes = new Uint8Array(0);
let maske = null, hover = [-1, -1], farben = null, farbKenn = '';
let aufSeit = 0, aufFertig = false, blendeSeit = -1e6, pulse = [], alt = true, frisch = false;
let versuche = 0;

// ── Farben ──
// Gelesen wird am Canvas, nicht an <html>: so zählt der Wert, der an dieser Stelle der Seite gilt,
// und der Browser löst var(), rgba() und color-mix() selbst auf.
function token(name, css, sonst) {
    const stil = getComputedStyle(canvas);
    if (!stil.getPropertyValue(name).trim()) return sonst;
    canvas.style.color = css;
    const roh = getComputedStyle(canvas).color || '';
    canvas.style.color = '';
    const z = (roh.match(/[\d.]+/g) || []).map(Number);
    if (z.length < 3) return sonst;
    const f = /^rgb/.test(roh) ? z.slice(0, 3).map(v => v / 255) : z.slice(0, 3);
    // --text-faint ist hell rgba(..., 0.5): ohne die Deckkraft wird die Strichelung schwarz statt grau.
    return z.length > 3 && z[3] < 1 ? mische(tagJetzt() ? [1, 1, 1] : [0, 0, 0], f, z[3]) : f;
}
const mische = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const tagJetzt = () => document.documentElement.getAttribute('data-theme') === 'light';
function farbenLesen() {
    const tag = tagJetzt();
    const akzent = token('--primary-rgb', 'rgb(var(--primary-rgb))', [0.33, 0.47, 0.66]);
    const gruen = token('--success', 'var(--success)', [0.063, 0.725, 0.506]);
    const gelb = token('--warning-rgb', 'rgb(var(--warning-rgb))', [0.953, 0.757, 0.357]);
    const faint = token('--text-faint', 'var(--text-faint)', [0.42, 0.45, 0.52]);
    const m = Math.max.apply(null, akzent) || 1;
    // Dunkel: das gedeckte Gelb #f3c15b leuchtet, das Warn-Orange #f59e0b sieht als Licht nach Baustelle aus.
    // Hell: dieselben Töne wären auf Weiß unsichtbar, dort zählt Sättigung.
    farben = tag ? {
        tag,
        fertig: mische(gruen.map(v => v * 0.86), [0.2, 0.45, 0.42], 0.18),
        gelb: mische(gelb.map(v => v * 0.86), [0.83, 0.54, 0.03], 0.6),
        ihk: [0.46, 0.49, 0.54], azubi: [0.6, 0.63, 0.68], arbeit: [0.66, 0.69, 0.74],
        rot: [0.8, 0.24, 0.2], luecke: faint, akzent
    } : {
        tag,
        fertig: mische(gruen, [0.42, 0.78, 0.68], 0.42),
        gelb: mische(gelb, [0.953, 0.757, 0.357], 0.8),
        ihk: [0.78, 0.81, 0.85], azubi: [0.44, 0.46, 0.52], arbeit: [0.4, 0.42, 0.48],
        rot: [0.941, 0.42, 0.37], luecke: faint, akzent: akzent.map(v => v / m * 0.75 + v * 0.25)
    };
    const kenn = JSON.stringify(farben), neu = kenn !== farbKenn;
    farbKenn = kenn;
    return neu;
}
function fadenFarbe(z) {
    return z === 'wartet' || z === 'alarm' ? farben.gelb : farben[z] || null;
}

// ── Ziel je Woche ──
function zielSetzen() {
    if (!farben) return;
    const n = lage.n;
    bahnen.forEach((bahn, b) => {
        for (let i = 0; i < n; i++) {
            const o = (b * n + i) * WERTE, z = bahn[i], w = BILD[z] || NICHTS, f = fadenFarbe(z);
            let k = 1;
            if (maske) k = maske[b] && maske[b][i] ? 1.22 : 0.34;
            const dran = b === hover[0] && i === hover[1];
            // Der zurückgenommene Rest darf unter dem Zeiger wieder ganz da sein
            if (dran) k = Math.max(k, 1) * 1.25;
            if (f) { ziel[o] = f[0]; ziel[o + 1] = f[1]; ziel[o + 2] = f[2]; }
            ziel[o + 3] = Math.min(1, w[0] * k / 2);
            ziel[o + 4] = Math.min(1, w[4] * (k > 1 ? 1 : k));
            ziel[o + 5] = w[5] * (maske && k < 1 ? 0.5 : 1);
            ziel[o + 6] = Math.min(1, w[6] * (maske && k < 1 ? 0.6 : 1));
            ziel[o + 7] = dran && z ? 1 : 0;
            ziel[o + 8] = w[1];
            ziel[o + 9] = w[2];
            ziel[o + 10] = w[3];
        }
    });
    alt = true;
}

// Gleiten zum Ziel, liefert true, solange sich noch etwas bewegt.
// 🔴 Die Fadenfarbe wird nicht überblendet: die Mitte zwischen Gelb und Grün/Blau ist ein krankes Grau.
// Der Faden geht kurz herunter, wechselt im Dunkeln die Farbe und kommt wieder hoch.
function schritt(dt, sofort) {
    if (!alt) return false;
    const k = 1 - Math.exp(-dt * 10), runter = 1 - Math.exp(-dt * 26);
    let offen = false;
    for (let o = 0; o < ist.length; o += WERTE) {
        const fremd = Math.abs(ist[o] - ziel[o]) + Math.abs(ist[o + 1] - ziel[o + 1]) + Math.abs(ist[o + 2] - ziel[o + 2]) > 0.02;
        const warten = fremd && !sofort && ist[o + 3] > 0.12;
        if (fremd && !warten) { ist[o] = ziel[o]; ist[o + 1] = ziel[o + 1]; ist[o + 2] = ziel[o + 2]; }
        if (warten) { ist[o + 3] += (0.08 - ist[o + 3]) * runter; offen = true; }
        for (let j = warten ? 4 : 3; j < 11; j++) {
            const weg = ziel[o + j] - ist[o + j];
            if (sofort || Math.abs(weg) < 0.004) ist[o + j] = ziel[o + j];
            else { ist[o + j] += weg * k; offen = true; }
        }
    }
    hofRechnen();
    if (!offen) alt = false;
    return offen;
}

// Der Hof um die Strahlen reicht bei schmalen Spalten über mehrere Wochen, der Shader liest aber nur
// zwei. Deshalb hier vorgerechnet: Summe der Strahlen im Umkreis von rund 30 px.
function hofRechnen() {
    const n = lage.n, weite = 13 / lage.step, r = Math.ceil(weite * 2.4);
    for (let b = 0; b < bahnen.length; b++) for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) {
            const h = ist[(b * n + k) * WERTE + 4];
            if (h) s += h * Math.exp(-(k - i) * (k - i) / (2 * weite * weite));
        }
        ist[(b * n + i) * WERTE + 11] = Math.min(1, s * 0.6);
    }
}

// ── WebGL ──
// failIfMajorPerformanceCaveat: ohne Grafikkarte (Firmen-PC per Remotedesktop, VM) rechnet die CPU den Shader,
// gemessen 20 ms je Bild bei 15 Bahnen. Dort ist das stehende 2D-Bild die bessere Fassung.
function glOeffnen(c) {
    let g = null;
    try { g = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }); } catch (e) { g = null; }
    if (!g || g.isContextLost()) return null;
    const sh = (typ, src) => {
        const s = g.createShader(typ);
        g.shaderSource(s, src); g.compileShader(s);
        if (g.getShaderParameter(s, g.COMPILE_STATUS)) return s;
        if (!g.isContextLost()) console.warn('AusbilderLicht:', g.getShaderInfoLog(s));
        return null;
    };
    const v = sh(g.VERTEX_SHADER, VERT), f = sh(g.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return null;
    const pr = g.createProgram();
    g.attachShader(pr, v); g.attachShader(pr, f); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) {
        if (!g.isContextLost()) console.warn('AusbilderLicht:', g.getProgramInfoLog(pr));
        return null;
    }
    g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    const netz = new Float32Array((SPALTEN + 1) * 4);
    for (let i = 0; i <= SPALTEN; i++) netz.set([i / SPALTEN, 0, i / SPALTEN, 1], i * 4);
    g.bufferData(g.ARRAY_BUFFER, netz, g.STATIC_DRAW);
    const ort = g.getAttribLocation(pr, 'aPos');
    g.enableVertexAttribArray(ort);
    g.vertexAttribPointer(ort, 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]
        .forEach(([p, w]) => g.texParameteri(g.TEXTURE_2D, p, w));
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.enable(g.BLEND);
    g.clearColor(0, 0, 0, 0);
    const u = {};
    UNIFORMS.forEach(n => { u[n] = g.getUniformLocation(pr, n); });
    return { gl: g, U: u, punkte: netz.length / 2 };
}

// Texel 0: Fadenfarbe + Stärke. Texel 1: Strahl, Kopf, Strichelung, Hover. Texel 2: Punkt, Schleier, Stummel, Hof.
function hochladen() {
    const n = lage.n, B = bahnen.length;
    for (let b = 0; b < B; b++) for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) {
        bytes[((b * 3 + r) * n + i) * 4 + j] = klemm(Math.round(ist[(b * n + i) * WERTE + r * 4 + j] * 255), 0, 255);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, B * 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
}

// Startpunkt in der Farbe der ersten Woche, bei einer fehlenden in der Farbe der Strichelung
function startFarbe(b, i) {
    const o = (b * lage.n + i) * WERTE;
    if (ist[o + 6] > ist[o + 3] * 2) return [farben.luecke, ist[o + 6]];
    return [[ist[o], ist[o + 1], ist[o + 2]], Math.min(1, ist[o + 3] * 1.7)];
}
function pulseVon(b, jetzt) {
    return pulse.filter(p => p.b === b).slice(-PULSE_JE_BAHN).map(p => {
        const k = klemm((jetzt - p.seit) / PULS_MS, 0, 1), s = spanne[b];
        const x = lage.x0 + (p.w + 0.5) * lage.step, weit = Math.max(x - s.von, s.bis - x, 60) + 40;
        return { x, weg: weit * (1 - Math.pow(1 - k, 1.2)), kraft: Math.pow(1 - k, 0.7) * Math.min(1, k * 9), blitz: Math.pow(1 - k, 3) * Math.min(1, k * 14) };
    });
}
// Kernbreite: bei wenigen Wochen (großer step) dürfen die Strahlen keine Balken werden
const sigma = () => klemm(lage.step * 0.2, 1.5, 3.2);
const dicke = () => klemm(lage.abstand * 0.036, 0.9, 1.25);
const ausschlag = () => klemm(lage.abstand * 0.085, 1.2, 3.4);

function malenGl(jetzt, front, kraft) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!bahnen.length || !lage.n) return;
    hochladen();
    const { w, h } = masse, L = lage;
    // Dunkel addiert sich Licht (Strahl hinter dem Faden darüber), auf Hell muss es decken.
    gl.blendFunc(gl.ONE, farben.tag ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    gl.uniform1i(U.uW, 0);
    gl.uniform1f(U.uN, L.n);
    gl.uniform1f(U.uReihen, bahnen.length * 3);
    gl.uniform4f(U.uMass, L.abstand, L.hoch, w, h);
    gl.uniform1f(U.uZeit, phase);
    gl.uniform1f(U.uAmp, ausschlag());
    gl.uniform1f(U.uSig, sigma());
    gl.uniform1f(U.uDick, dicke());
    gl.uniform1f(U.uTakt, takt());
    gl.uniform1f(U.uFront, front);
    gl.uniform1f(U.uKraft, kraft);
    gl.uniform1f(U.uTag, farben.tag ? 1 : 0);
    gl.uniform3fv(U.uGelb, farben.gelb);
    gl.uniform3fv(U.uRot, farben.rot);
    gl.uniform3fv(U.uLuecke, farben.luecke);
    gl.uniform3fv(U.uAkzent, farben.akzent);
    bahnen.forEach((_, b) => {
        const s = spanne[b];
        if (!s) return;
        let strahl = false;
        for (let i = 0; i < L.n && !strahl; i++) strahl = ist[(b * L.n + i) * WERTE + 4] > 0.004;
        const [f, k] = startFarbe(b, s.erst), P = pulseVon(b, jetzt), p = new Float32Array(PULSE_JE_BAHN * 4);
        P.forEach((q, i) => p.set([q.x, q.weg, q.kraft, q.blitz], i * 4));
        gl.uniform4f(U.uBahn, L.y[b], b, s.erst, s.letzt);
        gl.uniform4f(U.uRaum, L.x0, L.step, s.von, s.bis);
        gl.uniform4f(U.uStart, f[0], f[1], f[2], k);
        gl.uniform4f(U.uStreifen, (strahl ? Math.max(L.hoch, L.abstand * 0.7) : L.abstand * 0.7) + 8, 22, Math.max(0, s.von - 28), Math.min(w, s.bis + 42));
        gl.uniform4fv(U.uPuls, p);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, punkte);
    });
}
const takt = () => lage.step / Math.max(1, Math.round(lage.step / 6));

// ── 2D-Rückfall: dieselben Zustände, ruhig stehend ──
const rgba = (f, a) => `rgba(${f.map(v => Math.round(v * 255)).join(',')},${klemm(a, 0, 1).toFixed(3)})`;
let strahlBild = null, strahlKenn = '';
function strahlHolen() {
    const kenn = farben.gelb.join() + farben.tag;
    if (strahlBild && strahlKenn === kenn) return strahlBild;
    const c = document.createElement('canvas');
    c.width = 48; c.height = 96;
    const x = c.getContext('2d'), d = x.createImageData(48, 96);
    for (let j = 0; j < 96; j++) for (let i = 0; i < 48; i++) {
        const q = (95 - j) / 95 * 1.12, z = (i - 23.5) / 8 / (1 + 0.5 * q), o = (j * 48 + i) * 4;
        const a = Math.exp(-z * z / 2) * Math.exp(-q * 1.7) * klemm((1.12 - q) / 0.5, 0, 1);
        farben.gelb.forEach((v, k) => { d.data[o + k] = v * 255; });
        d.data[o + 3] = a * 255;
    }
    x.putImageData(d, 0, 0);
    strahlBild = c; strahlKenn = kenn;
    return c;
}
function malen2d(jetzt, front, kraft) {
    const c = canvas.getContext('2d');
    if (!c) return;
    const { w, h } = masse, L = lage, px = canvas.width / w, sig = sigma(), amp = ausschlag();
    c.setTransform(px, 0, 0, px, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, w, h);
    if (!bahnen.length || !L.n) return;
    c.lineCap = 'butt';
    bahnen.forEach((_, b) => {
        const s = spanne[b];
        if (!s) return;
        const wert = (i, j) => ist[(b * L.n + i) * WERTE + j];
        const yBei = x => L.y[b] + amp * (0.62 * Math.sin(x * 0.0061 + phase * 2 + b * 0.8) + 0.38 * Math.sin(x * 0.0157 - phase * 1.5 + b * 1.9));
        const weg = (von, bis) => { c.beginPath(); for (let x = von; ; x = Math.min(bis, x + 6)) { c.lineTo(x, yBei(x)); if (x >= bis) break; } };
        const ende = s.bis + 24, breite = ende - s.von, weich = Math.min(0.4 * L.step, 6);
        const verlauf = (mal, weiss) => {
            const g = c.createLinearGradient(s.von, 0, ende, 0);
            for (let i = s.erst; i <= s.letzt; i++) {
                const f = mische([wert(i, 0), wert(i, 1), wert(i, 2)], [1, 1, 1], farben.tag ? 0 : weiss), a = wert(i, 3) * 2 * mal;
                const li = L.x0 + i * L.step - s.von, rand = wert(i, 10) > 0.5 ? L.step * 0.25 : weich;
                if (wert(i, 10) > 0.5) { g.addColorStop(klemm(li / breite, 0, 1), rgba(f, 0)); }
                g.addColorStop(klemm((li + rand) / breite, 0, 1), rgba(f, a));
                g.addColorStop(klemm((li + L.step - rand) / breite, 0, 1), rgba(f, a));
                if (wert(i, 10) > 0.5) { g.addColorStop(klemm((li + L.step) / breite, 0, 1), rgba(f, 0)); }
                if (i === s.letzt) g.addColorStop(1, rgba(f, 0));
            }
            return g;
        };
        [[9, 0.09, 0], [4, 0.2, 0], [1.6, 1.15, 0.25]].forEach(([dick, mal, weiss]) => {
            c.lineWidth = dick; c.strokeStyle = verlauf(mal, weiss);
            weg(s.von, ende); c.stroke();
        });
        const [sf, sk] = startFarbe(b, s.erst);
        c.fillStyle = rgba(sf, sk);
        c.beginPath(); c.arc(s.von + 1.5, yBei(s.von + 1.5), 1.8, 0, 7); c.fill();
        for (let i = s.erst; i <= s.letzt; i++) {
            const x = L.x0 + (i + 0.5) * L.step, y = yBei(x), r = wert(i, 4), hv = wert(i, 7);
            if (wert(i, 6) > 0.02) {
                const t = takt(), li = L.x0 + i * L.step;
                c.lineWidth = 1.3; c.strokeStyle = rgba(farben.luecke, wert(i, 6));
                for (let q = li; q < li + L.step - 0.5; q += t) { weg(q + t * 0.23, q + t * 0.77); c.stroke(); }
            }
            if (r > 0.01) {
                const bw = sig * 6, bh = L.hoch * 1.12;
                c.globalAlpha = r;
                c.drawImage(strahlHolen(), x - bw / 2, y - bh, bw, bh);
                c.globalAlpha = r * 0.25;
                c.drawImage(strahlHolen(), x - bw * 1.4, y - bh * 0.9, bw * 2.8, bh * 0.9);
                c.globalAlpha = 1;
            }
            if (wert(i, 5) > 0.01) {
                c.fillStyle = rgba(farben.rot, wert(i, 5));
                c.beginPath(); c.arc(x, y - L.hoch * 0.78, 2.4, 0, 7); c.fill();
            }
            if (hv > 0.01) fleck(c, x, y, 11, farben.tag ? [0.3, 0.35, 0.45] : [0.85, 0.9, 1], hv * 0.35);
        }
        pulseVon(b, jetzt).forEach(p => [p.x - p.weg, p.x + p.weg].forEach(x => {
            if (x > s.von && x < s.bis) fleck(c, x, yBei(x), 20, farben.tag ? farben.fertig : mische(farben.fertig, [1, 1, 1], 0.4), p.kraft * 0.8);
        }));
    });
    // Seitlich auslaufen und Einblenden: als Maske über alles
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 0, w, 0), f = klemm(front / w, 0, 1);
    const deckung = x => kraft * klemm(x / 14, 0, 1) * klemm((w - x) / 16, 0, 1) * klemm((front - x) / 150, 0, 1);
    [0, 14 / w, klemm(f - 150 / w, 0, 1), f, 1 - 16 / w, 1].sort((a, b) => a - b).forEach(q => g.addColorStop(q, rgba([0, 0, 0], deckung(q * w))));
    c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function fleck(c, x, y, r, f, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(f, a)); g.addColorStop(0.4, rgba(f, a * 0.4)); g.addColorStop(1, rgba(f, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// ── Ein Bild ──
function darf() { return an && !!canvas && !document.hidden; }
function malen(jetzt) {
    if (!masse || !farben || !(gl || zwei)) return;
    frisch = false;
    const steht = ruhig();
    const auf = steht || aufFertig ? 1 : klemm((jetzt - aufSeit) / AUF_MS, 0, 1);
    if (auf >= 1 && bahnen.length) aufFertig = true;
    const front = auf >= 1 ? masse.w * 3 + 600 : (masse.w + 170) * (1 - Math.pow(1 - auf, 1.6));
    const kraft = steht ? 1 : klemm((jetzt - blendeSeit) / 280, 0.25, 1);
    pulse = pulse.filter(p => jetzt - p.seit < PULS_MS);
    if (gl) malenGl(jetzt, front, kraft); else malen2d(jetzt, front, kraft);
    gemalt = jetzt;
}
// Außer der Reihe, im selben Zug wie die Änderung: ein umgehängtes oder neu bemessenes Canvas ist bis zum
// nächsten Bild leer, das wäre ein sichtbares Blinken.
function sofort() {
    if (!darf()) return;
    if (ruhig()) schritt(0, true);
    malen(jetztMs());
}

function schleife(jetzt) {
    rafId = 0;
    if (!darf() || !sichtbar || ruhig()) return;
    rafId = requestAnimationFrame(schleife);
    const da = bahnen.length > 0, bewegt = alt || pulse.length > 0 || (da && !aufFertig) || jetzt - blendeSeit < 300;
    if ((zwei || !da) && !bewegt) { letzte = jetzt; return; }
    // 31 statt 33: bei 60 Hz fällt das zweite Bild sonst durch Zittern der Zeitmarke öfter aus (gemalt wird alle 33,3 ms)
    if (jetzt - gemalt < (bewegt ? 12 : 31)) return;
    const dt = klemm((jetzt - letzte) / 1000, 0, 0.05);
    letzte = jetzt;
    phase += dt * 0.1;
    schritt(dt, false);
    malen(jetzt);
}
function weiter() {
    if (!an || !canvas) return;
    if (ruhig()) { halt(); sofort(); return; }
    if (rafId || !darf() || !sichtbar) return;
    letzte = jetztMs();
    // Erst ab dem Moment aufgehen, in dem man es auch sieht
    if (!aufFertig) aufSeit = letzte;
    rafId = requestAnimationFrame(schleife);
}
function halt() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
}

// ── Canvas ──
function canvasMachen() {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.className = 'ab-licht';
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;transition:none;';
    c.addEventListener('webglcontextlost', (e) => {
        if (c !== canvas) return;
        e.preventDefault();
        halt(); gl = null; U = null;
        // Kommt der Kontext nicht wieder, stünde die Bühne leer: dann das ruhige 2D-Bild.
        setTimeout(() => { if (c === canvas && !gl) { zu2d(); weiter(); } }, 1500);
    });
    // Android nimmt der Seite den Kontext beim App-Wechsel kurz weg (siehe ais-licht.js)
    c.addEventListener('webglcontextrestored', () => {
        if (c !== canvas) return;
        const g = glOeffnen(c);
        if (g) { gl = g.gl; U = g.U; punkte = g.punkte; } else zu2d();
        sofort(); weiter();
    });
    return c;
}
let blick = null, groesser = null;
function einsetzen(c) {
    if (canvas) { if (blick) blick.unobserve(canvas); if (groesser) groesser.unobserve(canvas); }
    if (canvas && canvas.parentNode) canvas.replaceWith(c); else if (rahmen) rahmen.prepend(c);
    canvas = c;
    if (blick) blick.observe(c);
    if (groesser) groesser.observe(c);
}
function zu2d() {
    const c = canvasMachen();
    let k = null;
    try { k = c.getContext('2d'); } catch (e) { k = null; }
    gl = null; U = null;
    if (!k) { tot = true; halt(); return; }
    einsetzen(c);
    zwei = true;
    groesse();
    // Der Kontext kann beim ersten Zugriff kurz fehlen (Android: GPU-Prozess startet gerade neu, gemessen
    // 25.12.2026 im Prüfungs-Check). Ein 2D-Canvas gibt nie WebGL her, deshalb mit einem frischen probieren.
    if (versuche < 3) setTimeout(() => {
        if (!zwei) return;
        const p = canvasMachen(), g = glOeffnen(p);
        if (!g) return;
        einsetzen(p);
        gl = g.gl; U = g.U; punkte = g.punkte; zwei = false;
        groesse(); sofort(); weiter();
    }, 900 * ++versuche);
}
function groesse() {
    if (!canvas) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    masse = { w, h };
    // Gedeckelt bei 1,5 Mio. Bildpunkten wie im Vorbild: 4K-Schirme rechneten sonst ein Vielfaches.
    const f = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.5e6 / (w * h)));
    const cw = Math.round(w * f), ch = Math.round(h * f);
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
}
function einrichten() {
    if (typeof IntersectionObserver === 'function') blick = new IntersectionObserver((l) => {
        sichtbar = l[l.length - 1].isIntersecting;
        if (sichtbar) weiter(); else halt();
    });
    if (typeof ResizeObserver === 'function') groesser = new ResizeObserver(() => { groesse(); sofort(); });
    const c = canvasMachen(), g = glOeffnen(c);
    if (g) { einsetzen(c); gl = g.gl; U = g.U; punkte = g.punkte; } else zu2d();
    if (tot) return;
    farbenLesen();
    new MutationObserver(() => {
        if (!farbenLesen()) return;
        // Beim Wechsel hell/dunkel sofort umfärben, nicht durch das Dunkel gleiten wie bei einem Zustandswechsel
        zielSetzen();
        for (let o = 0; o < ist.length; o++) if (o % WERTE < 3) ist[o] = ziel[o];
        sofort();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] });
    document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else weiter(); });
    if (abfrage && abfrage.addEventListener) abfrage.addEventListener('change', weiter);
}

// ── Von außen ──
function bauen(el) {
    if (!el || tot) return;
    rahmen = el;
    if (!canvas) einrichten();
    if (tot || !canvas) return;
    if (el.firstChild !== canvas) el.prepend(canvas);
    groesse();
    frisch = true;
    // Meist folgt setzen() im selben Zug und malt. Sonst hier, noch vor dem nächsten Bild des Browsers.
    Promise.resolve().then(() => { if (frisch) sofort(); });
    weiter();
}
function setzen(neu) {
    if (!neu) return;
    const liste = Array.isArray(neu.bahnen) ? neu.bahnen : [], n = liste.length ? liste[0].length : 0;
    const y = neu.y || [], gleich = n === lage.n && liste.length === bahnen.length;
    const vorherLeer = !bahnen.length || !lage.n;
    bahnen = n ? liste.map(b => b.slice()) : [];
    let abstand = 36;
    for (let b = 1; b < bahnen.length; b++) abstand = b === 1 ? Math.abs(y[1] - y[0]) : Math.min(abstand, Math.abs(y[b] - y[b - 1]));
    lage = { x0: +neu.x0 || 0, step: Math.max(1, +neu.step || 1), y: y.slice(), hoch: Math.max(6, +neu.hoch || 24), n, abstand: abstand || 36 };
    spanne = bahnen.map(b => {
        const erst = b.findIndex(z => z);
        if (erst < 0) return null;
        let letzt = b.length - 1;
        while (!b[letzt]) letzt--;
        return { erst, letzt, von: lage.x0 + erst * lage.step, bis: lage.x0 + (letzt + 1) * lage.step };
    });
    if (tot || !canvas) return;
    if (!gleich) {
        ist = new Float32Array(bahnen.length * n * WERTE);
        ziel = new Float32Array(ist.length);
        bytes = new Uint8Array(ist.length);
        pulse = [];
        hover = [-1, -1];
        // Das Aufgehen von links gibt es genau einmal, mit den ersten echten Daten. Danach nur ein kurzes Aufblenden.
        if (!aufFertig && vorherLeer) aufSeit = jetztMs(); else blendeSeit = jetztMs();
    }
    groesse();
    zielSetzen();
    if (!gleich) schritt(0, true);
    else if (alt) hofRechnen();
    sofort();
}
function betonen(m) { maske = m || null; if (tot || !canvas) return; zielSetzen(); if (ruhig()) sofort(); }
function zeigen(b, w) {
    if (b === hover[0] && w === hover[1]) return;
    hover = [b, w];
    if (tot || !canvas) return;
    zielSetzen();
    if (ruhig()) sofort();
}
function puls(b, w) {
    if (tot || !canvas || ruhig() || !spanne[b] || !(w >= 0 && w < lage.n)) return;
    pulse.push({ b, w, seit: jetztMs() });
}
function start() { an = true; if (!aufFertig) aufSeit = jetztMs(); sofort(); weiter(); }
function stopp() { an = false; halt(); }

return { bauen, setzen, betonen, zeigen, puls, start, stopp, laeuft: () => rafId !== 0 };
})();
