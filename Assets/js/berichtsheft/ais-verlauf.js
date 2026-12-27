// ═══ AIS VERLAUF MODULE ═══
// Der Verlauf des Assistenten (#aicVl in #aicView): kein Chat-Stapel links,
// sondern das Ausbildungsjahr. Wunsch des Nutzers 19.12.2026: "nicht die Chats
// einfach Standard links anzeigen" und "wegen Handy optimiert".
//
// Aufbau: oben die offenen Entwuerfe (das, was man fast immer sucht), darunter
// die Wochenkarte — je Monat eine Zeile, je Woche ein Feld. Ein Feld zeigt den
// Stand im HEFT (Form: Haken, Stempelring, Strichelrahmen, roter Ring) und, ob
// ein offener Chat daran haengt (Lichtstrich). Antippen klappt die Woche unter
// ihrer Zeile auf: Chats der Woche + die passende Aktion.
//
// 🔴 "fehlt" kommt aus hfLuecken() (bh-uebersicht.js) — dieselbe Rechnung wie
// das Kaestchen "Wochen nicht angelegt" und der Wochenstreifen "Dein Jahr".
// Eine eigene Rechnung hier wuerde andere Zahlen zeigen als die Startseite.
//
// Chats liest das Modul nur ueber AISChat.chats() / chatSuche(); geschrieben
// wird ausschliesslich ueber die AISChat-Funktionen.
(function () {
    'use strict';

    const T = (de, en) => (typeof L === 'function' ? L(de, en) : (document.documentElement.lang === 'en' ? en : de));
    const loc = () => (window.mwlLocale ? window.mwlLocale() : (document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE'));
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = (id) => document.getElementById(id);
    const ruhig = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const schmal = () => window.innerWidth < 641;
    // Hoechstens vier Jahre zurueck: drei Jahre Ausbildung plus Verlaengerung.
    const MAX_WOCHEN = 209;

    let offen = false, gewaehlt = null, suche = '', zuletztFokus = null, toastUhr = 0;

    // ── Daten ───────────────────────────────────────────────────────
    function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function ausYmd(s) { return new Date(String(s).slice(0, 10) + 'T12:00:00'); }
    function montagVon(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); x.setDate(x.getDate() - ((x.getDay() || 7) - 1)); return x; }
    function kwVon(d) {
        if (typeof getWeekNumber === 'function') return getWeekNumber(d);
        const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
        return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
    }
    function kwJahr(d) { const t = new Date(d); t.setDate(t.getDate() + 3); return t.getFullYear(); }
    function zeitraum(mo) {
        if (typeof hfZeitraumText === 'function') return hfZeitraumText(mo);
        const fr = new Date(mo); fr.setDate(fr.getDate() + 4);
        return mo.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + ' – ' + fr.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
    }
    function berichtStand(mo) {
        if (typeof hfBerichtFuer !== 'function' || typeof reports === 'undefined') return null;
        const r = hfBerichtFuer(mo);
        if (!r) return null;
        const frei = r.approval && r.approval.state === 'approved' && !r.approval.stale;
        return { r, stand: frei ? 'signed' : (r.status || 'incomplete') };
    }
    function alleChats() {
        try { return (window.AISChat && AISChat.chats) ? AISChat.chats() : []; } catch (e) { return []; }
    }
    function wann(ms) {
        if (!ms) return '';
        const d = new Date(ms), heute = new Date();
        const tage = Math.round((new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
        const uhr = d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
        if (tage <= 0) return T('heute, ' + uhr, 'today, ' + uhr);
        if (tage === 1) return T('gestern', 'yesterday');
        return d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
    }

    // Die frueher erzeugten Wochen (AIStudio.verlauf(), bis 19.12.2026 die Liste
    // "Bisher erzeugt" links) kennen nur ihre KW und den Zeitpunkt. Das Jahr kommt
    // aus dem Zeitpunkt; eine KW weit davor/dahinter liegt im Nachbarjahr.
    function montagAus(kw, jahr) {
        const d = new Date(jahr, 0, 4, 12);
        d.setDate(d.getDate() - ((d.getDay() || 7) - 1) + (kw - 1) * 7);
        return d;
    }
    function fassungenLesen() {
        let liste = [];
        // AIStudio ist ein const-Global (ais-studio.js), steht also NICHT auf window.
        try { liste = (typeof AIStudio !== 'undefined' && AIStudio.verlauf) ? (AIStudio.verlauf() || []) : []; } catch (e) { liste = []; }
        return liste.map((w, i) => {
            const kw = Number(w && w.calendarWeek);
            if (!(kw >= 1 && kw <= 53)) return null;
            const wann = Number(w.generatedAt || w.timestamp) || 0;
            const da = montagVon(wann ? new Date(wann) : new Date());
            const kwDa = kwVon(da);
            const mo = w.montag ? montagVon(ausYmd(w.montag)) : montagAus(kw, kwJahr(da) + (kw > kwDa + 26 ? -1 : kw < kwDa - 26 ? 1 : 0));
            if (kwVon(mo) !== kw) return null;
            const erste = (w.days || []).find(t => t && t.entries && t.entries.length);
            return { i, key: ymd(mo), mo, wann, vor: erste ? String(erste.entries[0]) : '' };
        }).filter(Boolean).reverse();
    }

    function wochenLesen() {
        const chats = alleChats();
        const fassungen = fassungenLesen();
        const fassungProMontag = new Map();
        fassungen.forEach(f => { if (!fassungProMontag.has(f.key)) fassungProMontag.set(f.key, []); fassungProMontag.get(f.key).push(f); });
        const proMontag = new Map();
        chats.forEach(c => { if (!proMontag.has(c.montag)) proMontag.set(c.montag, []); proMontag.get(c.montag).push(c); });
        const fehlt = new Set(typeof hfLuecken === 'function' ? hfLuecken().map(ymd) : []);
        const diese = montagVon(new Date());
        const anfang = [];
        if (typeof reports !== 'undefined' && Array.isArray(reports))
            reports.forEach(r => { if (r && r.dateFrom) anfang.push(montagVon(ausYmd(r.dateFrom))); });
        chats.forEach(c => anfang.push(ausYmd(c.montag)));
        fassungen.forEach(f => anfang.push(f.mo));
        let start = anfang.length ? new Date(Math.min.apply(null, anfang)) : new Date(diese);
        const grenze = new Date(diese); grenze.setDate(grenze.getDate() - 7 * (MAX_WOCHEN - 1));
        if (start < grenze) start = grenze;
        // Bis zum Ende des laufenden Monats: kommende Wochen stehen gepunktet da,
        // sonst endet die erste Zeile mitten im Monat und wirkt abgeschnitten.
        const donnerstag = (m) => { const t = new Date(m); t.setDate(t.getDate() + 3); return t; };
        const monat = donnerstag(diese).getMonth(), ende = new Date(diese);
        for (let i = 0; i < 5; i++) {
            const n = new Date(ende); n.setDate(n.getDate() + 7);
            if (donnerstag(n).getMonth() !== monat) break;
            ende.setDate(ende.getDate() + 7);
        }
        const wochen = [];
        for (const d = new Date(start); d <= ende; d.setDate(d.getDate() + 7)) {
            const mo = new Date(d), key = ymd(mo);
            const heft = berichtStand(mo);
            const c = proMontag.get(key) || [];
            wochen.push({
                key, mo, kw: kwVon(mo), jahr: kwJahr(mo),
                jetzt: key === ymd(diese), zukunft: mo > diese,
                heft, fehlt: !heft && fehlt.has(key),
                chats: c, offenerChat: c.find(x => x.offen) || null,
                fassungen: fassungProMontag.get(key) || [],
            });
        }
        return { wochen, chats, fassungen };
    }

    // ── Zeichnen ────────────────────────────────────────────────────
    function standText(w) {
        if (w.heft) return { signed: T('unterschrieben', 'signed'), complete: T('im Heft', 'in your book'), incomplete: T('im Heft als Entwurf', 'draft in your book') }[w.heft.stand] || T('im Heft', 'in your book');
        if (w.fehlt) return T('fehlt noch', 'still missing');
        if (w.jetzt) return T('diese Woche', 'this week');
        if (w.zukunft) return T('kommt noch', 'not yet');
        return T('kein Bericht', 'no report');
    }
    function feldKlasse(w) {
        const st = w.heft ? { signed: ' is-stempel', complete: ' is-haken', incomplete: ' is-heft-entwurf' }[w.heft.stand] || ' is-haken' : '';
        return 'aic-vl-feld' + st + (w.fehlt ? ' is-fehlt' : '') + (w.jetzt ? ' is-jetzt' : '') + (w.zukunft ? ' is-zukunft' : '') +
            (w.offenerChat ? ' hat-entwurf' : '') + (w.chats.length || w.fassungen.length ? ' hat-chat' : '') + (gewaehlt === w.key ? ' is-gewaehlt' : '');
    }
    const HAKEN = '<svg class="icon aic-vl-haken" aria-hidden="true"><use href="#i-check"/></svg>';
    const PAPIERKORB = '<svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg>';
    function feldHTML(w) {
        const n = w.chats.length;
        const label = T('KW ' + w.kw + ', ' + zeitraum(w.mo) + ': ' + standText(w), 'Week ' + w.kw + ', ' + zeitraum(w.mo) + ': ' + standText(w)) +
            (w.offenerChat ? T(', Entwurf offen', ', draft open') : '') +
            (n ? T(', ' + n + (n === 1 ? ' Chat' : ' Chats'), ', ' + n + (n === 1 ? ' chat' : ' chats')) : '');
        return '<button type="button" class="' + feldKlasse(w) + '" data-mo="' + w.key + '" tabindex="-1"' +
            (w.zukunft ? ' disabled' : '') + ' aria-label="' + esc(label) + '" aria-expanded="' + (gewaehlt === w.key) + '"' +
            ' onclick="AISVerlauf.woche(\'' + w.key + '\')">' +
            '<span class="aic-vl-nr">' + w.kw + '</span>' + (w.heft && w.heft.stand !== 'incomplete' ? HAKEN : '') + '</button>';
    }

    function wocheHTML(w) {
        const knopf = (text, onclick, haupt, icon) => '<button type="button" class="aic-knopf' + (haupt ? ' is-haupt' : '') + '" onclick="' + onclick + '">' +
            (icon ? '<svg class="icon" aria-hidden="true"><use href="#i-' + icon + '"/></svg>' : '') + esc(text) + '</button>';
        const chats = w.chats.map(c => chatZeileHTML(c)).join('') + w.fassungen.map(fassungZeileHTML).join('');
        const aktionen = [];
        if (w.offenerChat) aktionen.push(knopf(T('Weiterschreiben', 'Continue'), 'AISVerlauf.chat(\'' + esc(w.offenerChat.id) + '\')', true, 'edit'));
        else if (w.jetzt && !w.chats.length) aktionen.push(knopf(T('Neuer Chat', 'New chat'), 'AISVerlauf.neu()', true, 'plus'));
        else if (!w.heft) aktionen.push(knopf(T('KW ' + w.kw + ' nachtragen', 'Add week ' + w.kw), 'AISVerlauf.nachtragen(' + w.kw + ',' + w.jahr + ')', true, 'sparkles'));
        else aktionen.push(knopf(T('Neuer Chat für KW ' + w.kw, 'New chat for week ' + w.kw), w.jetzt ? 'AISVerlauf.neu()' : 'AISVerlauf.nachtragen(' + w.kw + ',' + w.jahr + ')', false, 'plus'));
        if (w.heft) aktionen.push(knopf(T('Bericht ansehen', 'View report'), 'AISVerlauf.bericht(' + w.kw + ',' + w.jahr + ')', false, 'eye'));
        const leer = !chats ? '<p class="aic-vl-woche-leer">' + esc(w.fehlt
            ? T('Für diese Woche steht noch nichts im Heft. Ein paar Stichworte reichen, ich schreibe den Rest.', 'Nothing is in your book for this week yet. A few keywords are enough, I write the rest.')
            : w.heft ? T('Zu dieser Woche gibt es keinen Chat. Der Bericht steht im Heft.', 'There is no chat for this week. The report is in your book.')
            : T('Noch kein Chat zu dieser Woche.', 'No chat for this week yet.')) + '</p>' : '';
        return '<div class="aic-vl-woche" id="aicVlWoche" role="region" aria-label="' + esc(T('KW ' + w.kw, 'Week ' + w.kw)) + '">' +
            '<div class="aic-vl-woche-kopf"><b>' + esc(T('KW ', 'Week ') + w.kw) + '</b><span>' + esc(zeitraum(w.mo)) + '</span>' +
            '<em class="aic-vl-stand' + (w.fehlt ? ' is-fehlt' : w.heft ? ' is-heft' : '') + '">' + esc(standText(w)) + '</em></div>' +
            (chats ? '<ul class="aic-vl-chats">' + chats + '</ul>' : leer) +
            '<div class="aic-vl-aktionen">' + aktionen.join('') + '</div></div>';
    }

    function chatZeileHTML(c, treffer) {
        const stand = c.offen ? '<span class="is-offen">' + esc(T('Entwurf offen', 'Draft open')) + '</span>'
            : c.imHeft ? esc(T('im Heft', 'in your book')) : esc(T('ohne Entwurf', 'no draft'));
        return '<li class="aic-vl-chat-z' + (c.aktiv ? ' is-aktiv' : '') + '">' +
            '<button type="button" class="aic-vl-chat" onclick="AISVerlauf.chat(\'' + esc(c.id) + '\')">' +
            '<span class="aic-vl-chat-t">' + esc(c.titel) + '</span>' +
            (treffer ? '<span class="aic-vl-chat-s">' + treffer + '</span>' : '') +
            '<small>' + (treffer ? esc(T('KW ', 'Week ') + c.kw) + ', ' : '') + stand + ', ' + esc(wann(c.geaendert)) + (c.aktiv ? ', ' + esc(T('geöffnet', 'open now')) : '') + '</small></button>' +
            '<button type="button" class="aic-vl-weg" onclick="AISVerlauf.loeschen(\'' + esc(c.id) + '\')" aria-label="' + esc(T('Chat löschen: ', 'Delete chat: ') + c.titel) + '">' +
            PAPIERKORB + '</button></li>';
    }
    function fassungZeileHTML(f) {
        return '<li class="aic-vl-chat-z is-fassung">' +
            '<button type="button" class="aic-vl-chat" onclick="AISVerlauf.fassung(' + f.i + ')">' +
            '<span class="aic-vl-chat-t">' + esc(f.vor || T('Erzeugte Woche', 'Generated week')) + '</span>' +
            '<small>' + esc(T('früher erzeugt', 'generated earlier') + (f.wann ? ', ' + wann(f.wann) : '')) + '</small></button>' +
            '<button type="button" class="aic-vl-weg" onclick="AISVerlauf.fassungWeg(' + f.i + ')" aria-label="' + esc(T('Frühere Fassung löschen', 'Delete earlier version')) + '">' +
            PAPIERKORB + '</button></li>';
    }

    function offeneHTML(chats) {
        const o = chats.filter(c => c.offen).slice(0, 6);
        if (!o.length) return '';
        return '<section class="aic-vl-teil" aria-labelledby="aicVlOffenT"><h4 class="aic-vl-t" id="aicVlOffenT">' + esc(T('Offene Entwürfe', 'Open drafts')) + '</h4>' +
            '<div class="aic-vl-offen">' + o.map(c =>
                '<button type="button" class="aic-vl-ok' + (c.aktiv ? ' is-aktiv' : '') + '" onclick="AISVerlauf.chat(\'' + esc(c.id) + '\')">' +
                '<span class="aic-vl-ok-kw"><i aria-hidden="true"></i>' + esc(T('KW ', 'Week ') + c.kw) + '<span>' + esc(zeitraum(ausYmd(c.montag))) + '</span></span>' +
                '<b>' + esc(c.titel) + '</b><small>' + esc(T('zuletzt ', 'last ') + wann(c.geaendert)) + '</small></button>').join('') +
            '</div></section>';
    }

    function karteHTML(wochen) {
        const monate = [];
        wochen.forEach(w => {
            const d = new Date(w.mo); d.setDate(d.getDate() + 3);   // ISO: die Woche gehoert zum Monat ihres Donnerstags
            const key = d.getFullYear() * 12 + d.getMonth();
            let m = monate[monate.length - 1];
            if (!m || m.key !== key) { m = { key, jahr: d.getFullYear(), d, wochen: [] }; monate.push(m); }
            m.wochen.push(w);
        });
        monate.reverse();
        const jetztJahr = new Date().getFullYear();
        let html = '', jahr = null;
        monate.forEach((m, i) => {
            if (m.jahr !== jahr) {
                if (i > 0 || m.jahr !== jetztJahr) html += '<div class="aic-vl-jahr">' + m.jahr + '</div>';
                jahr = m.jahr;
            }
            const name = m.d.toLocaleDateString(loc(), { month: 'short' }).replace(/\.$/, '');
            const sel = m.wochen.find(w => w.key === gewaehlt);
            html += '<div class="aic-vl-monat"><span class="aic-vl-mname">' + esc(name) + '</span><div class="aic-vl-felder">' +
                m.wochen.map(feldHTML).join('') + '</div></div>' + (sel ? wocheHTML(sel) : '');
        });
        return '<section class="aic-vl-teil" aria-labelledby="aicVlKarteT"><h4 class="aic-vl-t" id="aicVlKarteT">' + esc(T('Deine Wochen', 'Your weeks')) + '</h4>' +
            '<div class="aic-vl-karte-raster" id="aicVlRaster">' + html + '</div>' +
            '<p class="aic-vl-legende" aria-hidden="true">' +
            '<span><i class="aic-vl-feld is-haken is-mini">' + HAKEN + '</i>' + esc(T('im Heft', 'in book')) + '</span>' +
            '<span><i class="aic-vl-feld hat-entwurf is-mini"></i>' + esc(T('Entwurf offen', 'draft open')) + '</span>' +
            '<span><i class="aic-vl-feld is-fehlt is-mini"></i>' + esc(T('fehlt', 'missing')) + '</span></p>' +
            (wochen.some(w => w.fassungen.length) ? '<button type="button" class="aic-vl-leise" onclick="AISVerlauf.fassungenWeg()">' +
                esc(T('Alle früher erzeugten Fassungen löschen', 'Delete all earlier generated versions')) + '</button>' : '') +
            '</section>';
    }

    function treffer(text, q) {
        const i = text.toLowerCase().indexOf(q.toLowerCase());
        if (i < 0) return '';
        const von = Math.max(0, i - 28), bis = Math.min(text.length, i + q.length + 40);
        return (von > 0 ? '…' : '') + esc(text.slice(von, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length, bis)) + (bis < text.length ? '…' : '');
    }
    function sucheHTML(q, chats) {
        let liste = [];
        try { liste = (window.AISChat && AISChat.chatSuche) ? AISChat.chatSuche(q) : []; } catch (e) { liste = []; }
        if (!(window.AISChat && AISChat.chatSuche)) liste = chats.filter(c => c.titel.toLowerCase().includes(q.toLowerCase())).map(c => ({ id: c.id, text: c.titel }));
        const nach = new Map(chats.map(c => [c.id, c]));
        const zeilen = liste.map(t => nach.get(t.id) ? chatZeileHTML(nach.get(t.id), treffer(t.text, q)) : '').join('');
        if (!zeilen) return '<p class="aic-vl-nichts">' + esc(T('Kein Chat enthält „' + q + '“.', 'No chat contains “' + q + '”.')) + '</p>';
        return '<section class="aic-vl-teil"><h4 class="aic-vl-t">' + esc(T(liste.length === 1 ? '1 Treffer' : liste.length + ' Treffer', liste.length === 1 ? '1 match' : liste.length + ' matches')) + '</h4>' +
            '<ul class="aic-vl-chats is-suche">' + zeilen + '</ul></section>';
    }

    function zeichnen(fokusKey) {
        const box = $('aicVlInhalt');
        if (!box) return;
        const { wochen, chats } = wochenLesen();
        const q = suche.trim();
        if (q) box.innerHTML = sucheHTML(q, chats);
        else if (!chats.length && !wochen.some(w => w.heft || w.fehlt)) {
            box.innerHTML = '<p class="aic-vl-nichts">' + esc(T('Hier erscheinen deine Wochen, sobald du den ersten Chat beginnst. Jeder Chat gehört zu einer Kalenderwoche.',
                'Your weeks show up here once you start your first chat. Every chat belongs to a calendar week.')) + '</p>' + karteHTML(wochen);
        } else box.innerHTML = offeneHTML(chats) + karteHTML(wochen);
        rollenderFokus(fokusKey);
    }

    // Nur EIN Feld liegt in der Tab-Reihenfolge, innerhalb wandern die Pfeiltasten
    // (wie "Dein Jahr" auf der Startseite) — 150 Tabstopps waeren eine Zumutung.
    function rollenderFokus(fokusKey) {
        const raster = $('aicVlRaster');
        if (!raster) return;
        const felder = [...raster.querySelectorAll('.aic-vl-feld:not([disabled])')];
        const start = felder.find(f => f.dataset.mo === (fokusKey || gewaehlt)) || felder.find(f => f.classList.contains('is-jetzt')) || felder[0];
        if (start) start.tabIndex = 0;
        if (fokusKey && start) start.focus({ preventScroll: false });
        // Zeilen = Monate (neueste oben), Spalten = Wochen im Monat. Hoch/runter
        // springt an dieselbe Spalte der Nachbarzeile, nicht 5 Felder weiter: ein
        // Monat hat 4 oder 5 Wochen.
        const zeilen = [...raster.querySelectorAll('.aic-vl-felder')]
            .map(z => [...z.querySelectorAll('.aic-vl-feld:not([disabled])')]).filter(z => z.length);
        raster.onkeydown = (e) => {
            const akt = document.activeElement;
            const zi = zeilen.findIndex(z => z.includes(akt));
            if (zi < 0) return;
            const si = zeilen[zi].indexOf(akt);
            let ziel = null;
            if (e.key === 'ArrowRight') ziel = zeilen[zi][si + 1] || (zeilen[zi + 1] || [])[0];
            else if (e.key === 'ArrowLeft') ziel = zeilen[zi][si - 1] || (zeilen[zi - 1] ? zeilen[zi - 1][zeilen[zi - 1].length - 1] : null);
            else if (e.key === 'ArrowDown' && zeilen[zi + 1]) ziel = zeilen[zi + 1][Math.min(si, zeilen[zi + 1].length - 1)];
            else if (e.key === 'ArrowUp' && zeilen[zi - 1]) ziel = zeilen[zi - 1][Math.min(si, zeilen[zi - 1].length - 1)];
            else if (e.key === 'Home') ziel = felder[0];
            else if (e.key === 'End') ziel = felder[felder.length - 1];
            else return;
            e.preventDefault();
            if (!ziel) return;
            felder.forEach(f => { f.tabIndex = -1; });
            ziel.tabIndex = 0;
            ziel.focus();
        };
    }

    // ── Auf/zu ──────────────────────────────────────────────────────
    function auf() {
        const vl = $('aicVl');
        if (!vl || offen) return;
        offen = true;
        zuletztFokus = document.activeElement;
        suche = '';
        const feld = $('aicVlSuche');
        if (feld) { feld.value = ''; feld.placeholder = T('Chats durchsuchen', 'Search chats'); }
        const aktiv = alleChats().find(c => c.aktiv);
        gewaehlt = null;
        zeichnen();
        vl.hidden = false;
        const knopf = $('aicVlKnopf');
        if (knopf) knopf.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(() => requestAnimationFrame(() => vl.classList.add('is-auf')));
        // Am Handy NICHT ins Suchfeld: die Tastatur schoebe das halbe Blatt weg.
        setTimeout(() => {
            if (!offen) return;
            if (!schmal() && feld && window.matchMedia && matchMedia('(pointer: fine)').matches) feld.focus();
            else { const b = vl.querySelector('.aic-vl-blatt'); if (b) b.focus(); }
        }, 30);
        if (typeof bhMess === 'function') bhMess('assistent_verlauf_offen', { chats: alleChats().length, aktiv: !!aktiv });
    }
    function zu(sofort) {
        const vl = $('aicVl');
        if (!vl || !offen) return;
        offen = false;
        const blatt = vl.querySelector('.aic-vl-blatt');
        vl.classList.remove('is-auf');
        if (blatt) { blatt.style.transform = ''; blatt.style.transition = ''; }
        const knopf = $('aicVlKnopf');
        if (knopf) knopf.setAttribute('aria-expanded', 'false');
        const weg = () => { if (!offen) vl.hidden = true; };
        if (sofort || ruhig()) weg(); else setTimeout(weg, 260);
        if (zuletztFokus && document.contains(zuletztFokus) && zuletztFokus.focus) zuletztFokus.focus();
    }
    function umschalten() { if (offen) zu(); else auf(); }

    // ── Aktionen ────────────────────────────────────────────────────
    function woche(key) {
        gewaehlt = gewaehlt === key ? null : key;
        zeichnen(key);
        if (gewaehlt) { const p = $('aicVlWoche'); if (p && p.scrollIntoView) p.scrollIntoView({ block: 'nearest', behavior: ruhig() ? 'auto' : 'smooth' }); }
    }
    function hinweis(text, rueck) {
        const t = $('aicVlToast');
        if (!t) return;
        t.innerHTML = '<span>' + esc(text) + '</span>' + (rueck ? '<button type="button" onclick="AISVerlauf.rueckgaengig()">' + esc(T('Rückgängig', 'Undo')) + '</button>' : '');
        t.classList.add('is-auf');
        clearTimeout(toastUhr);
        toastUhr = setTimeout(() => t.classList.remove('is-auf'), rueck ? 6000 : 3200);
    }
    const BESCHAEFTIGT = () => T('Einen Moment, die Antwort kommt gerade.', 'One moment, the answer is on its way.');
    function chat(id) {
        if (!window.AISChat) return;
        const ok = AISChat.aktiverChat() === id || AISChat.chatOeffnen(id);
        if (!ok) { hinweis(BESCHAEFTIGT()); return; }
        zu();
        const f = $('aicText');
        if (f && !schmal()) setTimeout(() => f.focus(), 40);
    }
    function neu() {
        if (!window.AISChat || !AISChat.neuerChat()) { hinweis(BESCHAEFTIGT()); return; }
        zu();
    }
    function nachtragen(kw, jahr) {
        if (!window.AISChat || !AISChat.nachtragen(kw, jahr)) { hinweis(BESCHAEFTIGT()); return; }
        zu(true);
    }
    function bericht(kw, jahr) {
        // KW 1 kann im Dezember beginnen. Wie beim Häkchen zählt der Montag,
        // openWeek vergleicht dagegen das Kalenderjahr des Startdatums.
        const heft = berichtStand(montagAus(kw, jahr));
        if (!heft) { auffrischen(); return; }
        zu(true);
        if (window.AISChat) AISChat.schliessen();
        viewReport(heft.r.id);
    }
    function loeschen(id) {
        if (!window.AISChat || !AISChat.chatLoeschen(id)) { hinweis(BESCHAEFTIGT()); return; }
        zeichnen();
        hinweis(T('Chat gelöscht', 'Chat deleted'), true);
    }
    function fassung(i) {
        if (window.AISChat && AISChat.ausVerlauf) AISChat.ausVerlauf(i);
        zu();
    }
    function fassungWeg(i) { if (window.AISChat && AISChat.verlaufLoeschen) AISChat.verlaufLoeschen(i); }
    function fassungenWeg() { if (window.AISChat && AISChat.verlaufLoeschen) AISChat.verlaufLoeschen(null); }
    function auffrischen() { if (offen) zeichnen(); }
    function rueckgaengig() {
        const t = $('aicVlToast');
        if (t) t.classList.remove('is-auf');
        if (window.AISChat && AISChat.chatWiederherstellen()) zeichnen();
    }

    // ── Wischen am Handy: Blatt am Griff nach unten ziehen ──────────
    function wischen(blatt, schleier) {
        let zug = null;
        const griff = blatt.querySelector('.aic-vl-zug');
        if (!griff) return;
        griff.addEventListener('pointerdown', (e) => {
            if (!schmal() || e.button > 0 || e.target.closest('button, input')) return;
            zug = { y: e.clientY, dy: 0, h: blatt.offsetHeight, spur: [{ y: e.clientY, t: e.timeStamp }] };
            griff.setPointerCapture(e.pointerId);
            blatt.style.transition = 'none';
            schleier.style.transition = 'none';
        });
        griff.addEventListener('pointermove', (e) => {
            if (!zug) return;
            const roh = e.clientY - zug.y;
            // Nach oben gibt das Blatt nur zaeh nach (Gummiband) statt hart zu stoppen.
            zug.dy = roh >= 0 ? roh : -(Math.abs(roh) * 24) / (24 + Math.abs(roh));
            blatt.style.transform = 'translateY(' + zug.dy + 'px)';
            schleier.style.opacity = String(Math.max(0, 1 - Math.max(0, zug.dy) / zug.h));
            zug.spur.push({ y: e.clientY, t: e.timeStamp });
            if (zug.spur.length > 6) zug.spur.shift();
        });
        const loslassen = (e) => {
            if (!zug) return;
            const a = zug.spur[0], b = zug.spur[zug.spur.length - 1];
            const v = (b.y - a.y) / Math.max(1, b.t - a.t);   // px je ms
            const weg = zug.dy > zug.h * 0.3 || v > 0.5;
            blatt.style.transition = '';
            schleier.style.transition = '';
            schleier.style.opacity = '';
            if (weg) { blatt.style.transform = 'translateY(100%)'; zu(); }
            else blatt.style.transform = '';
            zug = null;
            if (e && griff.hasPointerCapture && griff.hasPointerCapture(e.pointerId)) griff.releasePointerCapture(e.pointerId);
        };
        griff.addEventListener('pointerup', loslassen);
        griff.addEventListener('pointercancel', loslassen);
    }

    // Einfache Fokusfalle: das Blatt ist ein Dialog ueber dem Chat.
    function falle(e, vl) {
        if (e.key !== 'Tab') return;
        const z = [...vl.querySelectorAll('button:not([disabled]), input, [tabindex="0"]')].filter(x => x.offsetParent !== null);
        if (!z.length) return;
        const erst = z[0], letzt = z[z.length - 1];
        if (e.shiftKey && document.activeElement === erst) { e.preventDefault(); letzt.focus(); }
        else if (!e.shiftKey && document.activeElement === letzt) { e.preventDefault(); erst.focus(); }
    }

    function init() {
        const vl = $('aicVl');
        if (!vl) return;
        const blatt = vl.querySelector('.aic-vl-blatt'), schleier = vl.querySelector('.aic-vl-schleier');
        if (blatt && schleier) wischen(blatt, schleier);
        const feld = $('aicVlSuche');
        if (feld) feld.addEventListener('input', () => { suche = feld.value; zeichnen(); });
        vl.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (suche && feld && document.activeElement === feld) { feld.value = ''; suche = ''; zeichnen(); } else zu(); }
            falle(e, vl);
        });
        document.addEventListener('keydown', (e) => {
            const view = $('aicView');
            if (!view || view.hidden) return;
            if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key && e.key.toLowerCase() === 'k') { e.preventDefault(); umschalten(); }
        });
        document.addEventListener('aischat:chats', () => { if (offen) zeichnen(); });
        // Schliesst sich der Chat, geht der Verlauf mit zu.
        const view = $('aicView');
        if (view) new MutationObserver(() => { if (view.hidden && offen) zu(true); }).observe(view, { attributes: true, attributeFilter: ['hidden'] });
    }

    window.AISVerlauf = { auf, zu, umschalten, auffrischen, woche, chat, neu, nachtragen, bericht, loeschen, rueckgaengig,
        fassung, fassungWeg, fassungenWeg, _intern: { wochenLesen, fassungenLesen, standText } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
