// ═══ KI-APP-BRIEFKASTEN MODULE ═══
//
// Datenschicht des KI-Briefkastens fuer die App (Zeiterfassung) und das
// Berichtsheft — Bereich `app` in schatten_ki_schluessel / schatten_ki_entwuerfe.
// Keine Oberflaeche: die macht components/core/ki-assistent.js (App) bzw.
// Assets/js/berichtsheft/bh-ki.js (Berichtsheft). Krypto: ki-krypto.js.
//
// 🔴 SCHLUESSEL: der private Teil wird mit dem Cloud-E2E-Schluessel verpackt
// (Wiederherstellungs-Code, cloud-e2e.js). Der ist auf jedem Geraet mit Code
// derselbe — deshalb reicht EIN Paar je Konto, und ohne Code kommt niemand an
// die Entwuerfe, auch der Server nicht. Fehlt der Code auf diesem Geraet,
// heisst der Status 'code' (nicht 'aus'): der Briefkasten kann laufen, nur
// HIER laesst er sich nicht oeffnen.
//
// Netz nur auf Ansage (CLAUDE.md, Supabase-Falle 2): laden() fragt nur, wenn der
// Aufrufer es will. Wer den Briefkasten nie eingeschaltet hat, loest beim Start
// keinen einzigen Abruf aus — dafuer der Merker MERK_AN je Geraet.
(function () {
    'use strict';

    const BEREICH = 'app';
    const MERK_AN = 'mwl_ki_app_an';

    let holeClient = null;
    const zustand = { status: 'unbekannt', priv: null, entwuerfe: [], verbindungen: [] };

    function init(opts) { holeClient = opts && opts.client; }

    function merken(an) {
        try { an ? localStorage.setItem(MERK_AN, '1') : localStorage.removeItem(MERK_AN); } catch (e) { /* egal */ }
    }
    function gemerkt() {
        try { return localStorage.getItem(MERK_AN) === '1'; } catch (e) { return false; }
    }

    async function ctx() {
        if (typeof holeClient !== 'function') throw new Error('MWLKiApp.init fehlt');
        const c = await holeClient();
        if (!c) throw new Error('kein Supabase-Client');
        const r = await c.auth.getSession();
        const u = r && r.data && r.data.session && r.data.session.user;
        return { c, u: u || null };
    }

    function pruefen(res) {
        if (res.error) throw new Error(res.error.message || 'Supabase-Fehler');
        return res.data;
    }

    // Cloud-E2E-Schluessel des Kontos. Liest dieselbe Ablage wie ablageLesen()
    // in Assets/js/Cloud/cloud-e2e.js (IndexedDB mwl_cloud_e2e, Store keys) —
    // hier nachgebaut, weil das Berichtsheft cloud-e2e.js samt Dialogen nicht laedt.
    function e2eSchluessel(uid) {
        return new Promise(function (ok) {
            let r;
            try { r = indexedDB.open('mwl_cloud_e2e', 1); } catch (e) { ok(null); return; }
            r.onupgradeneeded = function () { r.result.createObjectStore('keys', { keyPath: 'uid' }); };
            r.onerror = function () { ok(null); };
            r.onsuccess = function () {
                try {
                    const q = r.result.transaction('keys').objectStore('keys').get(uid);
                    q.onsuccess = function () { ok(q.result && q.result.key ? q.result.key : null); };
                    q.onerror = function () { ok(null); };
                } catch (e) { ok(null); }
            };
        });
    }

    // Status: 'konto' (nicht angemeldet) | 'code' (kein Wiederherstellungs-Code
    // auf diesem Geraet) | 'aus' | 'fremd' (Schluessel passt nicht, Code neu
    // gesetzt) | 'an' | 'fehler'. Bei 'an' stehen die Entwuerfe entschluesselt bereit.
    async function laden(mitVerbindungen) {
        zustand.priv = null;
        zustand.entwuerfe = [];
        try {
            const { c, u } = await ctx();
            if (!u) { zustand.status = 'konto'; return zustand; }
            const aes = await e2eSchluessel(u.id);
            const zeile = pruefen(await c.from('schatten_ki_schluessel')
                .select('public_key, private_key').eq('user_id', u.id).eq('bereich', BEREICH).maybeSingle());
            if (!zeile) {
                zustand.status = aes ? 'aus' : 'code';
                merken(false);
                // Wer die Einrichtung kopiert hat, will den Briefkasten — dann jetzt
                // einschalten, statt ihn nochmal in den Einstellungen suchen zu lassen.
                if (aes && gewuenscht()) {
                    await einschalten();
                    try { localStorage.removeItem(WUNSCH); } catch (e) { /* egal */ }
                }
                return zustand;
            }
            if (!aes) { zustand.status = 'code'; return zustand; }
            try { zustand.priv = await kiPrivatSchluesselAuspacken(zeile.private_key, aes); }
            catch (e) { zustand.status = 'fremd'; return zustand; }
            zustand.status = 'an';
            merken(true);
            const zeilen = pruefen(await c.from('schatten_ki_entwuerfe')
                .select('id, payload, created_at, expires_at').eq('user_id', u.id).eq('bereich', BEREICH)
                .order('created_at', { ascending: true }));
            const jetzt = Date.now();
            for (const z of zeilen) {
                if (Date.parse(z.expires_at) < jetzt) { loeschen(z.id).catch(() => {}); continue; }
                try { zustand.entwuerfe.push({ id: z.id, created_at: z.created_at, daten: await kiEntwurfEntschluesseln(z.payload, zustand.priv) }); }
                catch (e) { zustand.entwuerfe.push({ id: z.id, created_at: z.created_at, fehler: true }); }
            }
            if (mitVerbindungen) zustand.verbindungen = await verbindungen().catch(() => []);
        } catch (e) {
            zustand.status = 'fehler';
            console.warn('[KI-App-Briefkasten]', e && e.message);
        }
        return zustand;
    }

    async function einschalten() {
        const { c, u } = await ctx();
        if (!u) throw new Error('nicht angemeldet');
        const aes = await e2eSchluessel(u.id);
        if (!aes) throw new Error('kein Wiederherstellungs-Code');
        const p = await kiSchluesselpaarErzeugen(aes);
        // Ein neues Paar macht alte Entwuerfe unlesbar — die gehoeren dann weg.
        pruefen(await c.from('schatten_ki_entwuerfe').delete().eq('user_id', u.id).eq('bereich', BEREICH));
        pruefen(await c.from('schatten_ki_schluessel')
            .upsert({ user_id: u.id, bereich: BEREICH, public_key: p.publicKey, private_key: p.privateKey }, { onConflict: 'user_id,bereich' }));
        zustand.priv = await kiPrivatSchluesselAuspacken(p.privateKey, aes);
        zustand.status = 'an';
        zustand.entwuerfe = [];
        merken(true);
    }

    async function ausschalten() {
        const { c, u } = await ctx();
        if (!u) return;
        pruefen(await c.from('schatten_ki_entwuerfe').delete().eq('user_id', u.id).eq('bereich', BEREICH));
        pruefen(await c.from('schatten_ki_schluessel').delete().eq('user_id', u.id).eq('bereich', BEREICH));
        zustand.status = 'aus';
        zustand.priv = null;
        zustand.entwuerfe = [];
        merken(false);
    }

    async function loeschen(id) {
        const { c, u } = await ctx();
        if (!u) return;
        pruefen(await c.from('schatten_ki_entwuerfe').delete().eq('user_id', u.id).eq('bereich', BEREICH).eq('id', id));
        zustand.entwuerfe = zustand.entwuerfe.filter(e => e.id !== id);
    }

    async function verbindungen() {
        const { c } = await ctx();
        const liste = pruefen(await c.auth.oauth.listGrants());
        return liste.map(({ client }) => ({ client_id: client.id, client_name: client.name }));
    }

    async function trennen(clientId) {
        const { c } = await ctx();
        pruefen(await c.auth.oauth.revokeGrant({ clientId }));
        zustand.verbindungen = zustand.verbindungen.filter(v => v.client_id !== clientId);
    }

    // ── Lese-Freigabe (ki_app_spiegel) ───────────────────────────────────
    // Eigene, LESBARE Kopie nur fuer den Agenten — Entscheidung des Nutzers
    // 24.10.2026. Getrennt vom E2E-Backup, ohne Schatten-Tresor, nur auf
    // ausdrueckliches Einschalten. Merker je Geraet, damit niemand ungefragt
    // eine lesbare Kopie hochlaedt.
    // 🔴 Der Merker gilt je Geraet, der Schalter aber fuers KONTO: bis 18.11.2026
    // schaltete Geraet A Lesen aus (Zeile geloescht), Geraet B hatte noch '1' und lud
    // beim naechsten save() die lesbare Kopie wieder hoch (Audit). Deshalb ist jetzt
    // die Zeile auf dem Server der Schalter: 'neu' (gerade eingeschaltet, auch von
    // /ki-verbinden/) darf sie ANLEGEN, '1' nur noch aendern — fehlt sie, hat jemand
    // auf einem anderen Geraet ausgeschaltet, und dieses Geraet schaltet sich mit aus.
    // 'neu' traegt Konto und Zeitpunkt ('neu:<user_id>:<ms>', 24 h gueltig): ein liegen-
    // gebliebenes 'neu' (offline, abgemeldet) legte sonst Tage spaeter die Kopie wieder an,
    // nach einem Kontowechsel sogar fuer das ANDERE Konto (Zweitpruefung 18.11.2026).
    const LESEN = 'mwl_ki_lesen';
    const NEU_GILT_MS = 24 * 3600 * 1000;
    function lesenWert() { try { return localStorage.getItem(LESEN); } catch (e) { return null; } }
    function lesenAn() { const w = lesenWert(); return w === '1' || (typeof w === 'string' && w.indexOf('neu:') === 0); }
    function neuFuer(uid) { return 'neu:' + uid + ':' + Date.now(); }
    function neuGiltFuer(w, uid) {
        const t = String(w || '').split(':');
        return t.length === 3 && t[0] === 'neu' && t[1] === uid && Date.now() - Number(t[2]) < NEU_GILT_MS && Number(t[2]) <= Date.now() + 60000;
    }

    async function spiegelSchreiben(daten) {
        const { c, u } = await ctx();
        if (!u) return;
        const w = lesenWert();
        if (typeof w === 'string' && w.indexOf('neu:') === 0) {
            if (!neuGiltFuer(w, u.id)) { try { localStorage.removeItem(LESEN); } catch (e) { /* egal */ } return; }
            pruefen(await c.from('ki_app_spiegel').upsert({ user_id: u.id, daten }, { onConflict: 'user_id' }));
            try { localStorage.setItem(LESEN, '1'); } catch (e) { /* egal */ }
            return;
        }
        const z = pruefen(await c.from('ki_app_spiegel').update({ daten, aktualisiert: new Date().toISOString() })
            .eq('user_id', u.id).select('user_id'));
        if (!z || !z.length) { try { localStorage.removeItem(LESEN); } catch (e) { /* egal */ } }
    }

    async function lesenSetzen(an, daten) {
        const { c, u } = await ctx();
        if (an) {
            if (!u) return;
            try { localStorage.setItem(LESEN, neuFuer(u.id)); } catch (e) { /* egal */ }
            if (daten) await spiegelSchreiben(daten);
            return;
        }
        try { localStorage.removeItem(LESEN); } catch (e) { /* egal */ }
        if (u) pruefen(await c.from('ki_app_spiegel').delete().eq('user_id', u.id));
    }

    // ISO-Wochenjahr (Jahr des Donnerstags), nicht das Jahr des Montags: KW 1
    // ab 29.12.2025 hiess sonst "KW 1 / 2025". r.year eines Berichts taugt
    // nicht, das ist das Ausbildungsjahr (1–3). App, Berichtsheft und Worker
    // muessen dieselbe Woche meinen — deshalb nur diese eine Rechnung.
    function wochenjahr(von) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(von || ''));
        if (!m) return null;
        const d = new Date(+m[1], +m[2] - 1, +m[3]);
        d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 3);
        return d.getFullYear();
    }

    // Freigabe als Wort. Der Worker vergleicht auf genau diese Texte
    // („abgezeichnet (Betrieb)" ist gesperrt, „abgezeichnet" nur mit Rueckfrage)
    // — Regel wie bhIsLocked() in bh-freigabe.js.
    function freigabeText(a) {
        if (!a || !a.state) return '';
        if (a.state === 'approved') {
            if (a.stale) return 'veraltet (nach dem Abzeichnen geändert)';
            if (a.sigStatus === 'ungueltig') return 'Signatur ungültig';
            return a.server ? 'abgezeichnet (Betrieb)' : 'abgezeichnet';
        }
        if (a.state === 'rejected') return 'zurückgegeben' + (a.note ? ': ' + String(a.note).slice(0, 200) : '');
        return String(a.state);
    }

    // Wochen des Berichtshefts (localStorage berichtsheft_reports, gleiche
    // Herkunft wie die App), seit 9.3.0 mit vollem Text — der Agent soll eine
    // Woche lesen und aendern koennen (berichtsheft_woche_lesen). Die Antwort
    // von myworklog_stand zeigt davon nur KW/Jahr/Status.
    function berichteUeberblick() {
        let liste = [];
        try { liste = JSON.parse(localStorage.getItem('berichtsheft_reports') || '[]') || []; } catch (e) { liste = []; }
        const kurz = (s, n) => String(s || '').slice(0, n);
        return liste.filter(r => r && r.week).map(r => {
            const o = {
                kw: r.week, jahr: wochenjahr(r.dateFrom), von: r.dateFrom || '', bis: r.dateTo || '',
                status: r.status || '', modus: r.mode || 'weekly', ausbildungsjahr: r.year || null,
                freigabe: freigabeText(r.approval),
                abteilung: kurz(r.department, 120), stunden: +r.hours || 0,
                unterweisungen: kurz(r.instruction, 2000),
                kurz: String(r.activities || '').replace(/\s+/g, ' ').slice(0, 160),
            };
            if (o.modus === 'daily') {
                o.tage = {};
                Object.keys(r.dailyActivities || {}).forEach(k => { o.tage[k] = kurz(r.dailyActivities[k], 2000); });
                o.tage_schule = r.dailySchool || {};
            } else {
                o.taetigkeiten = kurz(r.activities, 6000);
                o.berufsschule = kurz(r.school, 3000);
            }
            return o;
        }).sort((a, b) => String(a.von).localeCompare(String(b.von)));
    }

    // ── Protokoll fuer den Agenten ───────────────────────────────────────
    // Was die App (oder das Berichtsheft) von seinen Auftraegen ausgefuehrt
    // hat, inkl. Fehlschlaegen. Ohne das sagt der Agent „erledigt", obwohl der
    // Code einer Klasse falsch war oder eine Woche gesperrt ist. Gleiche
    // Herkunft, deshalb EIN Schluessel fuer beide Seiten.
    const PROTOKOLL = 'mwl_ki_protokoll';
    function protokoll() {
        try { const p = JSON.parse(localStorage.getItem(PROTOKOLL) || '[]'); return Array.isArray(p) ? p : []; } catch (e) { return []; }
    }
    function protokollieren(art, text) {
        const d = new Date(), p = protokoll();
        const zeit = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
            ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        p.unshift({ zeit, art, text: String(text).slice(0, 300) });
        try { localStorage.setItem(PROTOKOLL, JSON.stringify(p.slice(0, 30))); } catch (e) { /* voll */ }
    }

    // Von einer Unterseite aus (Berichtsheft): nur einzelne Teile der Kopie
    // erneuern — der Rest (Einstellungen, Zeiten, Feiertage) entsteht in der App.
    async function spiegelTeileAktualisieren(teile) {
        if (!lesenAn()) return;
        const { c, u } = await ctx();
        if (!u) return;
        const z = pruefen(await c.from('ki_app_spiegel').select('daten').eq('user_id', u.id).maybeSingle());
        if (!z || !z.daten) {
            // Keine Zeile, aber '1': auf einem anderen Geraet ausgeschaltet (siehe LESEN)
            if (!z && lesenWert() === '1') { try { localStorage.removeItem(LESEN); } catch (e) { /* egal */ } }
            return;
        }
        Object.assign(z.daten, teile);
        await spiegelSchreiben(z.daten);
    }
    function spiegelBerichteAktualisieren() {
        return spiegelTeileAktualisieren({ berichte: berichteUeberblick(), protokoll: protokoll() });
    }

    // Entwuerfe einer Art: 'zeit' | 'bericht'.
    function entwuerfe(art) {
        return zustand.entwuerfe.filter(e => !e.fehler && e.daten && e.daten.art === art);
    }

    const WUNSCH = 'mwl_ki_app_wunsch';
    function gewuenscht() { try { return localStorage.getItem(WUNSCH) === '1'; } catch (e) { return false; } }

    async function verbindenKopieren(ort, angemeldet) {
        // Kopieren ZUERST, im selben Klick (Nutzergeste, s. ki-briefkasten.js).
        const text = kiAgentZeile(document.documentElement.lang === 'en');
        try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) return false;
            await navigator.clipboard.writeText(text);
        } catch (e) { return false; }
        try { localStorage.setItem(WUNSCH, '1'); } catch (e) { /* ohne Merker */ }
        if (typeof mwlEvent === 'function') mwlEvent('ki_agent_kopiert', { status: zustand.status, ort });
        // Briefkasten gleich bereitstellen, wenn moeglich — sonst nach dem
        // Anmelden ueber laden().
        if (typeof angemeldet === 'function' && angemeldet()) laden(false).catch(() => {});
        return true;
    }

    window.MWLKiApp = {
        init, laden, einschalten, ausschalten, loeschen, verbindungen, trennen, entwuerfe, gemerkt, gewuenscht, verbindenKopieren,
        lesenAn, lesenSetzen, spiegelSchreiben, berichteUeberblick, spiegelBerichteAktualisieren, spiegelTeileAktualisieren,
        wochenjahr, protokoll, protokollieren,
        get status() { return zustand.status; },
        get alle() { return zustand.entwuerfe; },
        get verbunden() { return zustand.verbindungen; },
    };
})();
