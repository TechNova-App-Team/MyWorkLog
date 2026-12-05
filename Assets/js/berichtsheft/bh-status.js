// ═══ BH-STATUS MODULE ═══
// „Verfügbarkeit prüfen" (Beta, 02.12.2026, Wunsch des Nutzers): wer sich fragt, warum
// Turbo gerade nicht schreibt, sieht hier je Stufe, wie verfügbar ihr erstes Modell ist.
// Daten: GET <Proxy>/status (ai-proxy). Seit 05.12.2026 liest der Worker dafür nur die
// öffentlichen Verfügbarkeitsdaten des Modell-Vermittlers (uptime der letzten 5 Min., Kopf
// von handleStatus im Worker) — kein Modellaufruf, keine Kosten, kein Kontingent. Deshalb
// gibt es keine Antwortzeit mehr (ms null); an ihrer Stelle steht der Anteil in der Zeile.
// Der Worker cached die Antwort 60 s am Edge — „Erneut prüfen" innerhalb der Minute liefert
// dieselbe Messung, deshalb steht „geprüft vor X s" aus dem Feld `geprueft` daneben und nicht
// die Klickzeit.
// Einziger Haken im Chat: menueZeichnen() in ais-chat.js haengt menueEintrag() an.
// 🔴 Keine Modellnamen: der Worker liefert nur stufe = schnell|denken|frei, die
// Namen kommen aus AIS_CLOUD.STUFEN (Test tools/ki-kontingent.test.mjs prueft das).
(function () {
    'use strict';

    const T = (de, en) => (typeof L === 'function' ? L(de, en) : de);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const proxy = () => (window.AIS_CLOUD && window.AIS_CLOUD.CLOUD_PROXY) || 'https://ai-proxy.myworklog.de';
    const name = (s) => {
        const K = window.AIS_CLOUD;
        return K && K.STUFEN && K.STUFEN[s] ? K.STUFEN[s].name : s;
    };
    const REIHE = ['schnell', 'denken', 'frei'];

    const ICON_PULS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>';
    const ICON_NEU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
    const ICON_ZU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    let blatt = null, vorhang = null, ausloeser = null;
    let daten = null, fehler = '', laedt = false, uhr = 0;

    // Ton + Wort je Ergebnis. Farbe allein traegt nichts: das Wort steht immer daneben.
    // grund 'fehler' = die Verfuegbarkeitsdaten fehlen, NICHT das Modell — deshalb grau
    // ('unklar') und kein „gestört“. Unbekannte Gruende (alte Worker-Fassung im 60-s-Cache,
    // z. B. 'zeitueberschreitung') landen ebenfalls dort.
    function zustand(z) {
        const ersatz = T(' – Ersatzmodell springt ein', ' – a backup model steps in');
        const st = (ton, wort) => ({ ton, wort, anteil: anteil(z) });
        if (z.grund === 'ok') return st('gut', T('verfügbar', 'available'));
        if (z.grund === 'langsam') return st('warn', T('eingeschränkt', 'limited'));
        if (z.grund === 'ueberlastet') {
            return z.ersatz ? st('warn', T('überlastet', 'overloaded') + ersatz)
                : st('weg', T('gerade gestört', 'disrupted right now'));
        }
        if (z.grund === 'kein-budget') {
            return z.ersatz ? st('warn', T('Kontingent aufgebraucht – ' + name('frei') + ' schreibt', 'Quota used up – ' + name('frei') + ' writes instead'))
                : st('weg', T('Kontingent aufgebraucht', 'Quota used up'));
        }
        if (z.grund === 'weg') {
            return z.ersatz ? st('warn', T('nicht erreichbar', 'not reachable') + ersatz)
                : st('weg', T('gerade nicht erreichbar', 'not reachable right now'));
        }
        return { ton: 'unklar', wort: T('Status gerade nicht abrufbar', 'Status unavailable right now'), anteil: '' };
    }
    // „100 % in den letzten 5 Min.“ — das Fenster sagt der Worker (5, ohne Verkehr dort 30).
    // \xa0 statt Leerzeichen: Zahl und Einheit sollen am Handy nicht auseinanderbrechen.
    function anteil(z) {
        if (typeof z.uptime !== 'number') return '';
        const min = z.fenster === 30 ? 30 : 5;
        return T(z.uptime + '\xa0% in den letzten ' + min + '\xa0Min.', z.uptime + '% in the last ' + min + '\xa0min');
    }
    const zeile = (st) => st.wort + (st.anteil ? ' · ' + st.anteil : '');

    function vorText() {
        if (!daten) return '';
        const s = Math.max(0, Math.round((Date.now() - Date.parse(daten.geprueft)) / 1000));
        if (s < 5) return T('Gerade geprüft', 'Checked just now');
        if (s < 60) return T('Geprüft vor ' + s + ' s', 'Checked ' + s + ' s ago');
        const m = Math.floor(s / 60);
        return T('Geprüft vor ' + m + ' min', 'Checked ' + m + ' min ago');
    }

    function zeilenHTML() {
        return REIHE.map(s => {
            const z = daten && daten.stufen ? daten.stufen.find(x => x.stufe === s) : null;
            const st = laedt || !z ? { ton: 'leer', wort: laedt ? T('wird geprüft …', 'checking …') : '–', anteil: '' } : zustand(z);
            return '<li class="bhs-zeile">' +
                '<span class="bhs-name">' + esc(name(s)) + '</span>' +
                '<span class="bhs-zustand is-' + st.ton + '"><span class="bhs-punkt" aria-hidden="true"></span>' + esc(zeile(st)) + '</span>' +
                '</li>';
        }).join('');
    }

    function zeichnen() {
        if (!blatt) return;
        blatt.querySelector('.bhs-liste').innerHTML = zeilenHTML();
        blatt.querySelector('.bhs-liste').setAttribute('aria-busy', String(laedt));
        const fuss = blatt.querySelector('.bhs-stand');
        fuss.textContent = laedt ? '' : fehler || vorText();
        fuss.classList.toggle('is-fehler', !!fehler && !laedt);
        const k = blatt.querySelector('.bhs-neu');
        k.setAttribute('aria-disabled', String(laedt));   // nicht disabled: das nimmt dem Knopf den Fokus (faellt auf body)
        k.classList.toggle('is-laedt', laedt);
    }

    async function pruefen() {
        if (laedt) return;
        laedt = true; fehler = ''; zeichnen();
        let quelle = '';
        try {
            const ac = new AbortController();
            const t = setTimeout(() => ac.abort(), 25000);
            const r = await fetch(proxy().replace(/\/$/, '') + '/status', { signal: ac.signal, cache: 'no-store' });
            clearTimeout(t);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const j = await r.json();
            if (!j || !Array.isArray(j.stufen)) throw new Error('form');
            daten = j;
            quelle = r.headers.get('X-MWL-Quelle') || '';
        } catch (e) {
            fehler = T('Die Prüfung hat gerade nicht geklappt. Bitte gleich noch einmal versuchen.', 'The check didn’t work just now. Please try again in a moment.');
        }
        laedt = false;
        zeichnen();
        if (typeof mwlEvent === 'function') {
            const ok = (s) => !!(daten && daten.stufen.find(x => x.stufe === s && x.ok));
            mwlEvent('ki_status', fehler ? { aktion: 'fehler' } : {
                aktion: 'geprueft', turbo_ok: ok('schnell'), thinking_ok: ok('denken'), marathon_ok: ok('frei'),
                ersatz: !!daten.stufen.some(x => x.ersatz), aus_cache: quelle === 'cache',
            });
        }
    }

    function bauen() {
        vorhang = document.createElement('div');
        vorhang.className = 'bhs-vorhang';
        vorhang.addEventListener('click', schliessen);
        blatt = document.createElement('div');
        blatt.className = 'bhs-blatt';
        blatt.setAttribute('role', 'dialog');
        blatt.setAttribute('aria-modal', 'true');
        blatt.setAttribute('aria-labelledby', 'bhsTitel');
        blatt.setAttribute('aria-describedby', 'bhsErklaerung');
        blatt.innerHTML =
            '<div class="bhs-kopf">' +
                '<h2 class="bhs-titel" id="bhsTitel">' + esc(T('Verfügbarkeit', 'Availability')) +
                    ' <span class="bhs-beta">Beta</span></h2>' +
                '<button type="button" class="bhs-zu" aria-label="' + esc(T('Schließen', 'Close')) + '">' + ICON_ZU + '</button>' +
            '</div>' +
            '<ul class="bhs-liste" aria-live="polite"></ul>' +
            '<p class="bhs-erklaerung" id="bhsErklaerung">' + esc(T(
                'Ist ' + name('schnell') + ' nicht erreichbar, schreibt automatisch ' + name('frei') + ' deine Antwort – kostenlos, nur langsamer. Du musst nichts umstellen.',
                'If ' + name('schnell') + ' isn’t reachable, ' + name('frei') + ' writes your answer automatically – free, just slower. You don’t need to change anything.')) + '</p>' +
            '<div class="bhs-fuss">' +
                '<span class="bhs-stand" role="status"></span>' +
                '<button type="button" class="bhs-neu">' + ICON_NEU + '<span>' + esc(T('Erneut prüfen', 'Check again')) + '</span></button>' +
            '</div>';
        blatt.querySelector('.bhs-zu').addEventListener('click', schliessen);
        blatt.querySelector('.bhs-neu').addEventListener('click', pruefen);
        document.body.appendChild(vorhang);
        document.body.appendChild(blatt);
    }

    // Am Modell-Knopf ausrichten (wie das Menue darunter); schmal = Blatt von unten (CSS).
    function ausrichten() {
        if (!blatt) return;
        const b = document.getElementById('aicModell');
        if (!b || window.innerWidth <= 560) { blatt.style.top = ''; blatt.style.left = ''; return; }
        const r = b.getBoundingClientRect();
        blatt.style.top = Math.round(r.bottom + 8) + 'px';
        blatt.style.left = Math.round(Math.max(12, Math.min(r.left, window.innerWidth - blatt.offsetWidth - 12))) + 'px';
    }

    // Capture-Phase: der Chat schliesst sich sonst selbst auf Escape (Listener am document).
    function taste(e) {
        if (!blatt || blatt.hidden) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); schliessen(); return; }
        if (e.key !== 'Tab') return;
        const f = [...blatt.querySelectorAll('button:not([disabled])')];
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }

    function oeffnen() {
        // Das Modell-Menue schliessen, das den Eintrag traegt (Zustand gehoert ais-chat.js,
        // hier nur die zwei Attribute, die es selbst auch setzt).
        const m = document.getElementById('aicModellMenue'), mb = document.getElementById('aicModell');
        if (m) m.hidden = true;
        if (mb) mb.setAttribute('aria-expanded', 'false');
        ausloeser = mb || document.activeElement;
        if (!blatt) bauen();
        vorhang.hidden = false;
        blatt.hidden = false;
        zeichnen();
        ausrichten();
        blatt.querySelector('.bhs-neu').focus();
        window.addEventListener('keydown', taste, true);
        window.addEventListener('resize', ausrichten);
        clearInterval(uhr);
        uhr = setInterval(() => { if (!laedt && !fehler) zeichnen(); }, 1000);
        pruefen();
    }

    function schliessen() {
        if (!blatt || blatt.hidden) return;
        blatt.hidden = true;
        vorhang.hidden = true;
        clearInterval(uhr);
        window.removeEventListener('keydown', taste, true);
        window.removeEventListener('resize', ausrichten);
        if (ausloeser && typeof ausloeser.focus === 'function') ausloeser.focus();
    }

    // Eintrag fuer das Modell-Menue des Assistenten (ais-chat.js menueZeichnen).
    function menueEintrag() {
        return '<button type="button" class="aic-modell-status" role="menuitem" onclick="BHStatus.oeffnen()">' +
            ICON_PULS + '<span>' + esc(T('Verfügbarkeit prüfen', 'Check availability')) + '</span>' +
            '<span class="bhs-beta">Beta</span></button>';
    }

    window.BHStatus = { oeffnen, schliessen, menueEintrag, _intern: { zustand, vorText, daten: () => daten } };
})();
