// ═══ BH-UEBERSICHT ═══
// Laden und Speichern der Berichte, Kennzahlen, Streak, Fortschritt,
// Kalender-Heatmap und die Berichtsliste.
// Herausgeloest aus pages/berichtsheft/index.html.


// ═══════════════════════════════════════
// CORE DATA OPERATIONS
// ═══════════════════════════════════════

function ihkAutoRepairReportYears(repList) {
    if (!Array.isArray(repList) || !repList.length) return false;

    let startDate = null;
    try {
        const pcfg = JSON.parse(localStorage.getItem('pdf_personal_cfg') || '{}');
        if (pcfg && pcfg.beginn) {
            const bStr = String(pcfg.beginn).trim();
            if (bStr.includes('.')) {
                const [d, m, y] = bStr.split('.').map(Number);
                if (y && m && d) startDate = new Date(y, m - 1, d);
            } else if (bStr.includes('-')) {
                const [y, m, d] = bStr.split('-').map(Number);
                if (y && m && d) startDate = new Date(y, m - 1, d);
            }
        }
    } catch (e) {}

    // Wenn kein Startdatum in pdf_personal_cfg: Bestimme Ausbildungsbeginn
    // aus dem frühesten IHK-Import-Bericht. Liegt dieser im September oder später,
    // begann die Ausbildung frühestens im September (und nicht am 1. August).
    if (!startDate) {
        const ihkReports = repList.filter(r => r.source === 'ihk-import' && r.dateFrom);
        if (ihkReports.length > 0) {
            const sortedDates = ihkReports.map(r => r.dateFrom).sort();
            const [ey, em, ed] = sortedDates[0].split('-').map(Number);
            if (ey && em >= 9) {
                startDate = new Date(ey, em - 1, 1);
            }
        }
    }

    if (!startDate || isNaN(startDate.getTime())) return false;
    if (typeof ihkCalculateAusbildungsjahr !== 'function') return false;

    let changed = false;
    repList.forEach(r => {
        if (r.source === 'ihk-import' && r.dateFrom) {
            const [ry, rm, rd] = r.dateFrom.split('-').map(Number);
            if (ry && rm && rd) {
                const monday = new Date(ry, rm - 1, rd);
                const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
                const correctYear = ihkCalculateAusbildungsjahr(thursday, startDate);
                if (r.year !== correctYear) {
                    r.year = correctYear;
                    changed = true;
                }
            }
        }
    });

    return changed;
}

// Der IHK-Import vergab bis v10.2.2 dieselbe id an gleiche KW verschiedener Jahre. Loeschen und
// Speichern trafen dann beide Wochen. Eine freigegebene Woche behaelt ihre id: die Signatur deckt sie ab.
function ihkDoppelteIdsTrennen(liste) {
    const importe = (Array.isArray(liste) ? liste : []).filter(r => r && String(r.id).startsWith('ihk_'));
    let n = 0;
    importe.forEach(r => {
        if (r.approval || !importe.some(x => x !== r && x.id === r.id && x.dateFrom !== r.dateFrom)) return;
        r.id += '_' + r.dateFrom;
        n++;
    });
    return n > 0;
}

// Zuletzt gespeicherter Stand als Text, fuer den Rueckweg, wenn auch das Lesen gesperrt ist
let letzterStand = '[]';

// Gespeicherten Stand nach `reports` holen. true = Altbestand wurde dabei repariert.
function reportsAusSpeicher() {
    const stored = localStorage.getItem(STORAGE_KEY);
    reports = stored ? JSON.parse(stored) : [];
    const jahre = ihkAutoRepairReportYears(reports), ids = ihkDoppelteIdsTrennen(reports);
    letzterStand = JSON.stringify(reports);
    return jahre || ids;
}

function loadReports() {
    try {
        if (reportsAusSpeicher()) {
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
            } catch (e) {}
        }
        // Papierkorb: abgelaufene Einträge (>30 Tage) automatisch bereinigen
        if (typeof cleanupExpiredTrash === 'function') {
            const { expired } = cleanupExpiredTrash(TRASH_MAX_DAYS);
            if (expired && expired.length > 0 && typeof b2bOnTrashEmptied === 'function') {
                b2bOnTrashEmptied(expired.map(x => x.report && (x.report.client_id || x.report.id)).filter(Boolean));
            }
        }
    } catch (e) {
        console.error('Fehler beim Laden:', e);
        reports = [];
    }
    updateUI();
}

// Schreibt alle Paare [Schluessel, Text] oder keins. → null oder der Fehler
function speicherSchreiben(paare) {
    const geschrieben = [];
    try {
        paare.forEach(([key, neu]) => {
            const alt = localStorage.getItem(key);
            localStorage.setItem(key, neu);
            geschrieben.push([key, alt]);
        });
        return null;
    } catch (e) {
        geschrieben.forEach(([key, alt]) => {
            try { alt === null ? localStorage.removeItem(key) : localStorage.setItem(key, alt); }
            catch (e2) { console.error('Fehler beim Zuruecknehmen:', e2); }
        });
        return e;
    }
}

// 🔴 false = nicht gespeichert (Speicher voll oder gesperrt). `reports` steht dann wieder auf dem
// gespeicherten Stand und die Meldung ist raus: der Aufrufer MUSS abbrechen — kein Erfolg, kein
// Abgleich mit dem Betrieb, Formular/Dialog offen lassen. Bis v10.3.2 kam nichts zurueck: der Import
// meldete Erfolg samt Konfetti, und beim Neuladen fehlte die Woche.
// Wer vorher ein Objekt aus `reports` geholt und dann gewartet hat (await), prueft danach
// reports.includes(r) — nach einem Fehlschlag sind es neue Objekte.
// Mit `papierkorb` werden Heft und Papierkorb zusammen geschrieben, beide oder keiner. Getrennt
// stand eine Woche nach einem Fehlschlag in KEINER der beiden Listen.
function saveToStorage(papierkorb) {
    const paare = [[STORAGE_KEY, JSON.stringify(reports)]];
    if (papierkorb) {
        // Zuerst die Liste, die waechst: bricht es dazwischen ab, steht die Woche doppelt statt nirgends.
        const heftWaechst = paare[0][1].length >= letzterStand.length;
        paare[heftWaechst ? 'push' : 'unshift']([TRASH_KEY, JSON.stringify(papierkorb)]);
    }
    let fehler = speicherSchreiben(paare);
    // Speicher fast voll: erst Platz machen, sonst ginge Loeschen genau dann nicht, wenn man es braucht.
    if (fehler && papierkorb) fehler = speicherSchreiben(paare.reverse());
    if (fehler) {
        console.error('Fehler beim Speichern:', fehler);
        try { reportsAusSpeicher(); } catch (e) { reports = JSON.parse(letzterStand); }   // auch Lesen gesperrt
        showToast(L('Nicht gespeichert. Der Speicher deines Browsers ist voll oder gesperrt.',
            'Not saved. Your browser storage is full or blocked.'), 'error');
        return false;
    }
    letzterStand = JSON.stringify(reports);
    showAutoSave();
    if (window.mwlOrdner) mwlOrdner.heft();   // die fuenf Kaestchen am Reiter „Heft“
    // Der Umfrage-Banner erscheint erst ab dem ersten Bericht und wird
    // sonst nur beim Laden ausgewertet — hier nachziehen, damit er nicht
    // bis zum naechsten Aufruf wartet. Name gegengeprueft:
    // components/umfrage/umfrage.js setzt window.umfApplyBanner.
    // Eigener Schutz: ein Fehler HIER darf nicht wie ein gescheitertes Speichern aussehen.
    if (typeof umfApplyBanner === 'function') { try { umfApplyBanner(); } catch (e) { console.warn('Umfrage-Banner:', e); } }
    return true;
}

function updateUI() {
    const wurzel = document.querySelector('.container');
    if (wurzel) wurzel.classList.toggle('is-neu', reports.length === 0);
    renderNow();
    updateStats();
    renderReports();
    populateYearFilter();
    updateStreak();
    updateProgress();
    updateLuecken();
    renderCalendarHeatmap();
    updateDepartmentSuggestions();
    // Auswahl erst ab zwei Berichten — mit einem gibt es nichts mehrfach zu waehlen.
    const bulkToggle = document.getElementById('bulkToggle');
    if (bulkToggle) bulkToggle.style.display = reports.length > 1 ? 'inline-flex' : 'none';
    if (typeof updateTrashBadge === 'function') updateTrashBadge();
}

// ═══════════════════════════════════════
// ANIMATED COUNTER
// ═══════════════════════════════════════

function animateCounter(el, target, suffix = '') {
    if (!el) return;
    const start = parseInt(el.textContent) || 0;
    const duration = 600;
    const startTime = performance.now();

    function tick(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // ease out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(start + (target - start) * eased);
        el.textContent = current + suffix;
        if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}

// ═══════════════════════════════════════
// WOCHEN-HELFER (Startseite seit v8.1.12)
// ═══════════════════════════════════════

// Lokales Datum, nie toISOString(): das rechnet in UTC und verschiebt jedes
// Datum oestlich von Greenwich um einen Tag (CLAUDE.md).
function hfYMD(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function hfMontag(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
    x.setDate(x.getDate() - ((x.getDay() || 7) - 1));
    return x;
}
function hfAusDatum(ymd) { return new Date(String(ymd).slice(0, 10) + 'T12:00:00'); }

// Der Bericht einer Woche: primaer ueber den Montag, alte Eintraege ohne Datum
// ueber die KW (wie updateStreak). Bei zwei Berichten zaehlt der weiteste Stand.
function hfBerichtFuer(montag) {
    const ymd = hfYMD(montag);
    const kw = getWeekNumber(montag);
    return reports
        .filter(r => (r.dateFrom && hfYMD(hfMontag(hfAusDatum(r.dateFrom))) === ymd) || (!r.dateFrom && r.week === kw))
        .sort((a, b) => statusPriority(b.status) - statusPriority(a.status))[0] || null;
}

// Wochen ohne Bericht zwischen der ERSTEN berichteten Woche und der Vorwoche
// (die laufende Woche ist noch offen, keine Luecke). Ab der ersten Woche, nicht
// ab Ausbildungsbeginn: wer erst im zweiten Jahr anfaengt, digital zu fuehren,
// bekaeme sonst 50 "fehlende" Wochen, die auf Papier laengst existieren.
function hfLuecken() {
    const montage = new Set(reports.filter(r => r.dateFrom).map(r => hfYMD(hfMontag(hfAusDatum(r.dateFrom)))));
    if (!montage.size) return [];
    const erste = hfAusDatum([...montage].sort()[0]);
    let bis = hfMontag(new Date());
    bis.setDate(bis.getDate() - 7);
    const { ende } = bhAusbildungsZeitraum();
    if (ende && ende < bis) bis = hfMontag(ende);
    const out = [];
    const d = new Date(erste);
    for (let i = 0; d <= bis && i < 520; i++) {
        if (!montage.has(hfYMD(d))) out.push(new Date(d));
        d.setDate(d.getDate() + 7);
    }
    return out;
}

function hfZeitraumText(montag) {
    const fr = new Date(montag);
    fr.setDate(fr.getDate() + 4);
    const loc = window.mwlLocale ? window.mwlLocale() : (document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE');
    const tm = { day: 'numeric', month: 'long' };
    let a = montag.toLocaleDateString(loc, montag.getMonth() === fr.getMonth() ? { day: 'numeric' } : tm);
    const b = fr.toLocaleDateString(loc, tm);
    // Nur mit Monat setzt toLocaleDateString den Punkt ("29. September"); { day } allein
    // gibt in Chrome "5" — gemessen 26.10.2026, der Satz stand als "19 bis 23. Oktober" da.
    if (loc.startsWith('de') && /^\d+$/.test(a)) a += '.';
    return L(`${a} bis ${b}`, `${a} to ${b}`);
}

// „ 2025“ hinter dem Zeitraum, sobald es nicht das laufende Jahr ist. Eigene Funktion, weil
// „Alle Wochen“ (zeitVon in bh-wochenbuch.js) das Jahr an hfZeitraumText() selbst anhaengt.
function hfJahrZusatz(montag) {
    const jahr = isoWeekYear(montag);
    return jahr === isoWeekYear(new Date()) ? '' : ' ' + jahr;
}
// „48" oder „48/2025": die Nummer allein gibt es in jeder Ausbildung mehrmals.
function hfKwText(kw, dateFrom) {
    const tag = dateFrom ? hfAusDatum(String(dateFrom)) : null;
    return kw + (tag && !isNaN(tag) ? hfJahrZusatz(tag).replace(' ', '/') : '');
}
// Die Reihenfolge im Speicher. Ausbildungsjahr + KW taugt nicht: in einem Ausbildungsjahr kommt
// KW 48 vor KW 5. Ohne Datum (Altbestand) bleibt nur das.
function bhNeuesteZuerst(a, b) {
    if (a.dateFrom && b.dateFrom) return String(b.dateFrom).localeCompare(String(a.dateFrom));
    return Number(b.year || 1) - Number(a.year || 1) || Number(b.week || 0) - Number(a.week || 0);
}

// Tage mit Text in einer Woche im Tagesmodus (fuer "3 von 5 Tagen").
function hfTageMitText(r) {
    if (!r || !r.dailyActivities) return null;
    return ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map(k => !!String(r.dailyActivities[k] || '').trim());
}

// Zwei Menues in der Leiste. <details> schliesst ein offenes Geschwister nicht von
// selbst — ohne den Klick-Handler lagen Import- und Pruefungs-Liste uebereinander.
const HF_MENUES = ['hfImport', 'hfPruefung'];
function hfMenueZu() {
    HF_MENUES.forEach((id) => { const m = document.getElementById(id); if (m) m.open = false; });
}
document.addEventListener('click', (e) => {
    HF_MENUES.forEach((id) => { const m = document.getElementById(id); if (m && m.open && !m.contains(e.target)) m.open = false; });
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hfMenueZu();
});

// ═══════════════════════════════════════
// DIESE WOCHE
// ═══════════════════════════════════════
// Beantwortet "was ist jetzt dran?" mit EINER Hauptaktion. Reihenfolge nach
// Dringlichkeit: nicht gespeicherter Text aus dem Formular > Rueckgabe des
// Ausbilders > Entwurf im Assistenten > laufende Woche leer/angefangen > fehlende Woche > alles fertig.
// Der Entwurf steht so weit oben, weil er die einzige Arbeit ist, die verloren
// gehen kann: er liegt nur im Chat, nicht im Heft (Trichter 27.09.–26.10.2026:
// 96 schrieben dem Assistenten, 15 uebernahmen).

// Entwurf aus dem Assistenten, dessen Woche noch keinen fertigen Bericht hat.
function hfOffenerEntwurf() {
    const e = (typeof AISChat !== 'undefined' && AISChat.offenerEntwurf) ? AISChat.offenerEntwurf() : null;
    if (!e) return null;
    const mo = hfAusDatum(getWeekDates(e.kw, e.jahr).monday);
    const da = hfBerichtFuer(mo);
    return da && da.status !== 'incomplete' ? null : Object.assign({}, e, { montag: mo });
}

// Einmal je Seitenaufruf: Kam jemand zurueck, waehrend ein Entwurf wartet?
// (Gegenstueck zu assistent_weg_mit_entwurf in ais-chat.js, Messung 28.10.2026.)
let hfEntwurfGemeldet = false;
// Gerade aus dem Assistenten gespeichert (ais-chat.js entwurfUebernehmen): die Bühne zeigt
// DIESE Woche, das Blatt landet einmal sichtbar auf dem Stapel (neu = Animation noch offen).
// Kein Stempel dafür: Stempel heißt auf dieser Seite „freigegeben“ (basis.css) — der Moment
// gehört dem Kuli, also den Zeilen und der Unterschrift des Azubis.
let hfFrisch = null;
function hfFrischZeigen(id) {
    hfFrisch = { id, neu: true };
    // „Dein Jahr“ springt mit: wer 2025 nachtraegt, sieht dort die naechste Luecke.
    const frisch = reports.find(r => r.id === id);
    if (frisch) { hfJahrGewaehlt = reportCalendarYear(frisch); renderCalendarHeatmap(); }
    renderNow();
    // Das Blatt muss GANZ zu sehen sein, sonst landet es unbemerkt: am Handy (390 px) liegt der
    // Stapel unter den Knöpfen, gemessen 870–1279 px bei 844 px Bildhöhe. Sofort springen, nicht
    // gleiten — der Assistent geht im selben Moment zu, ein Sprung fällt nicht auf, und die
    // Landung (0,6 s) läuft so nicht während der Fahrt ab.
    const box = document.getElementById('hfNow');
    const stapel = document.getElementById('hfStapel');
    if (!box || !stapel) return;
    // Die Navigation deckt oben den Kopf und am Handy unten die Reiter ab; gerechnet wird mit dem Rest.
    const rand = window.mwlOrdner ? mwlOrdner.rand() : { oben: 0, unten: 0 };
    const hoehe = window.innerHeight - rand.oben - rand.unten, jetzt = window.scrollY + rand.oben;
    const oben = box.getBoundingClientRect().top + window.scrollY - 16;
    const unten = stapel.getBoundingClientRect().bottom + window.scrollY + 24;
    // Passt alles, oben anfangen; sonst zählt das Blatt (Titel darf oben angeschnitten sein).
    const ziel = Math.max((unten - oben <= hoehe ? oben : unten - hoehe) - rand.oben, 0);
    const sichtbar = unten <= jetzt + hoehe && (unten - oben > hoehe || oben >= jetzt);
    if (!sichtbar) window.scrollTo({ top: ziel, behavior: 'auto' });
}
function hfFrischWeg() { if (hfFrisch) { hfFrisch = null; renderNow(); } }
function renderNow() {
    const box = document.getElementById('hfNow');
    if (!box) return;
    const heute = new Date();
    const mo = hfMontag(heute);
    const kw = getWeekNumber(mo);
    const jahr = isoWeekYear(mo);
    const r = hfBerichtFuer(mo);
    const luecken = hfLuecken();
    const entwurf = hfOffenerEntwurf();
    const zurueck = reports
        .filter(x => x.approval && x.approval.state === 'rejected')
        .sort((a, b) => String(b.dateFrom || '').localeCompare(String(a.dateFrom || '')))[0];

    const ico = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
    // data-mess: Klick-Messpunkt (bh-start.js). Der Name kommt aus dem Ziel, nicht
    // aus dem Text — der wechselt je Lage und Sprache.
    const messName = (onclick) => 'hero_' + (onclick.startsWith('AISChat.oeffnen(') ? 'assistent'
        : onclick.startsWith('AISChat.entwurfUebernehmen') ? 'entwurf_uebernehmen'
        : onclick.startsWith('AISChat.nachtragen') ? 'nachtragen'
        : onclick.startsWith('bhEntwurfOeffnen') ? 'formular_entwurf_weiter' : onclick.startsWith('bhEntwurfVerwerfen') ? 'formular_entwurf_weg'
        : /^openWeek|^hfLuecke/.test(onclick) ? 'selbst' : /^editReport/.test(onclick) ? 'weiter'
        : /^viewReport/.test(onclick) ? 'ansehen' : /PDF/i.test(onclick) ? 'pdf' : 'sonst');
    const cta = (text, onclick, icon) =>
        // Symbol links IM Knopf, ohne eigenen Kreis (Wunsch 09.10.2026: der
        // Kreis in der Theme-Farbe sah bei gedeckten Themen wie ein Fleck aus).
        `<button type="button" class="hf-cta" data-mess="${messName(onclick)}" onclick="${onclick}">${ico(icon)}<span>${escapeHtml(text)}</span></button>`;
    const chip = (text, onclick, icon) =>
        `<button type="button" class="hf-chip hf-chip--gross" data-mess="${messName(onclick)}" onclick="${onclick}">${icon ? ico(icon).replace('class="icon"', 'class="icon icon-sm"') : ''}<span>${escapeHtml(text)}</span></button>`;
    const assistent = "AISChat.oeffnen()";
    // Titel einfarbig und ohne Schlusspunkt (30.12.2026). Nur feste Texte, nichts vom Nutzer.
    const t = (vor, wort, nach) => escapeHtml(vor + wort + (nach || ''));

    // fokus = die Woche, um die es im Satz geht; sie liegt oben auf dem Stapel.
    let fokusMo = mo, fokusR = r;
    let titel, text, aktionen, extra = '', nach = '';
    const frisch = hfFrisch && reports.find(x => x.id === hfFrisch.id);
    const offen = typeof bhEntwurfOffen === 'function' && bhEntwurfOffen();

    if (frisch) {
        fokusMo = frisch.dateFrom ? hfMontag(hfAusDatum(frisch.dateFrom)) : mo;
        fokusR = frisch;
        const tage = hfTageMitText(frisch);
        const n = tage ? tage.filter(Boolean).length : 5;
        titel = L(t(`KW ${hfKwText(frisch.week, frisch.dateFrom)} steht im `, 'Heft'), t(`Week ${hfKwText(frisch.week, frisch.dateFrom)} is in your `, 'report book'));
        text = frisch.status === 'complete'
            ? L('Alle Tage sind drin. Ändern kannst du die Woche jederzeit.', 'Every day is filled in. You can change the week at any time.')
            : L(`${n} von 5 Tagen haben Text. Den Rest trägst du nach, wann du willst.`, `${n} of 5 days have text. Add the rest whenever you like.`);
        // Danach: die Woche mitnehmen (PDF) oder gleich die nächste Lücke. Gemessen 30 Tage bis
        // 13.11.2026: 39 schrieben eine erste Woche, nur 20 öffneten je ein PDF.
        const g = luecken[0];
        aktionen = cta(L('Als PDF', 'As PDF'), `exportReportPDF('${frisch.id}')`, 'file') +
            (g ? chip(L(`KW ${hfKwText(getWeekNumber(g), hfYMD(g))} nachtragen`, `Add week ${hfKwText(getWeekNumber(g), hfYMD(g))}`), `AISChat.nachtragen(${getWeekNumber(g)}, ${isoWeekYear(g)})`, 'sparkles')
               : chip(L('Bearbeiten', 'Edit'), `editReport('${frisch.id}')`, 'pen'));
    } else if (offen) {
        const w = offen.w;
        if (bhParseDatum(w.dateFrom)) fokusMo = hfMontag(hfAusDatum(w.dateFrom));
        // Der angefangene Text liegt sichtbar auf dem Blatt, ein Klick darauf schreibt weiter.
        fokusR = { sid: offen.sid, status: 'incomplete', activities: w.activities, dailySchool: w.dailySchool, dailyActivities: w.mode === 'daily' ? w.dailyActivities : null };
        const offenKw = hfKwText(getWeekNumber(fokusMo), hfYMD(fokusMo));
        titel = L(t(`KW ${offenKw} ist noch nicht gespeichert`, ''), t(`Week ${offenKw} is not saved yet`, ''));
        text = offen.editId
            ? L('Du hast die Woche geändert, aber nicht gespeichert. Deine Änderungen sind noch da.', 'You changed this week but did not save it. Your changes are still here.')
            : L('Das Formular ging ohne Speichern zu. Dein Text ist noch da, du kannst weiterschreiben.', 'The form was closed without saving. Your text is still here, just keep writing.');
        const sid = escapeHtml(JSON.stringify(offen.sid));
        aktionen = cta(L('Weiterschreiben', 'Continue'), `bhEntwurfOeffnen(${sid})`, 'pen') +
            chip(L('Verwerfen', 'Discard'), `bhEntwurfVerwerfen(${sid})`, 'trash');
    } else if (zurueck) {
        fokusMo = zurueck.dateFrom ? hfMontag(hfAusDatum(zurueck.dateFrom)) : mo;
        fokusR = zurueck;
        const wer = zurueck.approval.by || L('Dein Ausbilder', 'Your trainer');
        titel = L(t(`KW ${hfKwText(zurueck.week, zurueck.dateFrom)} wurde `, 'zurückgegeben'), t(`Week ${hfKwText(zurueck.week, zurueck.dateFrom)} was `, 'returned'));
        text = zurueck.approval.note
            ? L(`${wer} möchte, dass du nachbesserst. Die Anmerkung steht auf dem Blatt.`, `${wer} would like you to revise it. The note is on the sheet.`)
            : L(`${wer} möchte, dass du die Woche überarbeitest.`, `${wer} would like you to revise this week.`);
        aktionen = cta(L('Überarbeiten', 'Revise'), `editReport('${zurueck.id}')`, 'pen') +
            chip(L('Mit dem Assistenten', 'With the assistant'), assistent, 'sparkles');
    } else if (entwurf) {
        fokusMo = entwurf.montag;
        fokusR = null;
        const n = entwurf.voll.filter(Boolean).length;
        titel = L(t(`Dein Entwurf für KW ${hfKwText(entwurf.kw, entwurf.montag)} `, 'wartet'), t(`Your draft for week ${hfKwText(entwurf.kw, entwurf.montag)} is `, 'waiting'));
        text = L('Der Assistent hat ihn geschrieben, im Heft steht er noch nicht. Übernimm ihn, dann ist die Woche gesichert.',
            'The assistant wrote it, but it is not in your report book yet. Add it to keep the week.');
        extra = `<div class="hf-tage" role="img" aria-label="${escapeHtml(L(`${n} von ${entwurf.voll.length} Tagen im Entwurf`, `${n} of ${entwurf.voll.length} days in the draft`))}">` +
            entwurf.voll.map(v => `<span class="hf-tag-strich${v ? ' is-voll' : ''}"></span>`).join('') +
            `<span class="hf-tage-text" aria-hidden="true">${escapeHtml(L(`${n} von ${entwurf.voll.length} Tagen`, `${n} of ${entwurf.voll.length} days`))}</span></div>`;
        if (!hfEntwurfGemeldet && typeof bhMess === 'function') { hfEntwurfGemeldet = true; bhMess('entwurf_wartet_gesehen'); }
        const chatId = escapeHtml(JSON.stringify(entwurf.chatId));
        aktionen = cta(L('Ins Heft speichern', 'Save to report book'), `AISChat.entwurfUebernehmen(${chatId})`, 'check') +
            chip(L('Im Assistenten weiter', 'Continue in the assistant'), `AISChat.oeffnen(${chatId})`, 'sparkles');
    } else if (!reports.length) {
        titel = L(t('Dein erstes ', 'Berichtsheft'), t('Your first ', 'report book'));
        text = L('Erzähl dem Assistenten in ein paar Sätzen, was diese Woche los war. Er schreibt daraus den Bericht, du prüfst ihn nur noch.',
            'Tell the assistant in a few sentences what happened this week. It writes the report, you just check it.');
        aktionen = cta(L('Mit dem Assistenten schreiben', 'Write with the assistant'), assistent, 'sparkles') +
            chip(L('Selbst schreiben', 'Write it myself'), `openWeek(${kw}, ${jahr})`, 'pen');
        // Wer noch nie eine Woche geschrieben hat, will oft erst sehen, wie eine aussieht
        // (Wunsch 28.10.2026). Bewusst Textlink unter den Knoepfen, kein dritter Knopf.
        nach = `<p class="hf-now-bsp"><a href="${L('/berichtsheft-beispiele/', '/en/berichtsheft-beispiele/')}" data-mess="hero_beispiele">${escapeHtml(L('Erst mal sehen, wie eine fertige Woche aussieht', 'See what a finished week looks like first'))}</a></p>`;
    } else if (!r) {
        titel = L(t('Diese Woche ist noch ', 'leer'), t('This week is still ', 'empty'));
        text = L('Ein paar Stichworte reichen. Der Assistent macht daraus den Bericht in deinem Stil, du prüfst ihn nur noch.',
            'A few keywords are enough. The assistant turns them into a report in your style, you just check it.');
        aktionen = cta(L('Mit dem Assistenten schreiben', 'Write with the assistant'), assistent, 'sparkles') +
            chip(L('Selbst schreiben', 'Write it myself'), `openWeek(${kw}, ${jahr})`, 'pen');
    } else if (r.status === 'incomplete') {
        const tage = hfTageMitText(r);
        const n = tage ? tage.filter(Boolean).length : null;
        titel = L(t('Diese Woche ist ', 'angefangen'), t('This week is ', 'started'));
        text = n === null
            ? L('Der Bericht ist noch ein Entwurf. Wenn alles drinsteht, setz ihn auf vollständig.',
                'The report is still a draft. Once everything is in, mark it as complete.')
            : L('Der Bericht ist noch ein Entwurf. Ergänz die fehlenden Tage selbst oder mit dem Assistenten.',
                'The report is still a draft. Fill in the missing days yourself or with the assistant.');
        if (tage) {
            extra = `<div class="hf-tage" role="img" aria-label="${escapeHtml(L(`${n} von 5 Tagen mit Text`, `${n} of 5 days with text`))}">` +
                tage.map(v => `<span class="hf-tag-strich${v ? ' is-voll' : ''}"></span>`).join('') +
                `<span class="hf-tage-text" aria-hidden="true">${escapeHtml(L(`${n} von 5 Tagen`, `${n} of 5 days`))}</span></div>`;
        }
        aktionen = cta(L('Weiterschreiben', 'Continue'), `editReport('${r.id}')`, 'pen') +
            chip(L('Mit dem Assistenten ergänzen', 'Fill in with the assistant'), assistent, 'sparkles');
    } else if (luecken.length) {
        const g = luecken[0];
        const gkw = getWeekNumber(g);
        fokusMo = g;
        fokusR = null;
        titel = L(t(`KW ${gkw} `, 'fehlt', ' noch'), t(`Week ${gkw} is still `, 'missing'));
        text = luecken.length === 1
            ? L(`Diese Woche ist fertig. Nur KW ${gkw} (${hfZeitraumText(g)}${hfJahrZusatz(g)}) ist noch leer.`, `This week is done. Only week ${gkw} (${hfZeitraumText(g)}${hfJahrZusatz(g)}) is still empty.`)
            : L(`Diese Woche ist fertig. Insgesamt fehlen noch ${luecken.length} Wochen, das ist die älteste.`,
                `This week is done. ${luecken.length} weeks are still missing in total, this is the oldest.`);
        // Nachtragen ist der Fall, fuer den der Assistent am meisten hilft ("weiss nicht
        // mehr genau") — deshalb als zweite Aktion statt "Diese Woche ansehen".
        aktionen = cta(L(`KW ${gkw} nachtragen`, `Add week ${gkw}`), 'hfLueckeOeffnen()', 'plus') +
            chip(L('Mit dem Assistenten', 'With the assistant'), `AISChat.nachtragen(${gkw}, ${isoWeekYear(g)})`, 'sparkles');
    } else {
        const frei = bhIsLocked(r);
        titel = frei ? L(t('Diese Woche ist ', 'freigegeben'), t('This week is ', 'approved'))
            : r.status === 'signed' ? L(t('Diese Woche ist ', 'unterschrieben'), t('This week is ', 'signed'))
            : L(t('Diese Woche ist ', 'fertig'), t('This week is ', 'done'));
        text = frei
            ? L(`${r.approval.by || 'Dein Ausbilder'} hat die Woche abgezeichnet. Keine Lücken, nichts offen.`,
                `${r.approval.by || 'Your trainer'} has signed off this week. No gaps, nothing open.`)
            : L('Keine Lücken, nichts offen. Bis nächste Woche.', 'No gaps, nothing open. See you next week.');
        aktionen = cta(L('Ansehen', 'View'), `viewReport('${r.id}')`, 'eye') +
            chip(L('Drucken & PDF', 'Print & PDF'), `exportReportPDF('${r.id}')`, 'file');
    }

    const fokusKw = getWeekNumber(fokusMo);
    // Yin-Yang-Naht (schreibtisch.css) nur fuer genau Hauptaktion + eine Nebenaktion.
    const yinYang = aktionen.startsWith('<button type="button" class="hf-cta"') &&
        (aktionen.match(/<button /g) || []).length === 2;
    box.innerHTML =
        `<div class="hf-now-kopf"><span class="hf-now-kw">${escapeHtml(L(`KW ${fokusKw}`, `CW ${fokusKw}`))}</span>` +
        `<span>${escapeHtml(hfZeitraumText(fokusMo) + hfJahrZusatz(fokusMo))}</span></div>` +
        `<h2 class="hf-now-titel">${titel.replace(/(KW|[Ww]eek) (?=\d)/g, '$1&nbsp;')}</h2>` +
        `<p class="hf-now-text">${escapeHtml(text)}</p>` + extra +
        `<div class="hf-now-aktionen${yinYang ? ' hf-yy' : ''}">${aktionen}</div>` + nach;
    const riesen = document.getElementById('hfRiesen');
    if (riesen) riesen.textContent = L(`KW ${fokusKw}`, `CW ${fokusKw}`);
    renderStapel(fokusMo, fokusR);
    if (frisch && hfFrisch.neu) {
        hfFrisch.neu = false;
        const b1 = document.querySelector('#hfStapel .hf-blatt.b1');
        if (b1) b1.classList.add('is-neu');
    }
}

// ═══════════════════════════════════════
// BLATTSTAPEL
// ═══════════════════════════════════════
// b1 = die Woche aus dem Satz, b2 = die Woche davor, b3 = der Rest. Gezeigt wird
// nur, was wirklich im Bericht steht: Stempel nur bei echter Freigabe bzw.
// Unterschrift, Rotstift nur mit echter Anmerkung des Ausbilders, Handschrift
// nur bei unterschriebenen Wochen. Nichts wird fuer die Optik erfunden.

const HF_TAGE = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
function hfTagZeile(r, i) {
    if (!r) return '';
    const roh = r.dailyActivities ? String(r.dailyActivities[HF_TAGE[i]] || '') : '';
    for (const z of roh.split('\n')) {
        const s = z.replace(/^\s*[•\-*–·]\s*/, '').trim();
        if (s) return s;
    }
    return '';
}

function hfPdfCfg() {
    try { return JSON.parse(localStorage.getItem('pdf_personal_cfg') || '{}') || {}; } catch (e) { return {}; }
}

function hfStempel(r) {
    if (!r) return '';
    const a = r.approval;
    // Zurueckgegeben schlaegt einen alten Status "signed": kein Stempel auf
    // einem Blatt, das der Ausbilder gerade abgelehnt hat.
    if (a && a.state === 'rejected') return '';
    const art = bhUnterschriftArt(r);
    if (art === 'digital') {
        const d = a.at ? new Date(a.at) : null;
        const datum = d && !isNaN(d) ? d.toLocaleDateString(window.mwlLocale ? window.mwlLocale() : L('de-DE', 'en-GB'), { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
        return `<div class="hf-stempel">${escapeHtml(L('FREIGEGEBEN', 'APPROVED'))}${datum ? `<small>${escapeHtml(datum)}</small>` : ''}</div>`;
    }
    if (art) return `<div class="hf-stempel">${escapeHtml(L('UNTERSCHRIEBEN', 'SIGNED'))}${art === 'papier' ? `<small>${escapeHtml(bhPapierText(r))}</small>` : ''}</div>`;
    return '';
}

// ganz: die volle Anmerkung, wo Platz zum Lesen ist
function hfRotstift(r, ganz) {
    const n = r && r.approval && r.approval.state === 'rejected' && String(r.approval.note || '').trim();
    if (!n) return '';
    return `<div class="hf-rotstift">${escapeHtml(!ganz && n.length > 70 ? n.slice(0, 68) + '…' : n)}</div>`;
}

function renderStapel(fokusMo, r) {
    const box = document.getElementById('hfStapel');
    if (!box) return;
    const kw = getWeekNumber(fokusMo);
    const jahr = isoWeekYear(fokusMo);
    const klick = r && r.sid ? `bhEntwurfOeffnen(${escapeHtml(JSON.stringify(r.sid))})` : r ? (r.status === 'incomplete' || (r.approval && r.approval.state === 'rejected') ? `editReport('${r.id}')` : `viewReport('${r.id}')`)
        : `openWeek(${kw}, ${jahr})`;
    const label = r ? L(`KW ${kw} öffnen`, `Open week ${kw}`) : L(`KW ${kw} schreiben`, `Write week ${kw}`);

    const vorMo = new Date(fokusMo); vorMo.setDate(vorMo.getDate() - 7);
    const vor = hfBerichtFuer(vorMo);

    box.innerHTML =
        `<div class="hf-blatt b3" aria-hidden="true"></div>` +
        `<div class="hf-blatt b2" aria-hidden="true">${hfStempel(vor)}${hfRotstift(vor)}</div>` +
        `<div class="hf-blatt b1" role="button" tabindex="0" onclick="${klick}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}" aria-label="${escapeHtml(label)}">` +
        hfBlattInnen(fokusMo, r) +
        `</div>`;
}

// Beide Unterschriften; auch fuer „Alle Wochen" (bh-wochenbuch.js)
function hfUnterschriften(r) {
    const cfg = hfPdfCfg();
    const azubiUnterschrieben = r && (r.status === 'complete' || r.status === 'signed');
    const nameAzubi = azubiUnterschrieben && cfg.name ? `<span class="hf-hand">${escapeHtml(String(cfg.name).trim())}</span>` : '';
    // Den Namen des Ausbilders schreibt nur seine eigene Freigabe hin. Ein Häkchen des Azubis tat das
    // bis v10.7.0 auch, das sah aus wie eine echte Unterschrift.
    const nameAusb = bhUnterschriftArt(r) === 'digital' && (r.approval.by || cfg.ausbilder)
        ? `<span class="hf-hand">${escapeHtml(String(r.approval.by || cfg.ausbilder).trim())}</span>` : '';
    return `<div class="hf-unterschrift"><div class="hf-us">${nameAzubi}${escapeHtml(L('Unterschrift Azubi', 'Trainee signature'))}</div>` +
        `<div class="hf-us">${nameAusb}${escapeHtml(L('Unterschrift Ausbilder', 'Trainer signature'))}</div></div>`;
}

// Inhalt EINES Vordruck-Blatts (Kopf, fuenf Tageslinien, Rotstift,
// Unterschriften, Stempel) fuer den Stapel auf der Buehne. „Alle Wochen" zeigt
// den ganzen Wochentext und baut ihn selbst (blattHtml in bh-wochenbuch.js).
function hfBlattInnen(fokusMo, r) {
    const kw = getWeekNumber(fokusMo);
    const fr = new Date(fokusMo); fr.setDate(fr.getDate() + 4);
    const kurz = (d) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
    const tageNamen = L('Mo Di Mi Do Fr', 'Mo Tu We Th Fr').split(' ');

    const zeilen = tageNamen.map((name, i) => {
        const schule = !!(r && r.dailySchool && r.dailySchool[HF_TAGE[i]]);
        let txt = hfTagZeile(r, i);
        // Wochenmodus: die Zeilen des Wochentextes der Reihe nach auf die Linien.
        if (r && !r.dailyActivities && r.activities) {
            const alle = String(r.activities).split('\n').map(z => z.replace(/^\s*[•\-*–·]\s*/, '').trim())
                .filter(z => z && !HF_TAGKOPF.test(z));
            txt = alle[i] || '';
        }
        // Sonst stehen die Sternchen der Fettschrift als Text auf dem Blatt (**Drucker**).
        if (txt && window.BHText) txt = BHText.klartext(txt);
        const status = /keine Tätigkeiten|no activities/i.test(txt);
        const leerText = !r && i === 0 ? L('Was war los?', 'What happened?') : '';
        const p = txt
            ? `<p class="${status ? 'is-status' : ''}">${escapeHtml(txt)}</p>`
            : `<p class="is-leer">${escapeHtml(leerText)}</p>`;
        return `<div class="hf-blatt-tag${schule ? ' is-schule' : ''}"><span>${name}</span>${p}</div>`;
    }).join('');

    return `<div class="hf-vk"><span>${escapeHtml(L('Ausbildungsnachweis', 'Training record'))}</span><b>${escapeHtml(L(`KW ${kw}`, `CW ${kw}`))}</b>` +
        `<span>${kurz(fokusMo)} ${escapeHtml(L('bis', 'to'))} ${kurz(fr)}${fr.getFullYear()}</span></div>` +
        `<div>${zeilen}</div>` + hfRotstift(r) +
        hfUnterschriften(r) + hfStempel(r);
}

// ═══════════════════════════════════════
// STAND: vier verschiedene Aussagen
// ═══════════════════════════════════════

// Dieselbe Bedingung zählt die Kachel und filtert die Liste („offen“ im Status-Filter) —
// zwei Fassungen würden auseinanderlaufen, und die Zahl auf der Kachel stimmte nicht mehr
// mit dem überein, was ein Klick darauf zeigt.
function hfWartetAufUnterschrift(r) {
    return r.status === 'complete' && !(r.approval && r.approval.state === 'approved');
}

function updateStats() {
    const offen = reports.filter(hfWartetAufUnterschrift).length;
    animateCounter(document.getElementById('hfSignNum'), offen);
    const txt = document.getElementById('hfSignTxt');
    if (txt) txt.textContent = offen === 1 ? L('Offene Unterschrift', 'Pending signature') : L('Offene Unterschriften', 'Pending signatures');
    hfSignKnopf();
}

// Auch renderReports ruft das: wer den Status-Filter von Hand umstellt, ändert den Zustand
// der Kachel mit.
function hfSignKnopf() {
    const knopf = document.getElementById('hfSignKf');
    if (knopf) {
        const offen = reports.filter(hfWartetAufUnterschrift).length;
        const an = (document.getElementById('statusFilter') || {}).value === 'offen';
        knopf.disabled = offen === 0 && !an;
        knopf.classList.toggle('is-an', an);
        knopf.setAttribute('aria-pressed', an ? 'true' : 'false');
        knopf.title = an ? L('Filter aufheben', 'Clear filter') : (offen ? L('Nur diese Wochen zeigen', 'Show only these weeks') : '');
    }
}

// Klick auf „Offene Unterschriften“: Liste auf genau diese Wochen filtern. Suche und Jahr
// gehen dabei zurück, sonst zeigte die Liste weniger als die Zahl auf der Kachel. Zweiter
// Klick hebt den Filter wieder auf.
function hfOffeneZeigen() {
    const status = document.getElementById('statusFilter');
    if (!status) return;
    const an = status.value !== 'offen';
    status.value = an ? 'offen' : '';
    if (an) {
        const suche = document.getElementById('searchInput'), jahr = document.getElementById('yearFilter');
        if (suche) suche.value = '';
        if (jahr) jahr.value = '';
    }
    renderReports();
    const ziel = document.getElementById('reportList');
    if (an && ziel) ziel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ═══════════════════════════════════════
// STREAK CALCULATION
// ═══════════════════════════════════════

function updateStreak() {
    const el = document.getElementById('streakNum');
    const txt = document.getElementById('streakTxt');
    const setzen = (n) => {
        animateCounter(el, n);
        if (txt) txt.textContent = n === 1 ? L('Woche am Stück', 'week in a row') : L('Wochen am Stück', 'weeks in a row');
    };
    if (reports.length === 0) { setzen(0); return; }

    let checkDate = hfMontag(new Date());
    let streak = 0;

    // Grace-Period: ist diese Woche noch leer, zaehlt die Serie ab letzter Woche.
    if (!hfBerichtFuer(checkDate)) {
        checkDate.setDate(checkDate.getDate() - 7);
        if (!hfBerichtFuer(checkDate)) { setzen(0); return; }
    }
    for (let i = 0; i < 200; i++) {
        if (!hfBerichtFuer(checkDate)) break;
        streak++;
        checkDate.setDate(checkDate.getDate() - 7);
    }
    setzen(streak);
}

// ═══════════════════════════════════════
// PROGRESS TRACKING
// ═══════════════════════════════════════

function updateProgress() {
    // Laenge der Ausbildung aus Beginn/Ende (Deckblatt oder Haupt-App). Ohne
    // beides bleibt es bei der 3-jaehrigen Annahme (156 Wochen) — fuer eine
    // 2-jaehrige oder 3,5-jaehrige Ausbildung war die Zahl vorher einfach falsch.
    const { beginn, ende } = bhAusbildungsZeitraum();
    const zeitraumBekannt = beginn && ende && ende > beginn;
    const maxWeeks = zeitraumBekannt
        ? Math.max(1, Math.round((ende - beginn) / (7 * 86400000)))
        : 156;
    // Nach Montag, nicht nach Ausbildungsjahr + KW: dort zaehlten KW 48/2025 und KW 48/2026 als eine.
    const documentedWeeks = new Set(reports.map(r => r.dateFrom ? hfYMD(hfMontag(hfAusDatum(r.dateFrom))) : `${r.year}-${r.week}`)).size;
    const percent = Math.min(Math.round((documentedWeeks / maxWeeks) * 100), 100);

    animateCounter(document.getElementById('progressNum'), percent, ' %');
    const fill = document.getElementById('progressBarFill');
    if (fill) fill.style.width = percent + '%';
    const sub = document.getElementById('progressSub');
    if (sub) {
        sub.textContent = zeitraumBekannt
            ? L(`${documentedWeeks} von ${maxWeeks} Wochen`, `${documentedWeeks} of ${maxWeeks} weeks`)
            : L(`${documentedWeeks} von ca. ${maxWeeks} Wochen`, `${documentedWeeks} of about ${maxWeeks} weeks`);
        sub.parentElement.title = L('Dokumentierte Ausbildungswochen', 'Documented training weeks');
    }
}

// ═══════════════════════════════════════
// LUECKEN
// ═══════════════════════════════════════

function updateLuecken() {
    const n = hfLuecken().length;
    const knopf = document.getElementById('hfLuecke');
    const txt = document.getElementById('hfLueckeTxt');
    animateCounter(document.getElementById('hfLueckeNum'), n);
    // „nicht angelegt“ statt „fehlend“: gezählt werden nur Wochen OHNE Bericht. Ein Entwurf ist
    // angelegt und zählt nicht — unter „Fehlende Wochen: 0“ neben einem Entwurf in der Liste
    // las man das als Fehler (gemeldet 18.12.2026). Die Bedeutung bleibt: hfLuecken() füttert
    // auch „Mehrere Wochen“, das genau die nicht angelegten Wochen schreibt.
    if (txt) txt.textContent = n === 1 ? L('Woche nicht angelegt', 'Week not started') : L('Wochen nicht angelegt', 'Weeks not started');
    if (knopf) {
        knopf.disabled = n === 0;
        knopf.classList.toggle('is-offen', n > 0);
        knopf.title = n ? L('Zur ältesten nicht angelegten Woche', 'Go to the oldest week not started') : L('Jede Woche bis heute ist angelegt. Entwürfe zählen als angelegt.', 'Every week up to today has been started. Drafts count as started.');
    }
}

function hfLueckeOeffnen() {
    const g = hfLuecken()[0];
    if (g) openWeek(getWeekNumber(g), isoWeekYear(g));
}

// ═══════════════════════════════════════
// DEIN JAHR (Wochenstreifen)
// ═══════════════════════════════════════

// Ein Jahr hat 52 ODER 53 ISO-Wochen: 53, wenn der 1. Januar ein Donnerstag ist
// oder in einem Schaltjahr ein Mittwoch. 2026 hat 53 — mit der festen 52 fiel
// die letzte Woche des Jahres aus dem Streifen.
function isoWeeksInYear(year) {
    const jan1 = new Date(year, 0, 1).getDay();
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return (jan1 === 4 || (leap && jan1 === 3)) ? 53 : 52;
}

// report.year ist das AUSBILDUNGSjahr (1/2/3), nicht das Kalenderjahr — der
// Streifen muss das Kalenderjahr aus dateFrom lesen, sonst leuchtet KW 35 aus 2025
// im Jahr 2026 mit. Und zwar das Jahr der KALENDERWOCHE: der 29.12.2025 ist KW 1/2026, mit den
// ersten vier Ziffern des Datums oeffnete eine Luecke in KW 1/2025 diesen Bericht.
function reportCalendarYear(r) {
    const d = hfAusDatum(r.dateFrom);
    return d && !isNaN(d) ? isoWeekYear(d) : null;
}

// Blaettern in „Dein Jahr“. Bis v10.4.2 zeigte die Karte fest das laufende Jahr: wer dort schon
// Berichte hatte, kam an keine Woche aus dem Vorjahr (Anfrage eines Azubis 27.12.2026).
let hfJahrGewaehlt = null;
// Ab Ausbildungsbeginn; ohne ihn drei Jahre zurueck, so lang wie eine Ausbildung.
function hfErstesJahr(years, nowYear) {
    const { beginn } = bhAusbildungsZeitraum();
    return Math.min(nowYear, ...years, beginn ? isoWeekYear(beginn) : nowYear - 3);
}
function hfJahrBlaettern(schritt) {
    hfJahrGewaehlt = Number(document.getElementById('calendarYear').textContent) + schritt;
    renderCalendarHeatmap();
    // Am Rand wird der gedrueckte Knopf inaktiv und verloere den Fokus.
    const nav = document.getElementById('calendarNav');
    if (nav && document.activeElement === document.body) nav.querySelector('button:not(:disabled)')?.focus();
}
function hfJahrKnoepfe(year, erstes, letztes) {
    const nav = document.getElementById('calendarNav');
    if (!nav) return;
    nav.hidden = erstes === letztes;
    [...nav.querySelectorAll('button')].forEach((b, i) => {
        const ziel = year + (i ? 1 : -1);
        b.disabled = ziel < erstes || ziel > letztes;
        b.setAttribute('aria-label', L(`Jahr ${ziel} zeigen`, `Show ${ziel}`));
        b.title = b.disabled ? '' : String(ziel);
    });
}

function renderCalendarHeatmap() {
    const grid = document.getElementById('calendarGrid');
    if (!grid) return;
    const now = new Date();
    const nowYear = isoWeekYear(now);

    // Standard ist das laufende Jahr. Liegt darin nichts, aber in einem früheren,
    // wird das jüngste Jahr mit Berichten gezeigt — die Überschrift nennt es.
    const years = [...new Set(reports.map(reportCalendarYear).filter(Boolean))];
    const erstes = hfErstesJahr(years, nowYear), letztes = Math.max(nowYear, ...years);
    const standard = (years.includes(nowYear) || !years.length) ? nowYear : Math.max(...years);
    const year = hfJahrGewaehlt === null ? standard : Math.min(letztes, Math.max(erstes, hfJahrGewaehlt));
    document.getElementById('calendarYear').textContent = year;
    hfJahrKnoepfe(year, erstes, letztes);

    // Je Woche der weiteste Stand; eine Freigabe zaehlt wie "unterschrieben".
    const weekMap = {};
    reports.forEach(r => {
        const ry = reportCalendarYear(r);
        if (ry !== null && ry !== year) return;
        const st = bhIsLocked(r) ? 'signed' : r.status;
        const existing = weekMap[r.week];
        if (!existing || statusPriority(st) > statusPriority(existing)) weekMap[r.week] = st;
    });
    // Fehlende Wochen aus derselben Rechnung wie das Kaestchen „Wochen nicht angelegt“.
    const fehlt = new Set(hfLuecken().filter(d => isoWeekYear(d) === year).map(d => getWeekNumber(d)));

    const STATUS_TEXT = {
        signed: L('unterschrieben', 'signed'),
        complete: L('fertig', 'done'),
        incomplete: L('Entwurf', 'draft')
    };
    // 🔴 Der Zustand steht in der FORM (Stempelring, Haken, Strichelrahmen,
    // Rotstift-Kringel), nicht in Abstufungen der Theme-Farbe. Die erste Fassung
    // (v8.1.12) stufte nur --primary ab — bei einem gedeckten Theme waren die
    // Stufen ununterscheidbar (Screenshot des Nutzers, graubraun).
    const STATUS_CLASS = { signed: 'is-stempel', complete: 'is-haken', incomplete: 'is-entwurf' };
    const MONTHS = L('Januar Februar März April Mai Juni Juli August September Oktober November Dezember',
        'January February March April May June July August September October November December').split(' ');
    const totalWeeks = isoWeeksInYear(year);
    const currentWeek = year === nowYear ? getWeekNumber(now) : (year < nowYear ? totalWeeks + 1 : 0);

    // Jede Woche gehört zu dem Monat, in dem ihr Donnerstag liegt (ISO-Regel).
    // isoWeekMonday() (bh-bericht.js) liefert UTC-Mitternacht, also wird hier auch
    // in UTC gerechnet.
    const buckets = MONTHS.map(() => []);
    for (let w = 1; w <= totalWeeks; w++) {
        const thursday = isoWeekMonday(year, w);
        thursday.setUTCDate(thursday.getUTCDate() + 3);
        buckets[thursday.getUTCMonth()].push(w);
    }

    const haken = '<svg class="hf-k-haken" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13.5l5 4.5L20 6"/></svg>';
    grid.innerHTML = buckets.map((weeks, m) => {
        const felder = weeks.map(w => {
            const status = weekMap[w] || null;
            const istFehlt = !status && fehlt.has(w);
            const mon = isoWeekMonday(year, w);
            const dm = `${mon.getUTCDate()}.${mon.getUTCMonth() + 1}.`;
            const statusLabel = status ? STATUS_TEXT[status]
                : istFehlt ? L('fehlt', 'missing')
                : (w > currentWeek ? L('noch nicht dran', 'not yet') : L('kein Bericht', 'no report'));
            const label = L(`KW ${w}, ab ${dm}: ${statusLabel}`, `Week ${w}, from ${dm}: ${statusLabel}`);
            const cls = 'hf-kfeld' + (status ? ' ' + STATUS_CLASS[status] : '') + (istFehlt ? ' is-fehlt' : '')
                + (w === currentWeek ? ' is-now' : '') + (!status && w > currentWeek ? ' is-zukunft' : '');
            return `<button type="button" class="${cls}" data-week="${w}" tabindex="-1" aria-label="${label}" onclick="openWeek(${w}, ${year})">` +
                `<span class="hf-kfeld-nr">${w}</span>${status === 'complete' ? haken : ''}<span class="hf-tip" aria-hidden="true">${label}</span></button>`;
        }).join('');
        return `<div class="hf-kmonat"><span class="hf-kmonat-name">${MONTHS[m]}</span><div class="hf-kfelder">${felder}</div></div>`;
    }).join('');

    // Rollender Fokus: nur EINE Woche liegt in der Tab-Reihenfolge, innerhalb wird
    // mit den Pfeiltasten gewandert. 53 Tabstopps vor dem ersten Knopf wären
    // sonst für Tastaturnutzer eine Zumutung.
    const cells = [...grid.querySelectorAll('.hf-kfeld')];
    const start = cells.find(c => c.classList.contains('is-now')) || cells[0];
    if (start) start.tabIndex = 0;
    grid.onkeydown = (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[e.key];
        if (step === undefined) return;
        const i = cells.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        const next = cells[Math.max(0, Math.min(cells.length - 1, i + step))];
        cells.forEach(c => { c.tabIndex = -1; });
        next.tabIndex = 0;
        next.focus();
    };
}

function statusPriority(status) {
    return { 'incomplete': 1, 'complete': 2, 'signed': 3 }[status] || 0;
}

// Hieß filterByWeek und filterte nichts: die Funktion öffnete einen Bericht
// und leerte dabei Suchfeld, Jahr- und Status-Filter des Nutzers als Nebenwirkung.
// Die Heatmap zeigt EIN Jahr — der Klick muss es mitbringen. Vorher fand
// „KW 12" den Bericht aus dem Vorjahr, und ein neuer Bericht bekam die Daten
// des laufenden Jahres, egal welches Jahr ueber der Uebersicht stand.
function openWeek(week, year) {
    const jahr = year || isoWeekYear(new Date());
    const filtered = reports.filter(r => r.week === week
        && (reportCalendarYear(r) === null || reportCalendarYear(r) === jahr));
    if (filtered.length > 0) {
        viewReport(filtered[0].id);
    } else {
        neueWoche(week, jahr);
    }
}
function neueWoche(week, jahr) {
    openNewReportModal({ montag: getWeekDates(week, jahr).monday });
}

// ═══════════════════════════════════════
// RENDER REPORTS
// ═══════════════════════════════════════

// Erste inhaltliche Zeile einer Woche — ohne Aufzaehlungszeichen, ohne die
// Tagesueberschriften aus combineDailyToWeeklyText() ("Montag:"). Bei reinen
// Fehlwochen ist der Statusvermerk der einzige Inhalt.
const HF_TAGKOPF = /^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday):?$/i;
// Quelle nach r.mode wie die Wortzahl der Zeile, nicht danach, ob dailyActivities existiert:
// der IHK-Import legt auch Wochen im Wochenmodus mit LEEREN Tagesfeldern an, und die Zeile
// zeigte dann „fertig“ + „Noch kein Text“ neben einer Wortzahl > 0 (gemeldet 18.12.2026).
// Danach das jeweils andere Feld und die Berufsschule — eine reine Schulwoche hat nur die.
// Klartext über BHText: sonst stand „**Rocketmedia**“ mit Sternchen in der Vorschau.
function hfVorschau(r) {
    const tage = r.dailyActivities
        ? ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(k => r.dailyActivities[k] || '').join('\n')
        : '';
    const quellen = r.mode === 'daily' ? [tage, r.activities, r.school] : [r.activities, tage, r.school];
    const klar = (s) => window.BHText && typeof BHText.klartext === 'function' ? BHText.klartext(String(s)) : String(s);
    let vermerk = '';
    for (const quelle of quellen) {
        for (const roh of klar(quelle || '').split('\n')) {
            const z = roh.replace(/^\s*[•\-*–·]\s*/, '').trim();
            if (!z || HF_TAGKOPF.test(z)) continue;
            if (!/keine Tätigkeiten|no activities/i.test(z)) return z;
            if (!vermerk) vermerk = z;
        }
    }
    return vermerk;
}

// Mit einem Betrieb verbunden zeichnet der Ausbilder dort ab, der Freigabe-Link faellt dann weg.
function bhImBetrieb() {
    try {
        const st = JSON.parse(localStorage.getItem('bh_b2b_status') || 'null');
        return !!st && (st.rolle === 'ausbilder' || (st.rolle === 'azubi' && localStorage.getItem('bh_b2b_ok') === st.betriebId + '|' + st.userId));
    } catch (e) { return false; }
}

function renderReports() {
    if (window.BHWochenbuch) BHWochenbuch.auffrischen();
    bhPapierLeiste();
    const list = document.getElementById('reportList');
    const emptyState = document.getElementById('emptyState');
    const reportCount = document.getElementById('reportCount');

    // Filters
    const searchTerm = document.getElementById('searchInput').value.toLowerCase().trim().replace(/^(?:kw|cw|week|woche)\s*(?=\d)/, 'kw ');
    const yearFilter = document.getElementById('yearFilter').value;
    const statusFilter = document.getElementById('statusFilter').value;
    const sortOrder = document.getElementById('sortOrder')?.value || 'newest';

    let filtered = reports.filter(r => {
        // Search in activities AND dailyActivities
        let searchableText = (r.activities || '').toLowerCase();
        if (r.dailyActivities) {
            Object.values(r.dailyActivities).forEach(t => searchableText += ' ' + (t || '').toLowerCase());
        }
        const matchesSearch = searchableText.includes(searchTerm) ||
            (r.department && r.department.toLowerCase().includes(searchTerm)) ||
            [`kw ${r.week}`, `kw ${r.week}/${reportCalendarYear(r)}`, `kw ${r.week} ${reportCalendarYear(r)}`].some(x => x.includes(searchTerm));
        const matchesYear = !yearFilter || r.year.toString() === yearFilter;
        const matchesStatus = !statusFilter || (statusFilter === 'offen' ? hfWartetAufUnterschrift(r) : r.status === statusFilter);
        return matchesSearch && matchesYear && matchesStatus;
    });
    hfSignKnopf();

    const getSortKey = (r) => {
        if (r.dateFrom) return r.dateFrom;
        return `${r.year}-${r.week.toString().padStart(2, '0')}`;
    };

    // Sort
    switch (sortOrder) {
        case 'newest':
            filtered.sort((a, b) => getSortKey(b).localeCompare(getSortKey(a)));
            break;
        case 'oldest':
            filtered.sort((a, b) => getSortKey(a).localeCompare(getSortKey(b)));
            break;
        case 'week-asc':
            filtered.sort((a, b) => a.week - b.week || getSortKey(a).localeCompare(getSortKey(b)));
            break;
        case 'week-desc':
            filtered.sort((a, b) => b.week - a.week || getSortKey(b).localeCompare(getSortKey(a)));
            break;
    }

    // Die Zahl neben "Deine Wochen": gefiltert als "12 von 57", sonst nur die Zahl.
    reportCount.textContent = filtered.length === reports.length
        ? String(reports.length)
        : L(`${filtered.length} von ${reports.length}`, `${filtered.length} of ${reports.length}`);
    // Ohne eine einzige Woche gibt es nichts zu suchen, filtern oder sortieren. Gemessen
    // 13.11.2026 am Handy: sechs Bedienelemente (~180 px) standen VOR „Hier stehen gleich
    // deine Wochen". Der Papierkorb bleibt, wenn etwas drin ist (CSS .hf-filter.is-leer).
    const filterLeiste = document.querySelector('.hf-filter');
    if (filterLeiste) filterLeiste.classList.toggle('is-leer', reports.length === 0);
    // Touch ohne Tastatur: „(Strg+F)" im Platzhalter verspricht dort etwas, das es nicht gibt.
    const suche = document.getElementById('searchInput');
    if (suche && !suche.dataset.touch && window.matchMedia && matchMedia('(hover: none)').matches) {
        suche.dataset.touch = '1';
        suche.placeholder = L('Suchen', 'Search');
    }

    if (filtered.length === 0) {
        list.innerHTML = '';
        emptyState.style.display = 'block';
        return;
    }
    emptyState.style.display = 'none';

    const ohneLink = bhImBetrieb() || bhPapier();

    list.innerHTML = filtered.map((report) => {
        // Zustand wie auf echtem Papier: Rotstift (zurueckgegeben) > Stempel
        // (freigegeben/unterschrieben) > Vermerk (fertig/Entwurf). Eine veraltete
        // oder ungueltige Freigabe zeigt weiter die Warnung aus bh-freigabe.js —
        // die ist eine Sicherheitsaussage und gehoert nicht in Handschrift.
        const a = report.approval;
        const warnung = a && a.state === 'approved' && (a.stale || a.sigStatus === 'ungueltig');
        let zustand;
        if (a && a.state === 'rejected') {
            const ohne = a.widerrufen ? L('Freigabe widerrufen', 'Approval revoked') : L('zurückgegeben', 'returned');
            const voll = (a.by ? a.by + ': ' : '') + (a.note || ohne);
            zustand = `<span class="hf-rot" title="${escapeHtml(voll)}">${escapeHtml(a.note ? (a.note.length > 48 ? a.note.slice(0, 46) + '…' : a.note) : ohne)}</span>`;
        } else if (warnung) {
            zustand = bhApprovalBadge(report);
        } else if (a && a.state === 'approved') {
            zustand = `<span class="hf-mini-stempel">${L('FREIGEGEBEN', 'APPROVED')}</span>`;
        } else if (report.status === 'signed') {
            zustand = `<span class="hf-mini-stempel">${L('UNTERSCHRIEBEN', 'SIGNED')}${report.ihkSigned ? '' : `<small>${escapeHtml(bhPapierText(report))}</small>`}</span>`;
        } else if (report.status === 'complete') {
            zustand = `<span class="hf-vermerk">${L('fertig, wartet auf Unterschrift', 'done, awaiting signature')}</span>`;
        } else {
            zustand = `<span class="hf-vermerk is-entwurf">${L('Entwurf', 'Draft')}</span>`;
        }

        const textForWords = report.mode === 'daily'
            ? Object.values(report.dailyActivities || {}).join(' ')
            : (report.activities || '');
        const wordCount = (textForWords + ' ' + (report.school || '')).split(/\s+/).filter(w => w.length > 0).length;
        const isSelected = selectedIds.has(report.id);
        const vorschau = hfVorschau(report);
        const meta = `${bhStunden(report.hours)} ${L('Std.', 'hrs')}, ${wordCount} ${wordCount === 1 ? L('Wort', 'word') : L('Wörter', 'words')}`;
        const klick = bulkMode ? `toggleSelect('${report.id}')` : `viewReport('${report.id}')`;

        return `
                    <div class="report-item${bhApprovalKlasse(report)}${bulkMode ? ' hat-auswahl' : ''}${isSelected ? ' is-gewaehlt' : ''}" data-id="${report.id}"
                         tabindex="0" onclick="${klick}" onkeydown="if(event.key==='Enter'&&event.target===this)this.click()">
                        ${bulkMode ? `<input type="checkbox" ${isSelected ? 'checked' : ''} aria-label="${L('Auswählen', 'Select')}" onclick="event.stopPropagation();toggleSelect('${report.id}')">` : ''}
                        <div class="hf-zeile-kw">
                            <b>${report.week}</b>
                            <small>${L(`${report.year}. Jahr`, `Year ${report.year}`)}</small>
                        </div>
                        <div class="hf-zeile-mitte">
                            <div class="hf-zeile-kopf">
                                <span class="hf-zeile-datum">${formatDate(report.dateFrom)} - ${formatDate(report.dateTo)}</span>
                                ${report.department ? `<span class="hf-zeile-abt">${escapeHtml(report.department)}</span>` : ''}
                            </div>
                            <p class="hf-zeile-vorschau${vorschau ? '' : ' is-leer'}">${vorschau ? escapeHtml(vorschau) : L('Noch kein Text', 'No text yet')}</p>
                            <span class="hf-zeile-meta">${meta}</span>
                        </div>
                        <div class="hf-zeile-status">${zustand}</div>
                        ${!bulkMode ? `
                        <div class="report-actions" onclick="event.stopPropagation()">
                            ${bhStandKnopf(report)}
                            ${!ohneLink ? `<button class="btn-icon" onclick="openFreigabeModal('${report.id}')" title="${L('Freigabe durch Ausbilder', 'Trainer sign-off')}" aria-label="${L('Freigabe durch Ausbilder', 'Trainer sign-off')}"><svg class="icon"><use href="#i-tie"/></svg></button>` : ''}
                            <button class="btn-icon" onclick="editReport('${report.id}')" title="${L('Bearbeiten', 'Edit')}" aria-label="${L('Bearbeiten', 'Edit')}"><svg class="icon"><use href="#i-edit"/></svg></button>
                            <button class="btn-icon success" onclick="duplicateReport('${report.id}')" title="${L('Duplizieren', 'Duplicate')}" aria-label="${L('Duplizieren', 'Duplicate')}"><svg class="icon"><use href="#i-copy"/></svg></button>
                            <button class="btn-icon" onclick="exportReportPDF('${report.id}')" title="${L('Drucken oder als PDF', 'Print or save as PDF')}" aria-label="${L('Drucken oder als PDF', 'Print or save as PDF')}"><svg class="icon"><use href="#i-file"/></svg></button>
                            <button class="btn-icon danger" onclick="deleteReport('${report.id}')" title="${L('Löschen', 'Delete')}" aria-label="${L('Löschen', 'Delete')}"><svg class="icon"><use href="#i-trash"/></svg></button>
                        </div>
                        <div class="ais-del-confirm-strip" onclick="event.stopPropagation()">
                            <span class="ais-del-confirm-label">${L('Löschen?', 'Delete?')}</span>
                            <button class="ais-del-btn-nein" onclick="cancelDeleteReport('${report.id}')">${L('Nein', 'No')}</button>
                            <button class="ais-del-btn-ja" onclick="confirmDeleteReport('${report.id}')">${L('Ja', 'Yes')}</button>
                        </div>` : ''}
                    </div>
                `;
    }).join('');

}
