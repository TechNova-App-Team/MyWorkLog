// ═══ WEIHNACHTEN SEITE MODULE ═══
// Bringt den Winter (Schnee + Schneekante, Frostglas) auf die eigenständigen Seiten (Berichtsheft, Aufgaben, Rechte-Checker …). Steht
// als normales Skript vor </head>, damit die Farben vor dem ersten Zeichnen stimmen; die übrigen elf
// Monate endet es in der ersten Zeile, Stil und Szene werden nur im Fenster nachgeladen.
//
// Bewusst NICHT eingebunden (tools/weihnachten.test.mjs hält beide Listen): Rechtstexte und Kasse (sollen
// ernst und eindeutig bleiben), Schatten-Berichtsheft und Fallseiten des Rechte-Checkers (dort geht es um
// echte Probleme im Betrieb), Ausbilder und Klasse (Arbeitsansichten für Dritte, Beamer), Karteikasten
// und /traum/ (eigene 3D-Bühne, die Szene läge unsichtbar dahinter und kostete nur Akku).
//
// Gleicher Speicherschlüssel wie „Deko aus“ im Dashboard. Der Schalter bleibt im ganzen Fenster stehen und
// wechselt nur seine Beschriftung: bis v9.9.1 verschwand er nach dem Klick, und wer die Deko einmal
// ausgeschaltet hatte, bekam sie auf keiner Seite mehr zurück (Meldung des Nutzers, 02.12.2026).
(function () {
    'use strict';
    try {
        const d = new Date(), M = d.getMonth(), T = d.getDate(), J = d.getFullYear();
        const imFenster = (M === 11 && (T < 27 || (T === 27 && d.getHours() < 7))) || localStorage.getItem('mwl_weihnachten_test') === '1';
        if (!imFenster) return;
        const LS_RUHE = 'mwl_weihnachten_ruhe_' + J;

        const root = document.documentElement;
        const EN = function () { return root.lang === 'en'; };
        const anAm = localStorage.getItem(LS_RUHE) !== '1';
        root.classList.add('mwl-weihnachten');
        if (anAm) root.classList.add('mwl-weihnachten-deko', 'mwl-weihnachten-seite');
        // Das Stylesheet kommt auch bei ausgeschalteter Deko: es trägt den Stil des Schalters, die
        // Winterfarben hängen an .mwl-weihnachten-seite und bleiben dann aus.
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/components/weihnachten/weihnachten-seite.css?v=7beb3bb006';
        document.head.appendChild(css);

        let szeneGeladen = false;
        function szeneStart() {
            if (window.WeihnachtsSzene) { window.WeihnachtsSzene.start(); return; }
            if (szeneGeladen) return;
            szeneGeladen = true;
            const s = document.createElement('script');
            s.src = '/components/weihnachten/weihnachten-szene.js?v=b25639dfc7';
            s.onload = function () {
                if (window.WeihnachtsSzene && root.classList.contains('mwl-weihnachten-deko')) window.WeihnachtsSzene.start();
            };
            document.head.appendChild(s);
        }

        const start = function () {
            if (root.classList.contains('mwl-weihnachten-deko')) szeneStart();

            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'wn-seite-aus';
            function zeigen() {
                const an = root.classList.contains('mwl-weihnachten-deko');
                b.textContent = an ? (EN() ? 'Decorations off' : 'Deko aus') : (EN() ? 'Decorations on' : 'Deko an');
                b.setAttribute('aria-pressed', an ? 'true' : 'false');
            }
            b.addEventListener('click', function () {
                const an = !root.classList.contains('mwl-weihnachten-deko');
                root.classList.toggle('mwl-weihnachten-deko', an);
                root.classList.toggle('mwl-weihnachten-seite', an);
                try { localStorage.setItem(LS_RUHE, an ? '' : '1'); } catch (e) {}
                if (an) szeneStart();
                else if (window.WeihnachtsSzene) window.WeihnachtsSzene.stop();
                zeigen();
                if (typeof mwlEvent === 'function') mwlEvent('weihnachten', { aktion: an ? 'deko_an' : 'deko_aus' });
            });
            zeigen();
            document.body.appendChild(b);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    } catch (e) {}
})();
