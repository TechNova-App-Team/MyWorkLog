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

// Noch nie gewählt: dann gilt online, und der Umschalter macht einmal auf sich aufmerksam.
function bhAbgabeOffen() {
    try { return !localStorage.getItem(BH_ABGABE_KEY); }
    catch (e) { return false; }
}

// ort: wo umgestellt wurde ('leiste', 'betrieb', sonst der Freigabe-Dialog). Auf dem Zettel und im
// Menü ist die Änderung direkt zu sehen, eine Meldung dazu wäre doppelt.
function bhPapierSetzen(an, ort) {
    const vorher = bhPapier();
    try { localStorage.setItem(BH_ABGABE_KEY, an ? 'papier' : 'online'); }
    catch (e) { showToast(L('Nicht gespeichert. Der Speicher deines Browsers ist gesperrt.', 'Not saved. Your browser storage is blocked.'), 'error'); return; }
    if (ort !== 'leiste') bhZettelZu = true;   // woanders beantwortet, die Frage auf dem Zettel ist erledigt
    if (vorher === !!an) { bhPapierLeiste(); return; }
    bhMess(an ? 'papier_an' : 'papier_aus', { ort: ort || 'freigabe' });
    updateUI();
    if (typeof b2bKarteNeu === 'function') b2bKarteNeu();
    if (ort) return;
    showToast(an
        ? L('Umgestellt auf Papier. Drucken und abhaken kannst du oben unter „Betrieb“.',
            'Switched to paper. You can print and tick off weeks under “Company” at the top.')
        : L('Umgestellt auf online', 'Switched to online'), 'success');
}

// „Dein Betrieb unterschreibt [Online | Auf Papier]“: derselbe Umschalter auf dem Zettel und
// im Menü „Betrieb“. Der Schriftzug am Papier ist das Einzige, was sich bewegt (einmal, uebersicht.css).
function bhAbgabeWahl(ort) {
    const papier = bhPapier();
    const knopf = (an, inhalt) => `<button type="button" aria-pressed="${papier === an}" onclick="bhPapierSetzen(${an}, '${ort}')">${inhalt}</button>`;
    return `<div class="bh-wahl-feld"><span class="bh-wahl-t" id="bhWahl-${ort}">${L('Dein Betrieb unterschreibt', 'Your company signs')}</span>` +
        `<div class="bh-wahl" role="group" aria-labelledby="bhWahl-${ort}">` +
        knopf(false, `<span>${L('Online', 'Online')}</span>`) +
        knopf(true, `<span>${L('Auf Papier', 'On paper')}</span><svg class="bh-wahl-zug" viewBox="0 0 38 16" aria-hidden="true"><path pathLength="1" d="M2 12C4.5 6 7.5 1.8 9 2.4c1.7.7-2.6 10.6-.7 10.9 1.7.3 3.6-6.4 5.2-6.2 1.4.2-.9 5.3.7 5.5 1.6.2 2.6-4 4.1-3.9 1.3.1-.2 3.5 1.5 3.6 1.9.1 2.7-3.1 4.5-3 1.5.1.3 2.7 2.2 2.6 2.7-.1 5-2.2 9.5-3.6"/></svg>`) +
        '</div></div>';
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

const bhWartetText = (liste) => liste.length === 1
    ? L('1 Woche wartet auf Unterschrift', '1 week is waiting for a signature')
    : L(`${liste.length} Wochen warten auf Unterschrift`, `${liste.length} weeks are waiting for a signature`);

function bhWartetKws(liste) {
    const kws = liste.map(r => L('KW ', 'Week ') + hfKwText(r.week, r.dateFrom));
    return (kws.length > 6 ? kws.slice(0, 5).concat(L(`und ${kws.length - 5} weitere`, `and ${kws.length - 5} more`)) : kws).join(', ');
}

// ── Zettel in der Bühne ──
// Fragt EINMAL, wie der Betrieb unterschreibt, sobald eine fertige Woche wartet: im Menü allein fand
// die Wahl niemand. Danach kommt er nie wieder, sonst läge er bei jeder liegen gebliebenen Woche da
// (Nutzer, 31.12.2026). Nach der Wahl bleibt er bis zum X oder Neuladen stehen, damit man sieht, was
// sich geändert hat. Alles, was er kann, steht dauerhaft im Menü „Betrieb“ (bhPapierMenue).
// Das Gerüst bleibt stehen, sonst glitte der Umschalter nicht und verlöre den Fokus.
let bhZettelZu = false;

function bhPapierLeiste() {
    bhPapierMenue();
    const el = document.getElementById('hfPapier');
    if (!el) return;
    const liste = bhBetriebVerbunden() ? [] : bhPapierOffen();
    if (!bhAbgabeOffen() && (!liste.length || !el.firstElementChild)) bhZettelZu = true;
    el.hidden = bhZettelZu || !liste.length;
    if (el.hidden) return;
    if (!el.firstElementChild) {
        const zu = L('Hinweis schließen', 'Close notice');
        el.innerHTML = '<div class="hf-papier-blatt"><div class="hf-papier-kopf"><div class="hf-papier-text"></div>' + bhAbgabeWahl('leiste') + '</div>' +
            '<div class="hf-papier-fuss"><p></p><div class="hf-papier-knoepfe"></div></div>' +
            `<button type="button" class="hf-papier-x" title="${zu}" aria-label="${zu}" onclick="bhZettelSchliessen()"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-x"/></svg></button></div>`;
        bhWahlZeigen(el);
    }
    const papier = bhPapier(), eine = liste.length === 1;
    el.querySelectorAll('.bh-wahl button').forEach((b, i) => b.setAttribute('aria-pressed', String(papier === !!i)));
    el.classList.toggle('ist-offen', bhAbgabeOffen());

    el.querySelector('.hf-papier-text').innerHTML = `<b>${escapeHtml(bhWartetText(liste))}</b><span>${escapeHtml(bhWartetKws(liste))}</span>`;
    el.querySelector('.hf-papier-fuss p').textContent = papier
        ? L('Umgestellt. Drucken, abhaken und zurückstellen geht jederzeit auch oben unter „Betrieb“.',
            'Switched. You can print, tick off and switch back at any time under “Company” at the top.')
        : L('Dein Ausbilder öffnet einen Link und zeichnet dort ab, ohne Konto. Umstellen geht jederzeit oben unter „Betrieb“.',
            'Your trainer opens a link and signs off there, no account needed. You can switch at any time under “Company” at the top.');
    el.querySelector('.hf-papier-knoepfe').innerHTML = papier
        ? `<button type="button" class="hf-papier-k" data-tut="drucken" onclick="bhPapierDrucken()"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-file"/></svg><span>${L('Drucken', 'Print')}</span></button>` +
          `<button type="button" class="hf-papier-k is-leise" data-tut="abhaken" onclick="bhPapierAbhaken(bhPapierOffen().map(r => r.id))"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-pen"/></svg><span>${eine
              ? L('Ist unterschrieben', 'Is signed') : L('Alle sind unterschrieben', 'All are signed')}</span></button>`
        : `<button type="button" class="hf-papier-k" data-tut="link" data-mess="unterschrift_link" onclick="bhLinkSchicken()"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-link"/></svg><span>${L('Link schicken', 'Send link')}</span></button>`;
}

// Ohne Wahl geschlossen heißt: Es bleibt bei online. Der Fokus geht dorthin, wo es weitergeht.
function bhZettelSchliessen() {
    bhZettelZu = true;
    if (bhAbgabeOffen()) try { localStorage.setItem(BH_ABGABE_KEY, 'online'); } catch (e) { /* dann nur bis zum Neuladen */ }
    bhMess('papier_zettel_zu', { wahl: bhPapier() ? 'papier' : 'online' });
    bhPapierLeiste();
    const menue = document.getElementById('b2bCard') && document.getElementById('b2bCard').closest('details');
    if (menue) menue.querySelector('summary').focus({ preventScroll: true });
}

// Im Menü „Betrieb“ (zeigePapier in bh-b2b-ui.js), solange auf Papier unterschrieben wird.
function bhPapierMenue() {
    const el = document.getElementById('b2bPapier');
    if (!el) return;
    const liste = bhPapierOffen();
    el.innerHTML = !liste.length
        ? `<span>${L('Gerade wartet keine fertige Woche auf eine Unterschrift.', 'No finished week is waiting for a signature right now.')}</span>`
        : `<b>${escapeHtml(bhWartetText(liste))}</b><span>${escapeHtml(bhWartetKws(liste))}</span><div class="b2b-actions">` +
          `<button type="button" class="btn btn-primary" data-tut="drucken" onclick="bhPapierDrucken()"><svg class="icon" aria-hidden="true"><use href="#i-file"/></svg><span>${L('Drucken', 'Print')}</span></button>` +
          `<button type="button" class="btn btn-secondary" data-tut="abhaken" onclick="bhPapierAbhaken(bhPapierOffen().map(r => r.id))"><svg class="icon" aria-hidden="true"><use href="#i-pen"/></svg><span>${liste.length === 1
              ? L('Ist unterschrieben', 'Is signed') : L('Alle sind unterschrieben', 'All are signed')}</span></button></div>`;
}

// Der Schriftzug schreibt sich erst, wenn der Zettel wirklich zu sehen ist.
function bhWahlZeigen(el) {
    if (typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver((e) => {
        if (!e.some(x => x.isIntersecting)) return;
        io.disconnect();
        el.classList.add('ist-gesehen');
    }, { threshold: 0.6 });
    io.observe(el);
}

// Wer den Link nimmt, hat sich für online entschieden.
function bhLinkSchicken() {
    const ids = bhPapierOffen().map(r => r.id);
    if (!ids.length) return;
    if (bhAbgabeOffen()) bhPapierSetzen(false, 'leiste');
    openFreigabeModalFuer(ids);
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
// Text geändert, entscheidet der Azubi bei einer Papierwoche, ob neu gedruckt wird.
// Bei der IHK abgezeichnet oder Betrieb verbunden: keine Wahl. „Bleibt unterschrieben“ ließ den neuen Text
// bis v10.9.3 als „Bei der IHK abgezeichnet“ beim Ausbilder stehen, und niemand sah ihn an.
// false = nicht speichern, der Azubi bleibt im Formular.
async function bhPapierBeimSpeichern(neu, alt, still) {
    // Betrieb verbunden, während das Formular offen war: ab da zeichnet der Ausbilder ab.
    if (neu.status === 'signed' && bhBetriebVerbunden() && !(alt && alt.status === 'signed')) neu.status = 'complete';
    if (neu.status !== 'signed') return;
    const am = document.getElementById('reportPapierAm');
    if (alt && alt.status === 'signed' && alt.ihkSigned) { neu.ihkSigned = true; if (alt.source) neu.source = alt.source; }
    else if (am && am.value) neu.papierAm = am.value;
    const art = bhUnterschriftArt(alt);
    if (!['papier', 'ihk'].includes(art) || !bhBlattGeaendert(alt, neu)) return;
    if (art === 'ihk' || bhBetriebVerbunden()) {
        const weiter = still || await bhConfirm({
            title: L('Neue Unterschrift nötig', 'New signature needed'),
            text: (art === 'ihk' ? L('Die IHK hat den bisherigen Text abgezeichnet.', 'The IHK signed off the previous text.')
                : L('Unterschrieben ist der bisherige Text.', 'The signature is for the previous text.')) + ' ' +
                L('Wenn du die Änderung speicherst, wartet die Woche wieder auf eine Unterschrift.', 'If you save the change, the week waits for a signature again.'),
            confirmText: L('Änderung speichern', 'Save change'),
            cancelText: L('Zurück', 'Back'),
            danger: false
        });
        if (!weiter) return false;
        bhPapierLoesen(neu);
        return;
    }
    if (still) return;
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
