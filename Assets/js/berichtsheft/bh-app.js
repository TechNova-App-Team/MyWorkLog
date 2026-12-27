// ═══ BERICHTSHEFT: APP MODULE ═══
// Drei Dinge rund um die installierte App:
//   1. Hinweis "Dein Berichtsheft als App" (nur im Browser, nach dem ersten fertigen Bericht).
//   2. Einmalige Frage in der App, ob sie kuenftig mit dem Berichtsheft startet.
//   3. Offline: den Service Worker anmelden, wenn die App nie ueber "/" gelaufen ist.
//
// Warum (gemessen 27.12.2026, 60 Tage): 509 Besuche beginnen direkt hier, aber die Einladung zur App gab es
// nur in der Zeiterfassung. Von 87 Besuchen wiederkehrender Leute auf "/" gingen 60 gleich weiter hierher.
//
// Regel des Nutzers (27.12.2026): schmackhaft machen, nicht nerven. Deshalb kein Popup, der Hinweis steht im
// Seitenfluss unter dem Blattstapel, hoechstens an vier Tagen, und ein Nein gilt fuer immer, auch fuer das
// Banner der Zeiterfassung (pwa_banner_never).
(function () {
    'use strict';
    const CSS = '/Assets/css/berichtsheft/app-hinweis.css?v=c15a001443';
    const KEY = 'mwl_app_hinweis';            // { tage, zuletzt, fragen }
    const KEY_WEGE = 'mwl_app_wege';          // App-Starts, die von "/" hierher fuehrten
    const TAGE = 4, WEGE = 2, FRAGEN = 3;     // die Frage gibt nach drei Starts ohne Antwort auf
    const app = !!window.mwlInApp;
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    const lies = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const merke = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* Speicher gesperrt */ } };
    const stand = () => { try { return JSON.parse(lies(KEY)) || {}; } catch (e) { return {}; } };
    const heute = () => new Date().toLocaleDateString('sv');
    const KREUZ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    let abfrage = null, karte = null;

    function cssLaden() {
        return new Promise((fertig) => {
            const l = document.createElement('link');
            l.rel = 'stylesheet';
            l.href = CSS;
            l.onload = fertig;
            l.onerror = () => { /* ohne Stil lieber gar kein Hinweis */ };
            document.head.appendChild(l);
        });
    }
    function bauen(html, name) {
        const e = document.createElement('aside');
        e.className = 'bh-app';
        e.setAttribute('aria-label', name);
        e.innerHTML = html;
        return e;
    }
    function antwort(e, text) {
        e.className = 'bh-app is-antwort';
        e.innerHTML = '<p class="bh-app-text" role="status"></p>';
        e.firstElementChild.textContent = text;
    }

    // ── 1. Hinweis im Browser ────────────────────────────────────────
    function darfHinweis() {
        if (karte || !abfrage || app || lies('pwa_banner_never') === 'true') return false;
        if (lies('mwl_twa')) return false;     // Android-App ist da; sie teilt den Speicher mit Chrome
        const s = stand();
        if ((s.tage || 0) >= TAGE && s.zuletzt !== heute()) return false;
        return reports.some((r) => r && r.status !== 'incomplete' && r.source !== 'ihk-import');
    }
    async function hinweis() {
        if (!darfHinweis()) return;
        karte = bauen(
            '<img class="bh-app-bild" src="/Grafiken/icon-192.png" width="52" height="52" alt="">' +
            '<div class="bh-app-text"><strong>' + L('Dein Berichtsheft als App', 'Your report book as an app') + '</strong>' +
            '<span>' + L('Ein Tipp auf das Symbol öffnet direkt dein Heft, auch ohne Netz.', 'One tap on the icon opens your report book, even offline.') + '</span></div>' +
            '<button type="button" class="bh-app-ja">' + L('Installieren', 'Install') + '</button>' +
            '<button type="button" class="bh-app-zu" aria-label="' + L('Nicht mehr zeigen', 'Don’t show again') + '">' + KREUZ + '</button>',
            L('Berichtsheft als App', 'Report book as an app'));
        await cssLaden();
        const ziel = document.querySelector('.hf-jahr:not(.g-weg)') || document.querySelector('.hf-wochen:not(.g-weg)');
        if (!ziel) return;
        ziel.prepend(karte);

        // Gezaehlt wird, was jemand wirklich gesehen hat, je Tag einmal.
        const auge = new IntersectionObserver((e) => {
            if (!e.some((x) => x.isIntersecting)) return;
            auge.disconnect();
            const s = stand();
            // Der Tab kann seit Tagen offen sein, und in einem anderen kam inzwischen ein Nein.
            if (lies('pwa_banner_never') === 'true' || ((s.tage || 0) >= TAGE && s.zuletzt !== heute())) { karte.remove(); return; }
            if (s.zuletzt === heute()) return;
            merke(KEY, JSON.stringify(Object.assign(s, { tage: (s.tage || 0) + 1, zuletzt: heute() })));
            bhMess('app_hinweis_gesehen');
        }, { threshold: 0.6 });
        auge.observe(karte);

        karte.querySelector('.bh-app-zu').addEventListener('click', () => {
            merke('pwa_banner_never', 'true');
            bhMess('app_hinweis_nein');
            karte.remove();
        });
        karte.querySelector('.bh-app-ja').addEventListener('click', async () => {
            if (!abfrage) return;
            const a = abfrage;
            abfrage = null;
            bhMess('app_hinweis_installieren');
            a.prompt();
            const { outcome } = await a.userChoice;
            bhMess(outcome === 'accepted' ? 'app_hinweis_angenommen' : 'app_hinweis_abgelehnt');
            if (outcome === 'accepted') return;       // weiter bei appinstalled
            merke('pwa_banner_never', 'true');
            karte.remove();
        });
    }

    if (!app && !ios) {
        // Das Manifest kommt per Skript statt im Markup: seine start_url ist "/". Stuende es fest im Kopf,
        // legte "Zum Home-Bildschirm" auf dem iPhone kuenftig die Zeiterfassung ab statt dieser Seite.
        const m = document.createElement('link');
        m.rel = 'manifest';
        m.href = '/manifest.json';
        document.head.appendChild(m);

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            abfrage = e;
            hinweis();
        });
        window.addEventListener('appinstalled', () => {
            // Hier installiert heisst: hierher will man. Die App liest das beim Start (index.template.html).
            if (window.mwlAppStart) mwlAppStart.setzen('berichtsheft');
            if (typeof mwlEvent === 'function') mwlEvent('pwa_installiert', { ort: 'berichtsheft' });
            offlineBereit();
            if (karte && karte.isConnected) antwort(karte, L('Installiert. Die App startet mit deinem Berichtsheft.', 'Installed. The app starts with your report book.'));
        });
        // Der erste fertige Bericht entsteht meist, NACHDEM der Browser sich gemeldet hat.
        const zahl = document.getElementById('reportCount');
        if (zahl) new MutationObserver(hinweis).observe(zahl, { childList: true, characterData: true, subtree: true });
    }

    // ── 2. Frage in der App ──────────────────────────────────────────
    async function frage() {
        if (!window.mwlAppStart || mwlAppStart.lesen()) return;
        // mwl_start setzt nur die Startseite "/": Wer ueber den Shortcut kommt, hat keinen Umweg gemacht.
        try {
            if (!sessionStorage.getItem('mwl_start')) return;
            if (!sessionStorage.getItem('mwl_weg_gezaehlt')) {
                sessionStorage.setItem('mwl_weg_gezaehlt', '1');
                merke(KEY_WEGE, String((parseInt(lies(KEY_WEGE), 10) || 0) + 1));
            }
        } catch (e) { return; }
        const s = stand();
        if ((parseInt(lies(KEY_WEGE), 10) || 0) < WEGE || (s.fragen || 0) >= FRAGEN) return;
        // Einmal je App-Start: beim Hin und Her zwischen den Seiten kaeme sie sonst jedes Mal wieder.
        if (sessionStorage.getItem('mwl_app_gefragt')) return;

        const e = bauen(
            '<p class="bh-app-text"><strong>' + L('Soll die App immer mit dem Berichtsheft starten?', 'Should the app always start with your report book?') + '</strong></p>' +
            '<div class="bh-app-wahl"><button type="button" class="bh-app-ja">' + L('Ja, immer', 'Yes, always') + '</button>' +
            '<button type="button" class="bh-app-nein">' + L('Nein', 'No') + '</button></div>',
            L('Start der App', 'App start'));
        await cssLaden();
        const buehne = document.querySelector('.container');
        // Nie zwei Hinweise uebereinander: IHK-Frist und Pass-Aktion stehen an derselben Stelle.
        if (!buehne || document.querySelector('.pass-aktion, #bhIhkFrist:not([hidden])')) return;
        buehne.prepend(e);
        sessionStorage.setItem('mwl_app_gefragt', '1');
        merke(KEY, JSON.stringify(Object.assign(s, { fragen: (s.fragen || 0) + 1 })));
        bhMess('app_start_frage');
        e.querySelector('.bh-app-ja').addEventListener('click', () => {
            if (!mwlAppStart.setzen('berichtsheft')) {
                antwort(e, L('Das ließ sich nicht speichern, der Speicher im Browser ist voll oder gesperrt.', 'This could not be saved, the browser storage is full or blocked.'));
                return;
            }
            bhMess('app_start_ja');
            antwort(e, L('Gemerkt. Ändern kannst du das unter „Gestalten“.', 'Saved. You can change this under “Customize”.'));
        });
        e.querySelector('.bh-app-nein').addEventListener('click', () => {
            mwlAppStart.setzen('zeiterfassung');
            bhMess('app_start_nein');
            e.remove();
        });
    }

    // ── 3. Offline ───────────────────────────────────────────────────
    // Sonst meldet nur "/" den Worker an (onboarding.js), und die App startet moeglicherweise nie dort.
    async function offlineBereit() {
        const sw = navigator.serviceWorker;
        if (!sw || sw.controller) return;
        try {
            if (!(await sw.getRegistration('/'))) {
                const v = (await (await fetch('/config/version.json', { cache: 'no-store' })).json()).version;
                await sw.register('/service-worker.js?v=' + v, { scope: '/', updateViaCache: 'none' });
            }
            (await sw.ready).active.postMessage({ type: 'SEITE_ABLEGEN' });
        } catch (e) { /* ohne Worker eben nur mit Netz */ }
    }

    // Erst nach bh-start.js: der entscheidet, ob der IHK-Hinweis steht, und laedt die Berichte.
    document.addEventListener('DOMContentLoaded', () => {
        if (app) { frage(); window.addEventListener('load', offlineBereit); }
        else hinweis();
    });
})();
