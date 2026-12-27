// ═══ BERICHTSHEFT: ALLE WOCHEN AM HANDY ═══
//
// Der Nutzer, 27.12.2026: „dieses Rad scrollen, lagged extrem ... will nimmer das gleiche haben,
// am pc soll alles gleich bleiben". Am PC bleibt deshalb die Trommel (bh-wochenschau.js), am Handy
// liegt hier ein Heft: EIN Blatt fuellt den Bildschirm und zeigt die ganze Woche zum Lesen, die
// naechste liegt schon darunter. Unten steht der Schnitt des Hefts, eine Seitenkante je Woche: mit
// dem Daumen darueberfahren blaettert wie ein Daumenkino quer durch die Ausbildung.
//
// 🔴 Fluessig, weil hier nichts je Bild gerechnet wird: gewischt wird mit dem Rollen des Browsers
// (scroll-snap), das Abheben des Blatts haengt per animation-timeline daran und laeuft ohne JS.
// Die Trommel stellte dagegen je Bild neun Blaetter im Raum (9 fps bei Handy-CPU, gemessen).
// Beim Daumenkino aendern sich nur vier kurze Texte auf EINEM Blatt, der volle Wochentext kommt
// erst, wenn der Finger loslaesst.

window.BHWochenbuch = (function () {
'use strict';

// Quer gehalten ist ein Handy breiter als 760 px, die Trommel ruckelt dort genauso
const HANDY = '(max-width: 760px), (max-height: 500px) and (pointer: coarse)';
const KANTE = { stempel: 30, haken: 30, rueck: 30, warnung: 30, entwurf: 17, fehlt: 2 };   // px je Seitenkante
const DAUMEN = 22;              // px, um die sich die Seiten unter dem Daumen heben

let seiten = [];                // [{ mo: Montag, r: Bericht | null, z: Zustand }], aelteste zuerst
let jetzt = -1;                 // Woche, die gerade vorn liegt
let da = new Map();             // Index → gefuelltes <section>
let kino = -1;                  // Woche unter dem Daumen, -1 = kein Daumen
let flaeche = null, farben = null, malId = 0, kinoId = 0;
let zuletztFokus = null;

const $ = (id) => document.getElementById(id);
const ruhig = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const zustaendig = () => !!(window.matchMedia && matchMedia(HANDY).matches);
const klemm = (v, a, b) => v < a ? a : v > b ? b : v;
// Ungerundet: bei 411.43 px (viele Androiden) laege Woche 160 mit clientWidth 69 px daneben
const breite = () => $('wbSeiten').getBoundingClientRect().width || $('wbSeiten').clientWidth;
const sprache = () => window.mwlLocale ? window.mwlLocale() : L('de-DE', 'en-GB');

// ── Die Seiten: jeder Bericht, dazu die Wochen dazwischen, die noch fehlen ──
function zustand(r) {
    if (!r) return 'fehlt';
    const a = r.approval;
    if (a && a.state === 'rejected') return 'rueck';
    if (a && a.state === 'approved' && (a.stale || a.sigStatus === 'ungueltig')) return 'warnung';
    if ((a && a.state === 'approved') || r.status === 'signed') return 'stempel';
    return r.status === 'complete' ? 'haken' : 'entwurf';
}
function sammeln() {
    const alle = (typeof reports !== 'undefined' && Array.isArray(reports) ? reports : []).filter(r => r && r.dateFrom)
        .map(r => ({ mo: hfMontag(hfAusDatum(r.dateFrom)), r, z: zustand(r) }));
    const luecken = alle.length && typeof hfLuecken === 'function' ? hfLuecken().map(d => ({ mo: d, r: null, z: 'fehlt' })) : [];
    return alle.concat(luecken).sort((a, b) => a.mo - b.mo || String(a.r && a.r.dateFrom).localeCompare(String(b.r && b.r.dateFrom)));
}
function worte(s) {
    return {
        stempel: L('unterschrieben', 'signed'), haken: L('fertig, wartet auf Unterschrift', 'done, awaiting signature'),
        entwurf: L('Entwurf', 'Draft'), rueck: L('zurückgegeben', 'returned'),
        warnung: L('Unterschrift gilt nicht mehr', 'signature no longer valid'), fehlt: L('noch nicht geschrieben', 'not written yet')
    }[s.z];
}
// Das Jahr gehoert dazu: KW 7 gibt es in jeder Ausbildung mehrmals
const zeitVon = (mo) => { const fr = new Date(mo); fr.setDate(fr.getDate() + 4); return hfZeitraumText(mo) + ' ' + fr.getFullYear(); };

// ── Ein Blatt ──
function kopfHtml(s) {
    const r = s.r, a = r && r.approval;
    const dazu = r ? [r.hours ? bhStunden(r.hours) + ' ' + L('Std.', 'hrs') : '', r.department || ''].filter(Boolean).join(', ') : '';
    const stand = s.z === 'stempel' || s.z === 'fehlt' ? '' : s.z === 'warnung' && typeof bhApprovalBadge === 'function' ? bhApprovalBadge(r)
        : s.z === 'rueck' ? escapeHtml(a.widerrufen ? L('Freigabe widerrufen', 'Approval revoked') : a.by ? L(`zurückgegeben von ${a.by}`, `returned by ${a.by}`) : worte(s)) : escapeHtml(worte(s));
    return `<header class="wb-kopf"><h3 class="wb-kw"><small>${escapeHtml(L('KW', 'CW'))}</small> ${getWeekNumber(s.mo)}</h3>` +
        `<p class="wb-zeit">${escapeHtml(zeitVon(s.mo))}</p>` + (dazu ? `<p class="wb-dazu">${escapeHtml(dazu)}</p>` : '') +
        (stand ? `<p class="wb-stand is-${s.z}">${stand}</p>` : '') + (s.z === 'warnung' ? '' : hfStempel(r)) + '</header>';
}
// Der ganze Wochentext, nicht die zwei Zeilen je Tag aus hfBlattInnen(): hier wird gelesen
function textHtml(r) {
    const abschnitt = (rand, html, art) => `<section class="wb-tag${art || ''}"><h4>${rand}</h4><div class="bt-ansicht">${html}</div></section>`;
    let html = '';
    if (r.mode === 'daily' && r.dailyActivities) {
        const mo = hfMontag(hfAusDatum(r.dateFrom));
        [...DAYS, ...WOCHENENDE].forEach((tag, i) => {
            const schule = !!(r.dailySchool && r.dailySchool[tag.key]), text = r.dailyActivities[tag.key];
            if (!text && !schule) return;
            const d = new Date(mo);
            d.setDate(d.getDate() + i);
            html += abschnitt(`<span>${escapeHtml(d.toLocaleDateString(sprache(), { weekday: 'short' }).replace('.', ''))}</span><small>${escapeHtml(d.toLocaleDateString(sprache(), { day: '2-digit', month: '2-digit' }))}</small>`,
                (schule ? `<em class="wb-schule">${escapeHtml(L('Berufsschule', 'Vocational school'))}</em>` : '') + (text ? bhTextHtml(text) : ''));
        });
    }
    if (!html && r.activities) html = abschnitt('', bhTextHtml(r.activities), ' is-ganz');
    if (r.school) html += abschnitt(`<span>${escapeHtml(L('Schule', 'School'))}</span>`, bhTextHtml(r.school));
    if (r.instruction) html += abschnitt('', `<em class="wb-schule">${escapeHtml(L('Unterweisungen und Schulungen', 'Instruction and training'))}</em>` + bhTextHtml(r.instruction));
    return html || `<p class="wb-leer">${escapeHtml(L('In diesem Entwurf steht noch nichts.', 'Nothing in this draft yet.'))}</p>`;
}
function blattHtml(s) {
    return kopfHtml(s) + (s.r
        ? textHtml(s.r) + hfRotstift(s.r, true) + hfUnterschriften(s.r)
        : `<p class="wb-leer">${escapeHtml(L('Für diese Woche steht noch nichts im Heft.', 'There is nothing in the record book for this week yet.'))}</p>` +
          `<button type="button" class="wb-schreiben" data-wb="auf">${escapeHtml(L('Woche schreiben', 'Write this week'))}</button>`);
}

// ── Geruest ──
function bauen() {
    let el = $('hfBuch');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'hfBuch';
    el.className = 'wb';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'wbTitel');
    const pfeil = (id, tun, text) => `<button type="button" class="wb-pfeil" id="${id}" data-wb="${tun}">${escapeHtml(text)}</button>`;
    el.innerHTML =
        `<div class="wb-oben"><h2 id="wbTitel">${escapeHtml(L('Alle Wochen', 'All weeks'))}</h2><span class="wb-zahl" id="wbZahl" aria-hidden="true"></span>` +
            '<button type="button" class="wb-auf" id="wbAuf" data-wb="auf"></button>' +
            `<button type="button" class="wb-zu" id="wbZu" data-wb="zu" aria-label="${escapeHtml(L('Schließen', 'Close'))}"><svg class="icon" aria-hidden="true"><use href="#i-x"/></svg></button></div>` +
        '<div class="wb-tisch"><i class="wb-rest" id="wbRest" aria-hidden="true"></i><div class="wb-seiten" id="wbSeiten"></div>' +
            '<div class="wb-kino" id="wbKino" aria-hidden="true" hidden><p class="wb-kw"><small></small> <b></b></p><p class="wb-zeit"></p><p class="wb-kino-text"></p></div></div>' +
        // Sichtbar erst mit der Tastatur; TalkBack und Tastatur brauchen einen Weg ohne Wischen
        pfeil('wbZurueck', 'zurueck', L('Vorherige Woche', 'Previous week')) + pfeil('wbVor', 'vor', L('Nächste Woche', 'Next week')) +
        `<div class="wb-schnitt" id="wbSchnitt" role="slider" tabindex="0" aria-label="${escapeHtml(L('Durch alle Wochen blättern', 'Flip through all weeks'))}"><canvas id="wbKanten" aria-hidden="true"></canvas><div class="wb-monate" id="wbMonate" aria-hidden="true"></div></div>` +
        '<p class="wb-ansage" id="wbAnsage" role="status"></p>';
    document.body.appendChild(el);

    el.addEventListener('click', (e) => {
        const k = e.target.closest('[data-wb]');
        if (!k) return;
        const tun = k.dataset.wb;
        if (tun === 'zu') schliessen();
        else if (tun === 'auf') oeffneWoche();
        else gehe(jetzt + (tun === 'vor' ? 1 : -1));
    });
    el.addEventListener('keydown', taste);
    $('wbSeiten').addEventListener('scroll', () => { if (!malId) malId = requestAnimationFrame(gerollt); }, { passive: true });
    daumenBinden($('wbSchnitt'));
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!el.hidden) messen(); }).observe($('wbSeiten'));
    const dialoge = ['viewModal', 'reportModal'].map($).filter(Boolean), waechter = new MutationObserver(() => dialogWechsel(el));
    dialoge.forEach(d => waechter.observe(d, { attributes: true, attributeFilter: ['class'] }));
    new MutationObserver(() => { farben = null; if (!el.hidden) malen(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
    return el;
}

// Lesen oder Bearbeiten liegt ueber dem Heft: solange ist es fuer Tastatur und Vorleser weg, danach
// geht es dort weiter, wo man war
function dialogWechsel(el) {
    const d = document.querySelector('#reportModal.active, #viewModal.active');
    if (el.hidden || el.inert === !!d) return;
    el.inert = !!d;
    if (!d) $('wbAuf').focus({ preventScroll: true });
    else if (!d.contains(document.activeElement)) { const k = d.querySelector('button'); if (k) k.focus({ preventScroll: true }); }
}

// Alle Wochen haben einen Platz (leer kostet er nichts), Inhalt haben nur die vorderste und ihre Nachbarn
function fuellen(i) {
    da.forEach((el, k) => {
        if (Math.abs(k - i) <= 2) return;
        el.textContent = '';
        el.classList.remove('ist-da');
        da.delete(k);
    });
    const plaetze = $('wbSeiten').children;
    for (let k = Math.max(0, i - 1); k <= Math.min(seiten.length - 1, i + 1); k++) {
        if (da.has(k)) continue;
        plaetze[k].innerHTML = '<div class="wb-lage"><article class="wb-blatt">' + blattHtml(seiten[k]) + '</article><i class="wb-dunkel" aria-hidden="true"></i></div>';
        plaetze[k].classList.add('ist-da');
        da.set(k, plaetze[k]);
    }
    da.forEach((el, k) => { if (el.inert !== (k !== i)) el.inert = k !== i; });
}
function nenne(i) {
    const s = seiten[i], n = seiten.length, name = L('KW ', 'Week ') + getWeekNumber(s.mo) + ', ' + zeitVon(s.mo) + ', ' + worte(s);
    $('wbZahl').textContent = L(`${i + 1} von ${n}`, `${i + 1} of ${n}`);
    $('wbAuf').textContent = s.r ? L('Öffnen', 'Open') : L('Schreiben', 'Write');
    $('wbZurueck').disabled = i === 0;
    $('wbVor').disabled = i === n - 1;
    $('wbRest').hidden = i > n - 3;
    const b = $('wbSchnitt');
    b.setAttribute('aria-valuemin', 1);
    b.setAttribute('aria-valuemax', n);
    b.setAttribute('aria-valuenow', i + 1);
    b.setAttribute('aria-valuetext', name);
    if ($('wbAnsage').textContent !== name) $('wbAnsage').textContent = name;
}
function gerollt() {
    malId = 0;
    const r = $('wbSeiten');
    if (!r.clientWidth || !seiten.length) return;
    const p = r.scrollLeft / breite(), i = klemm(Math.round(p), 0, seiten.length - 1);
    if (i !== jetzt) { jetzt = i; fuellen(i); nenne(i); }
    if (kino < 0) malen(p);
}
function springe(i) {
    const r = $('wbSeiten');
    jetzt = klemm(i, 0, seiten.length - 1);
    fuellen(jetzt);
    nenne(jetzt);
    r.scrollTo({ left: jetzt * breite(), behavior: 'instant' });
    malen(jetzt);
}
function gehe(i) {
    const r = $('wbSeiten'), n = klemm(i, 0, seiten.length - 1);
    if (ruhig() || Math.abs(n - jetzt) > 1) springe(n);
    else r.scrollTo({ left: n * breite(), behavior: 'smooth' });
}

// ── Der Schnitt: eine Seitenkante je Woche ──
function teilung() {
    const n = Math.max(1, seiten.length), step = Math.min(flaeche.w / n, 24);
    return { n, step, x0: (flaeche.w - n * step) / 2 };
}
function messen() {
    const c = $('wbKanten'), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const px = Math.min(window.devicePixelRatio || 1, 3);
    flaeche = { w, h, px };
    c.width = Math.round(w * px);
    c.height = Math.round(h * px);
    monateSetzen();
    const r = $('wbSeiten');
    r.scrollTo({ left: jetzt * breite(), behavior: 'instant' });
    malen(jetzt);
}
function farbenLesen() {
    const c = $('wbKanten'), lies = (v) => { c.style.color = v; return getComputedStyle(c).color; };
    farben = { seite: lies('var(--wb-kante)'), rot: lies('var(--rot-hell)'), fuss: lies('var(--wb-fuss)') };
    c.style.color = '';
}
function malen(p) {
    const c = flaeche && $('wbKanten').getContext('2d');
    if (!c) return;
    if (p === undefined) p = kino >= 0 ? kino : jetzt;
    if (!farben) farbenLesen();
    const { n, step, x0 } = teilung(), dick = klemm(step * 0.56, 1, 4), weite = Math.max(1.3, 13 / step);
    c.setTransform(flaeche.px, 0, 0, flaeche.px, 0, 0);
    c.clearRect(0, 0, flaeche.w, flaeche.h);
    for (let i = 0; i < n; i++) {
        const z = seiten[i].z, nah = Math.exp(-Math.pow((i - p) / weite, 2) / 2), vorn = Math.abs(i - p) < 0.5;
        const hoch = KANTE[z] + nah * (z === 'fehlt' ? 8 : DAUMEN), x = x0 + (i + 0.5) * step, d = vorn ? Math.max(dick, 2) : dick;
        c.globalAlpha = vorn ? 1 : 0.36 + 0.4 * nah;
        c.fillStyle = z === 'rueck' || z === 'warnung' ? farben.rot : farben.seite;
        c.fillRect(x - d / 2, flaeche.h - hoch, d, hoch);
        if (z !== 'stempel') continue;
        c.globalAlpha = vorn ? 1 : 0.8;
        c.fillStyle = farben.fuss;
        c.fillRect(x - d / 2, flaeche.h - 7, d, 7);
    }
    c.globalAlpha = 1;
}
// Welche Monate unter dem Schnitt stehen: der letzte immer, dann die Jahre, dann was noch passt.
// → [{ x, text, jahr }]
function monatsMarken(montage, x0, step, breite) {
    const anfang = [];
    montage.forEach((d, i) => { const v = montage[i - 1]; if (!v || v.getMonth() !== d.getMonth() || v.getFullYear() !== d.getFullYear()) anfang.push({ d, x: x0 + i * step, jahr: !v || v.getFullYear() !== d.getFullYear() }); });
    if (!anfang.length) return [];
    const letzter = anfang[anfang.length - 1], rest = anfang.slice(0, -1).reverse();
    const reihe = [letzter, ...rest.filter(a => a.jahr), ...rest.filter(a => !a.jahr)], belegt = [];
    reihe.forEach(a => {
        const text = a.jahr ? String(a.d.getFullYear()) : a.d.toLocaleDateString(sprache(), { month: 'short' }).replace('.', '');
        const w = a.jahr ? 32 : 26, x = klemm(a.x, 0, breite - w);
        if (belegt.some(b => x < b.x + b.w + 10 && b.x < x + w + 10)) return;
        belegt.push({ x, w, text, jahr: a.jahr });
    });
    return belegt.sort((a, b) => a.x - b.x);
}
function monateSetzen() {
    const { step, x0 } = teilung();
    $('wbMonate').innerHTML = monatsMarken(seiten.map(s => s.mo), x0, step, flaeche.w)
        .map(m => `<span${m.jahr ? ' class="is-jahr"' : ''} style="left:${Math.round(m.x)}px">${escapeHtml(m.text)}</span>`).join('');
}

// ── Daumenkino ──
function kinoZeigen() {
    kinoId = 0;
    if (kino < 0) return;
    const el = $('wbKino'), s = seiten[kino];
    el.querySelector('small').textContent = L('KW', 'CW');
    el.querySelector('b').textContent = getWeekNumber(s.mo);
    el.querySelector('.wb-zeit').textContent = zeitVon(s.mo);
    el.querySelector('.wb-kino-text').textContent = s.r ? hfVorschau(s.r) || worte(s) : worte(s);
    // Jede zweite Seite liegt eine Spur anders: das macht aus dem Textwechsel ein Blaettern
    el.style.transform = ruhig() ? '' : 'rotate(' + (kino % 2 ? 0.55 : -0.45) + 'deg)';
    el.hidden = false;
    malen(kino);
}
function daumenBinden(b) {
    const woche = (e) => {
        const { n, step, x0 } = teilung();
        return klemm(Math.floor((e.clientX - $('wbKanten').getBoundingClientRect().left - x0) / step), 0, n - 1);
    };
    const auf = (e) => {
        const i = woche(e);
        if (i === kino) return;
        kino = i;
        if (!kinoId) kinoId = requestAnimationFrame(kinoZeigen);
    };
    let finger = null;
    b.addEventListener('pointerdown', (e) => {
        if (finger !== null || !flaeche) return;
        finger = e.pointerId;
        try { b.setPointerCapture(finger); } catch (er) {}
        auf(e);
    });
    b.addEventListener('pointermove', (e) => { if (e.pointerId === finger) auf(e); });
    const los = (e) => {
        if (e.pointerId !== finger) return;
        finger = null;
        const i = kino;
        kinoAus();
        if (i >= 0) springe(i);
    };
    b.addEventListener('pointerup', los);
    b.addEventListener('pointercancel', los);
}
function kinoAus() {
    kino = -1;
    if (kinoId) cancelAnimationFrame(kinoId);
    kinoId = 0;
    $('wbKino').hidden = true;
}

function taste(e) {
    if (document.querySelector('#reportModal.active, #viewModal.active')) return;
    const n = seiten.length, z = { ArrowLeft: jetzt - 1, ArrowRight: jetzt + 1, PageUp: jetzt - 4, PageDown: jetzt + 4, Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); schliessen(); }
    else if (z !== undefined) { e.preventDefault(); springe(z); }
    else if (e.key === 'Enter' && e.target.id === 'wbSchnitt') { e.preventDefault(); oeffneWoche(); }
    else if (e.key === 'Tab') {
        const alle = [...$('hfBuch').querySelectorAll('button:not(:disabled), [tabindex="0"]')].filter(x => !x.closest('[inert]'));
        const ende = e.shiftKey ? alle[0] : alle[alle.length - 1];
        if (document.activeElement === ende) { e.preventDefault(); (e.shiftKey ? alle[alle.length - 1] : alle[0]).focus(); }
    }
}
function oeffneWoche() {
    const s = seiten[jetzt];
    if (!s) return;
    // Das Heft bleibt darunter offen: nach dem Schliessen liegt dieselbe Woche wieder vorn
    if (s.r) viewReport(s.r.id); else neueWoche(getWeekNumber(s.mo), isoWeekYear(s.mo));
}

// ── Oeffnen und schliessen ──
function legen(i) {
    da.clear();
    const n = seiten.length;
    // Fruehere Wochen liegen oben auf: beim Wischen hebt sich das vordere Blatt vom naechsten ab
    $('wbSeiten').innerHTML = seiten.map((s, k) => `<section class="wb-seite" style="z-index:${n - k}"></section>`).join('');
    jetzt = klemm(i, 0, n - 1);
    messen();
    springe(jetzt);
}
function oeffnen() {
    seiten = sammeln();
    if (!seiten.length) return;
    zuletztFokus = document.activeElement;
    const el = bauen();
    el.hidden = false;
    el.inert = false;
    document.body.classList.add('hf-schau-offen');
    // Der bewegte Hintergrund der Seite malt sonst unsichtbar weiter
    const netz = document.querySelector('.bg-mesh');
    if (netz) netz.style.visibility = 'hidden';
    farben = null;
    kinoAus();
    legen(seiten.reduce((a, s, i) => s.r ? i : a, 0));      // juengste geschriebene Woche
    $('wbZu').focus({ preventScroll: true });
}
function schliessen() {
    const el = $('hfBuch');
    if (!el || el.hidden) return;
    el.hidden = true;
    kinoAus();
    if (malId) cancelAnimationFrame(malId);
    malId = 0;
    $('wbSeiten').textContent = '';
    da.clear();
    document.body.classList.remove('hf-schau-offen');
    const netz = document.querySelector('.bg-mesh');
    if (netz) netz.style.visibility = '';
    if (zuletztFokus && zuletztFokus.focus) zuletztFokus.focus({ preventScroll: true });
}
// Ruft renderReports(): eine Woche wurde geschrieben, geaendert oder geloescht
function auffrischen() {
    const el = $('hfBuch');
    if (!el || el.hidden) return;
    const war = seiten[jetzt];
    seiten = sammeln();
    if (!seiten.length) { schliessen(); return; }
    const gleich = seiten.findIndex(s => war && s.r && war.r && s.r.id === war.r.id);
    const montag = seiten.findIndex(s => war && +s.mo === +war.mo);
    legen(gleich >= 0 ? gleich : montag >= 0 ? montag : jetzt);
}

return { oeffnen, schliessen, auffrischen, zustaendig, _intern: { sammeln, zustand, monatsMarken, springe, gehe, idx: () => jetzt, seiten: () => seiten } };
})();
