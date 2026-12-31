// ═══ BH-PDF-MODAL ═══
// Dialog „Als PDF speichern“: Vorlage, Kammer und Vordruck, Angaben, Vorschau, Drucken.
// Die Vorschau IST das PDF: dieselbe Zeichenfunktion wie der Export (pdfWocheZeichnen in
// bh-pdf-export.js), gerendert mit pdf.js. Bis v10.2.2 war sie ein nachgebautes HTML-Bild und zeigte
// Tätigkeiten nach 65 Zeichen gekappt, keine Formatierung und nie das Deckblatt.

let _pdfCurrentId = null;       // offene Einzelwoche; null = mehrere
let _pdfAuswahl = null;         // ids der in der Liste markierten Wochen; null = alle fertigen
let _pdfCurrentStyle = 'form';
let _pdfKonto = [];             // fertige Wochen, die nur im Betriebskonto liegen (pdfKontoWochen)
let _pdfKontoLauf = 0;
let _pdfBlatt = 0;              // welche Woche aus pdfUmfang() auf dem Tisch liegt
let _pdfLauf = 0;               // laufende Nummer: ein überholter Lauf zeichnet nichts mehr
let _pdfTimer = 0;
const _pdfMiniLauf = {};       // dasselbe je Vorlage fuer die Miniaturen
let _pdfFokusVorher = null;
let _pdfScrollVorher = '';

const PDF_VORLAGEN = ['form', 'klassisch', 'klar', 'clean'];

const pdfEl = id => document.getElementById(id);
const pdfWert = id => (pdfEl(id)?.value || '').trim();
const pdfNachDatum = (a, b) => new Date(a.dateFrom || 0) - new Date(b.dateFrom || 0);

// Welche Wochen kommen ins PDF? Markierte Wochen immer, auch Entwürfe: die hat jemand ausgesucht.
// „Alle“ meint die fertigen.
function pdfUmfang() {
    if (_pdfAuswahl) return reports.filter(r => _pdfAuswahl.includes(r.id)).sort(pdfNachDatum);
    if (_pdfCurrentId) return reports.filter(r => r.id === _pdfCurrentId).slice(0, 1);
    return [...reports, ..._pdfKonto].filter(r => r.status === 'complete' || r.status === 'signed').sort(pdfNachDatum);
}

// Der IHK-Import legte den Ausbildungsbeginn als 01.09.2025 ab. Ein Datumsfeld nimmt nur 2025-09-01,
// blieb leer und schrieb die Leere beim Oeffnen zurueck.
function pdfIsoDatum(wert) {
    const teile = String(wert || '').trim().split('.');
    return teile.length === 3 ? `${teile[2]}-${teile[1].padStart(2, '0')}-${teile[0].padStart(2, '0')}` : String(wert || '');
}

// id = eine Woche, null = alle fertigen; auswahl = mehrere bestimmte Wochen.
function openPDFModal(id, auswahl) {
    _pdfAuswahl = auswahl && auswahl.length > 1 ? [...auswahl] : null;
    _pdfCurrentId = _pdfAuswahl ? null : (id || (auswahl && auswahl[0]) || null);
    _pdfBlatt = 0;
    _pdfKonto = [];
    bhMess('pdf_offen', { einzeln: !!_pdfCurrentId });

    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('pdf_personal_cfg') || '{}') || {}; } catch (e) { saved = {}; }
    const setze = { pdfAzubiName: 'name', pdfBetrieb: 'betrieb', pdfAusbilder: 'ausbilder', pdfBeruf: 'beruf', pdfHeftNr: 'heftNr', pdfAdresse: 'adresse', pdfFachrichtung: 'fachrichtung', pdfBeginn: 'beginn', pdfEnde: 'ende' };
    saved.beginn = pdfIsoDatum(saved.beginn);
    saved.ende = pdfIsoDatum(saved.ende);
    for (const feld in setze) pdfEl(feld).value = saved[setze[feld]] || '';

    const liste = pdfUmfang();
    const einzeln = _pdfCurrentId ? liste[0] : null;
    if (einzeln && !saved.beruf && einzeln.department) pdfEl('pdfBeruf').value = einzeln.department;

    // 'ihk' und 'modern' gab es bis v8.1.1 — gespeicherte Wahl auf die Nachfolger heben.
    const alt = { ihk: 'klassisch', modern: 'klar' }[saved.style] || saved.style;
    _pdfCurrentStyle = PDF_VORLAGEN.includes(alt) ? alt : 'form';
    populateIhkSelects(saved.kammer, saved.formular);
    pdfSchalterSetzen(pdfEl('pdfOptCover'), !!saved.cover);
    syncPDFPanels();

    // Ausgefüllt reicht eine Zeile; fehlt etwas Wichtiges, stehen die Felder offen.
    pdfEl('pdfAngaben').open = !(pdfWert('pdfAzubiName') && pdfWert('pdfBetrieb'));

    _pdfDialogNr++;
    _pdfExportLauf++;       // ein noch laufendes Sammel-PDF fasst diesen Dialog nicht mehr an
    pdfExportSperre(false);
    pdfKopfZeichnen(liste, einzeln);
    updateFormNote();
    pdfEl('pdfTisch').classList.remove('is-ganz');
    pdfGanzText(false);
    pdfEl('pdfDocPreview').replaceChildren(pdfLeeresBlatt());
    document.querySelectorAll('.pdf-mini').forEach(m => m.replaceChildren());

    if (!pdfEl('pdfModal').classList.contains('active')) {
        _pdfFokusVorher = document.activeElement;
        _pdfScrollVorher = document.body.style.overflow;    // darunter kann die Wochenansicht offen sein
    }
    pdfEl('pdfModal').classList.add('active');
    document.body.style.overflow = 'hidden';
    pdfEl('pdfDialog').focus({ preventScroll: true });
    _savePDFPersonalCfg();
    pdfVorschauZeichnen().then(() => pdfMiniaturen(PDF_VORLAGEN));
    if (!_pdfAuswahl && !_pdfCurrentId) pdfKontoNachladen(++_pdfKontoLauf);
}

async function pdfKontoNachladen(lauf) {
    let wochen = [];
    try { wochen = await pdfKontoWochen(); } catch (e) { console.warn('PDF, Betriebskonto:', e); }
    // Laeuft schon ein Export, bleibt der Dialog bei dem, was gerade gespeichert wird.
    if (!wochen.length || lauf !== _pdfKontoLauf || pdfEl('pdfExportBtn').classList.contains('is-laeuft')) return;
    const offen = pdfUmfang()[_pdfBlatt];
    _pdfKonto = wochen;
    const liste = pdfUmfang();
    _pdfBlatt = Math.max(0, liste.indexOf(offen));
    pdfKopfZeichnen(liste, null);
    updateFormNote();
    pdfVorschauZeichnen().then(() => pdfMiniaturen(PDF_VORLAGEN));
}

function closePDFModal() {
    _savePDFPersonalCfg();
    clearTimeout(_pdfTimer);
    _pdfLauf++;
    _pdfKontoLauf++;
    PDF_VORLAGEN.forEach(s => { _pdfMiniLauf[s] = (_pdfMiniLauf[s] || 0) + 1; });
    pdfDruckAufraeumen();
    _pdfDialogNr++;
    if (!pdfEl('pdfModal').classList.contains('active')) return;
    pdfEl('pdfModal').classList.remove('active');
    document.body.style.overflow = _pdfScrollVorher;
    if (_pdfFokusVorher && _pdfFokusVorher.isConnected) _pdfFokusVorher.focus({ preventScroll: true });
    _pdfFokusVorher = null;
}

// Tab bleibt im Dialog: dahinter liegt die ganze Seite.
document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !pdfEl('pdfModal')?.classList.contains('active')) return;
    const ziele = [...pdfEl('pdfDialog').querySelectorAll('button, input, select, summary, [tabindex="0"]')]
        .filter(z => !z.disabled && z.getClientRects().length);
    const drin = pdfEl('pdfDialog').contains(document.activeElement);
    const rand = e.shiftKey ? ziele[0] : ziele[ziele.length - 1];
    if (drin && document.activeElement !== rand && !(e.shiftKey && document.activeElement === pdfEl('pdfDialog'))) return;
    e.preventDefault();
    (e.shiftKey ? ziele[ziele.length - 1] : ziele[0]).focus();
});

function pdfKopfZeichnen(liste, einzeln) {
    const n = liste.length;
    const kw = pdfEl('pdfKw');
    kw.hidden = !einzeln;
    if (einzeln) {
        kw.textContent = L('KW ', 'CW ') + einzeln.week;
        pdfEl('pdfModalSubtitle').textContent = `${formatDate(einzeln.dateFrom)} – ${formatDate(einzeln.dateTo)}`;
    } else if (_pdfAuswahl) {
        pdfEl('pdfModalSubtitle').textContent = L(`${n} ausgewählte Wochen in einem PDF`, `${n} selected weeks in one PDF`);
    } else {
        pdfEl('pdfModalSubtitle').textContent = n === 0 ? L('Noch keine Woche ist fertig', 'No week is finished yet')
            : n === 1 ? L('Deine fertige Woche', 'Your finished week')
                : L(`Alle ${n} fertigen Wochen in einem PDF`, `All ${n} finished weeks in one PDF`);
        const k = _pdfKonto.length;
        if (k) pdfEl('pdfModalSubtitle').textContent += L(`, ${k} davon aus deinem Betriebskonto`, `, ${k} of them from your company account`);
    }
    const mehrere = n > 1;
    pdfEl('pdfBlaettern').hidden = !mehrere;
    pdfEl('pdfNurDieseBtn').hidden = !mehrere;
    pdfEl('pdfDocPreview').classList.toggle('is-stapel', mehrere);
    pdfEl('pdfExportBtn').disabled = !n;
    pdfEl('pdfDruckBtn').disabled = !n;
    pdfHauptknopfText();
    pdfStandZeichnen(liste);
}

function pdfHauptknopfText(text) {
    const n = pdfUmfang().length;
    pdfEl('pdfExportText').textContent = text
        || (n > 1 ? L(`${n} Wochen herunterladen`, `Download ${n} weeks`) : L('Herunterladen', 'Download'));
}

function pdfStandZeichnen(liste) {
    if (liste.length < 2) return;
    const kw = L('KW ', 'CW ') + liste[_pdfBlatt].week;
    pdfEl('pdfBlattStand').textContent = `${kw}, ${_pdfBlatt + 1} ${L('von', 'of')} ${liste.length}`;
    pdfEl('pdfNurDieseBtn').textContent = L('Nur ', 'Only ') + kw;
    pdfEl('pdfZurueck').disabled = _pdfBlatt === 0;
    pdfEl('pdfVor').disabled = _pdfBlatt === liste.length - 1;
}

function pdfBlaettern(schritt) {
    const liste = pdfUmfang();
    _pdfBlatt = Math.max(0, Math.min(liste.length - 1, _pdfBlatt + schritt));
    pdfStandZeichnen(liste);
    pdfEl('pdfDocPreview').scrollTop = 0;
    pdfEl('pdfDocPreview').classList.add('is-wechsel');     // das alte Blatt gehoert nicht mehr zur Beschriftung
    pdfVorschauZeichnen();
}

function selectPDFStyle(style) {
    _pdfCurrentStyle = style;
    syncPDFPanels();
    updatePDFPreview();
}

function pdfSchalterSetzen(el, an) {
    el.classList.toggle('on', an);
    el.setAttribute('aria-checked', String(an));
}

function togglePDFOpt(el) {
    pdfSchalterSetzen(el, !el.classList.contains('on'));
    syncPDFPanels();
    updatePDFPreview();
    pdfMiniaturen(PDF_VORLAGEN);
}

// ── IHK-VORDRUCK: Kammer- und Formularauswahl ───────────────────────

function isFormStyle() { return _pdfCurrentStyle === 'form'; }

function populateIhkSelects(kammerId, formId) {
    const kSel = pdfEl('pdfKammer');
    if (!kSel || typeof IHK_KAMMERN === 'undefined') return;
    kSel.innerHTML = IHK_KAMMERN.map(k =>
        `<option value="${k.id}">${escapeHtml(k.name)}</option>`).join('');
    kSel.value = IHK_KAMMERN.some(k => k.id === kammerId) ? kammerId : 'dihk';
    fillFormularSelect(formId);
}

function fillFormularSelect(formId) {
    const kammer = getIhkKammer(pdfEl('pdfKammer').value);
    const fSel = pdfEl('pdfFormular');
    fSel.innerHTML = kammer.forms.map(id =>
        `<option value="${id}">${escapeHtml(ihkFormLabel(id))}</option>`).join('');
    fSel.value = kammer.forms.includes(formId) ? formId : kammer.forms[0];
    updateFormNote();
}

function onPDFKammerChange() {
    fillFormularSelect(pdfEl('pdfFormular').value);
    onPDFFormularChange();
}

function onPDFFormularChange() {
    updateFormNote();
    updatePDFPreview();
    pdfMiniaturen(['form']);
}

// Der Hinweis unter der Auswahl sagt, ob der Vordruck dieser Kammer
// wirklich geprueft wurde. Alles andere waere eine Genauigkeit
// vorgetaeuscht, die nicht dahintersteckt.
function updateFormNote() {
    const note = pdfEl('pdfFormNote');
    if (!note) return;
    const kammer = getIhkKammer(pdfEl('pdfKammer').value);
    const formId = pdfEl('pdfFormular').value;
    if (!IHK_FORMS[formId]) { note.textContent = ''; return; }
    const ohneTage = IHK_FORMS[formId].cadence === 'daily' && pdfUmfang().some(r => r.mode !== 'daily');
    note.textContent = (ohneTage ? L('Wochentexte ohne einzelne Tage stehen auf diesem Tagesblatt unten in der Zeile „Woche“. Auf dem Wochenblatt passen sie besser. ',
        'Weekly texts without separate days go into the “Woche” row at the bottom of this daily form. The weekly form suits them better. ') : '') + `${ihkFormHint(formId)}. ` + (kammer.verified
        ? L('Feldnamen wörtlich aus dem Vordruck dieser Kammer.', 'Field names taken verbatim from this chamber’s form.')
        : L('Den Vordruck dieser Kammer haben wir nicht einzeln geprüft. Hier gilt das DIHK-Muster, das die meisten Kammern unverändert ausgeben. Weicht deiner ab, wähle oben einen anderen.',
            'We have not checked this chamber’s own form individually. The DIHK standard applies here, which most chambers hand out unchanged. If yours differs, pick another one above.'));
}

// Blendet ein, was zur gewaehlten Vorlage gehoert. Beim amtlichen
// Vordruck bestimmt das Formular selbst, ob es Stunden-Spalte,
// Unterschriften und Fusszeile gibt — die freien Schalter waeren dort
// wirkungslos und damit irrefuehrend.
function syncPDFPanels() {
    const form = isFormStyle();
    document.querySelectorAll('.pdf-vorlage').forEach(k =>
        k.setAttribute('aria-pressed', String(k.dataset.style === _pdfCurrentStyle)));
    pdfEl('pdfKammerSection').hidden = !form;
    pdfEl('pdfOptFormList').hidden = !form;
    pdfEl('pdfOptStyleList').hidden = form;
    pdfEl('pdfCoverSection').hidden = !pdfEl('pdfOptCover').classList.contains('on');
}

function _savePDFPersonalCfg() {
    const v = id => pdfEl(id)?.value || '';
    const cfg = {
        name: v('pdfAzubiName'),
        betrieb: v('pdfBetrieb'),
        ausbilder: v('pdfAusbilder'),
        beruf: v('pdfBeruf'),
        heftNr: v('pdfHeftNr'),
        adresse: v('pdfAdresse'),
        fachrichtung: v('pdfFachrichtung'),
        beginn: v('pdfBeginn'),
        ende: v('pdfEnde'),
        style: _pdfCurrentStyle,
        kammer: v('pdfKammer'),
        formular: v('pdfFormular'),
        cover: !!pdfEl('pdfOptCover')?.classList.contains('on')
    };
    // Voller Speicher darf den Dialog nicht festhalten: das hier laeuft auch beim Schliessen.
    try { localStorage.setItem('pdf_personal_cfg', JSON.stringify(cfg)); } catch (e) { console.warn('PDF-Angaben nicht gemerkt:', e); }
    pdfEl('pdfAngabenKurz').textContent = [cfg.name, cfg.betrieb].map(t => t.trim()).filter(Boolean).join(', ');
}

// Alles, was das Zeichnen aus dem Dialog braucht, einmal gelesen.
function pdfStandLesen() {
    const an = id => pdfEl(id).classList.contains('on');
    return {
        stil: _pdfCurrentStyle, formular: pdfWert('pdfFormular') || 'dihk-w', deckblatt: an('pdfOptCover'),
        name: pdfWert('pdfAzubiName'), betrieb: pdfWert('pdfBetrieb'), ausbilder: pdfWert('pdfAusbilder'), beruf: pdfWert('pdfBeruf'),
        adresse: pdfWert('pdfAdresse'), fachrichtung: pdfWert('pdfFachrichtung'), heftNr: pdfWert('pdfHeftNr'),
        beginn: pdfWert('pdfBeginn'), ende: pdfWert('pdfEnde'),
        optSig: an('pdfOptSig'), optSchool: an('pdfOptSchool'), optFooter: an('pdfOptFooter'), optHours: an('pdfOptHours')
    };
}

// Kopfwerte aus dem PDF-Dialog; die Abbildung Bericht → Vordruck-Bloecke steht
// EINMAL in ihk-formulare.js (ihkCtxAusBericht), die /ausbilder/ fuer das
// Gesamt-PDF genauso nutzt.
function buildIhkCtx(report, stand) {
    return ihkCtxAusBericht(report, { ...stand, bereich: stand.beruf });
}

function currentIhkModel(report, stand) {
    const model = buildIhkFormModel(stand.formular, buildIhkCtx(report, stand));
    if (!stand.deckblatt) model.cover = null;
    return model;
}

// ── VORSCHAU ────────────────────────────────────────────────────────

function updatePDFPreview() {
    _savePDFPersonalCfg();
    clearTimeout(_pdfTimer);
    _pdfTimer = setTimeout(pdfVorschauZeichnen, 140);   // beim Tippen nicht je Buchstabe ein PDF
}

function pdfLeeresBlatt(text) {
    const blatt = document.createElement('div');
    blatt.className = 'pdf-blatt';
    if (text) {
        const p = document.createElement('p');
        p.className = 'pdf-blatt-text';
        p.textContent = text;
        blatt.appendChild(p);
    }
    return blatt;
}

// Seiten einer Woche als Canvas. breite in CSS-Pixeln.
async function pdfSeiten(report, stil, deckblatt, breite, nurErste) {
    const stand = { ...pdfStandLesen(), stil };
    const pdfjs = await ladePdfjs();
    const doc = new jspdf.jsPDF('p', 'mm', 'a4');
    pdfWocheZeichnen(doc, report, stand, deckblatt);
    const pdf = await pdfjs.getDocument({ data: doc.output('arraybuffer'), isEvalSupported: false }).promise;
    try {
        const seiten = [];
        for (let i = 1; i <= (nurErste ? 1 : pdf.numPages); i++) {
            const seite = await pdf.getPage(i);
            const dichte = Math.max(window.devicePixelRatio || 1, 2);
            const viewport = seite.getViewport({ scale: breite * dichte / seite.getViewport({ scale: 1 }).width });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await seite.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            canvas.setAttribute('aria-hidden', 'true');
            // Ein Bild kann ein Screenreader nicht lesen: der Text der Seite kommt aus demselben PDF dazu.
            if (!nurErste) canvas.mwlText = (await seite.getTextContent()).items.map(t => t.str + (t.hasEOL ? '\n' : ' ')).join('').trim();
            seiten.push(canvas);
        }
        return seiten;
    } finally { pdf.destroy(); }
}

async function pdfVorschauZeichnen() {
    const lauf = ++_pdfLauf;
    const tisch = pdfEl('pdfDocPreview');
    const report = pdfUmfang()[_pdfBlatt];
    pdfEl('pdfGanz').hidden = !report;
    if (!report) {
        tisch.replaceChildren(pdfLeeresBlatt(L('Hier liegt deine erste Woche, sobald sie auf „Vollständig“ steht. Einen Entwurf speicherst du über den PDF-Knopf in der Wochenliste.',
            'Your first week appears here once it is marked “Complete”. To save a draft, use the PDF button in the list of weeks.')));
        return;
    }
    try {
        const breite = tisch.firstElementChild?.clientWidth || 480;
        const seiten = await pdfSeiten(report, _pdfCurrentStyle, _pdfBlatt === 0, breite);
        if (lauf !== _pdfLauf) return;
        tisch.replaceChildren(...seiten.map(c => {
            const blatt = pdfLeeresBlatt();
            blatt.appendChild(c);
            const text = document.createElement('p');
            text.className = 'rm-vh';
            text.translate = false;
            text.textContent = c.mwlText;
            blatt.appendChild(text);
            return blatt;
        }));
        tisch.classList.remove('is-wechsel');
    } catch (e) {
        if (lauf !== _pdfLauf) return;
        console.warn('PDF-Vorschau:', e);
        tisch.classList.remove('is-wechsel');
        tisch.replaceChildren(pdfLeeresBlatt(L('Die Vorschau lädt gerade nicht. Herunterladen geht trotzdem.',
            'The preview is not loading right now. Downloading still works.')));
    }
}

// Die vier Vorlagen klein, mit der eigenen Woche. Fehlt pdf.js, bleiben leere Blätter stehen — die
// Namen darunter reichen zum Wählen, und die große Vorschau sagt schon, was los ist.
async function pdfMiniaturen(stile) {
    const report = pdfUmfang()[0];
    if (!report) return;
    const lauf = {};
    stile.forEach(s => { lauf[s] = _pdfMiniLauf[s] = (_pdfMiniLauf[s] || 0) + 1; });
    for (const stil of stile) {
        if (lauf[stil] !== _pdfMiniLauf[stil]) continue;
        const halter = document.querySelector(`.pdf-vorlage[data-style="${stil}"] .pdf-mini`);
        try {
            const [seite] = await pdfSeiten(report, stil, false, halter.clientWidth || 72, true);
            if (lauf[stil] === _pdfMiniLauf[stil]) halter.replaceChildren(seite);
        } catch (e) { return; }
    }
}

function pdfGanzText(offen) {
    pdfEl('pdfGanz').textContent = offen ? L('Blatt einklappen', 'Collapse sheet') : L('Ganzes Blatt zeigen', 'Show whole sheet');
    pdfEl('pdfGanz').setAttribute('aria-expanded', String(offen));
}
function pdfBlattAufklappen() {
    pdfGanzText(pdfEl('pdfTisch').classList.toggle('is-ganz'));
}

// ── AUSGABE ─────────────────────────────────────────────────────────

function executePDFExport() {
    _savePDFPersonalCfg();
    const liste = pdfUmfang();
    if (!liste.length) {
        showToast(L('Noch keine Woche ist fertig.', 'No week is finished yet.'), 'info');
        return;
    }
    if (_pdfCurrentId) exportReportPDFCore(liste[0]);
    else exportBulkPDFCore();
}

// Bei mehreren Wochen: nur die, die gerade auf dem Tisch liegt.
function executePDFExportWoche() {
    _savePDFPersonalCfg();
    const report = pdfUmfang()[_pdfBlatt];
    if (report) exportReportPDFCore(report);
}

// Druckt das PDF, nicht die Webseite: window.print() brachte bis v10.2.2 die Berichtsheft-Seite mit
// dem Dialog darüber aufs Papier.
let _pdfDialogNr = 0;       // jedes Öffnen und Schließen: ein Druck von vorher startet dann nicht mehr
async function pdfDrucken() {
    _savePDFPersonalCfg();
    const dialog = _pdfDialogNr;
    const doc = await pdfDocHolen();
    if (!doc || dialog !== _pdfDialogNr) return;
    document.getElementById('pdfDruckRahmen')?.remove();
    // Handy und Tablet zeigen kein PDF in einem Rahmen, dort bliebe der Knopf ohne Wirkung.
    if (navigator.pdfViewerEnabled === false || matchMedia('(pointer: coarse)').matches) return pdfDruckenAlsBilder(doc);
    const rahmen = document.createElement('iframe');
    rahmen.id = 'pdfDruckRahmen';
    rahmen.title = L('Druckansicht', 'Print view');
    // Nicht display:none — Firefox druckt einen ausgeblendeten Rahmen nicht.
    rahmen.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    const url = URL.createObjectURL(doc.output('blob'));
    rahmen.onload = () => {
        if (dialog !== _pdfDialogNr) { rahmen.remove(); URL.revokeObjectURL(url); return; }
        rahmen.contentWindow.focus();
        rahmen.contentWindow.print();
        // Die Adresse bleibt, solange der Druckdialog sie noch lesen kann.
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
    rahmen.src = url;
    document.body.appendChild(rahmen);
    bhMess('pdf_druck', { einzeln: !!_pdfCurrentId });
}

// Drucken ohne eingebauten PDF-Betrachter (Android, iOS): dieselben PDF-Seiten als Bilder in einen
// Behälter, den nur der Druck zeigt, dann window.print(). Gemessen am 31.12.2026 in der Android-App:
// window.print() öffnet dort den Druckdialog des Systems. Nacheinander gezeichnet und sofort als Bild
// abgelegt: fünfzig offene Zeichenflächen in Druckgröße brauchen über 500 MB.
let _pdfDruckAdressen = [];
function pdfDruckAufraeumen() {
    document.getElementById('pdfDruckSeiten')?.remove();
    document.documentElement.classList.remove('druckt-heft');
    _pdfDruckAdressen.forEach(u => URL.revokeObjectURL(u));
    _pdfDruckAdressen = [];
}
async function pdfDruckenAlsBilder(doc) {
    pdfDruckAufraeumen();
    const lauf = _pdfExportLauf, dialog = _pdfDialogNr;
    pdfExportSperre(true);
    const halter = document.createElement('div');
    halter.id = 'pdfDruckSeiten';
    halter.setAttribute('aria-hidden', 'true');
    let pdf = null;
    try {
        const pdfjs = await ladePdfjs();
        pdf = await pdfjs.getDocument({ data: doc.output('arraybuffer'), isEvalSupported: false }).promise;
        const canvas = document.createElement('canvas');
        // Im Arbeitsspeicher statt auf der Grafikkarte: dort kamen im Emulator Seiten leer zurueck.
        const stift = canvas.getContext('2d', { willReadFrequently: true });
        for (let i = 1; i <= pdf.numPages; i++) {
            if (dialog !== _pdfDialogNr) return;
            if (pdf.numPages > 1) pdfHauptknopfText(L(`Seite ${i} von ${pdf.numPages}`, `Page ${i} of ${pdf.numPages}`));
            const seite = await pdf.getPage(i);
            const viewport = seite.getViewport({ scale: 200 / 72 });    // 200 dpi
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await seite.render({ canvasContext: stift, viewport }).promise;
            const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
            const bild = new Image();
            bild.src = URL.createObjectURL(blob);
            _pdfDruckAdressen.push(bild.src);
            await bild.decode();
            halter.appendChild(bild);
        }
        if (dialog !== _pdfDialogNr) return;
        document.body.appendChild(halter);
        document.documentElement.classList.add('druckt-heft');
        bhMess('pdf_druck', { einzeln: !!_pdfCurrentId });
        window.print();
    } catch (e) {
        console.warn('Drucken:', e);
        pdfDruckAufraeumen();
        showToast(L('Drucken geht hier gerade nicht. Lade das PDF herunter und drucke es aus der Dateien-App.',
            'Printing is not available here right now. Download the PDF and print it from your files app.'), 'error');
    } finally {
        if (pdf) pdf.destroy();
        if (lauf === _pdfExportLauf) pdfExportSperre(false);
    }
}
