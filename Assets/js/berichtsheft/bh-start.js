// ═══ BH-START ═══
// Tastenkuerzel, globale Ereignis-Anmeldungen und der Start beim DOMContentLoaded.
// Laedt vor ais-studio.js; AIStudio.init() steht im DOMContentLoaded-Rueckruf
// und laeuft damit erst, wenn alle Dateien da sind.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// KEYBOARD SHORTCUTS
// ═══════════════════════════════════════

document.addEventListener('keydown', (e) => {
    // Don't trigger in inputs/textareas
    const tag = e.target.tagName;
    const inModal = document.querySelector('.modal.active');

    if (e.key === 'Escape') {
        if (document.getElementById('pdfModal')?.classList.contains('active')) {
            closePDFModal();
            return;
        }
        if (inModal) {
            closeReportModal();
            closeViewModal();
            if (typeof closeTrashModal === 'function') closeTrashModal();
        }
        if (bulkMode) toggleBulkMode();
        return;
    }

    // Ctrl+S to save when in modal
    if (e.ctrlKey && e.key === 's' && inModal) {
        e.preventDefault();
        const form = document.getElementById('reportForm');
        if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
        return;
    }

    // Don't trigger letter shortcuts in inputs
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;

    // Ein Kürzel darf keinen zweiten Dialog über den offenen legen.
    if (inModal
        || document.getElementById('pdfModal')?.classList.contains('active')
        || document.getElementById('aiStudioPanel')?.classList.contains('open')
        || document.getElementById('fotoImport')?.classList.contains('active')
        || document.querySelector('#hfBuch:not([hidden])')) return;

    switch (e.key.toLowerCase()) {
        case 'n':
            e.preventDefault();
            openNewReportModal();
            break;
        case 'e':
            e.preventDefault();
            openPDFModal(null);
            break;
        case 'f':
            if (e.ctrlKey) {
                e.preventDefault();
                document.getElementById('searchInput').focus();
            }
            break;
    }
});

// ═══════════════════════════════════════
// EVENT LISTENERS
// ═══════════════════════════════════════

// Close PDF modal on overlay click
document.addEventListener('click', (e) => {
    const overlay = document.getElementById('pdfModal');
    if (overlay && e.target === overlay) closePDFModal();
});

// ═══ MESSPUNKTE ═══ Seitenstart (nach allen DOMContentLoaded-Rueckrufen, dann
// sind die Berichte geladen) und jeder Klick auf ein Element mit data-mess.
// 'erstbesuch' einmal je Browser und nur ohne Berichte: die Zahl, an der sich
// alles Weitere im Trichter misst (Pageviews zaehlen Bestandsnutzer mit).
window.addEventListener('load', () => {
    const n = reports.length;
    bhMess('geladen', { bestand: n === 0 ? '0' : n < 4 ? '1-3' : n < 11 ? '4-10' : '11+' });
    try {
        if (!n && !localStorage.getItem('bh_mess_erstbesuch')) {
            localStorage.setItem('bh_mess_erstbesuch', '1');
            bhMess('erstbesuch');
        }
    } catch (e) { /* Privatmodus: dann eben ohne */ }
});
document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-mess]');
    if (t) bhMess('klick_' + t.getAttribute('data-mess'));
}, true);

document.addEventListener('DOMContentLoaded', () => {
    // Character counter + quality meter
    const textarea = document.getElementById('reportActivities');
    const counter = document.getElementById('charCount');

    textarea.addEventListener('input', () => {
        counter.textContent = textarea.value.length + ' Zeichen';
        updateQualityMeter(textarea.value);

        // Auto-save draft (debounced)
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(saveDraft, 1500);
    });

    // Wer die App wegwischt oder die Seite verlaesst, verlor sonst den Text der letzten 1,5 Sekunden.
    document.addEventListener('visibilitychange', () => { if (document.hidden && autoSaveTimer) saveDraft(); });

    // Auto-set dates when week changes. Das Jahr kommt aus dem Datum, das
    // gerade im Formular steht (bhFormularJahr) — VOR dem Ueberschreiben lesen.
    document.getElementById('reportWeek').addEventListener('change', (e) => {
        const week = parseInt(e.target.value);
        if (week >= 1 && week <= 53) {
            const { monday, friday } = getWeekDates(week, bhFormularJahr());
            document.getElementById('reportDateFrom').value = monday;
            document.getElementById('reportDateTo').value = friday;
            bhAusbildungsjahrVorbelegen(monday, true);
            // Re-render daily fields with correct dates
            if (currentMode === 'daily') renderDailyFields();
        }
    });

    // Und die Gegenrichtung: wer ein Datum waehlt, bekommt KW und Freitag dazu.
    // Vorher blieb die KW auf der Vorgabe stehen und der Bericht hiess „KW 38",
    // obwohl die Daten im Dezember lagen. Auf den Montag gerundet, weil der
    // Ausbildungsnachweis wochenweise gefuehrt wird und die Tagesfelder ohnehin
    // am Montag beginnen.
    document.getElementById('reportDateFrom').addEventListener('change', (e) => {
        const gewaehlt = bhParseDatum(e.target.value);
        if (!gewaehlt) return;
        const week = getWeekNumber(gewaehlt);
        const { monday, friday } = getWeekDates(week, isoWeekYear(gewaehlt));
        document.getElementById('reportWeek').value = week;
        e.target.value = monday;
        document.getElementById('reportDateTo').value = friday;
        bhAusbildungsjahrVorbelegen(monday, true);
        if (currentMode === 'daily') renderDailyFields();
    });

    // Close modals on backdrop click
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.classList.remove('active');
                document.body.style.overflow = '';
            }
        });
    });

    // Initialize mode toggle UI
    setMode(currentMode);

    // Restore theme
    restoreTheme();

    // Load reports
    loadReports();

    // renderNow() ersetzt die Knöpfe bei jedem Wochenwechsel, der Bereich bleibt.
    const aktionen = document.getElementById('hfNow');
    const assistent = document.getElementById('aiStudioFab');
    if (aktionen && assistent && 'IntersectionObserver' in window) {
        new IntersectionObserver(([eintrag]) => {
            // Nicht nur "nach oben weg": unter Gestalten laesst sich die Buehne nach unten schieben oder ausblenden.
            assistent.classList.toggle('is-sichtbar', !eintrag.isIntersecting);
        }).observe(aktionen);
    }

    // Freigabe-Antwort aus dem Link uebernehmen (#fb=...) — erst NACH
    // loadReports(), sonst gibt es die Woche noch nicht, der die
    // Entscheidung zugeordnet werden soll.
    bhHandleHash();

    // B2B: Betriebs-Anbindung. Zieht bei einem Azubi die serverseitigen
    // Freigaben in report.approval — nach bhHandleHash, damit der Link-Weg
    // (falls gleichzeitig genutzt) zuerst greift.
    if (typeof b2bUiInit === 'function') b2bUiInit();

    // Initialize AI Studio
    AIStudio.init();

    // Frist des IHK-Hefts. Das Datum steht hier und in der Terminliste, im Januar 2027 kann das raus.
    try {
        const frist = document.getElementById('bhIhkFrist');
        const hatImport = reports.some(r => r && r.source === 'ihk-import');
        if (frist && new Date() < new Date(2027, 0, 1) && !localStorage.getItem('bh_ihk_frist_weg') && !hatImport) {
            frist.hidden = false;
            document.getElementById('bhIhkFristZu').addEventListener('click', () => {
                frist.hidden = true;
                try { localStorage.setItem('bh_ihk_frist_weg', '1'); } catch (e) {}
            });
            document.getElementById('bhIhkFristK').addEventListener('click', () => {
                if (typeof bhMess === 'function') bhMess('ihk_frist_klick');
            });
        }
    } catch (e) { /* ohne Speicher eben ohne Hinweis */ }

    // Tiefer Einstieg von /ihk-berichtsheft/: ?import=ihk oeffnet den
    // IHK-PDF-Import direkt, damit niemand den Knopf in der Werkzeugleiste
    // suchen muss. Erst hier, nach loadReports(), sonst fehlt der
    // Dubletten-Abgleich gegen die vorhandenen Wochen.
    try {
        if (new URLSearchParams(location.search).get('import') === 'ihk'
            && typeof openIhkImport === 'function') openIhkImport();
    } catch (e) { /* kein URLSearchParams: dann eben ohne Tiefeinstieg */ }
});
