// ═══ BERICHTSHEFT: ALLE WOCHEN AM PC, DAS AUFGESCHLAGENE HEFT ═══
//
// Der Nutzer, 27.12.2026: „alle wochen bitte auch am pc neu". Statt der 3D-Trommel liegt hier das
// Heft offen: links die aeltere, rechts die neuere Woche, dazwischen blaettern echte Seiten um.
// Rahmen, Schnitt, Wochentext und Tasten kommen aus bh-wochenbuch.js (`kern`), hier steht nur das Heft.
//
// Ein Blatt k traegt vorn die rechte Seite von Aufschlag k und hinten die linke von Aufschlag k+1.
// Seine Lage ist p: 0 = liegt rechts, 1 = liegt links. In `luft` sind alle Blaetter, die gerade nicht
// liegen, nach k sortiert. Darunter: links die Vorderseite des ersten, rechts die Rueckseite des letzten.
//
// 🔴 Das Papier biegt sich, weil jedes fliegende Blatt aus STREIFEN schmalen Stuecken besteht, die je
// Bild nur transform und opacity bekommen. Liegende Seiten haben keinen transform: Text bleibt scharf,
// und beim Landen wird ohne Sprung getauscht (gleiches Markup, gleiche Pixel).

window.BHDoppelseite = function (kern) {
'use strict';

const STREIFEN = 8;             // Seitenbreite ist ein Vielfaches davon, sonst Naehte
const HOECHSTENS = 6;           // Blaetter gleichzeitig in der Luft
const FEDER = 62, DAEMPF = 2 * Math.sqrt(62);   // ohne Ueberschwingen: Papier prallt nicht vom Tisch ab
const SCHRITT = 1 / 120;
const VERSATZ = 58;             // ms zwischen zwei Blaettern, wenn mehrere auf einmal losfliegen
const RANDZONE = 60;            // px am Aussenrand: hier hebt sich das Blatt, ein Klick blaettert
const LUPF = 0.055;

let folge = [];                 // Seiten des Hefts: { art: 'innen' | 'deck' | 'woche', i }
let davor = 1;                  // Seiten vor der ersten Woche
let ruhe = 0, ziel = 0;         // Aufschlag, der liegt / der liegen soll
let luft = [];
let B = 0, H = 0;               // eine Seite in px
let heft = null, seite = {}, schatten = {}, fluege = null, mass = null;
let vorlagen = new Map(), enge = new Map();
let rafId = 0, zuletzt = 0, rest = 0, zug = null, lupfen = 0, fluechtig = false;
let radSumme = 0, radUhr = 0, rollUhr = 0;

const { klemm, ruhig } = kern;
const letzter = () => folge.length / 2 - 1;
const aufschlagVon = (i) => Math.floor((i + davor) / 2);
const wochenAuf = (s) => [folge[2 * s], folge[2 * s + 1]].filter(f => f && f.art === 'woche').map(f => f.i);

// ── Geruest ──
function bauen(tisch) {
    heft = document.createElement('div');
    heft.className = 'wd-heft';
    heft.id = 'wdHeft';
    heft.tabIndex = -1;
    heft.innerHTML = '<i class="wd-deckel" aria-hidden="true"></i><i class="wd-stapel wb-papier is-links" aria-hidden="true"></i><i class="wd-stapel wb-papier is-rechts" aria-hidden="true"></i>' +
        '<div class="wd-seite is-links"></div><div class="wd-seite is-rechts"></div>' +
        '<i class="wd-schatten is-links" aria-hidden="true"></i><i class="wd-schatten is-rechts" aria-hidden="true"></i>' +
        '<div class="wd-fluege" aria-hidden="true" inert></div><div class="wd-seite wd-mass" aria-hidden="true" inert></div>';
    tisch.appendChild(heft);
    const h = (s) => heft.querySelector(s);
    seite = { links: h('.wd-seite.is-links'), rechts: h('.wd-seite.is-rechts') };
    schatten = { links: h('.wd-schatten.is-links'), rechts: h('.wd-schatten.is-rechts') };
    fluege = h('.wd-fluege');
    mass = h('.wd-mass');
    heft.addEventListener('pointerdown', greifen);
    heft.addEventListener('pointermove', bewegen);
    heft.addEventListener('pointerup', loslassen);
    heft.addEventListener('pointercancel', loslassen);
    heft.addEventListener('pointerleave', () => { if (!zug) lupfe(0); });
}

function groesse() {
    const t = heft.parentNode, w = t.clientWidth, h = t.clientHeight;
    if (!w || !h) return false;
    const hoch = Math.min(h - 34, 920);
    // Hochkant wie ein Heft. In flachen Fenstern breiter, sonst passten nur ein paar Woerter in die Zeile
    const breit = Math.min(664, (w - 208) / 2, Math.max(0.74 * hoch, Math.min(hoch, 472)));
    const nB = Math.max(STREIFEN * 30, Math.floor(breit / STREIFEN) * STREIFEN), nH = Math.floor(hoch);
    if (nB === B && nH === H) return false;
    B = nB; H = nH;
    heft.style.setProperty('--wd-b', B + 'px');
    heft.style.setProperty('--wd-h', H + 'px');
    heft.parentNode.style.setProperty('--wd-aussen', B + 'px');
    heft.classList.toggle('is-flach', H < 600);
    return true;
}

// ── Was auf einer Seite steht ──
// voll = der ganze Wochentext. Sonst nur Kopf und erste Zeile, fuer Blaetter, die vorbeifliegen
function inhalt(k, voll) {
    const f = folge[k], links = k % 2 === 0;
    const huelle = (klasse, html, fuss) => `<div class="wd-text ${links ? 'is-links' : 'is-rechts'} ${klasse}"><div class="wd-rolle"><div class="wd-lauf">${html}</div></div>${fuss || ''}</div>`;
    if (!f || f.art === 'innen') return huelle('is-innen', '');
    if (f.art === 'deck') return huelle('wb-papier is-deck', kern.deckHtml());
    const s = kern.seiten()[f.i];
    const fuss = `<footer class="wd-fuss">${s.r ? `<button type="button" class="wd-auf" data-wb="auf" data-i="${f.i}">${escapeHtml(L('Öffnen', 'Open'))}</button>` : ''}<span>${f.i + 1}</span></footer>`;
    return huelle('wb-papier', voll ? kern.blattHtml(s, f.i) : kern.kurzHtml(s), fuss);
}
function vorlage(k, voll) {
    const name = k + (voll ? 'v' : 'k');
    let el = vorlagen.get(name);
    if (!el) {
        const t = document.createElement('template');
        t.innerHTML = inhalt(k, voll);
        el = t.content.firstElementChild;
        if (voll) el.classList.add(...passt(k, el));
        vorlagen.set(name, el);
    }
    return el;
}
// Auf grossen Seiten steht der Text groesser, sonst bliebe die untere Haelfte leer. Lange Wochen
// bekommen engere Zeilen, gerollt wird nur, wenn auch das nicht reicht
function passt(k, el) {
    if (enge.has(k)) return enge.get(k);
    let klassen = [];
    const probe = el.cloneNode(true), grund = probe.className;
    mass.replaceChildren(probe);
    const rolle = probe.querySelector('.wd-rolle');
    for (const stufe of [...(H >= 780 && B >= 560 ? [['is-gross']] : []), [], ['is-eng'], ['is-eng', 'is-enger']]) {
        probe.className = grund;
        probe.classList.add(...stufe);
        klassen = stufe;
        if (rolle.scrollHeight <= rolle.clientHeight + 1) break;
    }
    if (rolle.scrollHeight > rolle.clientHeight + 1) klassen = [...klassen, 'rollt'];
    mass.textContent = '';
    enge.set(k, klassen);
    return klassen;
}
function lege(wo, k, voll) {
    const el = seite[wo];
    if (el._k === k && (el._voll || !voll)) return;
    el._k = k;
    el._voll = voll;
    const fokus = el.contains(document.activeElement);
    el.replaceChildren(vorlage(k, voll).cloneNode(true));
    if (fokus) heft.focus({ preventScroll: true });
}

// ── Ein Blatt in der Luft ──
function blattBauen(k, p, voll) {
    const el = document.createElement('div'), w = B / STREIFEN, teile = [];
    el.className = 'wd-blatt';
    // Ist die Seite gerade gerollt, muss das abhebende Blatt dieselbe Stelle zeigen
    const gerollt = (nr) => { const s = Object.values(seite).find(x => x._k === nr); return s && s.querySelector('.wd-rolle') ? s.querySelector('.wd-rolle').scrollTop : 0; };
    const vorn = vorlage(2 * k + 1, voll || seite.rechts._k === 2 * k + 1 && seite.rechts._voll), hinten = vorlage(2 * k + 2, voll || seite.links._k === 2 * k + 2 && seite.links._voll);
    const vornRoll = gerollt(2 * k + 1), hintenRoll = gerollt(2 * k + 2);
    for (let j = 0; j < STREIFEN; j++) {
        const st = document.createElement('div'), mehr = j < STREIFEN - 1 ? 1 : 0;
        st.className = 'wd-streif';
        const flaeche = (art, muster, x, roll) => {
            const f = document.createElement('div'), bild = muster.cloneNode(true), innen = document.createElement('i'), aussen = document.createElement('i');
            f.className = 'wd-face ' + art;
            f.style.width = w + mehr + 'px';
            bild.style.left = -x + 'px';
            if (roll) bild.querySelector('.wd-lauf').style.transform = `translateY(${-roll}px)`;
            innen.className = 'wd-licht';
            aussen.className = 'wd-licht is-aussen';
            f.append(bild, innen, aussen);
            st.appendChild(f);
            return { f, innen, aussen };
        };
        teile.push({ st, v: flaeche('is-vorn', vorn, j * w, vornRoll), r: flaeche('is-hinten', hinten, B - (j + 1) * w - mehr, hintenRoll), alt: {} });
        el.appendChild(st);
    }
    fluege.appendChild(el);
    return { k, p, z: p, v: 0, b: 0, ab: 0, hand: false, el, teile };
}
function stelle(l, nr) {
    const w = B / STREIFEN, p = klemm(l.p, 0, 1), bogen = l.b * 4 * p * (1 - p);
    // Gestapelt: rechts liegt das kleinere k oben, links das groessere
    let x = 0, z = 0.6 + (luft.length - 1 - nr) * 0.6 * (1 - p) + nr * 0.6 * p;
    const winkel = (u) => klemm(p + bogen * (u / STREIFEN - 0.5) * 2, 0, 1) * Math.PI;
    for (let j = 0; j < STREIFEN; j++) {
        const t = l.teile[j], w0 = winkel(j + 0.5);
        const tr = `translate3d(${x.toFixed(2)}px,0,${z.toFixed(2)}px) rotateY(${(-w0 * 180 / Math.PI).toFixed(2)}deg)`;
        if (t.alt.tr !== tr) t.st.style.transform = t.alt.tr = tr;
        const hinten = w0 > Math.PI / 2;
        if (t.alt.h !== hinten) { t.alt.h = hinten; t.v.f.style.visibility = hinten ? 'hidden' : ''; t.r.f.style.visibility = hinten ? '' : 'hidden'; }
        // Licht kommt von links oben: die Rueckseite faengt es, die Vorderseite dreht sich weg
        // Je Streifen zwei Verlaeufe, innen und aussen: so geht das Licht ohne Stufe in den naechsten ueber
        const wer = hinten ? t.r : t.v, kraft = hinten ? 0.2 : 0.34, i = (Math.sin(winkel(j)) * kraft).toFixed(3), a = (Math.sin(winkel(j + 1)) * kraft).toFixed(3);
        if (wer.i !== i) wer.innen.style.opacity = wer.i = i;
        if (wer.a !== a) wer.aussen.style.opacity = wer.a = a;
        x += Math.cos(w0) * w;
        z += Math.sin(w0) * w;
    }
}
function stelleAlle() {
    let l = 0, r = 0;
    luft.forEach((b, nr) => {
        stelle(b, nr);
        const s = Math.sin(klemm(b.p, 0, 1) * Math.PI);
        r = Math.max(r, s * (1 - b.p));
        l = Math.max(l, s * b.p);
    });
    for (const [wo, wert] of [['links', l], ['rechts', r]]) { const o = wert.toFixed(3); if (schatten[wo]._o !== o) schatten[wo].style.opacity = schatten[wo]._o = o; }
    kern.malen(mitte());
}
// Wo das Heft gerade offen ist, in Wochen und gebrochen, solange Blaetter fliegen
function mitte() {
    let s = luft.length ? luft[0].k : ruhe;
    luft.forEach((b, nr) => { s += klemm(b.p, 0, 1) * ((luft[nr + 1] ? luft[nr + 1].k : b.k + 1) - b.k); });
    return 2 * s + 0.5 - davor;
}

// ── Blaettern ──
function unterlage(voll) {
    lege('links', 2 * (luft.length ? luft[0].k : ruhe), voll);
    lege('rechts', luft.length ? 2 * luft[luft.length - 1].k + 3 : 2 * ruhe + 1, voll);
}
function weg(l) { l.el.remove(); luft.splice(luft.indexOf(l), 1); }
function auswahl(alle, platz) {
    if (alle.length <= platz) return alle;
    if (platz < 2) return [alle[alle.length - 1]];
    return [...new Set(Array.from({ length: platz }, (_, i) => alle[Math.round(i * (alle.length - 1) / (platz - 1))]))];
}
// Zum Aufschlag t. Weite Wege fliegen als Schwarm von hoechstens HOECHSTENS Blaettern
function zu(t) {
    t = klemm(t, 0, letzter());
    if (t === ziel && !lupfen) return;
    const vor = t > ziel;
    ziel = t;
    lupfen = 0;
    if (ruhig()) { sofort(t); melden(); return; }
    luft.forEach(l => { if (!l.hand) l.z = l.k < t ? 1 : 0; });
    const a = luft.length ? luft[0].k : ruhe, b = luft.length ? luft[luft.length - 1].k + 1 : ruhe, alle = [];
    if (t > b) for (let k = b; k < t; k++) alle.push(k);
    if (t < a) for (let k = a - 1; k >= t; k--) alle.push(k);
    const allein = alle.length === 1 && !fluechtig;
    // Beim schnellen Durchfahren landen die vordersten sofort, sonst stauen sie sich
    while (alle.length && luft.length > HOECHSTENS - 2) weg(vor ? luft[0] : luft[luft.length - 1]);
    const jetzt = performance.now(), neu = auswahl(alle, Math.max(1, HOECHSTENS - luft.length));
    neu.forEach((k, n) => {
        const l = blattBauen(k, vor ? 0 : 1, allein || (n === neu.length - 1 && !fluechtig));
        l.z = vor ? 1 : 0;
        l.ab = jetzt + n * VERSATZ;
        luft.push(l);
    });
    luft.sort((x, y) => x.k - y.k);
    unterlage(!fluechtig);
    melden();
    wecken();
}
function sofort(t) {
    luft.slice().forEach(weg);
    ruhe = ziel = t;
    unterlage(!fluechtig);
    stapel();
    stelleAlle();
}
function melden() { kern.nenne(wochenAuf(ziel), ziel === 0, ziel === letzter()); }
// Die Dicke links und rechts sagt, wie weit man im Heft ist
function stapel() {
    const anteil = letzter() ? ruhe / letzter() : 1;
    heft.children[1].style.width = Math.round(3 + 11 * anteil) + 'px';
    heft.children[2].style.width = Math.round(3 + 11 * (1 - anteil)) + 'px';
}
function lupfe(richtung) {
    if (lupfen === richtung || ruhig()) return;
    if (richtung && (luft.some(l => l.k !== (richtung > 0 ? ziel : ziel - 1)) || (richtung > 0 ? ziel >= letzter() : ziel <= 0))) return;
    lupfen = richtung;
    const k = richtung > 0 ? ziel : ziel - 1;
    luft.forEach(l => { if (!l.hand) l.z = l.k < ziel ? 1 : 0; });
    if (richtung) {
        let l = luft.find(x => x.k === k);
        // Beim Anheben bleibt der Knopf der sichtbaren Woche liegen. Sonst öffnet „Öffnen“
        // durch das Blatt hindurch die Woche darunter (z. B. KW 48 statt 50).
        if (!l) { l = blattBauen(k, richtung > 0 ? 0 : 1, true); luft.push(l); }
        l.z = richtung > 0 ? LUPF : 1 - LUPF;
    }
    wecken();
}

// ── Bewegung ──
function wecken() { if (!rafId) { zuletzt = 0; rafId = requestAnimationFrame(tick); } }
function tick(jetzt) {
    rafId = 0;
    rest += Math.min(0.1, zuletzt ? (jetzt - zuletzt) / 1000 : SCHRITT);
    zuletzt = jetzt;
    const uhr = performance.now();
    for (; rest >= SCHRITT; rest -= SCHRITT) luft.forEach(l => {
        if (!l.hand && uhr >= l.ab) {
            l.v += (FEDER * (l.z - l.p) - DAEMPF * l.v) * SCHRITT;
            l.p += l.v * SCHRITT;
            if (l.p < 0 || l.p > 1) { l.p = klemm(l.p, 0, 1); l.v = 0; }
        }
        // Der freie Rand eilt voraus, je schneller, desto mehr biegt sich das Blatt
        l.b += (klemm(l.v * 0.15, -0.3, 0.3) - l.b) * 0.09;
    });
    const liegt = (l) => !l.hand && uhr >= l.ab && Math.abs(l.z - l.p) < 0.0016 && Math.abs(l.v) < 0.03;
    let gelandet = false;
    while (luft.length && luft[0].z === 1 && liegt(luft[0])) { weg(luft[0]); gelandet = true; }
    while (luft.length && luft[luft.length - 1].z === 0 && liegt(luft[luft.length - 1])) { weg(luft[luft.length - 1]); gelandet = true; }
    if (!luft.length) {
        ruhe = ziel;
        rest = 0;
        unterlage(!fluechtig);
        stapel();
        stelleAlle();
        return;
    }
    if (gelandet) unterlage(false);
    stelleAlle();
    if (luft.every(l => l.hand ? Math.abs(l.b) < 0.002 : liegt(l))) { zuletzt = 0; return; }     // gelupft oder festgehalten: nichts bewegt sich
    rafId = requestAnimationFrame(tick);
}

// ── Greifen: das Blatt folgt der Hand, ein Klick oeffnet die Woche ──
function ort(e) {
    const r = heft.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2;
    return { x, rand: Math.abs(x) > B - RANDZONE && Math.abs(x) <= B + 16 ? Math.sign(x) : 0 };
}
function greifen(e) {
    if (e.button || zug || e.target.closest('button')) return;
    const o = ort(e);
    zug = { id: e.pointerId, x: e.clientX, y: e.clientY, ort: o, l: null, laeuft: false, spur: [] };
    // Ein schneller erster Zug kann das Heft schon vor dem ersten pointermove verlassen.
    try { heft.setPointerCapture(zug.id); } catch (er) {}
}
function bewegen(e) {
    if (!zug) {
        if (e.pointerType !== 'mouse') return;
        const rand = e.target.closest('button') ? 0 : ort(e).rand;
        if (heft._rand !== rand) { heft._rand = rand; heft.classList.toggle('am-rand', !!rand); }
        lupfe(rand);
        return;
    }
    if (e.pointerId !== zug.id) return;
    const dx = e.clientX - zug.x;
    if (!zug.laeuft) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - zug.y)) return;
        zug.laeuft = true;
        heft.classList.add('wird-gezogen');
        const vor = dx < 0, k = vor ? ziel : ziel - 1;
        lupfen = 0;
        if (k >= 0 && k < letzter() && !ruhig()) {
            zug.l = luft.find(l => l.k === k);
            if (!zug.l) {
                zug.l = blattBauen(k, vor ? 0 : 1, true);
                luft.push(zug.l);
                luft.sort((x, y) => x.k - y.k);
            }
            unterlage(true);
            zug.l.hand = true;
            zug.l.v = 0;
            zug.c0 = Math.cos(zug.l.p * Math.PI);
            // Der Punkt unter der Maus bleibt unter der Maus. Nah am Falz waere das zu empfindlich
            zug.r = Math.max(Math.sign(zug.ort.x) === (vor ? 1 : -1) ? Math.abs(zug.ort.x) : 0, B * 0.62);
        }
    }
    if (!zug.l) {
        if (!ruhig()) heft.style.translate = (Math.sign(dx) * 26 * (1 - Math.exp(-Math.abs(dx) / 160))).toFixed(1) + 'px 0';
        return;
    }
    const jetzt = performance.now(), p = Math.acos(klemm(zug.c0 + dx / zug.r, -1, 1)) / Math.PI;
    zug.spur.push([jetzt, p]);
    while (zug.spur.length > 2 && jetzt - zug.spur[0][0] > 90) zug.spur.shift();
    zug.l.v = tempo(jetzt);
    zug.l.p = p;
    wecken();
}
function tempo(jetzt) {
    const s = zug.spur, a = s[0], b = s[s.length - 1];
    if (!a || b[0] - a[0] < 8 || jetzt - b[0] > 90) return 0;
    return klemm((b[1] - a[1]) / ((b[0] - a[0]) / 1000), -7, 7);
}
function loslassen(e) {
    if (!zug || e.pointerId !== zug.id) return;
    const v = tempo(performance.now()), z = zug;
    zug = null;
    heft.classList.remove('wird-gezogen');
    heft.style.translate = '';
    if (z.laeuft) {
        if (!z.l) {
            const dx = z.x - e.clientX;
            if (ruhig() && e.type === 'pointerup' && Math.abs(dx) >= 48) zu(ziel + Math.sign(dx));
            return;
        }
        const l = z.l, vor = l.p + v * 0.16 > 0.5;
        l.hand = false;
        l.v = v;
        ziel = vor ? l.k + 1 : l.k;
        luft.forEach(x => { x.z = x.k < ziel ? 1 : 0; });
        melden();
        wecken();
        return;
    }
    if (e.type === 'pointercancel' || Math.abs(e.clientY - z.y) > 8) return;
    if (z.ort.rand) { zu(ziel + z.ort.rand); return; }
    const f = Math.abs(z.ort.x) <= B && folge[2 * ziel + (z.ort.x > 0 ? 1 : 0)];
    if (f && f.art === 'woche') oeffneSeite(f.i);
}
function oeffneSeite(i) {
    if (wochenAuf(ziel).includes(i) && luft.every(l => Math.abs(l.p - (l.k < ziel ? 1 : 0)) <= LUPF + 0.01)) {
        kern.oeffneWoche(i);
    }
}

// Mausrad: erst rollt der Text der Seite, ist er zu Ende, blaettert der naechste Schwung
function rad(e) {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, r = e.target.closest && e.target.closest('.wd-rolle'), jetzt = performance.now();
    if (!d || e.ctrlKey) return;
    if (r && d === e.deltaY && (d > 0 ? r.scrollTop + r.clientHeight < r.scrollHeight - 1 : r.scrollTop > 0)) { rollUhr = jetzt; return; }
    e.preventDefault();
    if (jetzt - rollUhr < 320) { rollUhr = jetzt; return; }
    if (jetzt - radUhr > 260) radSumme = 0;
    radUhr = jetzt;
    radSumme += d * (e.deltaMode === 1 ? 32 : 1);
    if (Math.abs(radSumme) < 80) return;
    zu(ziel + Math.sign(radSumme));
    radSumme = 0;
}

// ── Fuer den Rahmen ──
function legen(i, auftakt) {
    heft.hidden = false;
    heft.parentNode.addEventListener('wheel', rad, { passive: false });
    const n = kern.seiten().length;
    // Die juengste Woche liegt immer rechts. Passt das nicht auf, kommt vorn der Innendeckel dazu
    davor = n % 2 ? 1 : 2;
    folge = [...(davor === 2 ? [{ art: 'innen' }] : []), { art: 'deck' }, ...Array.from({ length: n }, (_, k) => ({ art: 'woche', i: k }))];
    vorlagen.clear();
    enge.clear();
    groesse();
    zug = null; lupfen = 0; fluechtig = false;
    seite.links._k = seite.rechts._k = -1;
    const t = aufschlagVon(klemm(i, 0, n - 1));
    if (!auftakt || ruhig() || t < 1) { sofort(t); melden(); return; }
    // Beim Oeffnen blaettert das Heft die letzten Wochen bis hierher vor
    fluechtig = true;
    sofort(Math.max(0, t - 5));
    fluechtig = false;
    zu(t);
}
function messen() {
    if (!groesse()) return;
    vorlagen.clear();
    enge.clear();
    seite.links._k = seite.rechts._k = -1;
    zug = null;
    sofort(ziel);
}
function raeumen() {
    heft.hidden = true;
    heft.parentNode.removeEventListener('wheel', rad);
    heft.classList.remove('wird-gezogen');
    heft.style.translate = '';
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    luft.slice().forEach(weg);
    vorlagen.clear();
    enge.clear();
    zug = null;
    for (const s of Object.values(seite)) { s.textContent = ''; s._k = -1; }
}
return {
    bauen, legen, messen, raeumen, lupfe, mitte, oeffneSeite,
    zuWoche: (i, vorbei) => { fluechtig = !!vorbei; zu(aufschlagVon(klemm(i, 0, kern.seiten().length - 1))); if (!vorbei && !luft.length) unterlage(true); },
    vor: (n) => zu(ziel + n), an: (ende) => zu(ende ? letzter() : 0),
    fokus: () => heft.focus({ preventScroll: true }),
    _intern: { aufschlag: () => ziel, ruht: () => !luft.length && !rafId, luft: () => luft, folge: () => folge, wochen: () => wochenAuf(ziel), mass: () => ({ B, H }) }
};
};
