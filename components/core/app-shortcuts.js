// ═══ APP-SHORTCUTS MODULE ═══
// Langes Druecken auf das App-Symbol: "Einstempeln" und "Zeit eintragen" (manifest.json,
// shortcuts) kommen als /?action=start bzw. /?action=new an. Dazu die Einstellung, womit die App startet.

// Ohne Argument beim Start der Seite, mit Argument bei schon offener App (seitenwechsel.js, launchQueue).
function appShortcutPruefen(offen) {
    const m = /[?&]action=(start|new)(?:&|$)/.exec(offen || location.search);
    if (!m) return;
    if (!offen) history.replaceState(null, '', location.pathname);
    // Nur in der App: ein Link von aussen soll keine Stempeluhr starten koennen.
    if (!window.mwlInApp) return;

    const L = (de, en) => (document.documentElement.lang === 'en' ? en : de);
    const melden = (aktion, zustand) => { if (typeof mwlEvent === 'function') mwlEvent('app_shortcut', { aktion, zustand }); };

    if (m[1] === 'new') {
        melden('eintrag', 'neu');
        // Erst wenn das Startbild (index.template.html) weg ist, sonst faehrt die Schublade unsichtbar auf.
        setTimeout(() => {
            if (typeof dnOpenEntry !== 'function') return;
            // Blieb die App ueber Nacht offen, steht im Feld noch gestern. Ein angefangener Eintrag behaelt seinen Tag.
            let entwurf = null;
            try { entwurf = localStorage.getItem('mwl_entry_draft'); } catch (e) { /* Speicher gesperrt */ }
            const schublade = document.getElementById('dnDrawer');
            dnOpenEntry(entwurf || (schublade && !schublade.hidden) ? undefined : new Date().toLocaleDateString('sv'));
        }, offen ? 0 : 500);
        return;
    }

    const uhr = (ms) => new Date(ms).toLocaleTimeString(L('de-DE', 'en-GB'), { hour: '2-digit', minute: '2-digit' });
    const vorher = timer.running ? 'laeuft' : (timer.log.length ? 'pause' : 'aus');
    melden('stempeluhr', vorher);
    if (vorher === 'laeuft') {
        const seit = uhr((timer.log[0] || {}).time || timer.start);
        showCustomMessage(L('Die Stempeluhr läuft schon', 'The time clock is already running'), L(`Seit ${seit} Uhr.`, `Since ${seit}.`), 'info');
        return;
    }
    timerAction('start');
    if (vorher === 'pause') showCustomMessage(L('Pause beendet', 'Break over'), L('Die Stempeluhr läuft weiter.', 'The time clock is running again.'), 'success');
    else showCustomMessage(L('Stempeluhr gestartet', 'Time clock started'), L(`Um ${uhr(Date.now())} Uhr.`, `At ${uhr(Date.now())}.`), 'success');
}

// "Die App startet mit" (modals.html, Darstellung). Im Browser-Tab bliebe die Wahl folgenlos, deshalb nur in der App.
document.addEventListener('DOMContentLoaded', () => {
    const gruppe = document.getElementById('stAppStart');
    if (!gruppe || !window.mwlInApp || !window.mwlAppStart) return;
    gruppe.hidden = false;
    const jetzt = mwlAppStart.lesen() || 'zeiterfassung';
    gruppe.querySelectorAll('input[name="appStart"]').forEach((feld) => {
        feld.checked = feld.value === jetzt;
        feld.addEventListener('change', () => {
            if (!feld.checked) return;
            if (!mwlAppStart.setzen(feld.value)) {
                gruppe.querySelectorAll('input[name="appStart"]').forEach((f) => { f.checked = f.value === (mwlAppStart.lesen() || 'zeiterfassung'); });
                return;
            }
            if (typeof mwlEvent === 'function') mwlEvent('app_start', { aktion: 'gewaehlt', ziel: feld.value, ort: 'einstellungen' });
        });
    });
});
