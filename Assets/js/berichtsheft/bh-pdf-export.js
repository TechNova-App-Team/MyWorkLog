// ═══ BH-PDF-EXPORT ═══
// Die eigentliche PDF-Erzeugung mit jsPDF — Einzelbericht, Sammelexport,
// Jahres-Zusammenfassung.
// jsPDF-Standardschriften koennen nur WinAnsi: keine Haken, Pfeile oder
// Emojis in den Text geben, die kommen als falsches Glyph heraus.
// Herausgeloest aus pages/berichtsheft/index.html.

// Berichtstext ist formatiert (bh-text.js: fett, kursiv, unterstrichen, Listen) — umbrechen
// und zeichnen nur über diese zwei, sonst stehen "**" im PDF und ein "◦" wird „%æ".
function bhPdfZeilen(doc, text, breite) {
    const t = String(text || '').replace(/^\n+|\s+$/g, '');
    if (typeof BHText !== 'undefined') return BHText.pdfZeilen(doc, t, breite);
    return doc.splitTextToSize(t.trim(), breite);
}
function bhPdfText(doc, ln, x, y) {
    if (typeof BHText !== 'undefined') BHText.pdfText(doc, ln, x, y);
    else if (ln) doc.text(ln, x, y);
}

// MAIN EXPORT FUNCTION — opens modal
function exportReportPDF(id) {
    openPDFModal(id);
}

function pdfBereit() {
    if (typeof jspdf !== 'undefined' && jspdf.jsPDF) return true;
    showToast(L('PDF geht gerade nicht. Lade die Seite einmal neu.', 'PDF is not available right now. Reload the page once.'), 'error');
    return false;
}

// EINE Zeichenfunktion fuer Vorschau, Einzel-PDF, Sammel-PDF und Druck (bh-pdf-modal.js zeigt genau das).
// `stand` = pdfStandLesen(): Vorlage, Angaben und Schalter von EINEM Zeitpunkt. Wer waehrend eines
// langen Sammel-PDF weitertippt, aendert die hinteren Seiten damit nicht mehr.
function pdfWocheZeichnen(doc, report, stand, deckblatt) {
    if (stand.stil === 'form') {
        const model = currentIhkModel(report, stand);
        if (!deckblatt) model.cover = null;
        ihkFormToPdf(doc, model);
    } else {
        renderSingleReportToDoc(doc, report, stand);
    }
}

// Nimmt den Bericht selbst, nicht seine id: gespeichert wird genau das, was zu sehen war.
function exportReportPDFCore(report) {
    if (!report || !pdfBereit()) return;
    const doc = new jspdf.jsPDF('p', 'mm', 'a4');
    pdfWocheZeichnen(doc, report, pdfStandLesen(), true);
    // Kalenderjahr: mit dem Ausbildungsjahr hiessen KW 48/2025 und KW 48/2026 leicht gleich
    doc.save(`Ausbildungsnachweis_KW${report.week}_${reportCalendarYear(report) || report.year}.pdf`);
    if (typeof mwlEvent === 'function') mwlEvent('berichtsheft', { aktion: 'pdf_einzeln', vordruck: isFormStyle() });
    showToast(L('PDF exportiert', 'PDF exported'), 'success');
}

// ── RENDER SINGLE REPORT ───────────────────────────────────────────────
// Drei freie Vorlagen: "klassisch" und "klar" sind Papier ohne Farbflaechen
// (seit v8.1.2, ersetzen "IHK Classic" und "Modern Dark" — der Nutzer fand die
// blau-goldene und die dunkle Fassung zu laut). "clean" (Schlicht) zeichnet
// weiter mit grauem Kopf und Kaesten.
function renderSingleReportToDoc(doc, report, stand) {
    const PH = doc.internal.pageSize.getHeight(); // 297
    const PW = doc.internal.pageSize.getWidth();  // 210
    const ML = 14, MR = 14, CW = PW - ML - MR;

    const pdfStyle = ['klassisch', 'klar', 'clean'].includes(stand.stil) ? stand.stil : 'klar';
    const azubiName = stand.name || '—';
    const betrieb = stand.betrieb || '—';
    const ausbilder = stand.ausbilder || '—';
    const beruf = stand.beruf || report.department || '—';
    const { optSig, optSchool, optFooter, optHours } = stand;
    // Auf Papier unterschreibt der Ausbilder erst auf dem Ausdruck, da steht vorher nicht „Unterschrieben“.
    const statusLabel = { incomplete: 'Entwurf', complete: 'Vollständig', signed: bhUnterschriftArt(report) === 'papier' ? 'Vollständig' : 'Unterschrieben' }[report.status] || 'Entwurf';
    const zeitraum = `${formatDate(report.dateFrom)} – ${formatDate(report.dateTo)}`;

    // Fliesstext nie unter 10 pt, Beschriftungen nie unter 7: „Schlicht“ hatte 8 und 5,5, das war auch
    // ausgedruckt nicht zu lesen.
    const THEMES = {
        klassisch: {
            font: 'times', ink: [28, 35, 51], text: [45, 52, 68], muted: [105, 112, 128],
            accent: [28, 35, 51], hair: [214, 218, 226], footer: [150, 156, 168],
            body: 11, lh: 5.2, dayW: 28
        },
        klar: {
            font: 'helvetica', ink: [23, 32, 51], text: [51, 65, 85], muted: [100, 116, 139],
            accent: [47, 95, 138], hair: [226, 232, 240], footer: [160, 170, 185],
            body: 10, lh: 5, dayW: 28
        },
        clean: {
            font: 'helvetica', ink: [26, 26, 26], text: [60, 60, 60], muted: [100, 100, 100],
            accent: [26, 26, 26], hair: [220, 220, 220], footer: [130, 130, 130],
            body: 10, lh: 5, dayW: 28,
            hdrBg: [248, 249, 250], sectionBg: [240, 240, 240], rowB: [249, 249, 249], box: [200, 200, 200]
        }
    };
    const T = THEMES[pdfStyle];
    const F = T.font;
    const isClean = pdfStyle === 'clean';
    const font = (style, size, color) => {
        doc.setFont(F, style); doc.setFontSize(size); doc.setTextColor(...color);
    };
    // Einzeilig kuerzen statt ueberlaufen — am Wortlaut gemessen, nicht an Zeichen.
    const fit = (txt, w) => {
        const lines = doc.splitTextToSize(String(txt), w);
        return lines.length > 1 ? lines[0].replace(/\s*\S{0,3}$/, '') + '…' : lines[0];
    };

    const DAYS_FULL = { monday: 'Montag', tuesday: 'Dienstag', wednesday: 'Mittwoch', thursday: 'Donnerstag', friday: 'Freitag', saturday: 'Samstag', sunday: 'Sonntag' };
    const DAYS_ORD = Object.keys(DAYS_FULL);

    function newPage() { doc.addPage(); return 18; }

    function sectionHead(label, yy) {
        if (isClean) {
            doc.setFillColor(...T.sectionBg);
            doc.rect(ML, yy, CW, 8, 'F');
            font('bold', 8, T.ink);
            doc.text(label.toUpperCase(), ML + 3, yy + 5.4);
            return yy + 10;
        }
        if (pdfStyle === 'klassisch') {
            font('bold', 12.5, T.ink);
            doc.text(label, ML, yy + 5);
            doc.setDrawColor(...T.ink); doc.setLineWidth(0.3);
            doc.line(ML, yy + 7.2, ML + CW, yy + 7.2);
        } else {
            font('bold', 11, T.accent);
            doc.text(label, ML, yy + 5);
            doc.setDrawColor(...T.hair); doc.setLineWidth(0.25);
            doc.line(ML, yy + 7.5, ML + CW, yy + 7.5);
        }
        return yy + 12;
    }

    // ── KOPF ──────────────────────────────────────────────────────────────
    let y;
    if (isClean) {
        doc.setFillColor(...T.hdrBg);
        doc.rect(0, 2.5, PW, 42, 'F');
        doc.setDrawColor(26, 26, 26); doc.setLineWidth(0.9);
        doc.line(0, 44.5, PW, 44.5);
        font('bold', 19, T.ink);
        doc.text('AUSBILDUNGSNACHWEIS', ML, 27);
        font('normal', 9.5, T.muted);
        doc.text(`${statusLabel}  ·  ${report.year}. Ausbildungsjahr  ·  gem. §14 BBiG`, ML, 37);
        font('bold', 26, T.muted);
        doc.text(`KW${report.week}`, PW - MR, 33, { align: 'right' });
        y = 51;
    } else if (pdfStyle === 'klassisch') {
        font('bold', 21, T.ink);
        doc.text('Ausbildungsnachweis', PW / 2, 24, { align: 'center' });
        font('italic', 10, T.muted);
        doc.text(`Kalenderwoche ${report.week}  ·  ${zeitraum}`, PW / 2, 31.5, { align: 'center' });
        font('normal', 9.5, T.muted);
        doc.text(`${report.year}. Ausbildungsjahr  ·  ${statusLabel}  ·  gemäß § 14 BBiG`, PW / 2, 37, { align: 'center' });
        doc.setDrawColor(...T.ink);
        doc.setLineWidth(0.6); doc.line(ML, 42, PW - MR, 42);
        doc.setLineWidth(0.2); doc.line(ML, 43.3, PW - MR, 43.3);
        y = 51;
    } else {
        font('bold', 18, T.ink);
        doc.text('Ausbildungsnachweis', ML, 22);
        font('bold', 18, T.accent);
        doc.text(`KW ${report.week}`, PW - MR, 22, { align: 'right' });
        font('normal', 9.5, T.muted);
        doc.text(`${zeitraum}  ·  ${report.year}. Ausbildungsjahr  ·  ${statusLabel}`, ML, 29);
        doc.text('§ 14 BBiG', PW - MR, 29, { align: 'right' });
        doc.setDrawColor(...T.hair); doc.setLineWidth(0.25);
        doc.line(ML, 34, PW - MR, 34);
        doc.setDrawColor(...T.accent); doc.setLineWidth(0.9);
        doc.line(ML, 34, ML + 18, 34);
        y = 42;
    }

    // ── ANGABEN ───────────────────────────────────────────────────────────
    const infoFields = [
        { label: 'Auszubildende/r', value: azubiName },
        { label: 'Ausbildungsbetrieb', value: betrieb },
        { label: 'Zeitraum', value: zeitraum },
        { label: 'Beruf / Abteilung', value: beruf },
    ];
    if (isClean) {
        const cellW4 = CW / 4, gridH = 17;
        doc.setDrawColor(...T.box); doc.setLineWidth(0.2);
        doc.rect(ML, y, CW, gridH, 'S');
        infoFields.forEach((f, i) => {
            const cx = ML + i * cellW4;
            if (i > 0) doc.line(cx, y, cx, y + gridH);
            font('bold', 7, T.muted);
            doc.text(f.label.toUpperCase(), cx + 2.5, y + 5.5);
            font('bold', 9, T.ink);
            doc.text(fit(f.value, cellW4 - 5), cx + 2.5, y + 13);
        });
        y += gridH + 6;
    } else if (pdfStyle === 'klassisch') {
        // Ohne Zeitraum: der steht schon unter dem Titel.
        const felder = [infoFields[0], infoFields[1], infoFields[3], { label: 'Ausbilder/in', value: ausbilder }];
        const colW = CW / 2;
        felder.forEach((f, i) => {
            const cx = ML + (i % 2) * colW, cy = y + Math.floor(i / 2) * 12;
            font('italic', 9.5, T.muted);
            doc.text(f.label, cx, cy);
            font('bold', 10.5, T.ink);
            doc.text(fit(f.value, colW - 6), cx, cy + 5.2);
        });
        y += 24 + 2;
    } else {
        const felder = [infoFields[0], infoFields[1], infoFields[3], { label: 'Ausbilder/in', value: ausbilder }];
        const colW = CW / 4;
        felder.forEach((f, i) => {
            const cx = ML + i * colW;
            font('normal', 8, T.muted);
            doc.text(f.label, cx, y);
            font('bold', 9.5, T.ink);
            doc.text(fit(f.value, colW - 4), cx, y + 5);
        });
        y += 14;
    }

    // ── TAETIGKEITEN ──────────────────────────────────────────────────────
    const textX = ML + T.dayW;
    const textW = CW - T.dayW - (optHours ? 14 : 2);
    y = sectionHead(isClean ? 'Ausgeführte Tätigkeiten — Betrieb' : 'Ausgeführte Tätigkeiten im Betrieb', y);

    if (isClean) {
        doc.setFillColor(...T.rowB);
        doc.rect(ML, y, CW, 6, 'F');
        doc.setDrawColor(...T.hair); doc.setLineWidth(0.15);
        doc.rect(ML, y, CW, 6, 'S');
        font('bold', 7, T.muted);
        doc.text('TAG', ML + 2, y + 4.2);
        doc.text('TÄTIGKEIT', textX, y + 4.2);
        if (optHours) doc.text('STD.', ML + CW - 2, y + 4.2, { align: 'right' });
        y += 7;
    }

    let rowFlip = false;

    // Bis hierhin duerfen Zeilen reichen, darunter stehen die Unterschriften.
    const UNTEN = PH - 48;
    const zeilenPlus = isClean ? 4 : 3.5;

    function drawRow(dayName, text, hrs) {
        font('normal', T.body, T.text);
        const lines = bhPdfZeilen(doc, text, textW);
        const hoehe = n => Math.max(isClean ? 9 : 8, n * T.lh + zeilenPlus);
        // Passt der Eintrag auf eine Seite, bleibt er zusammen. Laengere laufen ab hier in Stuecken
        // weiter, der Tag steht nur am ersten.
        const ganz = 18 + hoehe(lines.length) <= UNTEN;
        if (y + hoehe(lines.length) > UNTEN && (ganz || UNTEN - y < hoehe(4))) y = newPage();
        let ab = 0;
        do {
            if (ab) y = newPage();
            const passt = Math.max(1, Math.floor((UNTEN - y - zeilenPlus) / T.lh));
            zeileZeichnen(ab ? '' : dayName, lines.slice(ab, ab + passt), ab ? null : hrs, hoehe);
            ab += passt;
        } while (ab < lines.length);
    }

    function zeileZeichnen(dayName, lines, hrs, hoehe) {
        const rH = hoehe(lines.length);
        if (isClean) {
            doc.setFillColor(...(rowFlip ? T.rowB : [255, 255, 255]));
            doc.rect(ML, y, CW, rH, 'F');
            doc.setDrawColor(...T.hair); doc.setLineWidth(0.12);
            doc.rect(ML, y, CW, rH, 'S');
            doc.line(textX - 2.5, y, textX - 2.5, y + rH);
        } else {
            doc.setDrawColor(...T.hair); doc.setLineWidth(0.2);
            doc.line(ML, y + rH, ML + CW, y + rH);
        }

        // Tag und erste Textzeile auf einer Grundlinie — bei mehrzeiligen
        // Eintraegen steht der Tag oben, nicht in der Mitte.
        const base = y + (isClean ? 5.5 : 5);
        font('bold', T.body, T.ink);
        if (dayName) doc.text(dayName, ML + (isClean ? 1.5 : 0), base);

        font('normal', T.body, T.text);
        lines.forEach((ln, li) => bhPdfText(doc, ln, textX, base + li * T.lh));

        if (optHours && hrs) {
            font('normal', T.body - 1, T.muted);
            doc.text(hrs + ' h', ML + CW - (isClean ? 2 : 0), base, { align: 'right' });
        }
        y += rH;
        rowFlip = !rowFlip;
    }

    if (report.mode === 'daily' && report.dailyActivities) {
        DAYS_ORD.forEach(dk => {
            let txt = report.dailyActivities[dk] || (report.dailySchool?.[dk] ? 'Berufsschule' : '');
            if (!txt) return;
            // Schultag kenntlich machen — dailySchool kam in den freien Stilen
            // bis v7.2.4 gar nicht vor, der Ausbilder sah Schulstoff als
            // Betriebsarbeit. Die Tagesspalte ist schmal, also in den Text.
            if (report.dailySchool?.[dk] && !/^\s*(\[?Berufsschule\]?)/i.test(txt)) txt = 'Berufsschule:' + (/^\s*(?:[-•–]|\d+[.)])\s/.test(txt) ? '\n' : ' ') + txt;
            drawRow(DAYS_FULL[dk], txt, report.dailyHours?.[dk] || null);
        });
    } else if (report.activities) {
        // Ein Wochentext gehoert zu keinem Tag. Bis v10.2.2 standen seine ersten fuenf Zeilen als
        // Montag bis Freitag im PDF, und ab der sechsten fehlte alles.
        drawRow('Woche', report.activities, null);
    }

    // ── UNTERWEISUNGEN, BERUFSSCHULE ──────────────────────────────────────
    function textAbschnitt(titel, text) {
        y += isClean ? 5 : 7;
        if (y > PH - 60) y = newPage();
        y = sectionHead(titel, y);
        const sz = T.body, lh = T.lh;
        font('normal', sz, T.text);
        const sLines = bhPdfZeilen(doc, text, isClean ? CW - 6 : CW);
        const unten = PH - (optSig ? 36 : 14);     // die Unterschriften ruecken mit nach unten
        for (let ab = 0; ab < sLines.length;) {
            const teil = sLines.slice(ab, ab + Math.max(1, Math.floor((unten - y - 6) / lh)));
            const sH = Math.max(isClean ? 14 : 6, teil.length * lh + (isClean ? 6 : 2));
            if (isClean) {
                doc.setDrawColor(...T.hair); doc.setLineWidth(0.12);
                doc.rect(ML, y, CW, sH, 'S');
            }
            font('normal', sz, T.text);
            teil.forEach((ln, li) => bhPdfText(doc, ln, isClean ? ML + 3 : ML, y + (isClean ? 5.5 : 3.5) + li * lh));
            y += sH;
            ab += teil.length;
            if (ab < sLines.length) y = newPage();
        }
    }
    if (report.instruction) textAbschnitt('Unterweisungen', report.instruction);
    if (optSchool && report.school) textAbschnitt('Berufsschule', report.school);

    // ── UNTERSCHRIFTEN ────────────────────────────────────────────────────
    if (optSig) {
        const sigY = Math.max(y + 16, PH - 40);
        const half = (CW - 12) / 2;
        const ziel = [
            { x: ML, name: azubiName, rolle: 'Auszubildende/r' },
            { x: ML + half + 12, name: ausbilder, rolle: 'Ausbilder/in' },
        ];
        doc.setDrawColor(...(isClean ? T.ink : T.muted));
        doc.setLineWidth(isClean ? 0.4 : 0.25);
        ziel.forEach(s => {
            doc.line(s.x, sigY, s.x + half, sigY);
            font('bold', T.body - 1, T.ink);
            doc.text(s.name, s.x, sigY + 5);
            font(pdfStyle === 'klassisch' ? 'italic' : 'normal', T.body - 2, T.muted);
            doc.text(`Datum, Unterschrift ${s.rolle}`, s.x, sigY + 9.5);
        });
    }

    // ── FUSSZEILE ─────────────────────────────────────────────────────────
    if (optFooter) {
        font('normal', 7.5, T.footer);
        doc.text(
            `MyWorkLog  ·  Ausbildungsnachweis KW ${report.week}/${reportCalendarYear(report) || report.year}  ·  Erstellt am ${new Date().toLocaleDateString((window.mwlLocale ? window.mwlLocale() : document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE'))}  ·  § 14 BBiG`,
            PW / 2, PH - 6, { align: 'center' }
        );
    }
}

// ── MEHRERE WOCHEN ─────────────────────────────────────────────────────

// Fertige Wochen, die nur im Betriebskonto liegen: nach einem Geraetewechsel ist das Heft hier leer.
// Was es auf dem Geraet gibt (auch als Entwurf oder im Papierkorb), zaehlt vor der Datenbank.
async function pdfKontoWochen() {
    if (!window.BHB2B || !BHB2B.angemeldet()) return [];
    const st = await BHB2B.status();
    if (!st || st.rolle !== 'azubi') return [];
    // Den vorhandenen Client nehmen, nie einen zweiten bauen (Begruendung steht bei BHB2B.client).
    const sb = (window.cloudSync && window.cloudSync.client) || await BHB2B.client();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return [];
    const { data, error } = await sb.from('berichte').select('client_id, jahr, kw, datum_von, datum_bis, status, inhalt')
        .eq('azubi_id', user.id).in('status', ['complete', 'signed']).is('geloescht_at', null);
    if (error) throw error;
    const da = [...reports, ...loadTrash().map(x => x.report).filter(Boolean)];
    const fehlt = (data || []).filter(z => !da.some(r => String(r.id) === z.client_id || (r.dateFrom && r.dateFrom === z.datum_von)));
    if (!fehlt.length) return [];
    const freigaben = await BHB2B.freigabenRunter();
    return Promise.all(fehlt.map(async z => {
        const r = { ...z.inhalt, id: z.client_id, year: z.jahr, week: z.kw, dateFrom: z.datum_von, dateTo: z.datum_bis, status: z.status };
        const a = freigaben[z.client_id];
        if (!a) return r;
        r.approval = a;
        // Eine Freigabe kommt nur aufs Blatt, wenn die Woche danach unveraendert ist (wie freigabenEinspielen).
        if (a.state === 'approved') {
            if (a.pruefsumme) a.stale = await BHB2B.berichtVeraendert(r);
            a.sigStatus = (await BHB2B.freigabePruefen(r))?.sig;
        }
        // Sonst stuende in den freien Vorlagen weiter „Unterschrieben“.
        r.status = a.state === 'approved' && !a.stale && a.sigStatus !== 'ungueltig' ? 'signed' : 'complete';
        return r;
    }));
}

// Ein Dokument mit genau den Wochen, die der Dialog gerade zeigt.
let _pdfExportLauf = 0;
async function pdfDocHolen() {
    if (!pdfBereit()) return null;
    // Alles vor dem ersten Warten festhalten: der Dialog kann danach zu sein oder etwas anderes zeigen.
    const wochen = pdfUmfang(), stand = pdfStandLesen(), lauf = ++_pdfExportLauf;
    if (!wochen.length) {
        showToast(L('Noch keine Woche ist fertig.', 'No week is finished yet.'), 'info');
        return null;
    }
    pdfExportSperre(true);
    try {
        const doc = new jspdf.jsPDF('p', 'mm', 'a4');
        for (let i = 0; i < wochen.length; i++) {
            if (wochen.length > 1) {
                if (lauf === _pdfExportLauf) pdfHauptknopfText(L(`Woche ${i + 1} von ${wochen.length}`, `Week ${i + 1} of ${wochen.length}`));
                await new Promise(r => setTimeout(r, 10));      // Knopf zeichnen lassen
            }
            if (i) doc.addPage();
            pdfWocheZeichnen(doc, wochen[i], stand, i === 0);   // ein Deckblatt je Heft, nicht je Woche
        }
        doc.mwlWochen = wochen.length;
        return doc;
    } finally {
        if (lauf === _pdfExportLauf) pdfExportSperre(false);
    }
}

function pdfExportSperre(an) {
    const aus = an || !pdfUmfang().length;
    ['pdfExportBtn', 'pdfNurDieseBtn', 'pdfDruckBtn'].forEach(id => { document.getElementById(id).disabled = aus; });
    document.getElementById('pdfExportBtn').classList.toggle('is-laeuft', an);
    if (!an) pdfHauptknopfText();
}

async function exportBulkPDFCore() {
    const markiert = !!_pdfAuswahl;     // vor dem Warten lesen: der Dialog kann inzwischen zu sein
    const doc = await pdfDocHolen();
    if (!doc) return;
    const n = doc.mwlWochen;
    doc.save(markiert ? `Ausbildungsnachweis_${n}_Wochen.pdf` : 'Ausbildungsnachweis_Komplett.pdf');
    if (typeof mwlEvent === 'function') mwlEvent('berichtsheft', { aktion: 'pdf_sammel', berichte: n });
    showToast(n === 1
        ? L('1 Woche als PDF gespeichert', '1 week saved as PDF')
        : L(`${n} Wochen in einem PDF gespeichert`, `${n} weeks saved in one PDF`), 'success');
}
