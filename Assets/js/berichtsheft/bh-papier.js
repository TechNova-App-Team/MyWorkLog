// ═══ BH-PAPIER MODULE ═══
// Für Betriebe, die nur auf Papier unterschreiben: fertige Wochen drucken und danach abhaken.
//
// Kein eigener Stand und kein eigenes Statusfeld. „Fertig“ (complete) ist die Angabe des Azubis,
// 'signed' OHNE gültige Freigabe ist die Unterschrift auf Papier (bhUnterschriftArt in
// bh-freigabe.js), dazu freiwillig papierAm (JJJJ-MM-TT). Das Abhaken ist eine Notiz des Azubis und
// darf nirgends wie eine Freigabe des Ausbilders aussehen: kein Name in Handschrift, der Stempel
// sagt „auf Papier“, und mit verbundenem Betrieb gibt es die Aktion nicht.

const BH_ABGABE_KEY = 'bh_abgabe';

// Schon die Mitgliedschaft zählt, nicht erst die Gegenbestätigung (bhImBetrieb): auf einem zweiten
// Gerät fehlt die, und der Betrieb zeichnet trotzdem dort ab.
function bhBetriebVerbunden() {
    try { return !!(JSON.parse(localStorage.getItem('bh_b2b_status') || 'null') || {}).rolle; }
    catch (e) { return false; }
}

function bhPapier() {
    try { return localStorage.getItem(BH_ABGABE_KEY) === 'papier' && !bhBetriebVerbunden(); }
    catch (e) { return false; }
}

function bhPapierSetzen(an) {
    try { an ? localStorage.setItem(BH_ABGABE_KEY, 'papier') : localStorage.removeItem(BH_ABGABE_KEY); }
    catch (e) { showToast(L('Nicht gespeichert. Der Speicher deines Browsers ist gesperrt.', 'Not saved. Your browser storage is blocked.'), 'error'); return; }
    bhMess(an ? 'papier_an' : 'papier_aus');
    updateUI();
    if (typeof b2bKarteNeu === 'function') b2bKarteNeu();
    showToast(an
        ? L('Umgestellt auf Papier. Fertige Wochen druckst du über deiner Wochenliste und hakst sie nach der Unterschrift ab.',
            'Switched to paper. Print finished weeks above your week list and tick them off once signed.')
        : L('Umgestellt auf digitale Freigabe', 'Switched to digital sign-off'), 'success');
}

// Eine zurückgegebene oder veraltete Freigabe ist keine offene Papierwoche: die braucht erst eine
// Überarbeitung, und saveReport() nimmt die alte Freigabe dabei weg.
function bhPapierOffen() {
    return reports.filter(r => r.status === 'complete' && !r.approval)
        .sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || '')));
}

function bhHeute() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Stand mehrerer Wochen ändern, mit Rückgängig. Rückgängig fasst nur Stand und Datum an, damit Text,
// der inzwischen geschrieben wurde, stehen bleibt.
function bhStandSetzen(liste, stand, meldung) {
    if (!liste.length) return false;
    const vorher = liste.map(r => ({ id: r.id, status: r.status, papierAm: r.papierAm }));
    const setzen = (r, status, am) => {
        r.status = status;
        if (am) r.papierAm = am; else delete r.papierAm;
        r.updatedAt = new Date().toISOString();
    };
    const fertig = (geaendert) => {
        if (!saveToStorage()) return false;
        updateUI();
        if (typeof b2bOnReportSaved === 'function') geaendert.forEach(r => b2bOnReportSaved(r));
        return true;
    };
    liste.forEach(r => setzen(r, stand, stand === 'signed' ? bhHeute() : ''));
    if (!fertig(liste)) {
        vorher.forEach((v, i) => setzen(liste[i], v.status, v.papierAm));
        updateUI();
        return false;
    }
    showToast(meldung, 'success', {
        label: L('Rückgängig', 'Undo'),
        onClick: () => {
            const zurueck = [];
            vorher.forEach(v => {
                const r = reports.find(x => x.id === v.id);
                if (!r || r.status !== stand || r.approval) return;
                setzen(r, v.status, v.papierAm);
                zurueck.push(r);
            });
            if (zurueck.length) fertig(zurueck);
        }
    });
    return true;
}

const bhWochenWort = (liste) => liste.length === 1
    ? L(`KW ${hfKwText(liste[0].week, liste[0].dateFrom)}`, `Week ${hfKwText(liste[0].week, liste[0].dateFrom)}`)
    : L(`${liste.length} Wochen`, `${liste.length} weeks`);

// „Fertig“: der Azubi hat die Woche selbst durchgesehen. Gibt es in jedem Modus.
function bhFertigMarkieren(ids) {
    const entwuerfe = reports.filter(r => ids.includes(r.id) && r.status === 'incomplete' && !r.approval);
    const liste = entwuerfe.filter(r => hfVorschau(r));
    if (!liste.length) {
        showToast(entwuerfe.length ? L('Hier steht noch kein Text.', 'There is no text here yet.')
            : L('Keine Entwürfe ausgewählt.', 'No drafts selected.'), 'info');
        return false;
    }
    const ohne = entwuerfe.length - liste.length;
    const ok = bhStandSetzen(liste, 'complete', bhWochenWort(liste) +
        L(liste.length === 1 ? ' ist fertig' : ' sind fertig', liste.length === 1 ? ' is done' : ' are done') +
        (ohne ? L(`, ${ohne} ohne Text übersprungen`, `, ${ohne} without text skipped`) : ''));
    if (ok) bhMess('woche_fertig', { anzahl: liste.length });
    return ok;
}

function bhPapierAbhaken(ids) {
    if (bhBetriebVerbunden()) return false;
    const liste = bhPapierOffen().filter(r => ids.includes(r.id));
    if (!liste.length) {
        showToast(L('Keine fertigen Wochen ausgewählt.', 'No finished weeks selected.'), 'info');
        return false;
    }
    const ok = bhStandSetzen(liste, 'signed', bhWochenWort(liste) + L(' als unterschrieben abgehakt', ' ticked off as signed'));
    if (ok) bhMess('papier_unterschrieben', { anzahl: liste.length });
    return ok;
}

function bhPapierZuruecknehmen(id) {
    const liste = reports.filter(r => r.id === id && bhUnterschriftArt(r) === 'papier');
    return bhStandSetzen(liste, 'complete', bhWochenWort(liste) + L(' wartet wieder auf Unterschrift', ' is waiting for a signature again'));
}

// Der Text hat sich geändert, auf dem unterschriebenen Blatt steht noch der alte.
function bhPapierLoesen(r) {
    if (!r || !['papier', 'ihk'].includes(bhUnterschriftArt(r))) return false;
    r.status = 'complete';
    delete r.papierAm;
    // Ausdrücklich false: fehlt die Angabe, gilt ein IHK-Import beim Ausbilder als von der Kammer abgezeichnet.
    if (r.source === 'ihk-import') r.ihkSigned = false; else delete r.ihkSigned;
    return true;
}

// „auf Papier“ oder „auf Papier, 12.01.2027“
function bhPapierText(r) {
    const d = r.papierAm && bhParseDatum(r.papierAm);
    return L('auf Papier', 'on paper') + (d ? ', ' + d.toLocaleDateString(window.mwlLocale ? window.mwlLocale() : L('de-DE', 'en-GB'),
        { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
}

// ── Zeile über der Wochenliste ──
function bhPapierLeiste() {
    const el = document.getElementById('hfPapier');
    if (!el) return;
    const liste = bhPapier() ? bhPapierOffen() : [];
    el.hidden = !liste.length;
    if (!liste.length) { el.innerHTML = ''; return; }
    const kws = liste.map(r => L('KW ', 'Week ') + hfKwText(r.week, r.dateFrom));
    const zeigen = kws.length > 6 ? kws.slice(0, 5).concat(L(`und ${kws.length - 5} weitere`, `and ${kws.length - 5} more`)) : kws;
    el.innerHTML = `<div class="hf-papier-text"><b>${escapeHtml(liste.length === 1
        ? L('1 Woche wartet auf Unterschrift', '1 week is waiting for a signature')
        : L(`${liste.length} Wochen warten auf Unterschrift`, `${liste.length} weeks are waiting for a signature`))}</b>` +
        `<span>${escapeHtml(zeigen.join(', '))}</span></div>` +
        '<div class="hf-papier-knoepfe">' +
        `<button type="button" class="hf-chip" onclick="bhPapierDrucken()"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-file"/></svg><span>${L('Drucken', 'Print')}</span></button>` +
        `<button type="button" class="hf-chip" onclick="bhPapierAbhaken(bhPapierOffen().map(r => r.id))"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-pen"/></svg><span>${liste.length === 1
            ? L('Ist unterschrieben', 'Is signed') : L('Alle sind unterschrieben', 'All are signed')}</span></button></div>`;
}

// Leere Liste hieße für den Druckdialog „alle fertigen Wochen“.
function bhPapierDrucken() {
    const ids = bhPapierOffen().map(r => r.id);
    if (ids.length) openPDFModal(null, ids);
}

// ── Knopf je Woche: der nächste Schritt, sonst nichts ──
function bhStandKnopf(r) {
    const knopf = (fn, titel, symbol) => `<button class="btn-icon success" onclick="${fn}" title="${titel}" aria-label="${titel}"><svg class="icon"><use href="#i-${symbol}"/></svg></button>`;
    if (r.status === 'incomplete' && !r.approval && hfVorschau(r)) return knopf(`bhFertigMarkieren(['${r.id}'])`, L('Als fertig markieren', 'Mark as done'), 'check');
    if (!bhPapier()) return '';
    if (r.status === 'complete' && !r.approval) return knopf(`bhPapierAbhaken(['${r.id}'])`, L('Als unterschrieben abhaken', 'Tick off as signed'), 'pen');
    if (bhUnterschriftArt(r) === 'papier') return knopf(`bhPapierZuruecknehmen('${r.id}')`, L('Unterschrift zurücknehmen', 'Undo signature'), 'undo');
    return '';
}

// ── Bearbeiten-Dialog ──
// Status und Datum der Papierunterschrift. Mit verbundenem Betrieb zeichnet der Ausbilder dort ab,
// dann bleibt der Punkt nur stehen, wenn die Woche ihn schon trägt.
function bhPapierFeld() {
    const sel = document.getElementById('reportStatus'), feld = document.getElementById('rmPapier'), am = document.getElementById('reportPapierAm');
    if (!sel || !feld || !am) return;
    const alt = editingId ? reports.find(r => r.id === editingId) : null;
    const wahl = sel.querySelector('option[value="signed"]');
    wahl.disabled = wahl.hidden = bhBetriebVerbunden() && !(alt && alt.status === 'signed');
    if (wahl.disabled && sel.value === 'signed') sel.value = 'complete';
    const ihk = !!(alt && alt.ihkSigned);
    wahl.textContent = ihk ? L('Unterschrieben', 'Signed') : L('Auf Papier unterschrieben', 'Signed on paper');
    feld.hidden = sel.value !== 'signed' || ihk;
    am.value = alt && alt.status === 'signed' ? alt.papierAm || '' : bhHeute();
}
document.addEventListener('change', (e) => { if (e.target && e.target.id === 'reportStatus') bhPapierFeld(); });

// Aus saveReport(): das Formular baut den Bericht neu, Datum und Herkunft müssen mit. Hat sich der
// Text geändert, entscheidet der Azubi, ob neu gedruckt wird.
async function bhPapierBeimSpeichern(neu, alt, still) {
    // Betrieb verbunden, während das Formular offen war: ab da zeichnet der Ausbilder ab.
    if (neu.status === 'signed' && bhBetriebVerbunden() && !(alt && alt.status === 'signed')) neu.status = 'complete';
    if (neu.status !== 'signed') return;
    const am = document.getElementById('reportPapierAm');
    if (alt && alt.status === 'signed' && alt.ihkSigned) { neu.ihkSigned = true; if (alt.source) neu.source = alt.source; }
    else if (am && am.value) neu.papierAm = am.value;
    if (!alt || still || !bhBlattGeaendert(alt, neu) || !['papier', 'ihk'].includes(bhUnterschriftArt(alt))) return;
    const drucken = await bhConfirm({
        title: L('Neu unterschreiben lassen?', 'Get it signed again?'),
        text: L('Auf dem unterschriebenen Blatt steht noch der alte Text. Soll die Woche wieder auf eine Unterschrift warten?',
            'The signed sheet still shows the old text. Should the week wait for a signature again?'),
        confirmText: L('Ja, neu drucken', 'Yes, print again'),
        cancelText: L('Bleibt unterschrieben', 'Keep as signed'),
        danger: false
    });
    if (drucken) bhPapierLoesen(neu);
}

// Nur was auf dem Blatt steht. Leerraum zählt nicht, den ändert schon das Öffnen im Editor. Stunden und
// Schultag je Tag nur vergleichen, wo die alte Fassung sie hat: sonst füllt das Formular die Vorgabe ein.
function bhBlattGeaendert(a, b) {
    if (Number(a.year) !== Number(b.year) || (a.mode || 'weekly') !== (b.mode || 'weekly')) return true;
    if (a.mode === 'daily' && b.mode === 'daily' && [...DAYS, ...WOCHENENDE].some(({ key }) =>
        (a.dailyHours && a.dailyHours[key] != null && (Number(a.dailyHours[key]) || 0) !== (Number(b.dailyHours && b.dailyHours[key]) || 0))
        || !!(a.dailySchool && a.dailySchool[key]) !== !!(b.dailySchool && b.dailySchool[key]))) return true;
    const blatt = (r) => [r.mode === 'daily' && r.dailyActivities ? combineDailyToWeeklyText(r.dailyActivities) : r.activities,
        r.instruction, r.school, r.department, r.dateFrom, r.dateTo, Number(r.hours) || 0]
        .map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()).join('\n');
    return blatt(a) !== blatt(b);
}
