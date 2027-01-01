// ═══ BH-BERICHT ═══
// Datums-Helfer, Bericht anlegen/speichern/bearbeiten/ansehen/loeschen,
// Duplikat, Mehrfachauswahl, Qualitaets-Anzeige.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// DATE HELPERS
// ═══════════════════════════════════════

function formatDate(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    return d.toLocaleDateString((window.mwlLocale ? window.mwlLocale() : document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE'), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function populateYearFilter() {
    const yearFilter = document.getElementById('yearFilter');
    const years = [...new Set(reports.map(r => r.year))].sort((a, b) => b - a);
    const currentValue = yearFilter.value;

    // Rebuild options
    yearFilter.innerHTML = `<option value="">${L('Alle Jahre', 'All years')}</option>`;
    years.forEach(year => {
        const option = document.createElement('option');
        option.value = year;
        option.textContent = L(`${year}. Ausbildungsjahr`, `Training year ${year}`);
        yearFilter.appendChild(option);
    });
    yearFilter.value = currentValue;
}

function filterReports() {
    renderReports();
}

function getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

// Montag einer ISO-Kalenderwoche. Muss die exakte Umkehrung von getWeekNumber()
// sein — die alte Jan-1-Rechnung lag je nach Jahr eine Woche daneben (2026:
// KW 30 → 27.07. statt 20.07.), wodurch Berichte unter falschen Daten landeten.
// Durchgehend UTC, weil toISOString() bei lokalen Mitternachts-Daten in MESZ
// sonst auf den Vortag rutscht.
function isoWeekMonday(year, week) {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dow = jan4.getUTCDay() || 7; // Mo=1 … So=7
    const monday = new Date(jan4);
    monday.setUTCDate(jan4.getUTCDate() - dow + 1 + (week - 1) * 7);
    return monday;
}

// Jahr, zu dem die ISO-Woche eines Datums gehoert: der 1.1.2027 liegt in
// KW 53 von 2026. getFullYear() liefert dort 2027, und getWeekDates(53, 2027)
// gibt es nicht — der Bericht landete unter falschen Daten.
function isoWeekYear(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return d.getUTCFullYear();
}

// Kalenderjahr, in dem das Formular gerade steht — aus „Datum von", nicht aus
// der Uhr. Wer im Januar die Dezemberwochen nachtraegt, tippt „KW 50" und bekam
// vorher die KW 50 des NEUEN Jahres.
function bhFormularJahr() {
    const from = bhParseDatum(document.getElementById('reportDateFrom')?.value);
    return from ? isoWeekYear(from) : isoWeekYear(new Date());
}

// Ausbildungsjahr aus dem Ausbildungsbeginn (Stichtag Donnerstag der Woche).
function bhAusbildungsjahrFuer(dateFromStr) {
    const { beginn } = bhAusbildungsZeitraum();
    const from = bhParseDatum(dateFromStr);
    if (!beginn || !from) return null;
    const donnerstag = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 3);
    return ihkCalculateAusbildungsjahr(donnerstag, beginn);
}

// Beginn nicht eingetragen: der Monatserste, zu dem die Ausbildungsjahre der vorhandenen Berichte am besten
// passen. August und September gehen vor (0.4 je Bericht), dort beginnt fast jede Ausbildung.
// heuteJahr: das Lehrjahr aus dem Assistenten. Es gilt fuer heute und wiegt mehr als alle Berichte.
function bhBeginnGeschaetzt(heuteJahr) {
    const punkte = reports.map(r => [bhParseDatum(r.dateFrom), r.year, 1]).filter(p => p[0] && p[1] >= 1 && p[1] <= 4);
    const n = punkte.length;
    if (heuteJahr >= 1 && heuteJahr <= 4) punkte.push([new Date(), Number(heuteJahr), n + 1]);
    if (!punkte.length) return null;
    const monate = punkte.map(p => p[0].getFullYear() * 12 + p[0].getMonth());
    let beginn = null, beste = Infinity;
    for (let m = Math.max(...monate); m >= Math.min(...monate) - 48; m--) {
        const start = new Date(Math.floor(m / 12), m % 12, 1);
        let wert = m % 12 === 8 || m % 12 === 7 ? 0 : 0.4 * (n || 1);
        for (const [tag, jahr, gewicht] of punkte) {
            const donnerstag = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 3);
            if (donnerstag < start || ihkCalculateAusbildungsjahr(donnerstag, start) !== jahr) wert += gewicht;
        }
        if (wert < beste) { beste = wert; beginn = start; }
    }
    return beginn;
}
// Bis 27.12.2026 bekam jede neue Woche ohne eingetragenen Beginn das Jahr des JUENGSTEN Berichts. Wer
// KW 48/2025 nachtrug, hatte „2. Ausbildungsjahr" auf einem Nachweis aus dem ersten.
function bhAusbildungsjahrGeschaetzt(dateFromStr, heuteJahr) {
    const fest = bhAusbildungsjahrFuer(dateFromStr);
    if (fest) return fest;
    const from = bhParseDatum(dateFromStr), beginn = from && bhBeginnGeschaetzt(heuteJahr);
    return beginn ? ihkCalculateAusbildungsjahr(new Date(from.getFullYear(), from.getMonth(), from.getDate() + 3), beginn) : null;
}

// beimWechsel: die Woche im offenen Formular aendert sich. Eine Auswahl von Hand bleibt dann stehen,
// ueber sie geht nur der eingetragene Beginn.
let bhJahrSelbst = false;
document.addEventListener('change', (e) => { if (e.target && e.target.id === 'reportYear') bhJahrSelbst = true; });
function bhAusbildungsjahrVorbelegen(dateFromStr, beimWechsel) {
    const sel = document.getElementById('reportYear');
    if (!sel) return;
    const jahr = beimWechsel && bhJahrSelbst ? bhAusbildungsjahrFuer(dateFromStr) : bhAusbildungsjahrGeschaetzt(dateFromStr);
    if (jahr) sel.value = String(jahr);
}

function getWeekDates(weekNum, year) {
    const monday = isoWeekMonday(year || isoWeekYear(new Date()), weekNum);
    const friday = new Date(monday);
    friday.setUTCDate(monday.getUTCDate() + 4);
    return {
        monday: monday.toISOString().split('T')[0],
        friday: friday.toISOString().split('T')[0]
    };
}

// ═══════════════════════════════════════
// MODAL OPERATIONS
// ═══════════════════════════════════════

// Status „Vollständig" folgt dem Inhalt, solange der Nutzer ihn nicht selbst gewaehlt hat.
// Gemessen 13.11.2026: eine Woche mit allen fuenf Tagen wurde als „In Bearbeitung"
// gespeichert, weil niemand das Feld anfasst — der Pruefungs-Check zaehlte sie als
// Entwurf, „Alle als PDF" liess sie weg. Sichtbar im Formular, nie still beim Speichern.
let bhStatusSelbst = false;
function bhStatusNachInhalt() {
    const sel = document.getElementById('reportStatus');
    if (bhStatusSelbst || !sel || sel.value === 'signed') return;
    const tage = [...document.querySelectorAll('#reportModal .daily-textarea')];
    const voll = currentMode === 'daily'
        ? tage.length > 0 && tage.every(t => t.value.trim())
        : (document.getElementById('reportActivities')?.value.trim().length || 0) >= 40;
    sel.value = voll ? 'complete' : 'incomplete';
}
// Nur der Nutzer loest hier 'change' aus: der Code setzt reportStatus.value immer ohne Ereignis.
document.addEventListener('change', (e) => { if (e.target && e.target.id === 'reportStatus') bhStatusSelbst = true; });
document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('#reportModal') && (t.classList.contains('daily-textarea') || t.id === 'reportActivities')) bhStatusNachInhalt();
});

// Leeres Formular → Angebot, es dem Assistenten zu erzählen. Gemessen in 30 Tagen bis 13.11.2026:
// 53 Personen öffneten das Formular („Selbst schreiben“, „KW nachtragen“) und schlossen es leer.
// Nur solange das Formular leer ist: jede Eingabe (auch das Befüllen aus dem Assistenten, das
// 'input' auslöst) blendet es aus. Per JS statt im Markup: kein Text für die i18n-Pipeline, und
// ohne Assistent (AISChat fehlt) gibt es den Hinweis gar nicht.
function bhAssistentHinweis(zeigen) {
    const form = document.getElementById('reportForm');
    if (!form) return;
    let el = document.getElementById('rmAssist');
    if (!zeigen || !window.AISChat) { if (el) el.hidden = true; return; }
    if (!el) {
        el = document.createElement('div');
        el.id = 'rmAssist';
        el.className = 'rm-assist';
        el.innerHTML = '<p>' + escapeHtml(L('Keine Lust zu tippen? Erzähl dem Assistenten in ein paar Sätzen, was los war.', 'Rather not type? Tell the assistant in a few sentences what happened.')) + '</p>' +
            '<button type="button" class="rm-assist-k" onclick="bhFormularZumAssistenten()">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-sparkles"/></svg><span>' + escapeHtml(L('Mit dem Assistenten', 'With the assistant')) + '</span></button>';
        form.insertBefore(el, form.firstChild);
    }
    el.hidden = false;
}
function bhFormularZumAssistenten() {
    const kw = parseInt(document.getElementById('reportWeek').value, 10);
    const von = document.getElementById('reportDateFrom').value;
    const jahr = von ? isoWeekYear(new Date(von + 'T12:00:00')) : isoWeekYear(new Date());
    bhMess('formular_zum_assistenten');
    bhFormularOffen = false;   // kein „formular_abgebrochen_leer“: er hat ja weitergemacht
    closeReportModal();
    const jetzt = new Date();
    if (kw === getWeekNumber(jetzt) && jahr === isoWeekYear(jetzt)) AISChat.oeffnen();
    else AISChat.nachtragen(kw, jahr);
}
document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('#reportForm') && (t.tagName === 'TEXTAREA' || t.id === 'reportActivities')) bhAssistentHinweis(false);
});

// ziel.montag: genau diese Woche, samt dem, was dort offen blieb. ziel.sid: genau dieser Entwurf. Ohne Angabe:
// die laufende Woche oder der juengste Entwurf.
// ziel.leer: nichts wiederholen, gleich kommt etwas anderes hinein (Foto). ziel.vorlage: ebenso, und der Inhalt
// steht schon beim Assistenten. Ein Entwurf lohnt dann erst, wenn der Azubi selbst etwas aendert.
function openNewReportModal(ziel = {}) {
    bhPlatzRaeumen();
    editingId = null;
    bhFeiertagWahl = {};
    bhStatusSelbst = false;
    bhJahrSelbst = false;
    bhFormularOffen = true;
    bhMess('formular_offen');
    document.getElementById('modalTitle').textContent = L('Neuen Bericht erstellen', 'Create new report');
    document.getElementById('reportForm').reset();

    const tag = bhParseDatum(ziel.montag) || new Date();
    const week = getWeekNumber(tag);
    document.getElementById('reportWeek').value = week;
    const { monday, friday } = getWeekDates(week, isoWeekYear(tag));
    document.getElementById('reportDateFrom').value = monday;
    document.getElementById('reportDateTo').value = friday;
    bhAusbildungsjahrVorbelegen(monday, false);
    bhPapierFeld();
    setMode(currentMode);
    bhPlatzOeffnen(null, monday, !!ziel.vorlage);
    if (!ziel.leer && !ziel.vorlage) restoreDraft(ziel);

    document.getElementById('reportModal').classList.add('active');
    document.body.style.overflow = 'hidden';
    bhFormularAnfang();

    // form.reset() leert das Feld, aber nicht den Zaehler darunter — und ein
    // wiederhergestellter Entwurf hat Text. Beides aus dem echten Feldinhalt.
    const text = document.getElementById('reportActivities').value;
    document.getElementById('charCount').textContent = text.length + L(' Zeichen', ' characters');
    updateQualityMeter(text);
    bhAssistentHinweis(!bhFormularHatText());
}

// Ob das Formular ohne Speichern zugeht: der wichtigste Abbruchpunkt im Trichter.
// saveReport() setzt bhFormularOffen vor dem Schliessen zurueck.
let bhFormularOffen = false;
function bhFormularHatText() {
    const w = document.getElementById('reportActivities');
    if (w && w.value.trim()) return true;
    return [...document.querySelectorAll('#reportModal textarea')].some(t => t.value.trim() && !bhNurFeiertag(t));
}
// abbrechen: der Knopf „Abbrechen“. Auch er wirft nichts weg, bietet es aber an.
function closeReportModal(abbrechen) {
    const platz = bhPlatz;
    let gesichert = false;
    try { gesichert = saveDraft(); }
    catch (e) {
        // Speicher voll oder gesperrt: beim ersten Mal offen bleiben. bh-zurueck.js versucht es nach Escape
        // gleich noch einmal ueber den Schliessen-Knopf, das zaehlt nicht als zweites Mal.
        if (!platz.gewarnt || Date.now() - platz.gewarnt < 1000) {
            platz.gewarnt = platz.gewarnt || Date.now();
            showToast(L('Dein Text lässt sich nicht sichern, der Speicher im Browser ist voll oder gesperrt. Kopier ihn heraus, beim nächsten Schließen ist er weg.',
                'Your text cannot be kept, the browser storage is full or blocked. Copy it, closing again will lose it.'), 'error');
            return;
        }
    }
    bhPlatz = null;
    // Leer oder mit Text steht im Namen: der Analytics-Proxy wertet nur 'aktion' aus
    if (bhFormularOffen) bhMess(bhFormularHatText() ? 'formular_abgebrochen_mit_text' : 'formular_abgebrochen_leer');
    bhFormularOffen = false;
    document.getElementById('reportModal').classList.remove('active');
    document.body.style.overflow = '';
    editingId = null;
    if (typeof bhKiAbbrechen === 'function') bhKiAbbrechen();
    if (!gesichert) return;
    renderNow();
    showToast(L('Noch nicht gespeichert. Dein Text bleibt als Entwurf da.', 'Not saved yet. Your text is kept as a draft.'), 'info', abbrechen
        ? { label: L('Verwerfen', 'Discard'), onClick: () => bhEntwurfVerwerfen(platz.sid) }
        : { label: L('Weiterschreiben', 'Continue'), onClick: () => bhEntwurfOeffnen(platz.sid) });
}

function closeViewModal() {
    document.getElementById('viewModal').classList.remove('active');
    document.body.style.overflow = '';
}

// ═══════════════════════════════════════
// SAVE REPORT
// ═══════════════════════════════════════

// → true nur, wenn der Bericht wirklich gespeichert ist (bh-ki.js selbstAnlegen haengt daran)
async function saveReport(event) {
    event.preventDefault();
    // closeReportModal() setzt editingId zurueck — bis 11.10.2026 wurde es DANACH
    // gelesen: jedes Bearbeiten zaehlte als "bericht_erstellt", der Hinweis sagte
    // "Bericht erstellt" und das Konfetti kam auch beim Bearbeiten.
    const warNeu = !editingId;
    const platz = bhPlatz;   // Esc in einer der Fragen unten schliesst das Formular und raeumt bhPlatz ab

    // Dieselbe Woche ein zweites Mal anlegen ist fast immer ein Versehen (Entwurf
    // vergessen, Import schon gelaufen) — und im Heft stehen dann zwei
    // Ausbildungsnachweise fuer eine Woche. Vorher gab es keine Pruefung.
    if (!editingId) {
        const weekVal = parseInt(document.getElementById('reportWeek').value);
        const fromVal = document.getElementById('reportDateFrom').value || '';
        const doppelt = reports.find(r => r.week === weekVal
            && String(r.dateFrom || '').slice(0, 4) === fromVal.slice(0, 4));
        if (doppelt) {
            const weiter = await bhConfirm({
                title: L(`KW ${weekVal} gibt es schon`, `Week ${weekVal} already exists`),
                text: L(`Für diese Woche ist bereits ein Bericht angelegt (${formatDate(doppelt.dateFrom)} – ${formatDate(doppelt.dateTo)}). Ein zweiter Bericht für dieselbe Woche steht später doppelt im Heft.`,
                        `A report for this week already exists (${formatDate(doppelt.dateFrom)} – ${formatDate(doppelt.dateTo)}). A second report for the same week will appear twice in the record book.`),
                confirmText: L('Trotzdem anlegen', 'Create anyway'),
                danger: false
            });
            if (!weiter) return false;
        }
    }

    // Determine activities based on mode
    let activities = '';
    let dailyActivities = null;
    let dailyHours = null;
    let dailySchool = null;
    let stunden = parseFloat(document.getElementById('reportHours').value) || 0;

    if (currentMode === 'daily') {
        dailyActivities = getDailyActivitiesFromForm();
        dailyHours = getDailyHoursFromForm();
        dailySchool = getDailySchoolFromForm();
        // Das Formular kennt nur Montag bis Freitag. Samstag und Sonntag (IHK-Import) mitnehmen,
        // sonst loescht ein Bearbeiten sie still.
        const alt = editingId && reports.find(r => r.id === editingId);
        if (alt && alt.dailyActivities) {
            // Das Stundenfeld zaehlt nur Mo–Fr. Steht dort eine eigene Zahl, bleibt sie.
            const moFr = Object.values(dailyHours).reduce((s, h) => s + h, 0);
            const automatisch = Math.abs(stunden - moFr) < 0.01;
            ['saturday', 'sunday'].forEach(tag => {
                if (!alt.dailyActivities[tag] && !(alt.dailyHours && alt.dailyHours[tag])) return;
                dailyActivities[tag] = alt.dailyActivities[tag] || '';
                dailyHours[tag] = (alt.dailyHours && alt.dailyHours[tag]) || 0;
                dailySchool[tag] = !!(alt.dailySchool && alt.dailySchool[tag]);
                if (automatisch) stunden = Math.round((stunden + (parseFloat(dailyHours[tag]) || 0)) * 100) / 100;
            });
        }
        // Combine daily texts into a single string for backward compat & search
        activities = combineDailyToWeeklyText(dailyActivities);
    } else {
        activities = document.getElementById('reportActivities').value;
    }

    const report = {
        id: editingId || Date.now().toString(),
        year: parseInt(document.getElementById('reportYear').value),
        week: parseInt(document.getElementById('reportWeek').value),
        dateFrom: document.getElementById('reportDateFrom').value,
        dateTo: document.getElementById('reportDateTo').value,
        department: document.getElementById('reportDepartment').value,
        activities: activities,
        mode: currentMode,
        dailyActivities: dailyActivities,
        dailyHours: dailyHours,
        dailySchool: dailySchool,
        instruction: document.getElementById('reportInstruction').value,
        // #reportSchool ist das WOECHENTLICHE Berufsschulfeld und im Tagesmodus per
        // setMode() ausgeblendet. Wer es dort trotzdem ausliest, druckt einen Block
        // "Berufsschule" in Vorschau und PDF, den im Formular niemand sehen oder
        // aendern kann. Im Tagesmodus traegt der Schalter je Tag (dailySchool) die
        // Angabe — ein zweiter Traeger derselben Tatsache waere nur eine Quelle fuer
        // Widersprueche.
        school: currentMode === 'daily' ? '' : document.getElementById('reportSchool').value,
        hours: stunden,
        status: document.getElementById('reportStatus').value,
        createdAt: editingId ? (reports.find(r => r.id === editingId)?.createdAt || new Date().toISOString()) : new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    const bearbeitet = editingId;
    if (await bhPapierBeimSpeichern(report, bearbeitet && reports.find(r => r.id === bearbeitet), bhStill) === false) {
        editingId = bearbeitet;
        return false;
    }
    // Bei offenem Formular oder offener Frage kann der Betrieb abgezeichnet haben: dann gilt seine Fassung.
    if (bearbeitet && bhIsLocked(reports.find(r => r.id === bearbeitet) || {})) {
        await bhAlert(L('Inzwischen abgezeichnet', 'Signed off in the meantime'),
            L('Dein Ausbilder hat diese Woche gerade bestätigt. Deine Änderung ist deshalb nicht gespeichert, der Text steht noch im Formular.',
                'Your trainer has just approved this week. Your change was therefore not saved, the text is still in the form.'));
        return false;
    }
    // Esc in der Frage schließt auch das Formular dahinter und leert editingId.
    editingId = bearbeitet;

    if (editingId) {
        const index = reports.findIndex(r => r.id === editingId);
        if (index !== -1) reports[index] = report;
        else {
            // Inzwischen in einem anderen Tab geloescht: neu aufnehmen, sonst stuende der Text nirgends (bis
            // v10.3.2 hiess es trotzdem „Bericht aktualisiert"). Eigene id: die alte Fassung liegt unter
            // ihrer id im Papierkorb, und Wiederherstellen wuerde beide verwechseln.
            report.id = Date.now().toString();
            reports.push(report);
        }
    } else {
        reports.push(report);
    }

    // Gescheitert: Formular, editingId und Entwurf bleiben — der Text steht sonst nirgends mehr.
    if (!saveToStorage()) return false;
    // Lernprofil: Entwurf gegen das Gespeicherte halten (bh-lernen.js). Darf
    // das Speichern nie stoeren — der Bericht ist zu diesem Zeitpunkt schon sicher.
    if (window.BHLernen) { try { BHLernen.berichtGespeichert(report); } catch (e) { } }
    // Assistent: ein uebergebener Entwurf gilt erst JETZT als erledigt (ais-chat.js berichtGespeichert)
    if (window.AISChat && typeof AISChat.berichtGespeichert === 'function') { try { AISChat.berichtGespeichert(report); } catch (e) { } }
    updateUI();
    // KI-Entwurf (bh-ki.js) erst nach dem Speichern loeschen — und VOR
    // closeReportModal(), das den Merker zuruecksetzt.
    if (warNeu && typeof bhKiNachSpeichern === 'function') bhKiNachSpeichern();
    bhFormularOffen = false;
    clearDraft(platz);       // vor dem Schliessen, das sonst den gespeicherten Text als Entwurf sichert
    closeReportModal();

    bhMess(warNeu ? 'bericht_erstellt' : 'bericht_bearbeitet', { modus: currentMode, status: report.status, direkt: bhStill });
    if (warNeu && reports.length === 1) bhMess('erster_bericht', { modus: currentMode });
    bhZuletztGespeichert = report;
    // Direkt-Speichern meldet sich selbst (mit Rückgängig) und zeigt das Blatt statt Konfetti.
    if (!bhStill) {
        if (typeof hfFrischWeg === 'function') hfFrischWeg();
        showToast(warNeu ? L('Bericht erstellt', 'Report created') : L('Bericht aktualisiert', 'Report updated'), 'success');
    }

    // B2B: bei einem Azubi den Bericht in die Betriebs-Tabelle spiegeln.
    // Guard, weil bh-b2b-ui.js nur mit geladenem Supabase-Config etwas tut.
    if (typeof b2bOnReportSaved === 'function') b2bOnReportSaved(report);

    // Confetti on new complete report
    if (warNeu && !bhStill && (report.status === 'complete' || report.status === 'signed')) {
        launchConfetti();
    }
    return true;
}

// Speichern ohne sichtbares Formular — fuer „Ins Heft speichern“ im Assistenten (13.11.2026).
// Gemessen in 30 Tagen: 47 Personen hatten einen fertigen Entwurf und gingen, ohne ihn zu
// übernehmen; „Übernehmen“ öffnete bis dahin ein Formular voller Felder. Das Formular wird
// trotzdem befüllt und durch saveReport() geschickt — EIN Speicherweg, gleiche Prüfungen
// (doppelte Woche, Lernprofil, Betrieb). Bricht die Doppelt-Rückfrage ab, bleibt das
// Formular offen und wird sichtbar: dann entscheidet der Nutzer dort.
let bhStill = false;
let bhZuletztGespeichert = null;
async function bhStillSpeichern() {
    bhStill = true;
    bhZuletztGespeichert = null;
    document.body.classList.add('bh-still');
    try { await saveReport({ preventDefault() { } }); }
    finally { bhStill = false; document.body.classList.remove('bh-still'); }
    const modal = document.getElementById('reportModal');
    if (modal && modal.classList.contains('active')) return null;
    return bhZuletztGespeichert;
}
// Rückgängig nach dem Direkt-Speichern: die Woche wieder raus, ohne Papierkorb (sie war
// nie eine eigene Arbeit), der Entwurf im Assistenten wieder offen.
function bhStillZurueck(id) {
    const r = reports.find(x => x.id === id);
    if (!r) return;
    reports = reports.filter(x => x.id !== id);
    if (!saveToStorage()) return;
    if (typeof b2bOnReportDeleted === 'function') b2bOnReportDeleted(id);
    if (window.AISChat && typeof AISChat.uebernahmeZurueck === 'function') AISChat.uebernahmeZurueck(r);
    if (typeof hfFrischWeg === 'function') hfFrischWeg();
    updateUI();
    bhMess('direkt_rueckgaengig');
    showToast(L('Wieder als Entwurf im Assistenten', 'Back to a draft in the assistant'), 'info');
}

// ═══════════════════════════════════════
// EDIT / VIEW / DELETE
// ═══════════════════════════════════════

async function editReport(id) {
    const report = reports.find(r => r.id === id);
    if (!report) return;
    bhAssistentHinweis(false);

    // Bestaetigte Wochen sind gesperrt.
    if (bhIsLocked(report)) {
        // Eine SERVERSEITIGE Freigabe (Betriebs-Anbindung) liegt nicht in den
        // eigenen Daten — der Azubi kann sie hier nicht aufheben. Aufheben kann
        // nur, wer abgezeichnet hat („Freigabe widerrufen" in /ausbilder/,
        // Trigger freigaben_widerruf). Das ist der Kern der Revisionssicherheit
        // und bewusst so: sonst waere die Sperre nur ein Vorschlag. Der Text
        // nennt den Weg, weil er bis v8.0.10 einen versprach, den es nicht gab.
        if (report.approval && report.approval.server) {
            await bhAlert(L('Diese Woche ist abgezeichnet', 'This week has been signed off'),
                (report.approval.by || L('Dein Ausbilder', 'Your trainer'))
                + L(' hat die Woche bestätigt. Zum Ändern bitte die Person, die abgezeichnet hat, die Freigabe zu widerrufen: Im Ausbilder-Bereich steht dafür bei der Woche „Freigabe widerrufen“. Danach ist die Woche hier wieder offen.',
                    ' has approved this week. To change it, ask the person who signed off to revoke the approval: in the trainer area the week has a “Revoke approval” button. After that the week is open here again.'));
            return;
        }
        // Lokale Freigabe (Link-/QR-Weg): die liegt in den eigenen Daten, der
        // Nutzer kann sie aufheben — die Warnung soll ihn nur davor bewahren,
        // das versehentlich zu tun.
        const weiter = await bhConfirm({
            title: L('Bestätigte Woche bearbeiten?', 'Edit an approved week?'),
            text: (report.approval.by || L('Der Ausbilder', 'The trainer'))
                + L(' hat diese Woche bestätigt. Beim Bearbeiten entfällt die Bestätigung, und die Woche muss erneut freigegeben werden.',
                    ' has approved this week. Editing removes the approval, and the week has to be approved again.'),
            confirmText: L('Trotzdem bearbeiten', 'Edit anyway')
        });
        if (!weiter) return;
        // Waehrend der Frage neu geladen, oder der Betrieb hat inzwischen abgezeichnet: von vorn, mit Sperrpruefung
        if (!reports.includes(report) || (report.approval && report.approval.server)) return editReport(id);
        delete report.approval;
        report.status = 'complete';
        if (!saveToStorage()) return;
        updateUI();
    }

    bhPlatzRaeumen();
    editingId = id;
    bhFeiertagWahl = {};
    // Bearbeiten: der gespeicherte Status gilt als gewaehlt — nichts automatisch umstellen
    bhStatusSelbst = true;
    bhJahrSelbst = true;
    document.getElementById('modalTitle').textContent = L('Bericht bearbeiten', 'Edit report');
    document.getElementById('reportYear').value = report.year;
    document.getElementById('reportWeek').value = report.week;
    document.getElementById('reportDateFrom').value = report.dateFrom;
    document.getElementById('reportDateTo').value = report.dateTo;
    document.getElementById('reportDepartment').value = report.department || '';
    document.getElementById('reportInstruction').value = report.instruction || '';
    document.getElementById('reportSchool').value = report.school || '';
    document.getElementById('reportHours').value = report.hours;
    document.getElementById('reportStatus').value = report.status;
    bhPapierFeld();

    // Restore mode
    const reportMode = report.mode || 'weekly';
    setMode(reportMode);

    if (reportMode === 'daily' && report.dailyActivities) {
        setDailyFieldsFromData(report.dailyActivities, report.dailyHours, report.dailySchool);
        document.getElementById('reportActivities').value = report.activities || '';
        const dailyText = Object.values(report.dailyActivities).join('\n').trim();
        updateQualityMeter(dailyText);
    } else {
        document.getElementById('reportActivities').value = report.activities;
        document.getElementById('charCount').textContent = report.activities.length + L(' Zeichen', ' characters');
        updateQualityMeter(report.activities);
        bhFeiertagZeile();
    }
    bhPlatzOeffnen(report);
    restoreDraft();

    document.getElementById('reportModal').classList.add('active');
    document.body.style.overflow = 'hidden';
    bhFormularAnfang();
}

// Formatierter Berichtstext (bh-text.js) — ohne das Modul der alte Klartext mit Zeilenumbrüchen
function bhTextHtml(t) {
    if (typeof BHText !== 'undefined') return BHText.zuHtml(t || '');
    return '<div style="white-space:pre-wrap">' + escapeHtml(t || '') + '</div>';
}

function viewReport(id) {
    const report = reports.find(r => r.id === id);
    if (!report) return;

    const statusText = {
        'incomplete': `<span class="badge badge-warning" style="font-size: 0.8rem; padding: 5px 14px;">${L('In Bearbeitung', 'In progress')}</span>`,
        'complete': `<span class="badge badge-success" style="font-size: 0.8rem; padding: 5px 14px;">${L('Vollständig', 'Complete')}</span>`,
        'signed': `<span class="badge badge-signed" style="font-size: 0.8rem; padding: 5px 14px;">&#10003; ${L('Unterschrieben', 'Signed')}${bhUnterschriftArt(report) === 'papier' ? ' ' + escapeHtml(bhPapierText(report)) : ''}</span>`
    }[report.status];

    const textForStats = report.mode === 'daily' 
        ? Object.values(report.dailyActivities || {}).join('\n').trim() 
        : report.activities;
        
    const wordCount = (textForStats + ' ' + (report.school || '')).split(/\s+/).filter(w => w.length > 0).length;
    const quality = calculateQuality(textForStats);

    const kopf = document.querySelector('#viewModal .rm-kopf');
    kopf.querySelector('.rm-titel').textContent = L('Ausbildungsnachweis', 'Training record');
    kopf.querySelector('.rm-zf').textContent = `${formatDate(report.dateFrom)} – ${formatDate(report.dateTo)}`;
    kopf.querySelector('.rm-kw-gross').textContent = L('KW ', 'CW ') + report.week;

    const taeglich = report.mode === 'daily';
    const beginn = bhParseDatum(report.dateFrom);
    const tage = taeglich && report.dailyActivities && [...DAYS, ...WOCHENENDE].map((day, i) => {
        const schule = report.dailySchool?.[day.key];
        const text = report.dailyActivities[day.key];
        const stunden = report.dailyHours?.[day.key];
        if (!text && !schule) return '';

        const datum = beginn && new Date(beginn);
        if (datum) datum.setDate(datum.getDate() - (datum.getDay() + 6) % 7 + i);
        const kurz = datum ? datum.toLocaleDateString(window.mwlLocale?.() || L('de-DE', 'en-GB'), { day: '2-digit', month: '2-digit' }) : '';
        return `<div class="daily-day-block">
                    <div class="daily-day-header">
                        <span class="day-name">${day.name}</span>
                        <span class="day-date">${kurz}</span>
                        ${schule ? `<span class="rm-schultag">${L('Berufsschule', 'Vocational school')}</span>` : ''}
                        ${stunden ? `<span class="rm-stunden">${bhStunden(stunden)} ${L('Std.', 'hrs')}</span>` : ''}
                    </div>
                    <div class="bt-ansicht">${bhTextHtml(text)}</div>
                </div>`;
    }).join('');

    const content = `
                <dl class="rm-daten">
                    <div><dt>${L('Ausbildungsjahr', 'Training year')}</dt><dd>${escapeHtml(report.year)}</dd></div>
                    <div><dt>${L('Abteilung', 'Department')}</dt><dd>${escapeHtml(report.department || '-')}</dd></div>
                    <div><dt>${L('Stunden', 'Hours')}</dt><dd>${bhStunden(report.hours)} ${L('Std.', 'hrs')}</dd></div>
                    <div><dt>${L('Wörter', 'Words')}</dt><dd>${wordCount}</dd></div>
                    <div><dt>${L('Umfang', 'Length')}</dt><dd style="color: ${quality >= 80 ? 'var(--success)' : quality >= 50 ? 'var(--warning)' : 'var(--danger)'}">${quality}%</dd></div>
                    <div><dt>${L('Status', 'Status')}</dt><dd>${statusText}</dd></div>
                </dl>
                <section class="rm-abschnitt">
                    <div class="rm-h-zeile">
                        <h3 class="rm-h">${L('Ausgeführte Tätigkeiten', 'Activities carried out')}</h3>
                        <span class="rm-hinweis">${taeglich ? L('Täglich / IHK', 'Daily / IHK') : L('Wöchentlich', 'Weekly')}</span>
                    </div>
                    ${tage || `<div class="bt-ansicht">${bhTextHtml(report.activities)}</div>`}
                </section>
                ${report.school ? `
                <section class="rm-abschnitt">
                    <h3 class="rm-h">${L('Berufsschule', 'Vocational school')}</h3>
                    <div class="bt-ansicht">${bhTextHtml(report.school)}</div>
                </section>` : ''}
                <div id="viewFreigabeVerlauf"></div>

                <div class="rm-leseaktionen">
                    <button class="btn btn-primary" onclick="editReport('${report.id}'); closeViewModal();">
                        <svg class="icon"><use href="#i-edit"/></svg> ${L('Bearbeiten', 'Edit')}
                    </button>
                    <button class="btn btn-secondary" onclick="duplicateReport('${report.id}'); closeViewModal();">
                        <svg class="icon"><use href="#i-copy"/></svg> ${L('Duplizieren', 'Duplicate')}
                    </button>
                    <button class="btn btn-secondary" onclick="exportReportPDF('${report.id}')">
                        <svg class="icon"><use href="#i-file"/></svg> ${L('Drucken & PDF', 'Print & PDF')}
                    </button>
                    ${bhPapier() && report.status === 'complete' && !report.approval ? `<button class="btn btn-secondary" onclick="if (bhPapierAbhaken(['${report.id}'])) closeViewModal()">
                        <svg class="icon"><use href="#i-pen"/></svg> ${L('Ist unterschrieben', 'Is signed')}
                    </button>` : ''}
                    ${bhImBetrieb() || bhPapier() ? '' : `<button class="btn btn-secondary" onclick="closeViewModal(); openFreigabeModal('${report.id}')">
                        <svg class="icon"><use href="#i-tie"/></svg> ${L('Freigabe', 'Sign-off')}
                    </button>`}
                </div>
            `;

    document.getElementById('viewContent').innerHTML = content;
    document.getElementById('viewModal').classList.add('active');
    document.body.style.overflow = 'hidden';

    // B2B: Freigabe-Verlauf vom Server nachladen (nur wenn mit einem Betrieb
    // verbunden). Guard, weil bh-b2b-ui.js nur mit Supabase-Config laeuft.
    if (typeof b2bFuelleFreigabeVerlauf === 'function') b2bFuelleFreigabeVerlauf(report);
}

// Brücke für den Altbestand: professionIcon wird im Verlauf gespeichert, dort
// stehen bei Bestandsnutzern noch Emojis. Fertiges <svg> geht durch, bekannte
// Zeichen werden übersetzt, alles andere maskiert — der Wert kommt aus
// localStorage und ist damit Fremdeingabe.
const EMOJI_ICONS = {
    '💻': 'i-code', '🖥️': 'i-server', '🖥': 'i-server',
    '📊': 'i-chart', '⚡': 'i-zap', '🚗': 'i-car',
    '👨‍🍳': 'i-chefhat', '🏥': 'i-pulse',
    '🛒': 'i-cart', '🏗️': 'i-wall', '🏗': 'i-wall',
    '🪚': 'i-hammer', '💇': 'i-scissors', '📦': 'i-package',
    '🎨': 'i-palette', '⚙️': 'i-gear', '⚙': 'i-gear',
    '🌿': 'i-leaf', '🧪': 'i-flask', '🩺': 'i-heartpulse',
    '🏨': 'i-hotel', '🏠': 'i-home', '🔧': 'i-wrench',
    '🎓': 'i-grad', '📋': 'i-clipboard', '🤖': 'i-clipboard',
    '💡': 'i-bulb', '✨': 'i-sparkles', '📖': 'i-bookopen',
};
function bhIcon(value, fallback) {
    const v = (value == null ? '' : String(value)).trim();
    if (v.startsWith('<svg')) return v;
    const id = EMOJI_ICONS[v] || (v ? null : (fallback || 'i-bulb'));
    if (id) return `<svg class="icon"><use href="#${id}"/></svg>`;
    return typeof escapeHtml === 'function' ? escapeHtml(v) : '';
}

// Auch Anfuehrungszeichen: das Ergebnis landet in Attributen (title="…").
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function deleteReport(id) {
    const el = document.querySelector(`.report-item[data-id="${id}"]`);
    if (el) { el.classList.add('ais-confirming'); return; }
    // fallback if data-id not found
    const ok = await bhConfirm({
        title: L('Bericht löschen?', 'Delete report?'),
        text: L('Der Eintrag wird in den Papierkorb verschoben und nach 30 Tagen endgültig gelöscht.',
            'The entry is moved to the trash and permanently deleted after 30 days.'),
        confirmText: L('In Papierkorb verschieben', 'Move to trash')
    });
    if (!ok) return;
    entferneBericht(id);
}

function cancelDeleteReport(id) {
    const el = document.querySelector(`.report-item[data-id="${id}"]`);
    if (el) el.classList.remove('ais-confirming');
}

function confirmDeleteReport(id) {
    entferneBericht(id);
}

// Beide Loeschwege laufen hier zusammen.
// Verschiebt den Bericht in den Papierkorb (Soft-Delete) und benachrichtigt die Cloud.
// true = liegt im Papierkorb (bh-ki.js haengt daran)
function entferneBericht(id) {
    const reportToDelete = reports.find(r => r.id === id);
    if (!reportToDelete) return false;

    // 1. In Papierkorb schieben
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    trash.push({
        report: reportToDelete,
        deletedAt: new Date().toISOString()
    });

    // 2. Aus aktiver Liste entfernen
    reports = reports.filter(r => r.id !== id);
    if (!saveToStorage(trash)) return false;
    updateUI();
    if (typeof updateTrashBadge === 'function') updateTrashBadge();

    // 3. Toast mit Undo-Option
    showToast(L('Bericht in den Papierkorb verschoben', 'Report moved to trash'), 'info', {
        label: L('Rückgängig', 'Undo'),
        onClick: () => restoreReport(id)
    });

    // 4. Cloud benachrichtigen (Soft-Delete)
    if (typeof b2bOnReportDeleted === 'function') b2bOnReportDeleted(id);
    return true;
}

// ═══════════════════════════════════════
// DUPLICATE REPORT
// ═══════════════════════════════════════

function duplicateReport(id) {
    const original = reports.find(r => r.id === id);
    if (!original) return;

    // Die Folgewoche ist „Montag + 7 Tage" — nicht „KW + 1 im laufenden Jahr":
    // eine kopierte Woche aus dem Vorjahr landete sonst im falschen Jahr, und
    // KW 52 → 1 ignorierte, dass ein Jahr 53 Wochen haben kann.
    const basis = bhParseDatum(original.dateFrom) || new Date();
    // Die naechste FREIE Woche: bis 13.11.2026 landete die Kopie von KW 29 auf KW 30, auch wenn
    // es KW 30 schon gab — danach stand die Woche doppelt im Heft (der Pruefungs-Check meldet
    // „Woche doppelt"). Hoechstens ein Jahr weit suchen, dann wie frueher die Folgewoche.
    const belegt = new Set(reports.map(r => r.dateFrom));
    let naechster = new Date(basis.getFullYear(), basis.getMonth(), basis.getDate() + 7);
    for (let i = 0; i < 53; i++) {
        const k = getWeekNumber(naechster);
        if (!belegt.has(getWeekDates(k, isoWeekYear(naechster)).monday)) break;
        naechster = new Date(naechster.getFullYear(), naechster.getMonth(), naechster.getDate() + 7);
    }
    const week = getWeekNumber(naechster);
    const { monday, friday } = getWeekDates(week, isoWeekYear(naechster));

    const newReport = {
        ...original,
        id: Date.now().toString(),
        week,
        dateFrom: monday,
        dateTo: friday,
        year: bhAusbildungsjahrGeschaetzt(monday) || original.year,
        status: 'incomplete',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    // Die Freigabe des Ausbilders gilt fuer die abgezeichnete Woche, nicht fuer
    // die Kopie — mitkopiert waere die neue Woche sofort gesperrt und stuende
    // als „bestaetigt" im Heft, ohne dass je jemand draufgeschaut hat.
    delete newReport.approval;
    if (newReport.source === 'ihk-import') delete newReport.source;     // die Kopie kommt nicht von der Kammer
    delete newReport.papierAm;
    delete newReport.ihkSigned;

    reports.push(newReport);
    if (!saveToStorage()) return;
    updateUI();
    showToast(L('Bericht dupliziert (KW ', 'Report duplicated (CW ') + newReport.week + ')', 'success');
}

// ═══════════════════════════════════════
// BULK OPERATIONS
// ═══════════════════════════════════════

function toggleBulkMode() {
    bulkMode = !bulkMode;
    selectedIds.clear();

    const bulkBar = document.getElementById('bulkBar');
    bulkBar.style.display = bulkMode ? 'flex' : 'none';
    document.getElementById('bulkCount').textContent = '0';

    const normalUi = document.getElementById('bulkActionsNormal');
    const confirmUi = document.getElementById('bulkDeleteConfirmUi');
    if (normalUi) normalUi.style.display = 'flex';
    if (confirmUi) confirmUi.style.display = 'none';
    document.getElementById('bulkPapier').hidden = !bhPapier();

    renderReports();
}

function toggleSelect(id) {
    if (selectedIds.has(id)) selectedIds.delete(id);
    else selectedIds.add(id);

    document.getElementById('bulkCount').textContent = selectedIds.size;
    renderReports();
}

function toggleSelectAll() {
    const items = document.querySelectorAll('.report-item');
    if (items.length === 0) return;

    let allVisibleSelected = true;
    items.forEach(el => {
        if (!selectedIds.has(el.getAttribute('data-id'))) {
            allVisibleSelected = false;
        }
    });

    if (allVisibleSelected) {
        items.forEach(el => selectedIds.delete(el.getAttribute('data-id')));
    } else {
        items.forEach(el => selectedIds.add(el.getAttribute('data-id')));
    }

    document.getElementById('bulkCount').textContent = selectedIds.size;
    renderReports();
}

function showBulkDeleteConfirm() {
    if (selectedIds.size === 0) return;
    document.getElementById('bulkActionsNormal').style.display = 'none';
    document.getElementById('bulkDeleteConfirmUi').style.display = 'flex';
}

function hideBulkDeleteConfirm() {
    document.getElementById('bulkActionsNormal').style.display = 'flex';
    document.getElementById('bulkDeleteConfirmUi').style.display = 'none';
}

function confirmBulkDelete() {
    if (selectedIds.size === 0) return;

    const count = selectedIds.size;
    const toDelete = reports.filter(r => selectedIds.has(r.id));
    const deletedIds = toDelete.map(r => r.id);

    // 1. In Papierkorb schieben
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    const nowIso = new Date().toISOString();
    for (const r of toDelete) {
        trash.push({ report: r, deletedAt: nowIso });
    }

    // 2. Aus aktiver Liste entfernen
    reports = reports.filter(r => !selectedIds.has(r.id));
    if (!saveToStorage(trash)) return;
    toggleBulkMode();
    updateUI();
    if (typeof updateTrashBadge === 'function') updateTrashBadge();

    // 3. Toast mit Undo-Option
    showToast(
        count === 1
            ? L('1 Bericht in den Papierkorb verschoben', '1 report moved to trash')
            : L(`${count} Berichte in den Papierkorb verschoben`, `${count} reports moved to trash`),
        'info',
        {
            label: L('Rückgängig', 'Undo'),
            onClick: () => restoreReports(deletedIds)
        }
    );

    // 4. Cloud benachrichtigen (Soft-Delete)
    if (typeof b2bOnReportsDeleted === 'function') b2bOnReportsDeleted(deletedIds);
}

function bulkStand(aktion) {
    if (selectedIds.size && aktion([...selectedIds])) toggleBulkMode();
}

function bulkExportPDF() {
    if (selectedIds.size === 0) return;
    openPDFModal(null, [...selectedIds]);
}

// ═══════════════════════════════════════
// QUALITY METER
// ═══════════════════════════════════════

function calculateQuality(text) {
    if (!text) return 0;
    let score = 0;
    const len = text.length;
    const words = text.split(/\s+/).filter(w => w.length > 0).length;
    const bullets = (text.match(/^[•\-\*]/gm) || []).length;
    const hasMultipleLines = text.split('\n').filter(l => l.trim().length > 0).length;

    // Length score (max 30)
    if (len >= 300) score += 30;
    else if (len >= 200) score += 25;
    else if (len >= 100) score += 15;
    else if (len >= 50) score += 8;

    // Word count (max 25)
    if (words >= 60) score += 25;
    else if (words >= 40) score += 20;
    else if (words >= 20) score += 12;
    else if (words >= 10) score += 5;

    // Bullet points (max 20)
    if (bullets >= 5) score += 20;
    else if (bullets >= 3) score += 14;
    else if (bullets >= 1) score += 7;

    // Multiple lines (max 15)
    if (hasMultipleLines >= 5) score += 15;
    else if (hasMultipleLines >= 3) score += 10;
    else if (hasMultipleLines >= 2) score += 5;

    // Konkrete Angaben (max 10): Zahlen, Mengen, Daten. Bis 13.11.2026 gab es die Haelfte davon
    // nur fuer IT-Woerter (API, SQL, Python, Server, Docker …) — ein gleich guter Bericht einer
    // Koechin kam damit nie ueber 95 %. Was hier gemessen wird, ist UMFANG und Gliederung, keine
    // Qualitaet; so heisst es auch in der Ansicht.
    if (/\d+/.test(text)) score += 10;

    return Math.min(score, 100);
}

function updateQualityMeter(text) {
    const quality = calculateQuality(text);
    const fill = document.getElementById('qualityBarFill');
    const label = document.getElementById('qualityLabel');

    fill.style.width = quality + '%';
    label.textContent = quality + '%';

    if (quality >= 80) {
        fill.style.background = 'linear-gradient(90deg, var(--success), #22d3ee)';
        label.style.color = 'var(--success)';
    } else if (quality >= 50) {
        fill.style.background = 'linear-gradient(90deg, var(--warning), #fbbf24)';
        label.style.color = 'var(--warning)';
    } else {
        fill.style.background = 'linear-gradient(90deg, var(--danger), #f87171)';
        label.style.color = 'var(--danger)';
    }
}

// ═══════════════════════════════════════
// PAPIERKORB WIEDERHERSTELLUNG & LEEREN
// ═══════════════════════════════════════

function updateTrashBadge() {
    const btn = document.getElementById('trashToggle');
    const badge = document.getElementById('trashBadge');
    if (!badge) return;
    const count = typeof getTrashCount === 'function' ? getTrashCount() : 0;
    badge.textContent = count;
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
    // Traegt die Leiste bei 0 Wochen (bh-uebersicht.js renderReports): voller Papierkorb bleibt sichtbar
    if (btn) btn.classList.toggle('hat-inhalt', count > 0);
}

function restoreReport(id) {
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    const idx = trash.findIndex(t => t.report && String(t.report.id) === String(id));
    if (idx === -1) return;

    const item = trash[idx];
    trash.splice(idx, 1);

    // Nicht doppelt einfuegen
    if (!reports.some(r => String(r.id) === String(item.report.id))) {
        reports.push(item.report);
        reports.sort(bhNeuesteZuerst);
    }

    if (!saveToStorage(trash)) return;
    updateUI();
    if (typeof updateTrashBadge === 'function') updateTrashBadge();
    showToast(L('Bericht wiederhergestellt', 'Report restored'), 'success');

    if (typeof b2bOnReportRestored === 'function') b2bOnReportRestored(item.report);
}

function restoreReports(ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    const restored = [];
    const idSet = new Set(ids.map(String));

    const remaining = [];
    for (const item of trash) {
        if (item.report && idSet.has(String(item.report.id))) {
            restored.push(item.report);
            if (!reports.some(r => String(r.id) === String(item.report.id))) {
                reports.push(item.report);
            }
        } else {
            remaining.push(item);
        }
    }

    reports.sort(bhNeuesteZuerst);

    if (!saveToStorage(remaining)) return;
    updateUI();
    if (typeof updateTrashBadge === 'function') updateTrashBadge();
    showToast(
        restored.length === 1
            ? L('1 Bericht wiederhergestellt', '1 report restored')
            : L(`${restored.length} Berichte wiederhergestellt`, `${restored.length} reports restored`),
        'success'
    );

    if (typeof b2bOnReportsRestored === 'function') b2bOnReportsRestored(restored);
}

async function permanentDeleteReport(id) {
    const ok = await bhConfirm({
        title: L('Endgültig löschen?', 'Delete permanently?'),
        text: L('Dieser Bericht wird dauerhaft gelöscht und kann nicht wiederhergestellt werden.',
            'This report will be permanently deleted and cannot be restored.'),
        confirmText: L('Endgültig löschen', 'Delete permanently')
    });
    if (!ok) return;

    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    const updated = trash.filter(t => !t.report || String(t.report.id) !== String(id));
    if (!saveTrash(updated)) { showToast(L('Löschen fehlgeschlagen', 'Deleting failed'), 'error'); return; }
    if (typeof updateTrashBadge === 'function') updateTrashBadge();
    renderTrashModal();
    showToast(L('Bericht endgültig gelöscht', 'Report permanently deleted'), 'info');

    if (typeof b2bOnReportHardDeleted === 'function') b2bOnReportHardDeleted(id);
}

async function emptyTrashConfirm() {
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    if (!trash.length) return;

    const ok = await bhConfirm({
        title: L('Papierkorb leeren?', 'Empty trash?'),
        text: L(`Alle ${trash.length} Berichte im Papierkorb werden dauerhaft und unwiderruflich gelöscht.`,
            `All ${trash.length} reports in the trash will be permanently and irreversibly deleted.`),
        confirmText: L('Papierkorb leeren', 'Empty trash')
    });
    if (!ok) return;

    const allIds = trash.map(t => t.report && (t.report.client_id || t.report.id)).filter(Boolean);
    if (!saveTrash([])) { showToast(L('Löschen fehlgeschlagen', 'Deleting failed'), 'error'); return; }
    if (typeof updateTrashBadge === 'function') updateTrashBadge();
    renderTrashModal();
    showToast(L('Papierkorb geleert', 'Trash emptied'), 'info');

    if (typeof b2bOnTrashEmptied === 'function') b2bOnTrashEmptied(allIds);
}

function restoreAllTrashConfirm() {
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];
    if (!trash.length) return;
    const allIds = trash.map(t => t.report && t.report.id).filter(Boolean);
    restoreReports(allIds);
    renderTrashModal();
}

async function openTrashModal() {
    const m = document.getElementById('trashModal');
    if (!m) return;
    m.classList.add('active');
    document.body.style.overflow = 'hidden';

    // Cloud-Abgleich: Prüfen ob verwaiste Zeilen in Supabase existieren, die lokal fehlen
    if (typeof BHB2B !== 'undefined' && BHB2B && BHB2B.angemeldet && BHB2B.angemeldet() && BHB2B.verwaisteCloudBerichte) {
        try {
            const aktiveIds = reports.map(r => String(r.id));
            const verwaist = await BHB2B.verwaisteCloudBerichte(aktiveIds);
            if (verwaist && verwaist.length > 0) {
                const trash = typeof loadTrash === 'function' ? loadTrash() : [];
                const trashIdSet = new Set(trash.map(t => t.report && String(t.report.id)));
                let hinzugefuegt = false;
                for (const row of verwaist) {
                    const cid = String(row.client_id || row.id);
                    if (!trashIdSet.has(cid) && !aktiveIds.includes(cid)) {
                        const reconstructed = {
                            id: cid,
                            week: row.kw,
                            year: row.jahr,
                            dateFrom: row.datum_von,
                            dateTo: row.datum_bis,
                            status: row.status || 'incomplete',
                            ...(row.inhalt || {})
                        };
                        trash.push({
                            report: reconstructed,
                            deletedAt: row.geloescht_at || row.updated_at || new Date().toISOString(),
                            fromCloud: true
                        });
                        trashIdSet.add(cid);
                        hinzugefuegt = true;
                    }
                }
                if (hinzugefuegt && typeof saveTrash === 'function') {
                    saveTrash(trash);
                    if (typeof updateTrashBadge === 'function') updateTrashBadge();
                }
            }
        } catch (e) {
            console.warn('[Trash] Cloud-Abgleich:', e);
        }
    }

    renderTrashModal();
}

function closeTrashModal() {
    const m = document.getElementById('trashModal');
    if (m) {
        m.classList.remove('active');
        document.body.style.overflow = '';
    }
}

function renderTrashModal() {
    const listEl = document.getElementById('trashList');
    if (!listEl) return;
    const trash = typeof loadTrash === 'function' ? loadTrash() : [];

    const btnEmpty = document.getElementById('btnEmptyTrash');
    const btnRestoreAll = document.getElementById('btnRestoreAllTrash');
    if (btnEmpty) btnEmpty.style.display = trash.length > 0 ? 'inline-flex' : 'none';
    if (btnRestoreAll) btnRestoreAll.style.display = trash.length > 0 ? 'inline-flex' : 'none';

    if (trash.length === 0) {
        listEl.innerHTML = `
            <div style="text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
                <div style="width: 48px; height: 48px; margin: 0 auto 12px; opacity: 0.3;">
                    <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/></svg>
                </div>
                <h4 style="font-size: 1rem; margin-bottom: 0.25rem; color: var(--text-primary); font-weight: 600;">${L('Papierkorb ist leer', 'Trash is empty')}</h4>
                <p style="font-size: 0.82rem; margin: 0;">${L('Gelöschte Berichte werden hier für 30 Tage aufbewahrt.', 'Deleted reports are stored here for 30 days.')}</p>
            </div>
        `;
        return;
    }

    const now = Date.now();
    listEl.innerHTML = trash.slice().reverse().map(item => {
        const r = item.report || {};
        const d = item.deletedAt ? new Date(item.deletedAt) : new Date();
        const tageAlt = Math.floor((now - d.getTime()) / 86400000);
        const verbleibTage = Math.max(0, TRASH_MAX_DAYS - tageAlt);

        const dStr = d.toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE',
            { day: '2-digit', month: '2-digit', year: 'numeric' });

        const kwStr = `KW ${r.week || r.kw || '?'}`;
        const jahrStr = `${r.year || r.jahr || 1}. ${L('Ausbildungsjahr', 'Year')}`;
        const dateSpan = (r.dateFrom && r.dateTo) ? `${r.dateFrom} – ${r.dateTo}` : '';

        return `
            <div class="trash-card" style="display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.85rem 1rem; gap: 1rem; flex-wrap: wrap;">
                <div>
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                        <span style="font-weight: 700; font-size: 0.92rem; color: var(--primary);">${kwStr}</span>
                        <span style="font-size: 0.78rem; padding: 2px 6px; border-radius: 4px; background: rgba(var(--primary-rgb), 0.12); color: var(--primary); font-weight: 500;">${jahrStr}</span>
                        ${item.fromCloud ? `<span style="font-size: 0.72rem; padding: 1px 5px; border-radius: 3px; background: rgba(59,130,246,0.15); color: #60a5fa;">Cloud</span>` : ''}
                    </div>
                    <div style="font-size: 0.78rem; color: var(--text-muted);">
                        ${dateSpan ? `<span>${dateSpan} · </span>` : ''}
                        <span>${L('Gelöscht am ', 'Deleted on ')}${dStr}</span>
                        <span style="color: var(--warning); margin-left: 6px;">(${L(`noch ${verbleibTage} Tage`, `${verbleibTage} days left`)})</span>
                    </div>
                </div>
                <div style="display: flex; gap: 0.5rem; align-items: center;">
                    <button class="btn btn-secondary" onclick="restoreReport('${r.id}'); renderTrashModal();" style="padding: 5px 10px; font-size: 0.78rem;">
                        <svg class="icon icon-sm"><use href="#i-refresh"/></svg>
                        <span>${L('Wiederherstellen', 'Restore')}</span>
                    </button>
                    <button class="btn btn-danger" onclick="permanentDeleteReport('${r.id}')" style="padding: 5px 10px; font-size: 0.78rem;" title="${L('Endgültig löschen', 'Delete permanently')}">
                        <svg class="icon icon-sm"><use href="#i-trash"/></svg>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

if (typeof window !== 'undefined') {
    window.openTrashModal = openTrashModal;
    window.closeTrashModal = closeTrashModal;
    window.renderTrashModal = renderTrashModal;
    window.updateTrashBadge = updateTrashBadge;
    window.restoreReport = restoreReport;
    window.restoreReports = restoreReports;
    window.permanentDeleteReport = permanentDeleteReport;
    window.emptyTrashConfirm = emptyTrashConfirm;
    window.restoreAllTrashConfirm = restoreAllTrashConfirm;
}




// Kopf des Bericht-Dialogs (Redesign 01.11.2026): „KW 44 · 26.–30. Okt." läuft beim Ausfüllen
// mit. Beim Öffnen setzt bh-bericht.js die Werte per Code (kein input-Ereignis) — deshalb
// zusätzlich beim Aktivwerden des Dialogs neu lesen.
(function () {
    const form = document.getElementById('reportForm');
    const modal = document.getElementById('reportModal');
    const el = document.getElementById('rmZusammenfassung');
    if (!form || !modal || !el) return;
    const loc = () => (window.mwlLocale ? window.mwlLocale() : document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE');
    const datum = (s) => { const d = new Date(s + 'T12:00:00'); return isNaN(d) ? null : d; };
    function zeichnen() {
        const kw = document.getElementById('reportWeek').value;
        const a = datum(document.getElementById('reportDateFrom').value);
        const b = datum(document.getElementById('reportDateTo').value);
        let zeit = '';
        if (a && b) {
            const gleich = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
            const bis = b.toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });
            zeit = gleich ? a.getDate() + (document.documentElement.lang === 'en' ? '' : '.') + '–' + bis
                : a.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + ' – ' + bis;
        }
        // Mit großer KW rechts (Vordruck-Kopf) steht unter dem Titel nur noch der Zeitraum
        const gross = document.getElementById('rmKw');
        if (gross) gross.textContent = kw ? L('KW ', 'Week ') + kw : '';
        el.textContent = gross ? zeit : [kw ? L('KW ', 'Week ') + kw : '', zeit].filter(Boolean).join(' · ');
    }
    form.addEventListener('input', zeichnen);
    form.addEventListener('change', zeichnen);
    new MutationObserver(() => { if (modal.classList.contains('active')) setTimeout(zeichnen, 0); })
        .observe(modal, { attributes: true, attributeFilter: ['class'] });
})();
