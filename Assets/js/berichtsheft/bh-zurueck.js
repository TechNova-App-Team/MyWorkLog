// ═══ ZURUECK MODULE ═══
// Zurueck (Wischgeste, Android-Taste, Maustaste, Browser-Pfeil) schliesst die oberste
// offene Ebene, statt das Berichtsheft zu verlassen. Je offener Ebene liegt ein
// History-Eintrag. Ebenen werden am DOM erkannt, damit kein Fenster sich anmelden muss:
// ein neues mit role="dialog" oder .modal ist von selbst dabei.
(function () {
    const HUELLEN = '.modal.active, .pdf-modal-overlay.active, .foto-overlay.open, .ihk-overlay.active';
    const EBENEN = HUELLEN + ', #aiStudioPanel.open, .mwlc-overlay.is-open, details.hf-menue[open], [role="dialog"]';
    let stapel = [];                 // offene Ebenen, die oberste zuletzt
    let tiefe = (history.state && history.state.bhEbene) || 0;   // nach Neuladen steht der Eintrag noch da
    let unterwegs = false;           // eigenes history.go() noch nicht angekommen
    let geplant = false;
    let verlaesst = false;           // ein Seitenwechsel laeuft
    const gehtZu = new Set();        // per Zurueck geschlossen, blendet aber noch aus

    function sichtbar(el) {
        return !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    }

    function offene() {
        return Array.from(document.querySelectorAll(EBENEN)).filter(el => {
            const huelle = el.parentElement && el.parentElement.closest('.modal, .pdf-modal-overlay, .foto-overlay, .ihk-overlay, .mwlc-overlay');
            return !huelle && !gehtZu.has(el) && sichtbar(el);
        });
    }

    function stapelNachziehen() {
        const jetzt = offene();
        stapel = stapel.filter(el => jetzt.includes(el)).concat(jetzt.filter(el => !stapel.includes(el)));
    }

    function abgleichen() {
        geplant = false;
        if (unterwegs) return;
        stapelNachziehen();
        while (tiefe < stapel.length) history.pushState({ bhEbene: ++tiefe }, '');
        // Ein Link, der sein Fenster beim Antippen schliesst (das Fach „Mehr“), laedt hier schon die neue Seite.
        // history.go() braeche das ab: der Tipp tat sichtbar nichts. Der Eintrag bleibt liegen, pageshow raeumt auf.
        if (tiefe > stapel.length && !verlaesst) {
            const weg = stapel.length - tiefe;
            tiefe = stapel.length;
            unterwegs = true;
            history.go(weg);
        }
    }

    // setTimeout statt requestAnimationFrame: im Hintergrund-Tab steht rAF still.
    function planen() {
        if (geplant) return;
        geplant = true;
        setTimeout(abgleichen, 0);
    }

    // Erst Escape: das kennt die Stufen innerhalb eines Fensters (Chat: Menue, dann Blatt, dann Chat).
    // Reagiert nichts darauf, der Schliessen-Knopf.
    function schliessen(el) {
        if (el.tagName === 'DETAILS') { el.open = false; return; }
        const rueckfrage = el.querySelector('.mwlc-btn--ghost');
        if (rueckfrage) { rueckfrage.click(); return; }
        const zahlVorher = el.querySelectorAll('[role="dialog"]').length;
        const taste = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        el.dispatchEvent(taste);
        if (taste.defaultPrevented || !el.isConnected || !el.matches(EBENEN) || !sichtbar(el)) return;
        if (el.querySelectorAll('[role="dialog"]').length < zahlVorher) return;
        const knopf = el.querySelector('[data-pass-zu], [data-bs-zu], .modal-close, .foto-close, .ihk-close, .ais-close, [aria-label*="chlie"], [aria-label^="Close"]');
        if (knopf) knopf.click();
    }

    window.addEventListener('popstate', (e) => {
        if (unterwegs) { unterwegs = false; planen(); return; }
        const ziel = (e.state && e.state.bhEbene) || 0;
        stapelNachziehen();
        tiefe = ziel;
        const zuViele = stapel.slice(ziel).reverse();
        zuViele.forEach(el => {
            schliessen(el);
            if (!el.isConnected || !el.matches(EBENEN)) return;
            // Blendet noch aus (Gestalten) oder will nicht zu. Nach der Frist neu ansehen.
            gehtZu.add(el);
            setTimeout(() => { gehtZu.delete(el); planen(); }, 600);
        });
        planen();
    });
    if (window.navigation && navigation.addEventListener) {
        navigation.addEventListener('navigate', (e) => { if (!e.destination.sameDocument && e.downloadRequest == null) verlaesst = true; });
        navigation.addEventListener('navigateerror', () => { if (verlaesst) { verlaesst = false; planen(); } });
    } else {
        // Aeltere Safari und Firefox. Am window, damit ein preventDefault() der Seite schon bekannt ist.
        window.addEventListener('click', (e) => {
            const a = e.target.closest && e.target.closest('a[href]');
            if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.hasAttribute('download')) return;
            if ((a.target && a.target !== '_self') || !/^https?:$/.test(a.protocol)) return;
            if (a.href.split('#')[0] !== location.href.split('#')[0]) verlaesst = true;
        });
    }
    // Aus dem Zwischenspeicher des Browsers zurueck: die Variablen stehen noch wie beim Verlassen.
    window.addEventListener('pageshow', (e) => {
        if (!e.persisted) return;
        verlaesst = unterwegs = false;
        tiefe = (history.state && history.state.bhEbene) || 0;
        planen();
    });
    // Deckblaetter wie das der IHK blenden per style ein; auf style zu lauschen kostete bei jeder Animation.
    document.addEventListener('transitionend', planen, true);

    new MutationObserver(planen).observe(document.body, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open']
    });
    planen();
})();
