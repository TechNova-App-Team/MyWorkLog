// ═══════════════════════════════════════════════════════════════════
//  BH-B2B MODULE — Betrieb, Rollen, serverseitige Freigabe
// ═══════════════════════════════════════════════════════════════════
//
//  WARUM ES DIESE DATEI GIBT
//  Der Link/QR-Weg (bh-freigabe.js) traegt die Freigabe von Hand zwischen
//  zwei Geraeten. Fuer einen Ausbildungsbetrieb mit mehr als einem Azubi
//  ist das unbedienbar, und §14 BBiG verlangt monatliche Pruefung. Die
//  vier B2B-Luecken (Rolle, Zustellung, Revisionssicherheit, sichtbare
//  Unterschrift) haengen alle an einem Server mit Mandanten-Datenmodell.
//
//  Der liegt seit der Migration `b2b_berichtsheft_datenmodell` in Supabase:
//    betriebe · betrieb_mitglieder · einladungen · berichte · freigaben
//    bericht_ereignisse · ereignis_gesehen   (Meldungen an den Ausbilder)
//  Zwei Rollen je Betrieb: 'ausbilder' | 'azubi'. Durchgesetzt in RLS,
//  nicht hier — dieser Client zeigt nur an, was der Server ohnehin erzwingt.
//  `freigaben` ist serverseitig append-only (kein UPDATE/DELETE) — das ist
//  die zweite Instanz, an der Revisionssicherheit haengt.
//
//  ABGRENZUNG
//  - Solo-Nutzer merken nichts: ohne Betriebs-Mitgliedschaft macht dieses
//    Modul gar nichts, der Blob-Sync der Hauptapp bleibt unberuehrt.
//  - Der Link/QR-Weg bleibt als Fallback (Ausbilder ohne Konto, Firmen-
//    Firewall). Beide Wege schreiben am Ende dasselbe `report.approval`.
//  - Keine Kryptographie hier. Die optionale ECDSA-Signatur kommt aus
//    mwl-sign.js und wird nur durchgereicht.
//
//  Die Sitzung stammt aus der Hauptapp (gleiche Origin, gleicher
//  localStorage-Schluessel `sb-<ref>-auth-token`). Ohne Sitzung wird die
//  Supabase-Bibliothek nicht einmal geladen — dieselbe Zurueckhaltung wie
//  in vault-cloud.js.

(function () {
    'use strict';

    const CDN = '/Assets/js/vendor/supabase-js-2.119.0.js?v=71e670ca67';

    let clientPromise = null;
    let statusCache = null;      // { at, wert }  — kurzlebiger Cache fuer bhb2bStatus()
    // Was das letzte bhb2bStatus() === null bedeutet: 'ok' = sicher kein Betrieb, 'fehler' =
    // nicht abrufbar, 'abgemeldet'. bhb2bStatus() wirft nie; wer null allein als „kein Betrieb“
    // liest, bietet einem Ausbilder bei einer Stoerung an, seinen Betrieb neu anzulegen.
    let statusLage = 'abgemeldet';
    const STATUS_TTL = 30000;

    // ── Sitzung / Client ──────────────────────────────────────────────

    function config() {
        return (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG) ? SUPABASE_CONFIG : null;
    }

    // Projekt-Ref steckt in der URL und im Namen des Session-Schluessels.
    // Aus der Konfiguration ableiten statt ihn ein zweites Mal hinzuschreiben.
    function projektRef() {
        const c = config();
        if (!c) return null;
        try { return new URL(c.URL).hostname.split('.')[0]; } catch (e) { return null; }
    }

    function hatSitzung() {
        const ref = projektRef();
        if (!ref) return false;
        try { return !!localStorage.getItem('sb-' + ref + '-auth-token'); }
        catch (e) { return false; }
    }

    function ladeBibliothek() {
        if (window.supabase && window.supabase.createClient) return Promise.resolve();
        return new Promise((fertig, fehler) => {
            const s = document.createElement('script');
            s.src = CDN;
            s.onload = () => fertig();
            s.onerror = () => fehler(new Error('Supabase-CDN nicht erreichbar'));
            document.head.appendChild(s);
        });
    }

    function client() {
        if (clientPromise) return clientPromise;
        const c = config();
        if (!c) return Promise.reject(new Error('Keine Supabase-Konfiguration'));
        clientPromise = ladeBibliothek()
            .then(() => window.supabase.createClient(c.URL, c.ANON_KEY))
            .catch(e => { clientPromise = null; throw e; });
        return clientPromise;
    }

    /* 🔴 getSession() statt getUser(): getUser() geht bei JEDEM Aufruf ans
       Netz (/auth/v1/user), getSession() liest die Sitzung aus dem
       localStorage und frischt sie nur auf, wenn das Token abgelaufen ist.
       Diese Funktion steht vor fast jeder B2B-Operation, und ein Sync ueber
       zwoelf Wochen ruft sie zwoelfmal. Gemessen am 10.09.2026 im Auth-Log:
       1707 /user-Abrufe an einem Tag, 59 davon in EINER Minute.
       Der Netzabruf kaufte dabei nichts: welche Zeilen dieses Konto sehen und
       schreiben darf, entscheidet die RLS am Server — dieser Client zeigt nur
       an, was dort ohnehin erzwungen wird. Ist die Sitzung serverseitig weg,
       schlaegt die naechste Abfrage mit 401/403 fehl, nicht diese Zeile. */
    async function benutzer(sb) {
        const { data, error } = await sb.auth.getSession();
        if (error || !data || !data.session) return null;
        return data.session.user || null;
    }

    // Anzeigename des angemeldeten Kontos, wenn im Profil hinterlegt.
    function kontoName(user) {
        const m = (user && user.user_metadata) || {};
        return m.full_name || m.name || m.user_name || '';
    }

    // ── Abbildung Bericht <-> Zeile (an EINER Stelle) ─────────────────
    // Zwei Kopien dieser Zuordnung waeren dieselbe Falle wie zwei Regler
    // auf einen Zustand — sie driften.

    function ganzzahl(v, min, max, fallback) {
        const n = parseInt(v, 10);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    const STATUS_ERLAUBT = ['incomplete', 'complete', 'signed'];
    // 'ihk-import' seit v6.9.8: aus dem IHK-PDF-Export uebernommene Woche.
    // Muss mit dem DB-CHECK berichte_quelle_check uebereinstimmen, sonst
    // verwirft PostgREST den Upsert — beide Seiten zusammen aendern.
    const QUELLE_ERLAUBT = ['local', 'cloud', 'status-only', 'ihk-import'];

    // Der Kern eines Berichts — genau die Felder, die in die Pruefsumme
    // eingehen. EINE Stelle, weil Azubi und Ausbilder identisch hashen
    // muessen: der Ausbilder aus der Server-Zeile, der Azubi aus seinem
    // lokalen Bericht ueber berichtInhalt(). Driftet das auseinander, meldet
    // jede abgezeichnete Woche faelschlich „geaendert".
    function berichtInhalt(report) {
        return {
            activities: report.activities || '',
            mode: report.mode || 'weekly',
            dailyActivities: report.dailyActivities || null,
            dailyHours: report.dailyHours || null,
            dailySchool: report.dailySchool || null,
            instruction: report.instruction || '',
            school: report.school || '',
            department: report.department || '',
            hours: report.hours || 0,
            form: report.form || null,
            umfang: report.umfang || null
        };
    }

    function berichtKern(report) {
        return {
            jahr: ganzzahl(report.year, 1, 5, 1),
            kw: ganzzahl(report.week, 1, 53, 1),
            datum_von: report.dateFrom || null,
            datum_bis: report.dateTo || null,
            inhalt: berichtInhalt(report)
        };
    }

    function berichtZuZeile(report, betriebId, azubiId) {
        const kern = berichtKern(report);
        return {
            betrieb_id: betriebId,
            azubi_id: azubiId,
            client_id: String(report.id),
            jahr: kern.jahr,
            kw: kern.kw,
            datum_von: kern.datum_von,
            datum_bis: kern.datum_bis,
            inhalt: kern.inhalt,
            status: STATUS_ERLAUBT.indexOf(report.status) !== -1 ? report.status : 'incomplete',
            // Ein IHK-Import, den die Kammer NICHT abgezeichnet hatte und der danach auf Papier unterschrieben
            // wurde, hieße beim Ausbilder sonst „Bei der IHK abgezeichnet“.
            quelle: QUELLE_ERLAUBT.indexOf(report.source) !== -1 && !(report.source === 'ihk-import' && report.status === 'signed' && (report.ihkSigned === false || report.papierAm)) ? report.source : 'local',
            ki_erzeugt: !!(report.aiGenerated || report.source === 'cloud'),
            // Muss MIT in den Upsert: legt der Azubi eine geloeschte Woche neu
            // an, traegt die vorhandene Zeile (Konflikt auf azubi_id,jahr,kw)
            // sonst weiter ihren Grabstein und bleibt beim Ausbilder unsichtbar.
            geloescht_at: null
            // created_at / updated_at setzt der Trigger berichte_serverzeit auf
            // Serverzeit — hier NICHTS mitschicken (ein kaputter Client-Wert
            // liesse sonst den ganzen Upsert an der Typpruefung scheitern).
        };
    }

    // Der von der Ausbilder-Seite signierte String: deckt Bericht (client_id),
    // Entscheidung und Inhalts-Pruefsumme ab. Beide Seiten bauen ihn identisch —
    // der Trenner U+001F kommt in keinem der Felder vor.
    function freigabeSignaturText(clientId, entscheidung, pruefsumme) {
        return ['mwl-freigabe-konto/1', String(clientId || ''),
            String(entscheidung || ''), String(pruefsumme || '')].join('\u001f');
    }

    // Eine Freigabe-Zeile in die `report.approval`-Form bringen, die der
    // Rest der Seite schon kennt (Badge, bhIsLocked, PDF-Unterschrift).
    // `trust: 'server'` grenzt sie vom Link-Weg ab ('first'/'known'/…).
    function zeileZuApproval(f, clientId) {
        if (!f) return null;
        return {
            state: f.entscheidung,               // 'approved' | 'rejected'
            by: f.ausbilder_name || '',
            // Vom Server gestempelt (Trigger freigaben_serverzeit), nie vom Client.
            // Eine Azubi-Adresse an dieser Stelle ist der sichtbare Beleg, dass
            // sich jemand selbst abgezeichnet hat.
            email: f.ausbilder_email || '',
            // Wie der Betrieb im Moment DIESER Freigabe bestaetigt war — vom
            // Trigger gestempelt, aendert sich nicht mehr mit dem Betrieb.
            nachweis: f.betrieb_nachweis || null,
            at: f.erstellt_at || '',
            note: f.anmerkung || '',
            // Eine Rueckgabe, die eine Freigabe zuruecknimmt — fuer den Azubi
            // derselbe Zustand (Woche wieder offen), aber ein anderer Satz.
            widerrufen: !!f.widerruft,
            pruefsumme: f.pruefsumme || '',
            sig: (f.signatur && f.signatur.g) || '',
            pub: (f.signatur && f.signatur.k) || '',
            clientId: clientId || '',            // fuer die Signaturpruefung auf der Azubi-Seite
            trust: 'server',
            server: true
        };
    }

    /**
     * Welche Entscheidung fuer eine Woche gilt, wenn der Azubi den Betrieb gewechselt hat.
     * `liste`: alle Entscheidungen der Woche, aelteste zuerst. Was der fruehere Betrieb zuletzt abgezeichnet
     * hat, bleibt abgezeichnet. Seine Rueckgabe gilt beim neuen nicht mehr: dort ist die Woche wieder offen,
     * auch wenn derselbe Betrieb sie vor langer Zeit selbst schon einmal abgezeichnet hatte. Dieselbe Regel steht in `freigaben_mitgezogen()` in der Datenbank.
     */
    function geltendeEntscheidung(liste, betriebId) {
        const letzte = liste[liste.length - 1];
        return letzte && (letzte.entscheidung === 'approved' || letzte.betrieb_id === betriebId) ? letzte : null;
    }

    // ── Status ────────────────────────────────────────────────────────

    /** Billig, ohne Netz: liegt ueberhaupt eine Sitzung vor? */
    function bhb2bAngemeldet() { return hatSitzung(); }

    /**
     * Mitgliedschaft des angemeldeten Kontos.
     * → { betriebId, name, rolle, anzeigeName } oder null.
     * Erste (und bewusst einzige) Mitgliedschaft — ein Konto gehoert in
     * diesem Produkt zu genau einem Betrieb.
     */
    async function bhb2bStatus(frisch) {
        if (!hatSitzung()) { statusLage = 'abgemeldet'; return null; }
        if (!frisch && statusCache && (Date.now() - statusCache.at) < STATUS_TTL) {
            statusLage = 'ok';
            return statusCache.wert;
        }
        statusLage = 'fehler';
        try {
            const sb = await client();
            const u = await benutzer(sb);
            // Eine endgueltig tote Sitzung raeumt supabase-js aus dem Speicher; liegt sie
            // noch da, ist nur das Auffrischen gescheitert (offline).
            if (!u) { if (!hatSitzung()) statusLage = 'abgemeldet'; return null; }
            const { data, error } = await sb
                .from('betrieb_mitglieder')
                .select('betrieb_id, rolle, anzeige_name')
                .eq('user_id', u.id)
                .order('angelegt_at', { ascending: true })
                .limit(1);
            if (error) { console.warn('[B2B] Status:', error.message); return null; }
            const row = data && data[0];
            statusLage = 'ok';
            if (!row) { statusCache = { at: Date.now(), wert: null }; return null; }

            // Den Token braucht nur der Ausbilder (er traegt ihn ins DNS ein).
            const spalten = row.rolle === 'ausbilder'
                ? 'name, kuerzel, domain, domain_token, domain_verifiziert_at, nachweis_art, impressum_url, impressum_geprueft_at, impressum_emails, firma_email, firma_bestaetigt_at'
                : 'name, kuerzel, domain, domain_verifiziert_at, nachweis_art, impressum_url, impressum_geprueft_at, firma_email, firma_bestaetigt_at';
            let b = null;
            const bt = await sb.from('betriebe').select(spalten).eq('id', row.betrieb_id).maybeSingle();
            if (bt && bt.data) b = bt.data;

            const wert = {
                betriebId: row.betrieb_id,
                name: (b && b.name) || '',
                // Selbst gewaehltes Kuerzel fuers ganze Team; '' = automatisch.
                kuerzel: (b && b.kuerzel) || '',
                rolle: row.rolle,
                // Wird gebraucht, sobald es mehrere Ausbilder gibt: die
                // Team-Liste markiert damit "Sie" und sperrt den Knopf, mit
                // dem man sich selbst entfernen wuerde.
                userId: u.id,
                anzeigeName: row.anzeige_name || '',
                domain: (b && b.domain) || '',
                domainToken: (b && b.domain_token) || '',
                // Nur wahr, wenn der Server den Nachweis gesetzt hat — der
                // Client kann das Feld nicht schreiben (Trigger auf betriebe).
                domainOk: !!(b && b.domain && b.domain_verifiziert_at),
                // 'email' | 'dns' | 'manuell' | '' — dieselbe Regel wie
                // private.betrieb_nachgewiesen(); nur daran haengt das Abzeichnen.
                nachweisArt: (b && b.nachweis_art) || '',
                nachgewiesen: nachweisGilt(b),
                impressumUrl: (b && b.impressum_geprueft_at && b.impressum_url) || '',
                // Adressen aus dem Impressum — nur an eine davon darf die
                // Anfrage an die Firma gehen (firma_anfrage_anlegen prueft das).
                impressumEmails: (b && Array.isArray(b.impressum_emails)) ? b.impressum_emails : [],
                // Stufe 2: die Firma hat ueber diese Impressum-Adresse zugestimmt.
                firmaEmail: (b && b.firma_bestaetigt_at && b.firma_email) || '',
                // Das Ja der Firma gilt zwoelf Monate; danach fragt die Seite neu an.
                firmaBis: firmaGiltBis(b),
                kontoEmail: (u && u.email) || ''
            };
            statusCache = { at: Date.now(), wert: wert };
            return wert;
        } catch (e) {
            console.warn('[B2B] Status:', e && e.message);
            return null;
        }
    }

    function statusVergessen() { statusCache = null; vertragCache = null; }

    /* Abmelden heisst: DIESES Geraet. Die Voreinstellung von signOut() ist
       global und wirft jede Sitzung des Kontos weg (Handy, zweiter Browser),
       siehe CLAUDE.md, Supabase-Anmeldung Falle 1. Der Status-Merker des
       Berichtsheft-Panels gehoert zur Sitzung und geht mit. */
    async function bhb2bAbmelden() {
        const sb = await client();
        const { error } = await sb.auth.signOut({ scope: 'local' });
        statusVergessen();
        try { localStorage.removeItem('bh_b2b_status'); } catch (e) { /* Privatmodus */ }
        if (error) throw error;
        return true;
    }

    // Spiegel von private.betrieb_nachgewiesen() — NUR fuer die Anzeige. Die
    // Sperre selbst sitzt in der Policy freigaben_insert; weicht diese Zeile
    // ab, zeigt die Seite einen Knopf, den der Server ablehnt, nicht umgekehrt.
    //
    // Beim E-Mail-Weg reicht die Domain nicht: ein Azubi mit eigener
    // Firmenadresse haette sie auch. Dazu gehoeren der Name im Impressum und
    // die Zustimmung der Firma ueber eine Impressum-Adresse.
    function firmaGiltBis(b) {
        if (!b || !b.firma_bestaetigt_at) return '';
        const t = new Date(b.firma_bestaetigt_at);
        if (isNaN(t)) return '';
        const tag = t.getUTCDate();
        t.setUTCFullYear(t.getUTCFullYear() + 1);
        if (t.getUTCDate() !== tag) t.setUTCDate(0);   // 29. Februar → 28., wie Postgres rechnet
        return t.toISOString();
    }

    function nachweisGilt(b) {
        if (!b || !b.nachweis_art) return false;
        if (b.nachweis_art === 'manuell') return true;
        const domainOk = !!b.domain && !!b.domain_verifiziert_at;
        if (b.nachweis_art === 'dns') return domainOk;
        if (b.nachweis_art === 'email') return domainOk && !!b.impressum_geprueft_at && new Date(firmaGiltBis(b) || 0) > new Date();
        return false;
    }

    // ── Onboarding ────────────────────────────────────────────────────

    /** Betrieb gruenden — das Konto wird dessen erster Ausbilder. */
    async function bhb2bBetriebGruenden(name, anzeigeName) {
        const sb = await client();
        const { data, error } = await sb.rpc('betrieb_gruenden', {
            p_name: (name || '').trim(),
            p_anzeige_name: (anzeigeName || '').trim()
        });
        if (error) throw new Error(error.message);
        statusVergessen();
        return data;   // betriebId
    }

    /** Einladungscode einloesen — das Konto tritt als Azubi bei. */
    async function bhb2bEinladungEinloesen(code, anzeigeName) {
        const sb = await client();
        const { data, error } = await sb.rpc('einladung_einloesen', {
            p_code: (code || '').trim(),
            p_anzeige_name: (anzeigeName || '').trim()
        });
        if (error) throw error.hint ? serverFehler(error) : new Error(freundlich(error.message));
        statusVergessen();
        // Hier und nicht im Klick-Handler (CLAUDE.md: wer die Arbeit tut,
        // protokolliert sie). Nur die Aktion, kein Code, kein Name.
        if (typeof mwlEvent === 'function') mwlEvent('ausbilder_einladung', { aktion: 'eingeloest' });
        return data;   // betriebId
    }

    // Die RPC wirft Klartext ('Einladungscode ist abgelaufen'), aber ein
    // roher PostgREST-Fehler kann auch technisch klingen — hier abfangen.
    function freundlich(msg) {
        if (/abgelaufen/i.test(msg)) return 'Der Einladungscode ist abgelaufen.';
        if (/bereits benutzt/i.test(msg)) return 'Dieser Einladungscode wurde schon verwendet.';
        if (/unbekannt/i.test(msg)) return 'Diesen Einladungscode gibt es nicht.';
        return msg;
    }

    // ── Vertrag zur Auftragsverarbeitung (/ausbilder/vertrag/) ───────
    // Ohne ihn nimmt die Datenbank keine Wochen, Mitglieder und Einladungen an (Trigger aus 009 und 010). Ihre Meldung
    // ist deutsch und fuer Menschen geschrieben, der `hint` sagt, welche es ist.
    const VERTRAG_EN = {
        vertrag_fehlt: 'This works once your company has accepted the data protection agreement.',
        vertrag_fassung: 'This version of the agreement is no longer current. Please reload the page.',
        vertrag_berechtigt: 'Please confirm that you may represent the company.',
        vertrag_felder: 'Please fill in company, address, name, position and email address.',
        vertrag_zu: 'The agreement cannot be accepted online right now.',
        vertrag_betrieb: 'Your account now belongs to a different company. Please reload the page.',
        vertrag_oft: 'This was done too often recently. Please write to info@myworklog.de and we will sort it out.',
        vertrag_link: 'This link has expired or is incomplete. Ask the person who sent it for a new one.',
        vertrag_schon: 'The company has accepted the agreement in the meantime. There is nothing left for you to do.'
    };
    function serverFehler(e, sonst) {
        const en = document.documentElement.lang === 'en';
        const f = new Error((en && e && VERTRAG_EN[e.hint]) || (e && e.message) || sonst || 'Hat nicht geklappt.');
        f.hint = (e && e.hint) || '';
        return f;
    }

    // { aktiv, offen } fuer Azubis, dazu { bestand_bis, vertrag } fuer Ausbilder. null = nicht zu erfahren (offline, alte
    // Datenbank): dann zeigt keine Seite etwas vom Vertrag, entscheiden tut ohnehin der Server.
    let vertragCache = null;
    async function bhb2bVertragStand(frisch) {
        if (!hatSitzung()) return null;
        if (!frisch && vertragCache && Date.now() - vertragCache.at < STATUS_TTL) return vertragCache.wert;
        try {
            const sb = await client();
            const { data, error } = await sb.rpc('vertrag_stand');
            if (error) { console.warn('[B2B] Vertrag:', error.message); return null; }
            vertragCache = { at: Date.now(), wert: data };
            return data;
        } catch (e) { console.warn('[B2B] Vertrag:', e && e.message); return null; }
    }
    async function vertragRpc(fn, args) {
        const sb = await client();
        const { data, error } = await sb.rpc(fn, args);
        if (error) throw serverFehler(error);
        vertragCache = null;
        return data;
    }
    // Wer den Link oeffnet, hat kein Konto: nur der oeffentliche Schluessel, keine Bibliothek.
    async function vertragLinkRpc(fn, args) {
        const c = config();
        if (!c) throw new Error('Konfiguration fehlt.');
        const r = await fetch(c.URL + '/rest/v1/rpc/' + fn, {
            method: 'POST', headers: { apikey: c.ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args)
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw serverFehler(j);
        return j;
    }

    // ── Einladungen (nur Ausbilder) ──────────────────────────────────

    /**
     * Neuen Einladungscode anlegen. `tage` = Gueltigkeit, Vorgabe 14.
     * `rolle` = 'azubi' (Vorgabe) oder 'ausbilder' — letzteres ist die
     * Urlaubsvertretung: das beitretende Konto bekommt dieselben Rechte im
     * Betrieb, weil jede RLS-Policy die ROLLE prueft und nie eine Person.
     *
     * 🔴 Ein Vertretungscode ist wertvoller als ein Azubi-Code: wer ihn hat,
     * darf Wochen abzeichnen. Deshalb kuerzere Vorgabe-Gueltigkeit und die
     * serverseitige Sperre, dass ein bestehender Azubi sich damit nicht selbst
     * befoerdern kann (einladung_einloesen, Migration b2b_mehrere_ausbilder).
     *
     * Den Code erzeugt die Datenbank und behaelt nur seinen Pruefwert. Er steht
     * nur in DIESER Antwort und laesst sich spaeter nicht mehr anzeigen.
     * → { id, code }
     */
    async function bhb2bEinladungErstellen(tage, rolle) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann einladen.');
        const r = rolle === 'ausbilder' ? 'ausbilder' : 'azubi';
        const sb = await client();
        const { data, error } = await sb.rpc('einladung_anlegen', { p_rolle: r, p_tage: Number(tage) > 0 ? Number(tage) : null });
        if (error || !data || !data.code) throw serverFehler(error, 'Code konnte nicht erzeugt werden.');
        if (typeof mwlEvent === 'function') mwlEvent('ausbilder_einladung', { aktion: 'erzeugt', rolle: r });
        return { id: data.id, code: data.code };
    }

    /** Offene und benutzte Einladungen des Betriebs. */
    async function bhb2bEinladungenListe() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return [];
        const sb = await client();
        const { data, error } = await sb.from('einladungen')
            .select('id, code, rolle, laeuft_ab, benutzt_von, benutzt_at, created_at')
            .eq('betrieb_id', st.betriebId)
            .order('created_at', { ascending: false });
        if (error) { console.warn('[B2B] Einladungen:', error.message); return []; }
        return (data || []).map(r => ({
            id: r.id,
            // Kennung „E-1A2B3C4D“, nicht der Code. Nur was eine alte Seite angelegt hat, ist bis zum
            // Einloesen noch der echte Code.
            code: r.code,
            kopierbar: !/^E-[0-9A-F]{8}$/.test(r.code),
            rolle: r.rolle || 'azubi',
            erstelltAt: r.created_at,
            laeuftAb: r.laeuft_ab,
            benutzt: !!(r.benutzt_at || r.benutzt_von),
            benutztAt: r.benutzt_at,
            abgelaufen: new Date(r.laeuft_ab) < new Date()
        }));
    }

    // ── Team (mehrere Ausbilder je Betrieb) ──────────────────────────
    //
    // Die Datenbank kann das seit dem ersten Entwurf: der Primaerschluessel
    // von `betrieb_mitglieder` ist (betrieb_id, user_id), und JEDE Policy
    // fragt `ist_mitglied(betrieb_id,'ausbilder')` — also die Rolle, nie eine
    // Person. Gefehlt hat nur der Weg, einen zweiten Ausbilder einzuladen.

    /** Alle Ausbilder des Betriebs, eigener Eintrag mit `ich: true`. */
    async function bhb2bTeam() {
        const st = await bhb2bStatus();
        if (!st) return [];
        const sb = await client();
        const { data, error } = await sb.from('betrieb_mitglieder')
            .select('user_id, anzeige_name, angelegt_at')
            .eq('betrieb_id', st.betriebId)
            .eq('rolle', 'ausbilder')
            .order('angelegt_at', { ascending: true });
        if (error) { console.warn('[B2B] Team:', error.message); return []; }
        return (data || []).map(m => ({
            userId: m.user_id,
            name: m.anzeige_name || '',
            seit: m.angelegt_at,
            ich: m.user_id === st.userId
        }));
    }

    /**
     * Ein Mitglied aus dem Betrieb nehmen (nach der Vertretung wieder
     * abmelden). Die Policy `bm_write` erlaubt das jedem Ausbilder; der
     * Trigger `bm_letzter_ausbilder` verhindert nur, dass der letzte
     * Ausbilder verschwindet, solange dem Betrieb Azubis zugeordnet sind.
     *
     * 🔴 PostgREST meldet ein von RLS verworfenes DELETE nicht als Fehler,
     * sondern als "nichts geloescht" — deshalb `.select()` und die Zaehlung.
     */
    async function bhb2bMitgliedEntfernen(userId) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        if (!userId) throw new Error('Kein Mitglied angegeben.');
        if (userId === st.userId) throw new Error('Sich selbst entfernt man über „Betrieb verlassen".');
        const sb = await client();
        const { data, error } = await sb.from('betrieb_mitglieder')
            .delete()
            .eq('betrieb_id', st.betriebId)
            .eq('user_id', userId)
            .select('user_id');
        if (error) throw new Error(error.message);
        if (!data || !data.length) throw new Error('Das Mitglied konnte nicht entfernt werden.');
        return true;
    }

    // ── Firmenpass: Lizenzen des Betriebs (seit 19.11.2026) ──────────
    //
    // Entscheidungen des Nutzers: gekauft wird je Azubi (sofort zugewiesen, kein Vorrat),
    // Laufzeit ab Kauf, Preis wie fuer Azubis. Der Ausbilder darf jederzeit entziehen und
    // die Restdauer einem anderen Azubi geben; nach einem Austritt bleibt die Lizenz als
    // 'verlassen' markiert, bis er „behalten lassen" (endgueltig) oder „entziehen" waehlt.
    // Kauf ueber den ai-proxy (Stripe), alles andere per RPC — ob das Konto Ausbilder DIESES
    // Betriebs ist, prueft die DB (public.betrieb_lizenz_*), nicht dieser Code.
    const PASS_API = 'https://ai-proxy.myworklog.de';
    async function bhb2bLizenzen() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return null;
        const sb = await client();
        const [liz, mit] = await Promise.all([
            sb.from('betrieb_lizenzen').select('id, dauer_jahre, bis, azubi, azubi_name, zustand, verlassen_am, erstellt_am')
                .eq('betrieb_id', st.betriebId).order('erstellt_am', { ascending: false }),
            sb.rpc('betrieb_lizenz_azubis_mit_pass', { p_betrieb: st.betriebId }),
        ]);
        if (liz.error) throw new Error(liz.error.message);
        // setof uuid kommt als Liste von Strings
        const mitPass = (mit.data || []).map(x => typeof x === 'string' ? x : Object.values(x || {})[0]).filter(Boolean);
        return { betriebId: st.betriebId, lizenzen: liz.data || [], mitPass };
    }
    async function lizenzRpc(fn, args) {
        const sb = await client();
        const { error } = await sb.rpc(fn, args);
        if (error) throw new Error(error.message);
        return true;
    }
    const bhb2bLizenzEntziehen = (id) => lizenzRpc('betrieb_lizenz_entziehen', { p_lizenz: id });
    const bhb2bLizenzSchenken = (id) => lizenzRpc('betrieb_lizenz_schenken', { p_lizenz: id });
    const bhb2bLizenzZuweisen = (id, azubi) => lizenzRpc('betrieb_lizenz_zuweisen', { p_lizenz: id, p_azubi: azubi });
    async function passApi(pfad, init) {
        const sb = await client();
        const { data } = await sb.auth.getSession();
        const t = data && data.session && data.session.access_token;
        if (!t) return null;
        return fetch(PASS_API + pfad, Object.assign({}, init, { headers: Object.assign({}, (init && init.headers) || {}, { Authorization: 'Bearer ' + t }) }));
    }
    // → { ok, url } | { ok:false, fehler: 'anmelden'|'test'|'zu'|'netz'|'server'|<grund der DB>, azubis }
    async function bhb2bLizenzKasse(azubis, dauer) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return { ok: false, fehler: 'kein_ausbilder' };
        let r;
        try {
            r = await passApi('/pass/betrieb-kasse', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ betrieb: st.betriebId, azubis, dauer: Number(dauer), sprache: document.documentElement.lang === 'en' ? 'en' : 'de' }) });
        } catch (e) { return { ok: false, fehler: 'netz' }; }
        if (!r || r.status === 401) return { ok: false, fehler: 'anmelden' };
        const d = await r.json().catch(() => null);
        if (r.status === 503) return { ok: false, fehler: 'zu' };
        if (r.status === 403 && d && d.test) return { ok: false, fehler: 'test' };
        if (r.status === 409) return { ok: false, fehler: (d && d.grund) || 'server', azubis: (d && d.azubis) || [] };
        if (!r.ok || !d || !/^https:\/\/checkout\.stripe\.com\//.test(d.url || '')) return { ok: false, fehler: 'server' };
        return { ok: true, url: d.url };
    }
    // Nach der Rueckkehr von Stripe → { ok, anzahl } | { ok:false, fehler: 'offen'|'fremd'|'kein'|'anmelden'|'netz'|'server' }
    async function bhb2bLizenzKaufAbholen(sitzung) {
        let r;
        try { r = await passApi('/pass/betrieb-kauf?sitzung=' + encodeURIComponent(sitzung), { cache: 'no-store' }); }
        catch (e) { return { ok: false, fehler: 'netz' }; }
        if (!r || r.status === 401) return { ok: false, fehler: 'anmelden' };
        const d = await r.json().catch(() => null);
        if (r.status === 202) return { ok: false, fehler: 'offen' };
        if (r.status === 403) return { ok: false, fehler: 'fremd' };
        if (r.status === 404 || r.status === 400) return { ok: false, fehler: 'kein' };
        if (!r.ok || !d) return { ok: false, fehler: 'server' };
        return { ok: true, anzahl: d.anzahl | 0 };
    }
    // Fuer den Azubi: kommt mein Pass vom Betrieb? (RLS: nur die eigene Zeile) → { zustand, bis } | null
    async function bhb2bMeineLizenz() {
        try {
            const sb = await client();
            const { data: u } = await sb.auth.getUser();
            if (!u || !u.user) return null;
            const { data, error } = await sb.from('betrieb_lizenzen').select('zustand, bis')
                .eq('azubi', u.user.id).in('zustand', ['aktiv', 'verlassen', 'geschenkt']).gt('bis', new Date().toISOString()).limit(1);
            if (error || !data || !data.length) return null;
            return data[0];
        } catch (e) { return null; }
    }

    // ── Meldungen (geloeschte Wochen) ────────────────────────────────
    //
    // Geschrieben werden sie vom Trigger `berichte_ereignis_log`, nicht von
    // einem Klick-Handler: sonst haette jeder andere Weg (Papierkorb-Automatik
    // nach 30 Tagen, Mehrfachloeschung, ein roher PostgREST-Aufruf) kein
    // Ereignis erzeugt — und ausgerechnet der absichtliche Umgehungsfall waere
    // der einzige gewesen, der nirgends auftaucht (CLAUDE.md, "Wer die Arbeit
    // tut, protokolliert sie").
    //
    // Hier wird nur gelesen und je Woche auf den JUENGSTEN Stand eingedampft:
    // wer eine Woche loescht und wieder herstellt, hat nichts hinterlassen,
    // worum der Ausbilder sich kuemmern muesste.

    /**
     * Offene Meldungen fuer den Ausbilder.
     * → [{ id, azubiId, azubiName, jahr, kw, datumVon, datumBis, art,
     *      warFreigegeben, wann, endgueltig }] — juengste zuerst.
     */
    async function bhb2bMeldungen() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return [];
        try {
            const sb = await client();
            const [ev, ges, mitg] = await Promise.all([
                sb.from('bericht_ereignisse')
                    .select('id, azubi_id, client_id, jahr, kw, datum_von, datum_bis, art, war_freigegeben, erstellt_at')
                    .eq('betrieb_id', st.betriebId)
                    .order('erstellt_at', { ascending: true }),   // aelteste zuerst → juengste gewinnt
                sb.from('ereignis_gesehen').select('ereignis_id'),
                sb.from('betrieb_mitglieder').select('user_id, anzeige_name')
                    .eq('betrieb_id', st.betriebId)
            ]);
            if (ev.error) { console.warn('[B2B] Meldungen:', ev.error.message); return []; }

            const namen = {};
            (mitg.data || []).forEach(m => { namen[m.user_id] = m.anzeige_name || ''; });
            return meldungenEindampfen(ev.data || [],
                (ges.data || []).map(g => g.ereignis_id), namen);
        } catch (e) {
            console.warn('[B2B] Meldungen:', e && e.message);
            return [];
        }
    }

    /**
     * Ereignis-Zeilen (aelteste zuerst) auf das eindampfen, was der Ausbilder
     * wirklich sehen muss. Rein rechnend, damit pruefbar.
     *
     * Je (Azubi, Lehrjahr, KW) zaehlt nur der JUENGSTE Stand:
     *  - geloescht → wiederhergestellt ist keine Meldung. Die Woche ist da,
     *    es gibt nichts zu tun; eine Meldung darueber waere Laerm.
     *  - geloescht → endgueltig geloescht ist EINE Meldung, nicht zwei.
     */
    function meldungenEindampfen(zeilen, quittierteIds, namen) {
        const quittiert = new Set(quittierteIds || []);
        const proWoche = {};
        (zeilen || []).forEach(e => { proWoche[[e.azubi_id, e.jahr, e.kw].join('|')] = e; });
        return Object.keys(proWoche).map(k => proWoche[k])
            .filter(e => e.art !== 'wiederhergestellt' && !quittiert.has(e.id))
            .sort((a, b) => String(b.erstellt_at).localeCompare(String(a.erstellt_at)))
            .map(e => ({
                id: e.id,
                azubiId: e.azubi_id,
                azubiName: (namen || {})[e.azubi_id] || '',
                clientId: e.client_id || '',
                jahr: e.jahr, kw: e.kw,
                datumVon: e.datum_von, datumBis: e.datum_bis,
                art: e.art,
                endgueltig: e.art === 'endgueltig_geloescht',
                warFreigegeben: !!e.war_freigegeben,
                wann: e.erstellt_at
            }));
    }

    /** Meldungen fuer DIESEN Ausbilder abhaken (jeder quittiert fuer sich). */
    async function bhb2bMeldungenQuittieren(ids) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder' || !Array.isArray(ids) || !ids.length) return false;
        try {
            const sb = await client();
            // `ignoreDuplicates` → ON CONFLICT DO NOTHING. Ein echter Upsert
            // braeuchte eine UPDATE-Policy, die es hier bewusst nicht gibt:
            // eine Quittung wird gesetzt, nie geaendert.
            const { error } = await sb.from('ereignis_gesehen')
                .upsert(ids.map(id => ({ ereignis_id: id, user_id: st.userId })),
                        { onConflict: 'ereignis_id,user_id', ignoreDuplicates: true });
            if (error) { console.warn('[B2B] Quittieren:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Quittieren:', e && e.message);
            return false;
        }
    }

    /**
     * Einen noch nicht eingeloesten Einladungscode wegraeumen (Vertipper,
     * versehentlich erzeugt, nicht mehr gebraucht).
     *
     * 🔴 Ein BENUTZTER Code bleibt: er ist der Beleg, auf welchem Weg ein
     * Azubi in den Betrieb gekommen ist. Die Policy `einl_delete` setzt das
     * durch (`benutzt_at is null`) — der Aufruf hier prueft es nur, um einen
     * verstaendlichen Satz statt einer stillen 0-Zeilen-Antwort zu liefern.
     * PostgREST meldet ein von RLS verworfenes DELETE naemlich NICHT als
     * Fehler, sondern als „nichts geloescht".
     */
    async function bhb2bEinladungLoeschen(id) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sb = await client();
        const { data, error } = await sb.from('einladungen')
            .delete()
            .eq('id', String(id || ''))
            .eq('betrieb_id', st.betriebId)
            .is('benutzt_at', null)
            .select('id');
        if (error) throw new Error(error.message);
        if (!data || !data.length) {
            throw new Error('Dieser Code wurde bereits eingelöst und bleibt als Nachweis stehen.');
        }
        return true;
    }

    /** Azubis des Betriebs (nur Ausbilder). */
    async function bhb2bAzubiListe() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return [];
        const sb = await client();
        const { data, error } = await sb.from('betrieb_mitglieder')
            .select('user_id, anzeige_name, angelegt_at')
            .eq('betrieb_id', st.betriebId)
            .eq('rolle', 'azubi')
            .order('anzeige_name', { ascending: true });
        if (error) { console.warn('[B2B] Azubis:', error.message); return []; }
        return data || [];
    }

    // ── Berichte hochladen (Azubi) ───────────────────────────────────

    /**
     * Einen Bericht in `berichte` spiegeln. Wirft nie — ein misslungener
     * Upload darf das lokale Speichern nicht kippen, das Geraet ist die
     * Wahrheit. → true/false.
     * Kein Hochladen, wenn die Woche serverseitig schon freigegeben ist
     * (RLS-Update greift zwar, aber ein stiller Overwrite einer
     * abgezeichneten Woche ist genau das, was Revisionssicherheit
     * verhindern soll).
     */
    // Die letzte Woche kam nicht an, weil dem Betrieb der Vertrag fehlt. Gilt auch, wenn vertrag_stand nicht zu erreichen war.
    let abgelehnt = false;
    async function bhb2bBerichtHoch(report) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi' || !report) return false;
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return false;
            const zeile = berichtZuZeile(report, st.betriebId, u.id);
            const { error } = await sb.from('berichte')
                .upsert(zeile, { onConflict: 'azubi_id,jahr,kw' });
            abgelehnt = !!error && error.hint === 'vertrag_fehlt';
            if (error) { console.warn('[B2B] Bericht hoch:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Bericht hoch:', e && e.message);
            return false;
        }
    }

    /**
     * Betriebswechsel: das ganze Heft an den verbundenen Betrieb haengen, auch Wochen, die auf diesem
     * Geraet fehlen. Nur nach der Bestaetigung des Azubis rufen. Der fruehere Betrieb behaelt dabei eine
     * Kopie seines letzten Stands (Trigger berichte_betrieb_bindung). Ohne Wechsel trifft es keine Zeile.
     */
    async function bhb2bHeftUmziehen() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi') return false;
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return false;
            const { error } = await sb.from('berichte').update({ betrieb_id: st.betriebId })
                .eq('azubi_id', u.id).neq('betrieb_id', st.betriebId).is('geloescht_at', null);
            if (error) { console.warn('[B2B] Umzug:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Umzug:', e && e.message);
            return false;
        }
    }

    /**
     * Einen Bericht serverseitig löschen oder in den Papierkorb verschieben (Soft-Delete).
     *
     * - hardDelete = false (Soft-Delete / In den Papierkorb):
     *   Setzt `geloescht_at = now()`. Der Bericht ist für den Ausbilder unsichtbar,
     *   kann aber jederzeit innerhalb der Frist wiederhergestellt werden.
     *
     * - hardDelete = true (Endgültig löschen / Papierkorb geleert / 30 Tage abgelaufen):
     *   Ohne Freigaben: Zeile wird per SQL-DELETE vollständig aus `berichte` gelöscht.
     *   Mit Freigaben: Bleibt als schlanker Grabstein (`geloescht_at`) für die
     *   Revisionssicherheit nach §14 BBiG erhalten, Payload wird minimiert.
     */
    async function bhb2bBerichtLoeschen(clientId, hardDelete = false) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi' || !clientId) return false;
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return false;

            const be = await sb.from('berichte').select('id')
                .eq('azubi_id', u.id).eq('client_id', String(clientId)).limit(1);
            if (be.error || !be.data || !be.data[0]) return false;
            const berichtId = be.data[0].id;

            if (!hardDelete) {
                // Soft-Delete für Papierkorb
                const { error } = await sb.from('berichte')
                    .update({ geloescht_at: new Date().toISOString() })
                    .eq('id', berichtId);
                if (error) { console.warn('[B2B] Soft-Delete fehlgeschlagen:', error.message); return false; }
                return true;
            }

            // Hard-Delete: Prüfen ob Freigaben dranhängen
            const zaehl = await sb.from('freigaben')
                .select('id', { count: 'exact', head: true })
                .eq('bericht_id', berichtId);
            const hatFreigaben = !zaehl.error && (zaehl.count || 0) > 0;

            const { error } = hatFreigaben
                ? await sb.from('berichte')
                    .update({ geloescht_at: new Date().toISOString(), inhalt: {} })
                    .eq('id', berichtId)
                : await sb.from('berichte').delete().eq('id', berichtId);
            if (error) { console.warn('[B2B] Hard-Delete fehlgeschlagen:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Bericht loeschen:', e && e.message);
            return false;
        }
    }

    /**
     * Mehrere Berichte löschen (Soft- oder Hard-Delete).
     */
    async function bhb2bBerichteLoeschen(clientIds, hardDelete = false) {
        if (!Array.isArray(clientIds) || !clientIds.length) return { ok: 0, fehler: 0 };
        let ok = 0, fehler = 0;
        for (const cid of clientIds) {
            if (await bhb2bBerichtLoeschen(cid, hardDelete)) ok++; else fehler++;
        }
        return { ok, fehler };
    }

    /**
     * Einen gelöschten Bericht aus dem Papierkorb wiederherstellen (geloescht_at = null).
     */
    async function bhb2bBerichtWiederherstellen(clientId) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi' || !clientId) return false;
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return false;

            const { error } = await sb.from('berichte')
                .update({ geloescht_at: null, betrieb_id: st.betriebId })   // kann aus der Zeit beim frueheren stammen
                .eq('azubi_id', u.id)
                .eq('client_id', String(clientId));
            if (error) { console.warn('[B2B] Wiederherstellen:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Wiederherstellen:', e && e.message);
            return false;
        }
    }

    /**
     * Mehrere Berichte aus dem Papierkorb wiederherstellen.
     */
    async function bhb2bBerichteWiederherstellen(clientIds) {
        if (!Array.isArray(clientIds) || !clientIds.length) return { ok: 0, fehler: 0 };
        let ok = 0, fehler = 0;
        for (const cid of clientIds) {
            if (await bhb2bBerichtWiederherstellen(cid)) ok++; else fehler++;
        }
        return { ok, fehler };
    }

    /**
     * Leert den Papierkorb vollständig in Supabase (Hard-Delete aller gelöschten Zeilen).
     * Löscht alle Zeilen dieses Azubis, die `geloescht_at IS NOT NULL` sind oder
     * übergebene clientIds enthalten.
     */
    async function bhb2bPapierkorbLeeren(clientIds) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi') return false;
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return false;

            let query = sb.from('berichte').select('id, client_id, geloescht_at').eq('azubi_id', u.id);
            if (Array.isArray(clientIds) && clientIds.length > 0) {
                query = query.or(`geloescht_at.not.is.null,client_id.in.(${clientIds.map(c => `"${c}"`).join(',')})`);
            } else {
                query = query.not('geloescht_at', 'is', null);
            }
            const { data: zeilen, error } = await query;
            if (error || !zeilen || !zeilen.length) return true;

            for (const z of zeilen) {
                const zaehl = await sb.from('freigaben')
                    .select('id', { count: 'exact', head: true })
                    .eq('bericht_id', z.id);
                const hatFreigaben = !zaehl.error && (zaehl.count || 0) > 0;
                if (hatFreigaben) {
                    await sb.from('berichte')
                        .update({ geloescht_at: z.geloescht_at || new Date().toISOString(), inhalt: {} })
                        .eq('id', z.id);
                } else {
                    await sb.from('berichte').delete().eq('id', z.id);
                }
            }
            return true;
        } catch (e) {
            console.warn('[B2B] Papierkorb leeren:', e && e.message);
            return false;
        }
    }

    /**
     * Gleicht Berichte in Supabase ab, die lokal nicht (mehr) aktiv existieren.
     * Findet verwaiste Einträge auf dem Server (wie nach einem lokalen Reset).
     */
    async function bhb2bVerwaisteCloudBerichte(aktiveClientIds = []) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'azubi') return [];
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return [];

            const { data: rows, error } = await sb.from('berichte')
                .select('*')
                .eq('azubi_id', u.id);
            if (error || !rows) return [];

            const aktivSet = new Set((aktiveClientIds || []).map(String));
            const verwaist = rows.filter(r => r.geloescht_at != null || !aktivSet.has(String(r.client_id || r.id)));
            return verwaist;
        } catch (e) {
            return [];
        }
    }

    /** Mehrere Berichte. → { ok, fehler }. */
    async function bhb2bBerichteHoch(reports) {
        let ok = 0, fehler = 0;
        for (const r of (reports || [])) {
            if (await bhb2bBerichtHoch(r)) ok++; else fehler++;
        }
        return { ok, fehler };
    }

    // ── Freigaben herunterladen (Azubi) ──────────────────────────────

    /**
     * Geltende Entscheidung je Bericht. → { [clientId]: approval }. `null` heisst: es gab eine, sie gilt
     * nach einem Betriebswechsel aber nicht mehr (Rueckgabe des frueheren Betriebs).
     * Der Aufrufer traegt das in `report.approval` ein — von dort holen es
     * Badge, bhIsLocked() und der PDF-Renderer.
     *
     * Bewusst ZWEI schlichte Abfragen statt eines PostgREST-Embeds: die RLS
     * gibt dem Azubi ohnehin nur die eigenen Zeilen, und zwei `.select('*')`
     * sind robuster als eine Embed-Syntax, die bei einer FK-Umbenennung
     * stillschweigend kippt.
     */
    async function bhb2bFreigabenRunter() {
        const st = await bhb2bStatus();
        if (!st) return {};
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return {};

            const [{ data: fr, error: e1 }, { data: be, error: e2 }] = await Promise.all([
                sb.from('freigaben')
                    .select('bericht_id, betrieb_id, entscheidung, widerruft, ausbilder_name, ausbilder_email, betrieb_nachweis, anmerkung, pruefsumme, signatur, erstellt_at')
                    .order('erstellt_at', { ascending: true }),   // aelteste zuerst
                sb.from('berichte')
                    .select('id, client_id, betrieb_id')
                    .eq('azubi_id', u.id)
                    .is('geloescht_at', null)   // Grabsteine tragen keine Freigabe mehr
            ]);
            if (e1 || e2) { console.warn('[B2B] Freigaben:', (e1 || e2).message); return {}; }

            const je = {};
            (fr || []).forEach(f => { (je[f.bericht_id] = je[f.bericht_id] || []).push(f); });
            const out = {};
            (be || []).forEach(b => {
                if (b.client_id && je[b.id]) out[b.client_id] = zeileZuApproval(geltendeEntscheidung(je[b.id], b.betrieb_id), b.client_id);
            });
            return out;
        } catch (e) {
            console.warn('[B2B] Freigaben:', e && e.message);
            return {};
        }
    }

    // ── Pruefsumme ueber einen Bericht ──────────────────────────────
    // Deckt den Inhalt zum Zeitpunkt der Freigabe ab. Muss reproduzierbar
    // sein — deshalb kanonisches JSON (Schluessel rekursiv sortiert), nicht
    // JSON.stringify. Schritt 2 (Ketten-Journal) baut darauf auf: eine
    // spaeter geaenderte Woche ergibt eine andere Summe als die, die in der
    // Freigabe steht.
    function kanonisch(v) {
        if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
        if (Array.isArray(v)) return '[' + v.map(kanonisch).join(',') + ']';
        return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + kanonisch(v[k])).join(',') + '}';
    }

    async function bhb2bPruefsumme(bericht) {
        const kern = {
            jahr: bericht.jahr != null ? Number(bericht.jahr) : null,
            kw: bericht.kw != null ? Number(bericht.kw) : null,
            datum_von: bericht.datum_von || null,
            datum_bis: bericht.datum_bis || null,
            inhalt: bericht.inhalt || {}
        };
        const bytes = new TextEncoder().encode(kanonisch(kern));
        const hash = await (crypto || window.crypto).subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Prueft die ECDSA-Signatur einer Server-Freigabe und die
    // Trust-on-first-use-Bindung an den gemerkten Ausbilder-Schluessel.
    // → { sig: 'gueltig'|'ungueltig'|'keine', trust: 'first'|'known'|'other-device'|'unsigniert' }
    // oder null, wenn keine Server-Freigabe vorliegt.
    // Der localStorage-Schluessel ist derselbe wie im Link-Weg (bh-freigabe.js):
    // ein Ausbilder, der beide Wege nutzt, hat EINEN Schluessel.
    const AUSBILDER_PUB_KEY = 'berichtsheft_ausbilder_pub';

    async function bhb2bFreigabePruefen(report) {
        const a = report && report.approval;
        if (!a || !a.server) return null;

        let sig = 'keine';
        if (a.sig && a.pub && window.MWLSign && MWLSign.verifyString) {
            const clientId = a.clientId || String(report.id);
            const txt = freigabeSignaturText(clientId, a.state, a.pruefsumme || '');
            try {
                sig = (await MWLSign.verifyString(txt, { k: a.pub, g: a.sig })) ? 'gueltig' : 'ungueltig';
            } catch (e) { sig = 'ungueltig'; }
        }

        let trust = 'unsigniert';
        if (a.pub) {
            let known = null;
            try { known = localStorage.getItem(AUSBILDER_PUB_KEY); } catch (e) { /* Privatmodus */ }
            if (!known) {
                try { localStorage.setItem(AUSBILDER_PUB_KEY, a.pub); } catch (e) { /* Privatmodus */ }
                trust = 'first';
            } else {
                trust = known === a.pub ? 'known' : 'other-device';
            }
        }
        return { sig: sig, trust: trust };
    }

    /**
     * Hat sich ein lokaler Bericht seit seiner Server-Freigabe geaendert?
     * Nur fuer einen Bericht mit `report.approval` (server, approved) sinnvoll.
     * Fehlt die gespeicherte Pruefsumme (Freigabe aus der Zeit vor v6.7.0),
     * → false: ohne Vergleich lieber keine falsche Warnung.
     * Wirft dagegen die Berechnung selbst (z. B. tief verschachtelter Inhalt), → true:
     * dann laesst sich NICHT belegen, dass die Woche unveraendert ist (Audit 17.11.2026).
     */
    async function bhb2bBerichtVeraendert(report) {
        const a = report && report.approval;
        if (!a || a.state !== 'approved' || !a.pruefsumme) return false;
        try {
            return (await bhb2bPruefsumme(berichtKern(report))) !== a.pruefsumme;
        } catch (e) { return true; }
    }

    // ── Aenderungsvergleich ──────────────────────────────────────────
    //
    // Die Pruefsumme beantwortet „hat sich etwas geaendert". Sie kann nie
    // beantworten „WAS hat sich geaendert" — dafuer braucht es den Vorher-Stand,
    // und der liegt seit v6.8.3 als `freigaben.inhalt` an der Entscheidung
    // (append-only, also nicht nachtraeglich passend zu machen).
    //
    // Das Ergebnis ist bewusst SPRACHNEUTRAL: Feldschluessel und Art, keine
    // Beschriftungen. Die Ausbilder-Seite ist zweisprachig, ein hier erzeugter
    // deutscher Satz waere auf /en/ nicht mehr einzufangen.
    //
    // → [{ feld, tag?, art: 'geaendert'|'neu'|'entfernt', vorher, nachher }]

    const TAGE = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
    // Reihenfolge der Ausgabe — nicht alphabetisch, sondern so, wie ein
    // Ausbilder den Bericht liest.
    const DIFF_FELDER = ['activities', 'instruction', 'school', 'department',
        'hours', 'mode', 'form', 'umfang'];

    function leer(v) {
        return v === null || v === undefined || v === '' ||
            (typeof v === 'object' && Object.keys(v).length === 0);
    }

    function gleich(a, b) {
        if (leer(a) && leer(b)) return true;
        return kanonisch(a === undefined ? null : a) === kanonisch(b === undefined ? null : b);
    }

    function art(vorher, nachher) {
        if (leer(vorher)) return 'neu';
        if (leer(nachher)) return 'entfernt';
        return 'geaendert';
    }

    function bhb2bInhaltDiff(vorher, nachher) {
        const a = vorher || {}, b = nachher || {};
        const out = [];

        for (const f of DIFF_FELDER) {
            // Im Tagesmodus ist `activities` nur der zusammengesetzte Text der
            // Tagesfelder (combineDailyToWeeklyText). Ihn zusaetzlich zu melden
            // wuerde jede Tagesaenderung doppelt anzeigen.
            if (f === 'activities' && a.mode === 'daily' && b.mode === 'daily') continue;
            if (!gleich(a[f], b[f])) {
                out.push({ feld: f, art: art(a[f], b[f]), vorher: a[f], nachher: b[f] });
            }
        }

        for (const t of TAGE) {
            for (const f of ['dailyActivities', 'dailyHours', 'dailySchool']) {
                const va = (a[f] || {})[t], vb = (b[f] || {})[t];
                if (!gleich(va, vb)) {
                    out.push({ feld: f, tag: t, art: art(va, vb), vorher: va, nachher: vb });
                }
            }
        }

        // 🔴 Der Vergleich darf nie leer sein, waehrend die Pruefsumme
        // „geaendert" sagt — sonst zeigt die Karte eine Warnung und darunter
        // nichts, und das sieht aus wie ein Fehler in der Anzeige. Faengt jedes
        // Feld ab, das spaeter zu `berichtInhalt()` dazukommt, ohne dass
        // jemand an diese Liste gedacht hat.
        //
        // Verglichen wird die NORMALISIERTE Form, nicht das rohe Objekt: oben
        // gelten null, '' und {} als derselbe Zustand „nichts", `kanonisch()`
        // unterscheidet sie aber. Ohne diesen Gleichlauf meldete jeder Bericht,
        // dessen leere Tagesfelder mal als null und mal als {} ankommen, ein
        // „Weitere Angaben geändert" ohne jede Aenderung.
        if (!out.length && kanonisch(normalisiert(a, b)) !== kanonisch(normalisiert(b, a))) {
            out.push({ feld: 'sonstiges', art: 'geaendert' });
        }
        return out;
    }

    // Alles Leere WEGLASSEN und das abgeleitete `activities` im Tagesmodus
    // ebenso — genau die zwei Regeln, nach denen oben Feld fuer Feld
    // verglichen wird. Weglassen statt auf null setzen, weil „Feld fehlt" und
    // „Feld ist leer" oben derselbe Zustand sind; ein `null` waere hier ein
    // Unterschied zu einem gar nicht vorhandenen Schluessel.
    // `gegen` ist die andere Seite, weil der Tagesmodus nur zaehlt, wenn BEIDE
    // ihn tragen.
    function normalisiert(o, gegen) {
        const out = {};
        for (const k of Object.keys(o || {})) {
            if (leer(o[k])) continue;
            if (k === 'activities' && o.mode === 'daily' && (gegen || {}).mode === 'daily') continue;
            out[k] = o[k];
        }
        return out;
    }

    // Prueft die prev_pruefsumme-Kette einer nach erstellt_at sortierten
    // Freigabe-Liste EINES Berichts. Jede Freigabe verweist mit
    // `prev_pruefsumme` auf die `pruefsumme` der vorigen — die erste auf null.
    // Ergebnis: { ok, befund }. `freigaben` ist serverseitig append-only, ein
    // Bruch hier heisst also entweder ein Datenbank-Eingriff oder ein Fehler
    // in freigabeSchreiben().
    function ketteVerifizieren(alle) {
        // Jeder Betrieb fuehrt seine eigene Kette, er sieht die Entscheidungen des frueheren nicht. Zeilen ohne
        // Betrieb stammen von einem geloeschten und lassen sich nicht mehr zuordnen.
        const ketten = new Map();
        for (const f of alle) if (f.betrieb_id !== null) ketten.set(f.betrieb_id, (ketten.get(f.betrieb_id) || []).concat(f));
        for (const k of ketten.values()) { const b = einzelneKette(k); if (!b.ok) return b; }
        return { ok: true, befund: 'ok' };
    }

    function einzelneKette(liste) {
        for (let i = 0; i < liste.length; i++) {
            const erwartet = i === 0 ? null : (liste[i - 1].pruefsumme || null);
            const ist = liste[i].prev_pruefsumme || null;
            if (ist !== erwartet) return { ok: false, befund: 'kette-unterbrochen', bei: i };
        }
        return { ok: true, befund: 'ok' };
    }

    // ── Sammelansicht fuer den Ausbilder ────────────────────────────
    /**
     * Alle Azubis des Betriebs mit ihren Berichten, der jeweils neuesten
     * Freigabe (`freigabe`), dem vollen Verlauf (`verlauf`, aelteste zuerst)
     * und den Ketten- und Aenderungsbefunden (`ketteOk`, `veraendert`).
     * → { betrieb, azubis: [...] } oder null, wenn das Konto kein Ausbilder ist.
     */
    async function bhb2bAzubiBerichte() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return null;
        try {
            const sb = await client();
            const [mitg, ber, fr, mit] = await Promise.all([
                sb.from('betrieb_mitglieder').select('user_id, anzeige_name')
                    .eq('betrieb_id', st.betriebId).eq('rolle', 'azubi'),
                sb.from('berichte').select('*')
                    .eq('betrieb_id', st.betriebId)
                    .is('geloescht_at', null)   // vom Azubi geloescht → nicht mehr im Cockpit
                    // 🔴 NICHT nach jahr/kw sortieren. `jahr` ist das LEHRJAHR
                    // (1-5), nicht das Kalenderjahr, und die KW-Nummer ist keine
                    // Zeitachse: wer am 1.9. anfaengt, hat KW 36-52 VOR KW 1-35
                    // desselben Lehrjahrs. Nach kw aufsteigend stand der Januar
                    // dann vor dem September. `datum_von` ist das echte Datum.
                    // Dieselbe Falle wie in der Berichtsheft-Uebersicht (v6.9.12).
                    .order('datum_von', { ascending: true }),
                sb.from('freigaben').select('id, bericht_id, ausbilder_id, entscheidung, widerruft, anmerkung, ausbilder_name, ausbilder_email, betrieb_nachweis, pruefsumme, prev_pruefsumme, inhalt, signatur, erstellt_at')
                    .eq('betrieb_id', st.betriebId)
                    .order('erstellt_at', { ascending: true }),   // aelteste zuerst
                // Was ein frueherer Betrieb gueltig abgezeichnet hat. Scheitert das, lieber gar keine Ansicht:
                // sonst stuenden fertige Wochen als offen da.
                sb.rpc('freigaben_mitgezogen')
            ]);
            const fehler = mitg.error || ber.error || fr.error || mit.error;
            if (fehler) {
                console.warn('[B2B] Sammelansicht:', fehler.message);
                return null;
            }
            const verlauf = {};
            (fr.data || []).forEach(f => { (verlauf[f.bericht_id] = verlauf[f.bericht_id] || []).push(f); });
            const frueher = {};
            (mit.data || []).forEach(f => { frueher[f.bericht_id] = f.entscheidung ? Object.assign({ mitgezogen: true }, f) : 'ueberholt'; });

            const azubis = (mitg.data || []).map(m => ({
                userId: m.user_id,
                name: m.anzeige_name || '',
                berichte: (ber.data || [])
                    .filter(b => b.azubi_id === m.user_id)
                    .map(b => {
                        const v = verlauf[b.id] || [];
                        const kette = ketteVerifizieren(v);
                        const alt = frueher[b.id];
                        return Object.assign({}, b, {
                            // Mitgezogen: die letzte Entscheidung ueber alle Betriebe ist eine Freigabe von frueher.
                            // Ueberholt: ein anderer Betrieb hat die Woche nach unserer Entscheidung zurueckgegeben.
                            freigabe: alt === 'ueberholt' ? null : alt || (v.length ? v[v.length - 1] : null),
                            verlauf: alt && alt !== 'ueberholt' ? v.concat(alt) : v,
                            ketteOk: kette.ok,
                            ketteBefund: kette.befund
                        });
                    })
            }));

            // Der Inhalt hasht heute anders als in der letzten Entscheidung
            // hinterlegt. Dieselbe Messung, zwei sehr verschiedene Befunde —
            // und WELCHER es ist, haengt allein an der Entscheidung davor:
            //   nach 'approved' → `veraendert`: eine abgezeichnete Woche wurde
            //     nachtraeglich angefasst. Das ist der Warnfall, an dem die
            //     Revisionssicherheit haengt.
            //   nach 'rejected' → `nachgebessert`: der Azubi hat getan, worum
            //     gebeten wurde, und neu eingereicht. Das ist der Normalfall —
            //     und er lag bis v6.8.3 unsichtbar unter „zurueckgegeben".
            // Dazu der Vergleich selbst (`diff`), sofern die Entscheidung eine
            // Momentaufnahme traegt (nicht bei Freigaben vor v6.8.3).
            for (const az of azubis) {
                for (const b of az.berichte) {
                    b.veraendert = false;
                    b.nachgebessert = false;
                    b.diff = null;
                    const f = b.freigabe;
                    if (!f || !f.pruefsumme) continue;
                    let abweichend = false;
                    // 🔴 Scheitert die Pruefsumme, gilt die Woche als VERAENDERT, nicht als
                    // unveraendert: ein Azubi haengte 4.000+ verschachtelte Arrays an den
                    // Inhalt, kanonisch() warf RangeError, und die gefaelschte Woche lief mit
                    // gueltiger Unterschrift durchs Cockpit und ins PDF (Audit 17.11.2026).
                    try { abweichend = (await bhb2bPruefsumme(b)) !== f.pruefsumme; }
                    catch (e) { abweichend = true; }
                    if (!abweichend) continue;
                    if (f.entscheidung === 'approved') b.veraendert = true;
                    else if (f.entscheidung === 'rejected') b.nachgebessert = true;
                    if (f.inhalt) b.diff = bhb2bInhaltDiff(f.inhalt, b.inhalt);
                }
            }
            return {
                betrieb: st.name, kuerzel: st.kuerzel, azubis: azubis, betriebId: st.betriebId,
                domain: st.domain, domainToken: st.domainToken, domainOk: st.domainOk,
                nachweisArt: st.nachweisArt, nachgewiesen: st.nachgewiesen,
                impressumUrl: st.impressumUrl, impressumEmails: st.impressumEmails,
                firmaEmail: st.firmaEmail, firmaBis: st.firmaBis, kontoEmail: st.kontoEmail
            };
        } catch (e) {
            console.warn('[B2B] Sammelansicht:', e && e.message);
            return null;
        }
    }

    /**
     * Voller Freigabe-Verlauf EINES Berichts (fuer die Azubi-Seite —
     * `azubiBerichte()` liefert ihn dem Ausbilder schon mit).
     * → { eintraege: [...], ketteOk, befund } oder null.
     */
    async function bhb2bFreigabeVerlauf(clientId) {
        const st = await bhb2bStatus();
        if (!st) return null;
        try {
            const sb = await client();
            const be = await sb.from('berichte').select('id')
                .eq('client_id', String(clientId)).limit(1);
            if (be.error || !be.data || !be.data[0]) return null;
            const fr = await sb.from('freigaben')
                .select('betrieb_id, entscheidung, widerruft, ausbilder_name, ausbilder_email, betrieb_nachweis, anmerkung, pruefsumme, prev_pruefsumme, erstellt_at')
                .eq('bericht_id', be.data[0].id)
                .order('erstellt_at', { ascending: true });
            if (fr.error) return null;
            const liste = fr.data || [];
            const kette = ketteVerifizieren(liste);
            return { eintraege: liste, ketteOk: kette.ok, befund: kette.befund };
        } catch (e) {
            console.warn('[B2B] Verlauf:', e && e.message);
            return null;
        }
    }

    // ── Freigabe schreiben (Ausbilder) ──────────────────────────────
    /**
     * Eine Entscheidung des Ausbilders in `freigaben` schreiben (append-only).
     * `bericht` ist die volle Zeile — daraus entstehen Pruefsumme und, aus
     * der letzten Freigabe desselben Berichts, `prev_pruefsumme` (Kettenkopf).
     *
     * Wenn mwl-sign.js da ist, wird die Entscheidung zusaetzlich mit dem
     * ECDSA-Schluessel des Geraets signiert (`signatur: {k, g}`). Das ist ein
     * TRAGBARER Beweis: er ueberlebt einen Export und laesst sich ohne Supabase
     * pruefen. Grenzen wie beim Link-Weg — Trust-on-first-use, keine
     * Identitaets-Bestaetigung (steht so in mwl-sign.js).
     *
     * `widerruft` = id der Freigabe, die diese Rueckgabe zuruecknimmt. Ob das
     * Konto das darf (nur wer abgezeichnet hat, nur ohne spaetere
     * Entscheidung, Grund Pflicht), entscheidet der Trigger
     * `freigaben_widerruf` — der Client zeigt den Knopf nur passend an.
     */
    async function bhb2bFreigabeSchreiben(berichtId, entscheidung, anmerkung, bericht, widerruft) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann freigeben.');
        if (entscheidung !== 'approved' && entscheidung !== 'rejected') {
            throw new Error('Ungueltige Entscheidung.');
        }
        const sb = await client();
        const u = await benutzer(sb);

        let pruefsumme = '';
        if (bericht) { try { pruefsumme = await bhb2bPruefsumme(bericht); } catch (e) { /* ohne */ } }

        let prev = null;
        const vor = await sb.from('freigaben').select('pruefsumme')
            .eq('bericht_id', berichtId).order('erstellt_at', { ascending: false }).limit(1);
        if (vor && vor.data && vor.data[0]) prev = vor.data[0].pruefsumme || null;

        let signatur = null;
        const clientId = bericht && bericht.client_id;
        if (clientId && window.MWLSign && MWLSign.available() && MWLSign.signString) {
            try {
                signatur = await MWLSign.signString(
                    freigabeSignaturText(clientId, entscheidung, pruefsumme));
            } catch (e) { /* ohne Signatur bleibt die Freigabe gueltig */ }
        }

        if (entscheidung === 'approved' && !st.nachgewiesen) {
            throw new Error(NICHT_NACHGEWIESEN);
        }
        if (widerruft && (entscheidung !== 'rejected' || !String(anmerkung || '').trim())) {
            throw new Error('Für den Widerruf fehlt der Grund.');
        }
        const { data: zeile, error } = await sb.from('freigaben').insert({
            bericht_id: berichtId,
            betrieb_id: st.betriebId,
            ausbilder_id: u.id,
            ausbilder_name: st.anzeigeName || kontoName(u),
            entscheidung: entscheidung,
            anmerkung: anmerkung || '',
            pruefsumme: pruefsumme,
            prev_pruefsumme: prev,
            // Der Stand, den der Ausbilder gesehen hat. Grundlage des
            // Aenderungsvergleichs, wenn der Azubi nachbessert und erneut
            // einreicht — die Pruefsumme daneben sagt nur DASS, nicht WAS.
            inhalt: (bericht && bericht.inhalt) || null,
            signatur: signatur,
            widerruft: widerruft || null
        // Die id braucht der Widerruf: wer sich gerade verklickt hat, soll
        // ohne Neuladen zuruecknehmen koennen.
        }).select('id, ausbilder_id, erstellt_at').single();
        if (error) {
            // Der Trigger nennt den Grund selbst (nur wer abgezeichnet hat,
            // schon neu entschieden …) — der Text steht in der Exception.
            if (error.code === '42501' && widerruft) throw new Error(error.message);
            // Die Policy lehnt ein Abzeichnen ohne Nachweis mit 42501 ab —
            // etwa wenn der Nachweis in einem anderen Tab entzogen wurde.
            if (error.code === '42501' && entscheidung === 'approved') {
                statusVergessen();
                throw new Error(NICHT_NACHGEWIESEN);
            }
            throw new Error(error.message);
        }
        return zeile || {};
    }

    // ── Domain-Nachweis (Ausbilder) ─────────────────────────────────
    // Der Nachweis selbst entsteht NICHT hier, sondern in der Edge Function
    // `domain-pruefen`. Diese Datei traegt nur die Domain ein und stoesst die
    // Pruefung an — `domain_verifiziert_at` kann der Client nicht schreiben.

    /**
     * Kuerzel des Betriebs setzen ('' = wieder automatisch). Spaltenrecht +
     * RLS betriebe_update erlauben es nur Ausbildern des Betriebs; die
     * Pruefung betriebe_kuerzel_form (1-2 Buchstaben/Ziffern, gross) sitzt in
     * der DB. Der Nachweis bleibt unberuehrt (Trigger fasst kuerzel nicht an).
     */
    async function bhb2bKuerzelSetzen(kuerzel) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const k = String(kuerzel || '').trim().toUpperCase();
        if (k && !/^[\p{L}\p{N}]{1,2}$/u.test(k)) throw new Error('Ein oder zwei Buchstaben oder Ziffern.');
        const sb = await client();
        const { error } = await sb.from('betriebe').update({ kuerzel: k || null }).eq('id', st.betriebId);
        if (error) throw new Error(error.message);
        statusVergessen();
        return k;
    }

    /** Domain hinterlegen (setzt einen bestehenden Nachweis zurueck). */
    async function bhb2bDomainSetzen(domain) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sauber = String(domain || '').trim().toLowerCase()
            .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
        if (sauber && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(sauber)) {
            throw new Error('Das sieht nicht nach einer Domain aus (z. B. musterfirma.de).');
        }
        const sb = await client();
        const { error } = await sb.from('betriebe')
            .update({ domain: sauber || null }).eq('id', st.betriebId);
        if (error) throw new Error(error.message);
        statusVergessen();
        return sauber;
    }

    const NICHT_NACHGEWIESEN = 'Abzeichnen geht erst, wenn der Betrieb nachgewiesen ist.';

    /**
     * Domain der Anmelde-Adresse und ob sie etwas belegt — nur lesend.
     * → { domain, freemail } | null
     */
    async function bhb2bKontoEmailDomain() {
        const sb = await client();
        const { data, error } = await sb.rpc('konto_email_domain');
        if (error) throw new Error(error.message);
        return data || null;
    }

    /**
     * Firmen-Adresse als Nachweis uebernehmen. Die Adresse liest der Server
     * aus dem Konto, nicht aus diesem Aufruf.
     * → { ok, domain } | { ok:false, grund:'freemail'|'unbestaetigt', domain }
     */
    async function bhb2bDomainAusEmail() {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sb = await client();
        const { data, error } = await sb.rpc('betrieb_domain_aus_email', { p_betrieb: st.betriebId });
        if (error) throw new Error(error.message);
        statusVergessen();
        return data;
    }

    /**
     * Steht der Betriebsname im Impressum der nachgewiesenen Domain?
     * → { ok, url } | { ok:false, grund, geprueft }
     */
    async function bhb2bImpressumPruefen() {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sb = await client();
        const { data, error } = await sb.functions.invoke('impressum-pruefen', {
            body: { betrieb_id: st.betriebId }
        });
        // 400 "keine_domain" kommt als error mit Antwortkoerper — der Grund
        // steckt dann in error.context, nicht in data.
        if (error) {
            let koerper = null;
            try { koerper = error.context && await error.context.json(); } catch (e) { /* ohne */ }
            if (koerper && koerper.grund) return koerper;
            throw new Error(error.message || 'Pruefung nicht erreichbar.');
        }
        statusVergessen();
        return data;
    }

    // Betriebs-Mails verschickt der ai-proxy ueber Zoho (POST /betrieb/…). Rolle, Mengen und
    // Versuche prueft die Datenbank dahinter, nicht dieser Code.
    // → Antwort des Servers, immer mit { ok } und bei Nein mit { grund }
    async function betriebApi(pfad, daten) {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        let r;
        try {
            r = await passApi(pfad, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.assign({ betrieb_id: st.betriebId }, daten)) });
        } catch (e) { return { ok: false, grund: 'netz' }; }
        if (!r) return { ok: false, grund: 'anmelden' };
        const d = await r.json().catch(() => null);
        statusVergessen();
        return d || { ok: false, grund: 'server' };
    }

    /** Code an ein Firmenpostfach schicken. → { ok, email } | { ok:false, grund } */
    function bhb2bPostfachAnfordern(email, sprache) {
        return betriebApi('/betrieb/postfach', { email: String(email || '').trim(), sprache: sprache === 'en' ? 'en' : 'de' });
    }

    /** Code einloesen: belegt die Domain des Betriebs. → { ok, domain } | { ok:false, grund, uebrig } */
    function bhb2bPostfachEinloesen(code) {
        return betriebApi('/betrieb/postfach/code', { code: String(code || '') });
    }

    /** Bitte um Zustimmung an eine Adresse aus dem Impressum. → { ok, an } | { ok:false, grund } */
    function bhb2bFirmaAnfragen(an, sprache) {
        return betriebApi('/betrieb/firma-anfragen', { an: String(an || ''), sprache: sprache === 'en' ? 'en' : 'de' });
    }

    /** Letzte Anfrage an die Firma (ohne Token) und an wen gefragt werden darf.
     *  → { zustand | null, empfaenger: [...], an, erstellt_at, … } | null */
    async function bhb2bFirmaStand() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return null;
        const sb = await client();
        const { data, error } = await sb.rpc('firma_anfrage_stand', { p_betrieb: st.betriebId });
        if (error) throw new Error(error.message);
        return data || null;
    }

    /**
     * Die Firma antwortet — OHNE Konto, der Token aus der Mail ist die
     * Berechtigung. Bewusst ein nackter fetch: die Person im Buero soll nicht
     * die ganze Supabase-Bibliothek laden, nur um Ja zu sagen.
     * aktion: 'lesen' | 'ja' | 'nein' | 'widerrufen'
     */
    async function bhb2bFirmaAntwort(token, aktion) {
        const c = config();
        if (!c) throw new Error('Konfiguration fehlt.');
        const r = await fetch(c.URL + '/functions/v1/firma-bestaetigen', {
            method: 'POST',
            headers: { apikey: c.ANON_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: String(token || ''), aktion: aktion || 'lesen' })
        });
        return r.json();
    }

    /** Pruefung anstossen. → { ok, domain, geprueft, gefunden, fehler } */
    async function bhb2bDomainPruefen() {
        const st = await bhb2bStatus(true);
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sb = await client();
        const { data, error } = await sb.functions.invoke('domain-pruefen', {
            body: { betrieb_id: st.betriebId }
        });
        if (error) throw new Error(error.message || 'Pruefung nicht erreichbar.');
        statusVergessen();
        return data;
    }

    // ── Austritt ─────────────────────────────────────────────────────
    async function bhb2bAustreten() {
        const st = await bhb2bStatus(true);
        if (!st) return true;
        const sb = await client();
        const u = await benutzer(sb);
        const { error } = await sb.from('betrieb_mitglieder')
            .delete().eq('betrieb_id', st.betriebId).eq('user_id', u.id);
        if (error) throw new Error(error.message);
        statusVergessen();
        return true;
    }

    // ── Erinnerung an fehlende Wochen (seit 14.11.2026) ──────────────
    //
    // Der Ausbilder schickt mit einem Klick eine Erinnerung; sie landet in
    // `b2b_erinnerungen` (Migration `b2b_erinnerungen`). Der Server haelt:
    // nur Ausbilder desselben Betriebs legen an, nur der Azubi liest und
    // setzt `gelesen_at`, hoechstens eine je Azubi in 12 h (Trigger,
    // Meldung `erinnerung_zu_frueh`), nichts wird geloescht.
    //
    // 🔴 Welche Wochen "fehlen", laesst sich nur INNERHALB einer belegten
    // Spanne sagen: der Ausbildungsbeginn steht nirgends (kein erfundener
    // Nenner, CLAUDE.md). Die Spanne beginnt deshalb an der ersten Woche,
    // die der Azubi ueberhaupt angelegt hat — auch einer noch offenen —, und
    // endet an der letzten ABGESCHLOSSENEN Woche: die laufende Woche ist
    // nicht verspaetet. Anders als der Wochen-Streifen im Cockpit reicht sie
    // bis heute, nicht nur bis zur letzten Einreichung — sonst saehe ein
    // Azubi, der seit Wochen nichts mehr schreibt, aus wie "keine Luecke".

    const ERINNERUNG_MAX_WOCHEN = 80;   // = CHECK auf b2b_erinnerungen.wochen

    function lokalIso(d) {
        // Nie toISOString(): rechnet nach UTC und verschiebt den Tag.
        const m = d.getMonth() + 1, t = d.getDate();
        return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (t < 10 ? '0' : '') + t;
    }

    function montagVon(wert) {
        const d = wert && typeof wert.getTime === 'function' ? new Date(wert.getTime()) : new Date(String(wert || '') + 'T12:00:00');
        if (isNaN(d)) return null;
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return d;
    }

    /**
     * Montage (YYYY-MM-DD) der Wochen ohne jeden Bericht, aelteste zuerst.
     * `daten` = Liste von Startdaten (datum_von / dateFrom), `heute` optional.
     * → { wochen: [...], gesamt: n, aelteste } — `wochen` ist auf die juengsten
     *   ERINNERUNG_MAX_WOCHEN gekappt, `gesamt` und `aelteste` kennen alle.
     */
    function fehlendeWochen(daten, heute) {
        const belegt = new Set();
        let erste = null;
        (daten || []).forEach(function (v) {
            const mo = montagVon(v);
            if (!mo) return;
            belegt.add(lokalIso(mo));
            if (!erste || mo < erste) erste = mo;
        });
        // Kein instanceof: ein Date aus einem anderen Realm (Test-vm, iframe) fiel sonst still
        // auf das echte Heute zurueck — der Test lief nur bis 15.11.2026 gruen.
        const letzte = montagVon(heute && typeof heute.getTime === 'function' ? heute : new Date());
        if (!erste || !letzte) return { wochen: [], gesamt: 0, aelteste: null };
        letzte.setDate(letzte.getDate() - 7);
        const alle = [];
        for (const d = new Date(erste.getTime()); d <= letzte; d.setDate(d.getDate() + 7)) {
            const k = lokalIso(d);
            if (!belegt.has(k)) alle.push(k);
        }
        return { wochen: alle.slice(-ERINNERUNG_MAX_WOCHEN), gesamt: alle.length, aelteste: alle[0] || null };
    }

    /**
     * Ausbilder: Erinnerung an einen Azubi schicken.
     * `wochen` leer = "noch nichts eingereicht".
     * → { id, erstellt_at }; wirft Error mit `.code = 'zu_frueh'` bei der
     *   12-Stunden-Sperre.
     */
    async function bhb2bErinnerungSenden(azubiId, wochen, notiz) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') throw new Error('Nur ein Ausbilder kann das.');
        const sb = await client();
        const zeile = {
            betrieb_id: st.betriebId,
            azubi_id: String(azubiId || ''),
            ausbilder_id: st.userId,
            ausbilder_name: (st.anzeigeName || '').slice(0, 120) || null,
            wochen: (Array.isArray(wochen) ? wochen : [])
                .filter(function (w) { return /^\d{4}-\d{2}-\d{2}$/.test(w); })
                .slice(-ERINNERUNG_MAX_WOCHEN),
            notiz: notiz ? String(notiz).slice(0, 500) : null
        };
        const { data, error } = await sb.from('b2b_erinnerungen')
            .insert(zeile).select('id, azubi_id, wochen, erstellt_at, gelesen_at').single();
        if (error && error.hint === 'vertrag_fehlt') throw serverFehler(error);
        if (error) {
            const e = new Error(/erinnerung_zu_frueh/.test(error.message || '')
                ? 'Diese Person wurde in den letzten 12 Stunden schon erinnert.'
                : (error.message || 'Erinnerung fehlgeschlagen'));
            if (/erinnerung_zu_frueh/.test(error.message || '')) e.code = 'zu_frueh';
            throw e;
        }
        return data;
    }

    /**
     * Ausbilder: die eben angelegte Erinnerung zusaetzlich als Push an die Geraete des
     * Azubis (Edge Function erinnerung-push; prueft selbst, dass DIESES Konto sie angelegt
     * hat, und schickt jede hoechstens einmal). → { gesendet, abos } oder null.
     */
    async function bhb2bErinnerungPushen(id) {
        try {
            const sb = await client();
            const { data, error } = await sb.functions.invoke('erinnerung-push', { body: { aktion: 'ausbilder', id: String(id || '') } });
            if (error) { console.warn('[B2B] Erinnerung pushen:', error.message); return null; }
            return data || null;
        } catch (e) {
            console.warn('[B2B] Erinnerung pushen:', e && e.message);
            return null;
        }
    }

    /**
     * Ausbilder: letzte Erinnerung je Azubi des Betriebs.
     * → { <azubiId>: { id, wochen, erstellt_at, gelesen_at, ausbilder_name } }
     */
    async function bhb2bErinnerungenBetrieb() {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder') return {};
        try {
            const sb = await client();
            const { data, error } = await sb.from('b2b_erinnerungen')
                .select('id, azubi_id, wochen, erstellt_at, gelesen_at, ausbilder_name')
                .eq('betrieb_id', st.betriebId)
                .order('erstellt_at', { ascending: false })
                .limit(500);
            if (error) { console.warn('[B2B] Erinnerungen:', error.message); return {}; }
            const je = {};
            (data || []).forEach(function (r) { if (!je[r.azubi_id]) je[r.azubi_id] = r; });
            return je;
        } catch (e) {
            console.warn('[B2B] Erinnerungen:', e && e.message);
            return {};
        }
    }

    /** Azubi: ungelesene Erinnerungen, juengste zuerst. */
    async function bhb2bErinnerungenOffen() {
        if (!hatSitzung()) return [];
        try {
            const sb = await client();
            const u = await benutzer(sb);
            if (!u) return [];
            const { data, error } = await sb.from('b2b_erinnerungen')
                .select('id, wochen, notiz, ausbilder_name, erstellt_at')
                .eq('azubi_id', u.id)
                .is('gelesen_at', null)
                .order('erstellt_at', { ascending: false })
                .limit(10);
            if (error) { console.warn('[B2B] Erinnerungen:', error.message); return []; }
            return data || [];
        } catch (e) {
            console.warn('[B2B] Erinnerungen:', e && e.message);
            return [];
        }
    }

    /** Azubi: Erinnerungen als gelesen markieren (Zeit setzt der Server). */
    async function bhb2bErinnerungenGelesen(ids) {
        if (!Array.isArray(ids) || !ids.length) return false;
        try {
            const sb = await client();
            const { error } = await sb.from('b2b_erinnerungen')
                .update({ gelesen_at: new Date().toISOString() })
                .in('id', ids);
            if (error) { console.warn('[B2B] Erinnerung gelesen:', error.message); return false; }
            return true;
        } catch (e) {
            console.warn('[B2B] Erinnerung gelesen:', e && e.message);
            return false;
        }
    }

    async function ausbildungsstand(betriebId, azubiId, plan, revision, nurRevision = false) {
        const st = await bhb2bStatus();
        if (!st || st.rolle !== 'ausbilder' || st.betriebId !== betriebId) throw new Error('Betrieb nicht verfügbar');
        const sb = await client();
        const tabelle = sb.from('b2b_ausbildungsstand');
        const spalten = nurRevision && !plan ? 'revision' : 'beruf,beruf_index,variante,beginn,ziele,revision';
        const filtern = abfrage => abfrage.eq('betrieb_id', betriebId).eq('azubi_id', azubiId);
        // Bedingtes Update statt Upsert, damit ein zweiter Ausbilder keine neueren Zuordnungen überschreibt.
        const abfrage = !plan ? filtern(tabelle.select(spalten))
            : revision ? filtern(tabelle.update(plan)).eq('revision', revision).select(spalten)
            : tabelle.insert({ ...plan, betrieb_id: betriebId, azubi_id: azubiId }).select(spalten);
        const { data, error } = await abfrage.maybeSingle();
        if (error && error.code !== '23505') throw error.hint === 'vertrag_fehlt' ? serverFehler(error) : error;
        if (plan && !data) throw Object.assign(new Error('Stand geändert'), { code: 'KONFLIKT' });
        return data;
    }

    // ── Export ───────────────────────────────────────────────────────
    window.BHB2B = {
        ausbildungsstand,
        angemeldet: bhb2bAngemeldet,
        /* 🔴 Der EINE Supabase-Client dieser Seite. Wer daneben einen eigenen
           `createClient()` aufmacht, bekommt einen zweiten GoTrueClient auf
           demselben localStorage-Schluessel: zwei Auffrisch-Zeitgeber, zwei
           Sitzungen im Speicher, und nach einem Abmelden haelt der eine noch
           das tote Token des anderen fest. Deshalb wird er hier
           herausgereicht statt nebenan neu gebaut. */
        client: client,
        status: bhb2bStatus,
        statusLage: function () { return statusLage; },
        statusVergessen: statusVergessen,
        abmelden: bhb2bAbmelden,
        betriebGruenden: bhb2bBetriebGruenden,
        einladungEinloesen: bhb2bEinladungEinloesen,
        einladungErstellen: bhb2bEinladungErstellen,
        einladungLoeschen: bhb2bEinladungLoeschen,
        einladungenListe: bhb2bEinladungenListe,
        team: bhb2bTeam,
        mitgliedEntfernen: bhb2bMitgliedEntfernen,
        lizenzen: bhb2bLizenzen,
        lizenzEntziehen: bhb2bLizenzEntziehen,
        lizenzSchenken: bhb2bLizenzSchenken,
        lizenzZuweisen: bhb2bLizenzZuweisen,
        lizenzKasse: bhb2bLizenzKasse,
        lizenzKaufAbholen: bhb2bLizenzKaufAbholen,
        meineLizenz: bhb2bMeineLizenz,
        meldungen: bhb2bMeldungen,
        meldungenQuittieren: bhb2bMeldungenQuittieren,
        azubiListe: bhb2bAzubiListe,
        azubiBerichte: bhb2bAzubiBerichte,
        heftUmziehen: bhb2bHeftUmziehen,
        berichtHoch: bhb2bBerichtHoch,
        berichteHoch: bhb2bBerichteHoch,
        berichtLoeschen: bhb2bBerichtLoeschen,
        berichteLoeschen: bhb2bBerichteLoeschen,
        berichtWiederherstellen: bhb2bBerichtWiederherstellen,
        berichteWiederherstellen: bhb2bBerichteWiederherstellen,
        papierkorbLeeren: bhb2bPapierkorbLeeren,
        verwaisteCloudBerichte: bhb2bVerwaisteCloudBerichte,
        freigabenRunter: bhb2bFreigabenRunter,
        freigabeSchreiben: bhb2bFreigabeSchreiben,
        pruefsumme: bhb2bPruefsumme,
        berichtVeraendert: bhb2bBerichtVeraendert,
        inhaltDiff: bhb2bInhaltDiff,
        freigabePruefen: bhb2bFreigabePruefen,
        freigabeVerlauf: bhb2bFreigabeVerlauf,
        domainSetzen: bhb2bDomainSetzen,
        kuerzelSetzen: bhb2bKuerzelSetzen,
        domainPruefen: bhb2bDomainPruefen,
        domainAusEmail: bhb2bDomainAusEmail,
        kontoEmailDomain: bhb2bKontoEmailDomain,
        impressumPruefen: bhb2bImpressumPruefen,
        postfachAnfordern: bhb2bPostfachAnfordern,
        postfachEinloesen: bhb2bPostfachEinloesen,
        firmaAnfragen: bhb2bFirmaAnfragen,
        firmaStand: bhb2bFirmaStand,
        firmaAntwort: bhb2bFirmaAntwort,
        austreten: bhb2bAustreten,
        vertragStand: bhb2bVertragStand,
        vertragAbgelehnt: function () { return abgelehnt; },
        vertragAnnehmen: d => vertragRpc('vertrag_annehmen', { p_daten: d }),
        vertragLinkAnlegen: b => vertragRpc('vertrag_link_anlegen', { p_betrieb: b }),
        vertragLinkLesen: t => vertragLinkRpc('vertrag_link_lesen', { p_token: t }),
        vertragLinkAnnehmen: (t, d) => vertragLinkRpc('vertrag_link_annehmen', { p_token: t, p_daten: d }),
        vertragText: f => vertragLinkRpc('vertrag_text', { p_fassung: f }),
        fehlendeWochen: fehlendeWochen,
        erinnerungSenden: bhb2bErinnerungSenden,
        erinnerungPushen: bhb2bErinnerungPushen,
        erinnerungenBetrieb: bhb2bErinnerungenBetrieb,
        erinnerungenOffen: bhb2bErinnerungenOffen,
        erinnerungenGelesen: bhb2bErinnerungenGelesen,
        // fuer Tests
        _intern: { berichtZuZeile, berichtKern, berichtInhalt, zeileZuApproval, geltendeEntscheidung, ganzzahl, freundlich, kanonisch, ketteVerifizieren, freigabeSignaturText, nachweisGilt, firmaGiltBis, inhaltDiff: bhb2bInhaltDiff, meldungenEindampfen, fehlendeWochen, montagVon }
    };
})();
