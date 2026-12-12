// ═══ KI-BRIEFKASTEN MODULE ═══
//
// Entwuerfe aus KI-Assistenten (Claude, ChatGPT …) fuer das Schatten-Berichtsheft.
// Zwei Wege, eine Inbox:
//   1. MCP-Verbindung: der Assistent wirft ueber mcp.myworklog.de einen
//      verschluesselten Entwurf ein (workers/mcp-proxy, gitignored).
//   2. Aus Chat einfuegen: jeder Chatbot liefert einen JSON-Block nach unserer
//      Vorlage, der Nutzer fuegt ihn hier ein. Ohne Konto, ohne Server.
// Weg 1 legt Eintraege und Kategorien beim Oeffnen des Tresors selbst an
// (kiEintraegeUebernehmen, seit 24.10.2026). Weg 2 endet im normalen
// Eintragsformular und entsteht erst durch „Speichern" dort.
//
// 🔴 SCHLUESSEL: ECDH P-256. Der oeffentliche Teil liegt im Klartext in
// `schatten_ki_schluessel`, der private mit dem Tresor-Hauptschluessel
// (derivedKey) verpackt daneben. Der Hauptschluessel ist auf allen Geraeten
// desselben Tresors gleich, deshalb muss der private Schluessel NICHT mit dem
// Tresor-Spiegel reisen. Nach einem Tresor-Reset passt er nicht mehr — dann
// meldet kiLaden() 'fremd' und bietet Neu-Einrichten an.
//
// Krypto (Schluesselpaar, Auspacken, Entschluesseln) steht in /Assets/js/ki-krypto.js
// — dieselbe Datei laden App und Berichtsheft. Laeuft nach schatten-berichtsheft.js
// und benutzt dessen Globals (derivedKey, L, escapeHtml, openModal, closeModal,
// showToast, getCategory, categoryExists, categoryFields, SEVERITY_LABELS …).

const KI_MCP_URL = 'https://mcp.myworklog.de/mcp';
const KI_SCHWERE = ['critical', 'high', 'medium', 'low', 'note'];

let kiPrivKey = null;        // CryptoKey, nur solange der Tresor offen ist
let kiStatus = 'aus';        // 'aus' | 'an' | 'konto' (keine Anmeldung) | 'fremd' | 'fehler'
let kiEntwuerfe = [];        // [{id, created_at, daten, fehler}]
let kiPending = null;        // Entwurf, der gerade im Eintragsformular liegt
let kiVerbindungen = [];     // [{client_id, client_name, created_at}] aus Supabase-OAuth

// ── Normalisieren ─────────────────────────────────────────────────────────
// Gilt fuer BEIDE Wege. Der MCP-Server prueft schon, ein eingefuegter Block
// aber kommt ungeprueft aus irgendeinem Chat — und auch dem Server traut die
// Inbox nicht blind: was hier rausfaellt, landet nie im Formular.
function kiText(v, max) {
    return typeof v === 'string' ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(0, max) : '';
}

function kiDetailsNormalisieren(kategorie, roh) {
    const details = {};
    roh = roh && typeof roh === 'object' ? roh : {};
    categoryFields(kategorie).forEach(f => {
        const v = roh[f.key];
        if (v === undefined || v === null || v === '') return;
        if (f.type === 'select') { if (f.options.some(o => o[0] === v)) details[f.key] = v; }
        else if (f.type === 'number') { const n = parseFloat(String(v).replace(',', '.')); if (isFinite(n) && n >= 0) details[f.key] = String(n); }
        else if (f.type === 'date') { if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) details[f.key] = String(v); }
        else { const t = kiText(String(v), 300); if (t) details[f.key] = t; }
    });
    return details;
}

function kiNormalisieren(d) {
    d = d && typeof d === 'object' ? d : {};
    const kategorie = (typeof d.kategorie === 'string' && categoryExists(d.kategorie)) ? d.kategorie : 'other';
    const details = kiDetailsNormalisieren(kategorie, d.details);
    return {
        kategorie,
        kategorieUnbekannt: kategorie !== d.kategorie,
        schwere: KI_SCHWERE.includes(d.schwere) ? d.schwere : 'medium',
        beschreibung: kiText(d.beschreibung, 8000),
        datum: /^\d{4}-\d{2}-\d{2}$/.test(String(d.vorfall_datum || '')) ? String(d.vorfall_datum) : '',
        uhrzeit: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.vorfall_uhrzeit || '')) ? String(d.vorfall_uhrzeit) : '',
        zeugen: (Array.isArray(d.zeugen) ? d.zeugen : []).map(z => kiText(String(z), 120)).filter(Boolean).slice(0, 20),
        details,
        originalworte: kiText(d.originalworte, 8000),
        client: kiText(d.client, 40),
        eingeworfen: kiText(d.eingeworfen, 40),
    };
}

// ── Laden / Status ────────────────────────────────────────────────────────
async function kiLaden() {
    kiPrivKey = null;
    kiEntwuerfe = [];
    if (typeof window.vcAngemeldet !== 'function' || !window.vcAngemeldet() || !window.vcKi) {
        kiStatus = 'konto';
        kiRender();
        return;
    }
    try {
        const zeile = await window.vcKi.schluesselLesen();
        if (!zeile) {
            kiStatus = 'aus';
            // Wer den Knopf gedrueckt hat, bevor er hier angemeldet war, will den
            // Briefkasten — dann jetzt einschalten, statt ihn nochmal fragen zu lassen.
            let wunsch = false;
            try { wunsch = localStorage.getItem(KI_WUNSCH) === '1'; } catch (e) { /* nein */ }
            if (wunsch && derivedKey) { await kiEinschalten({ leise: true }); return; }
            kiRender();
            return;
        }
        try {
            kiPrivKey = await kiPrivatSchluesselAuspacken(zeile.private_key, derivedKey);
        } catch (e) {
            kiStatus = 'fremd';
            kiRender();
            return;
        }
        kiStatus = 'an';
        await kiLogLaden();
        await kiRechteLaden();
        await kiEntwuerfeHolen();
        kiKopieVormerken(0);
        kiVerbindungen = await window.vcKi.verbindungen().catch(() => []);
    } catch (e) {
        kiStatus = 'fehler';
        console.warn('[KI-Briefkasten]', e && e.message);
    }
    kiRender();
}

async function kiEntwuerfeHolen() {
    if (!kiPrivKey) return;
    const zeilen = await window.vcKi.entwuerfe();
    const jetzt = Date.now();
    const out = [];
    for (const z of zeilen) {
        if (Date.parse(z.expires_at) < jetzt) {
            window.vcKi.entwurfLoeschen(z.id).catch(() => {});
            continue;
        }
        try {
            out.push({ id: z.id, created_at: z.created_at, roh: await kiEntwurfEntschluesseln(z.payload, kiPrivKey) });
        } catch (e) {
            out.push({ id: z.id, created_at: z.created_at, fehler: true });
        }
    }
    // Erst die neuen Kategorien anlegen, dann normalisieren: ein Eintrag darf
    // auf eine Kategorie zeigen, die im selben Schwung entsteht.
    await kiKategorienAnlegen(out.filter(x => x.roh && x.roh.art === 'kategorie'),
        out.filter(x => x.roh && x.roh.art !== 'kategorie' && x.roh.neue_kategorie).map(x => ({ label: kiText(x.roh.neue_kategorie, 40), hint: kiText(x.roh.neue_kategorie_hinweis, 200) })));
    const istAuftrag = x => x.roh && (x.roh.art === 'aendern' || x.roh.art === 'loeschen');
    const auftraege = out.filter(istAuftrag);
    kiEntwuerfe = out.filter(x => !(x.roh && x.roh.art === 'kategorie') && !istAuftrag(x)).map(x => {
        if (!x.roh) return x;
        const roh = Object.assign({}, x.roh, { kategorie: kiKategorieFinden(x.roh) });
        return { id: x.id, created_at: x.created_at, daten: kiNormalisieren(roh) };
    });
    await kiEintraegeUebernehmen();
    if (auftraege.length) await kiAuftraegeAusfuehren(auftraege);
}

// ── Selbst uebernehmen ────────────────────────────────────────────────────
// 🔴 Seit 24.10.2026 (Wunsch des Nutzers: „im Schatten nur Kategorien und
// Eintraege ERSTELLEN, nichts lesen, nichts loeschen — das aber selbst"):
// Entwuerfe vom verbundenen Assistenten werden beim Oeffnen des Tresors
// gespeichert, ohne Formular. Der Server bleibt blind (er sieht nur
// verschluesselte Entwuerfe), der Assistent kann weiterhin nichts lesen,
// aendern oder loeschen. Was eingefuegt wird (Weg 2, Chat-Block) geht
// weiter durchs Formular — dort weiss niemand, woher der Text kommt.
let kiZuletztUebernommen = { eintraege: 0, kategorien: 0 };

function kiKategorieFinden(roh) {
    const k = typeof roh.kategorie === 'string' ? roh.kategorie : '';
    if (k && categoryExists(k)) return k;
    // Eigene Kategorien kennt der Assistent nur beim Namen (er kann sie nicht lesen).
    const name = String(roh.kategorie_name || roh.neue_kategorie || k || '').trim().toLowerCase();
    if (!name) return k;
    const treffer = allCategoryEntries().find(({ cat }) => String(cat.label || '').trim().toLowerCase() === name);
    return treffer ? treffer.key : k;
}

// `ausEintraegen`: Kategorien, die ein Eintrag per `neue_kategorie` mitbringt.
async function kiKategorienAnlegen(liste, ausEintraegen) {
    let neu = 0;
    const namen = liste.map(x => ({ label: kiText(x.roh.name, 40), hint: kiText(x.roh.hinweis, 200) })).concat(ausEintraegen || []);
    for (const n of namen) {
        if (!n.label) continue;
        const da = allCategoryEntries().some(({ cat }) => String(cat.label || '').trim().toLowerCase() === n.label.toLowerCase());
        if (!da) {
            customCategories.push({ id: 'custom_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
                label: n.label, hint: n.hint || '', createdAt: new Date().toISOString(), source: 'ai_assisted' });
            neu++;
        }
    }
    if (neu) {
        try { await saveVault(); }
        catch (e) { console.warn('[KI-Briefkasten] Kategorie nicht gespeichert:', e && e.message); return; }
        if (typeof populateCategorySelects === 'function') populateCategorySelects();
    }
    kiZuletztUebernommen.kategorien += neu;
    for (const x of liste) { try { await window.vcKi.entwurfLoeschen(x.id); } catch (e) { /* naechstes Mal, Dublette faengt der Namensvergleich */ } }
}

async function kiEintraegeUebernehmen() {
    const fertig = kiEntwuerfe.filter(x => x.daten && !x.fehler && x.daten.beschreibung);
    if (!fertig.length || !derivedKey) return;
    const vorher = entries.map(e => Object.assign({}, e));
    const vorherJournal = vaultJournal.slice();
    const jetzt = new Date().toISOString();
    for (const x of fertig) {
        const d = x.daten;
        const e = {
            id: crypto.randomUUID(),
            date: d.datum, time: d.uhrzeit,
            severity: d.schwere, category: d.kategorie, text: d.beschreibung,
            witnesses: d.zeugen, attachments: [], status: 'open', details: d.details,
            history: [], createdAt: jetzt, updatedAt: jetzt, source: 'ai_assisted',
        };
        // Ohne Vorfallsdatum traegt der Erfassungszeitpunkt die Chronologie —
        // wie im Formular, wo ein leeres Datum nur bei „Erfasst am" geht.
        const basis = d.datum ? 'occurred' : 'created';
        if (basis !== getTimeBasis()) e.timeBasis = basis;
        e.contentHash = await contentFingerprint(e);
        entries.push(e);
        await journalRecord('create', e);
    }
    try {
        await saveVault();
    } catch (e) {
        entries = vorher;
        vaultJournal = vorherJournal;
        console.warn('[KI-Briefkasten] Uebernahme gescheitert, Entwuerfe bleiben:', e && e.message);
        return;
    }
    kiEntwuerfe = kiEntwuerfe.filter(x => !fertig.includes(x));
    for (const x of fertig) { try { await window.vcKi.entwurfLoeschen(x.id); } catch (e) { console.warn('[KI-Briefkasten] Entwurf bleibt liegen:', e && e.message); } }
    kiZuletztUebernommen.eintraege += fertig.length;
    fertig.forEach(x => kiProtokoll('angelegt', x.daten.beschreibung, x.daten.client));
    await kiLogSpeichern();
    if (typeof renderEntries === 'function') renderEntries();
    if (typeof updateStats === 'function') updateStats();
    const n = fertig.length, k = kiZuletztUebernommen.kategorien;
    showToast(L((n === 1 ? 'Dein Assistent hat einen Eintrag angelegt' : 'Dein Assistent hat ' + n + ' Einträge angelegt') + (k ? ' und ' + (k === 1 ? 'eine Kategorie' : k + ' Kategorien') : ''),
                (n === 1 ? 'Your assistant added one entry' : 'Your assistant added ' + n + ' entries') + (k ? ' and ' + (k === 1 ? 'one category' : k + ' categories') : '')), 'success');
    kiZuletztUebernommen = { eintraege: 0, kategorien: 0 };
}

// ── Erweiterte Rechte (seit v9.9.14) ──────────────────────────────────────
// Wunsch des Nutzers 12.12.2026: „wenn man extra zustimmt, dem KI-Agenten mehr
// Rechte geben". Drei Rechte, jedes einzeln und mit eigener Zustimmung, alle
// mit Frist (hoechstens 30 Tage, die Datenbank laesst nicht mehr als 31 zu).
//
// 🔴 VERTRAUEN: Der Tresor fuehrt einen Auftrag nur aus, wenn sein EIGENES
// Siegel (`rechte_siegel`, AES-GCM mit dem Hauptschluessel) es erlaubt. Die
// Klartext-Merker derselben Zeile liest nur der Server, um vorab abzulehnen —
// wer den Server betreibt, koennte sie umschalten, das Siegel aber nicht. Der
// oeffentliche Briefkasten-Schluessel ist fuer jeden lesbar, also kann jeder
// mit einem KI-Token Auftraege einwerfen; dagegen steht genau diese Pruefung.
// Ein Auftrag zaehlt nur, wenn er NACH dem Einschalten des Rechts und VOR dem
// Fristende einging (`created_at` setzt der Insert-Trigger, nicht der Client)
// — sonst wuerden liegengebliebene Auftraege beim spaeteren Einschalten wach.
//
// Die Lesekopie versiegelt der Tresor fuer den MCP-Server (kiLesekopieVersiegeln
// in ki-krypto.js). Sie wird nach jedem Speichern neu geschrieben, solange der
// Tresor offen ist, und verschwindet mit dem Recht, der Frist (Cron-Job jede
// Stunde) oder dem Ausschalten des Briefkastens.
const KI_FRISTEN = [1, 7, 30];
const KI_PAPIERKORB_TAGE = 30;
let kiRechte = null;          // aus dem Siegel: {lesen, aendern, loeschen, bis, seit:{…}, umfang, zeugen}
// {protokoll, papierkorb, erledigt: [Auftrags-ids], rechteStand: ISO} — lokal, verschluesselt (vault-store 'ki').
// `erledigt`: scheitert das Loeschen eines Auftrags auf dem Server, darf er beim
// naechsten Oeffnen nicht noch einmal laufen (eine Ergaenzung stuende doppelt da).
// `rechteStand`: Zeitpunkt der juengsten Rechte, die dieses Geraet gesehen oder
// entzogen hat. Ein aelteres Siegel ist echt, aber ueberholt — wer die Datenbank
// kontrolliert, koennte ein frueher ausgestelltes wieder einspielen.
let kiLog = null;
let kiKonto = '';
let kiKontoMail = '';         // nur Anzeige, siehe kiKontoHinweis()
let kiKopieTimer = null;
let kiKopieStand = '';
let kiFristWahl = 7;          // gilt fuer das naechste Einschalten/Verlaengern

function kiRechteAktiv() {
    return !!(kiRechte && (kiRechte.lesen || kiRechte.aendern || kiRechte.loeschen) && Date.parse(kiRechte.bis) > Date.now());
}

async function kiLogLaden() {
    kiLog = { protokoll: [], papierkorb: [], erledigt: [], rechteStand: '' };
    try {
        const rec = await vsGetKi();
        if (rec) {
            const d = JSON.parse(await decrypt(rec, derivedKey));
            kiLog.protokoll = Array.isArray(d.protokoll) ? d.protokoll : [];
            kiLog.papierkorb = Array.isArray(d.papierkorb) ? d.papierkorb : [];
            kiLog.erledigt = Array.isArray(d.erledigt) ? d.erledigt : [];
            kiLog.rechteStand = typeof d.rechteStand === 'string' ? d.rechteStand : '';
        }
    } catch (e) {
        console.warn('[KI] Protokoll nicht lesbar:', e && e.name);
    }
    const grenze = Date.now() - KI_PAPIERKORB_TAGE * 86400000;
    const vorher = kiLog.papierkorb.length;
    kiLog.papierkorb = kiLog.papierkorb.filter(x => Date.parse(x.geloeschtAm) > grenze);
    if (kiLog.papierkorb.length !== vorher) await kiLogSpeichern();
}

async function kiLogSpeichern() {
    if (!kiLog || !derivedKey) return;
    kiLog.protokoll = kiLog.protokoll.slice(-60);
    kiLog.erledigt = kiLog.erledigt.slice(-300);
    try { await vsPutKi(await encrypt(JSON.stringify(kiLog), derivedKey)); }
    catch (e) { console.warn('[KI] Protokoll nicht gespeichert:', e && e.name); }
}

function kiProtokoll(art, text, client, extra) {
    if (!kiLog) return;
    kiLog.protokoll.push(Object.assign({ ts: new Date().toISOString(), art, text: kiText(String(text || ''), 140), client: kiText(String(client || ''), 40) }, extra || {}));
}

// Fuer cleanupUnusedFiles(): Anhaenge im Papierkorb gelten als benutzt.
// null = Protokoll noch nicht geladen → dann gar nicht aufraeumen, sonst
// waeren die Dateien eines Papierkorb-Eintrags weg, bevor er wiederkommt.
function kiPapierkorbAnhaenge() {
    if (!kiLog) return derivedKey ? null : [];
    const ids = [];
    kiLog.papierkorb.forEach(x => ((x.entry && x.entry.attachments) || []).forEach(a => ids.push(a.id)));
    return ids;
}

async function kiRechteLaden() {
    kiRechte = null;
    let zeile = null;
    try { zeile = await window.vcKi.freigabeLesen(); kiKonto = await window.vcKi.kontoId(); }
    catch (e) { console.warn('[KI] Freigabe nicht lesbar:', e && e.message); return; }
    try { kiKontoMail = typeof window.vcKi.kontoMail === 'function' ? (await window.vcKi.kontoMail()) || '' : ''; }
    catch (e) { kiKontoMail = ''; }
    if (!zeile) return;
    let r = null;
    try { r = zeile.rechte_siegel ? JSON.parse(await kiAuspacken(zeile.rechte_siegel, derivedKey)) : null; }
    catch (e) { r = null; }
    // Kein gueltiges Siegel (anderer Tresor, manipuliert), ueberholt oder abgelaufen:
    // weg damit, samt Kopie. Das Recht lebt nur, solange alles stimmt.
    const abgelaufen = r && !(Date.parse(r.bis) > Date.now());
    const ueberholt = r && kiLog && kiLog.rechteStand && !(String(r.ausgestellt || '') >= kiLog.rechteStand);
    if (!r || abgelaufen || ueberholt) {
        try { await window.vcKi.freigabeLoeschen(); } catch (e) { /* der Cron-Job raeumt nach */ }
        if (abgelaufen) { kiProtokoll('abgelaufen', L('Frist abgelaufen, Rechte und Lesekopie gelöscht', 'Period ended, rights and reading copy deleted')); await kiLogSpeichern(); }
        return;
    }
    kiRechte = r;
    kiKopieStand = zeile.kopie_stand || '';
    if (kiLog && r.ausgestellt > kiLog.rechteStand) { kiLog.rechteStand = r.ausgestellt; await kiLogSpeichern(); }
}

async function kiRechteSchreiben(neu) {
    const an = neu.lesen || neu.aendern || neu.loeschen;
    const stand = new Date().toISOString();
    if (kiLog) kiLog.rechteStand = stand;
    if (!an) {
        await window.vcKi.freigabeLoeschen();
        kiRechte = null;
        kiKopieStand = '';
        await kiLogSpeichern();
        return;
    }
    neu = Object.assign({}, neu, { ausgestellt: stand });
    await kiLogSpeichern();
    const siegel = await kiVerpacken(JSON.stringify(neu), derivedKey);
    await window.vcKi.freigabeSchreiben({ lesen: !!neu.lesen, aendern: !!neu.aendern, loeschen: !!neu.loeschen,
        gueltig_bis: neu.bis, rechte_siegel: siegel, ...(neu.lesen ? {} : { kopie: null, kopie_stand: null }) });
    kiRechte = neu;
    if (neu.lesen) await kiKopieHochladen();
}

// ── Lesekopie ────────────────────────────────────────────────────────────
function kiTagMinus(tage) {
    const d = new Date(); d.setDate(d.getDate() - tage);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function kiKopieBauen() {
    const r = kiRechte;
    const grenze = r.umfang === '30' ? kiTagMinus(30) : r.umfang === '90' ? kiTagMinus(90) : '';
    return {
        v: 1, user: kiKonto, stand: new Date().toISOString(), umfang: r.umfang || 'alle', zeugen: r.zeugen !== false,
        kategorien: allCategoryEntries().map(({ key, cat }) => ({ key, label: cat.label, eigen: !!cat.custom })),
        eintraege: entries.filter(e => !grenze || entryLeadDate(e) >= grenze).map(e => ({
            id: e.id, passiert: e.date || '', uhrzeit: e.time || '', erfasst: e.createdAt || '', zeitbezug: entryEffectiveBasis(e),
            schwere: e.severity, kategorie: e.category, status: e.status || 'open', text: e.text || '',
            zeugen: r.zeugen !== false ? (e.witnesses || []) : [], details: e.details || {}, quelle: e.source || '',
            geaendert: e.updatedAt || e.createdAt || '', anhaenge: (e.attachments || []).length, versionen: (e.history || []).length,
        })),
    };
}

async function kiKopieHochladen() {
    if (!kiRechteAktiv() || !kiRechte.lesen || !derivedKey || !kiKonto) return;
    try {
        const daten = kiKopieBauen();
        const kopie = await kiLesekopieVersiegeln(daten, kiKonto);
        await window.vcKi.kopieSchreiben(kopie, daten.stand);
        kiKopieStand = daten.stand;
        kiRenderEinrichten();
    } catch (e) {
        console.warn('[KI] Lesekopie nicht hochgeladen:', e && e.message);
    }
}

// Nach jedem saveVault(): entprellt, damit ein Schwung Aenderungen eine Kopie ergibt.
function kiKopieVormerken(ms) {
    if (!kiRechteAktiv() || !kiRechte.lesen) return;
    clearTimeout(kiKopieTimer);
    kiKopieTimer = setTimeout(kiKopieHochladen, ms === undefined ? 2500 : ms);
}

// ── Auftraege ausfuehren ─────────────────────────────────────────────────
function kiAuftragErlaubt(recht, eingang) {
    if (!kiRechteAktiv() || !kiRechte[recht]) return false;
    const t = Date.parse(eingang);
    const seit = Date.parse((kiRechte.seit && kiRechte.seit[recht]) || '');
    return t >= seit && t <= Date.parse(kiRechte.bis);
}

function kiKategorieAufloesen(roh) {
    const k = kiText(String(roh || ''), 40);
    if (!k) return '';
    if (categoryExists(k)) return k;
    const treffer = allCategoryEntries().find(({ cat }) => String(cat.label || '').trim().toLowerCase() === k.toLowerCase());
    if (treffer) return treffer.key;
    const id = 'custom_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    customCategories.push({ id, label: k, hint: '', createdAt: new Date().toISOString(), source: 'ai_assisted' });
    return id;
}

async function kiAenderungAnwenden(prev, f) {
    const history = (prev.history || []).slice();
    history.push({ ts: prev.updatedAt || prev.createdAt, date: prev.date, time: prev.time, severity: prev.severity, category: prev.category,
        text: prev.text, witnesses: prev.witnesses || [], status: prev.status || 'open', details: prev.details || {}, timeBasis: prev.timeBasis,
        ...(prev.editedBy ? { by: prev.editedBy } : {}) });
    const kategorie = f.kategorie !== undefined ? (kiKategorieAufloesen(f.kategorie) || prev.category) : prev.category;
    let text = prev.text;
    if (typeof f.beschreibung === 'string' && kiText(f.beschreibung, 8000).length >= 10) text = kiText(f.beschreibung, 8000);
    else if (typeof f.ergaenzung === 'string' && kiText(f.ergaenzung, 4000)) text = (prev.text ? prev.text + '\n\n' : '') + kiText(f.ergaenzung, 4000);
    let details = prev.details || {};
    if (f.details && typeof f.details === 'object') details = kiDetailsNormalisieren(kategorie, Object.assign({}, details, f.details));
    else if (kategorie !== prev.category) details = kiDetailsNormalisieren(kategorie, details);
    const neu = Object.assign({}, prev, {
        text, category: kategorie, details, history,
        severity: KI_SCHWERE.includes(f.schwere) ? f.schwere : prev.severity,
        status: STATUS_ORDER.includes(f.status) ? f.status : (prev.status || 'open'),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(f.vorfall_datum || '')) ? f.vorfall_datum : prev.date,
        time: f.vorfall_uhrzeit === undefined ? prev.time : (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.vorfall_uhrzeit)) ? f.vorfall_uhrzeit : ''),
        witnesses: Array.isArray(f.zeugen) ? f.zeugen.map(z => kiText(String(z), 120)).filter(Boolean).slice(0, 20) : (prev.witnesses || []),
        updatedAt: new Date().toISOString(),
        editedBy: 'ai',
    });
    neu.contentHash = await contentFingerprint(neu);
    return neu;
}

async function kiAuftraegeAusfuehren(liste) {
    if (!derivedKey || !kiLog) return;
    const vorherEntries = entries.map(e => Object.assign({}, e));
    const vorherJournal = vaultJournal.slice();
    const vorherKategorien = customCategories.slice();
    const vorherLog = JSON.parse(JSON.stringify(kiLog || { protokoll: [], papierkorb: [] }));
    let geaendert = 0, geloescht = 0, abgelehnt = 0;
    for (const x of liste) {
        if (kiLog.erledigt.includes(x.id)) continue;
        kiLog.erledigt.push(x.id);
        const a = x.roh, eingang = x.created_at;
        const recht = a.art === 'loeschen' ? 'loeschen' : 'aendern';
        const idx = entries.findIndex(e => e.id === a.id);
        if (!kiAuftragErlaubt(recht, eingang)) {
            abgelehnt++;
            kiProtokoll('abgelehnt', (recht === 'loeschen' ? L('Löschen', 'Delete') : L('Ändern', 'Change')) + L(' ohne gültiges Recht', ' without a valid right'), a.client);
            continue;
        }
        if (idx === -1) {
            abgelehnt++;
            kiProtokoll('abgelehnt', L('Eintrag nicht gefunden', 'Entry not found'), a.client);
            continue;
        }
        if (recht === 'aendern') {
            const neu = await kiAenderungAnwenden(entries[idx], a.felder || {});
            entries[idx] = neu;
            await journalRecord('update', neu);
            geaendert++;
            kiProtokoll('geaendert', neu.text, a.client, { id: neu.id });
        } else {
            const weg = entries[idx];
            await journalRecord('delete', { id: weg.id });
            entries = entries.filter(e => e.id !== weg.id);
            if (typeof exportSelection !== 'undefined') exportSelection.delete(weg.id);
            kiLog.papierkorb.push({ entry: weg, geloeschtAm: new Date().toISOString(), grund: kiText(String(a.grund || ''), 200), client: a.client || '' });
            geloescht++;
            kiProtokoll('geloescht', weg.text, a.client, { id: weg.id });
        }
    }
    if (geaendert || geloescht) {
        try {
            await saveVault();
        } catch (e) {
            entries = vorherEntries; vaultJournal = vorherJournal; customCategories = vorherKategorien; kiLog = vorherLog;
            console.warn('[KI] Aufträge nicht gespeichert, sie bleiben liegen:', e && e.message);
            return;
        }
    }
    await kiLogSpeichern();
    for (const x of liste) { try { await window.vcKi.entwurfLoeschen(x.id); } catch (e) { /* naechstes Mal; doppelt anwenden faengt die id-Pruefung */ } }
    if (typeof populateCategorySelects === 'function') populateCategorySelects();
    if (typeof renderEntries === 'function') renderEntries();
    if (typeof updateStats === 'function') updateStats();
    const teile = [];
    if (geaendert) teile.push(L(geaendert === 1 ? 'einen Eintrag geändert' : geaendert + ' Einträge geändert', geaendert === 1 ? 'changed one entry' : 'changed ' + geaendert + ' entries'));
    if (geloescht) teile.push(L(geloescht === 1 ? 'einen gelöscht (im Papierkorb)' : geloescht + ' gelöscht (im Papierkorb)', geloescht === 1 ? 'deleted one (in the bin)' : 'deleted ' + geloescht + ' (in the bin)'));
    if (teile.length) showToast(L('Dein Assistent hat ', 'Your assistant ') + teile.join(L(' und ', ' and ')), 'success');
    else if (abgelehnt) showToast(L(abgelehnt === 1 ? 'Ein Auftrag deines Assistenten wurde abgelehnt — siehe KI-Assistent' : abgelehnt + ' Aufträge deines Assistenten wurden abgelehnt — siehe KI-Assistent',
                                    abgelehnt === 1 ? 'One request from your assistant was declined — see AI assistant' : abgelehnt + ' requests from your assistant were declined — see AI assistant'), 'info');
}

async function kiWiederherstellen(id) {
    if (!kiLog || !derivedKey) return;
    const i = kiLog.papierkorb.findIndex(x => x.entry && x.entry.id === id);
    if (i === -1) return;
    const x = kiLog.papierkorb[i];
    const vorherEntries = entries.slice(), vorherJournal = vaultJournal.slice();
    entries.push(x.entry);
    await journalRecord('create', x.entry);
    try { await saveVault(); }
    catch (e) { entries = vorherEntries; vaultJournal = vorherJournal; showToast(L('Wiederherstellen fehlgeschlagen', 'Restoring failed'), 'error'); return; }
    kiLog.papierkorb.splice(i, 1);
    kiProtokoll('wiederhergestellt', x.entry.text, '');
    await kiLogSpeichern();
    renderEntries();
    updateStats();
    kiRender();
    showToast(L('Eintrag wiederhergestellt', 'Entry restored'), 'success');
}

// ── Rechte geben / nehmen ────────────────────────────────────────────────
const KI_RECHT_TEXT = {
    lesen: {
        titel: () => L('Lesen erlauben?', 'Allow reading?'),
        punkte: () => [
            L('Dein Assistent sieht deine Einträge: Text, Datum, Kategorie, Schwere, Status und Zeugen (falls du sie mitgibst). Anhänge, Fotos und Dateien nie.',
              'Your assistant sees your entries: text, date, category, severity, status and witnesses (if you include them). Never attachments, photos or files.'),
            L('Dafür liegt eine Lesekopie auf dem MyWorkLog-Server, verschlüsselt. Öffnen kann sie nur der KI-Server von MyWorkLog, und nur, wenn dein verbundener Assistent fragt.',
              'For this, a reading copy is stored on the MyWorkLog server, encrypted. Only MyWorkLog\'s AI server can open it, and only when your connected assistant asks.'),
            L('Was er liest, geht an den Anbieter deines Assistenten (zum Beispiel Anthropic oder OpenAI) und unterliegt dessen Regeln.',
              'What it reads goes to your assistant\'s provider (for example Anthropic or OpenAI) and is subject to their terms.'),
            L('Die Kopie verschwindet nach der Frist von selbst, oder sofort, wenn du das Recht wieder ausschaltest.',
              'The copy disappears by itself after the period, or immediately when you switch the right off.'),
        ],
        haken: () => L('Ich verstehe, dass mein Assistent meine Einträge lesen kann.', 'I understand that my assistant can read my entries.'),
        knopf: () => L('Lesen erlauben', 'Allow reading'),
    },
    aendern: {
        titel: () => L('Ändern erlauben?', 'Allow changes?'),
        punkte: () => [
            L('Dein Assistent kann Text, Schwere, Status, Kategorie, Datum und Zeugen deiner Einträge ändern, wenn du ihn darum bittest.',
              'Your assistant can change the text, severity, status, category, date and witnesses of your entries when you ask it to.'),
            L('Der Tresor führt jede Änderung erst beim nächsten Öffnen aus. Die alte Fassung bleibt im Verlauf des Eintrags, die Chronik vermerkt die Änderung.',
              'The vault applies each change only the next time you open it. The old version stays in the entry\'s history, the chain records the change.'),
            L('Ein Beweisprotokoll lebt von deinen eigenen Worten. Lies nach, was er geändert hat.',
              'An evidence record lives on your own words. Check what it changed.'),
        ],
        haken: () => L('Ich verstehe, dass mein Assistent Einträge ändern kann.', 'I understand that my assistant can change entries.'),
        knopf: () => L('Ändern erlauben', 'Allow changes'),
    },
    loeschen: {
        titel: () => L('Löschen erlauben?', 'Allow deleting?'),
        punkte: () => [
            L('Dein Assistent kann Einträge löschen. Er soll vorher nachfragen, das steht in seinen Regeln.',
              'Your assistant can delete entries. Its rules tell it to ask you first.'),
            L('Gelöschte Einträge liegen ' + KI_PAPIERKORB_TAGE + ' Tage im Papierkorb dieses Geräts und lassen sich wiederherstellen. Danach sind sie weg. Die Chronik vermerkt das Löschen.',
              'Deleted entries stay in this device\'s bin for ' + KI_PAPIERKORB_TAGE + ' days and can be restored. After that they are gone. The chain records the deletion.'),
        ],
        haken: () => L('Ich verstehe, dass mein Assistent Einträge löschen kann.', 'I understand that my assistant can delete entries.'),
        knopf: () => L('Löschen erlauben', 'Allow deleting'),
    },
};

function kiZustimmungOeffnen(recht) {
    kiModalShell('kiZustimmung', '', 480);
    const box = document.getElementById('kiZustimmung');
    box.classList.add('ki-consent-overlay');
    const t = KI_RECHT_TEXT[recht];
    box.querySelector('.modal-head h2').textContent = t.titel();
    const braucht = recht !== 'lesen' && !(kiRechte && kiRechte.lesen);
    document.getElementById('kiZustimmungBody').innerHTML =
        '<ul class="ki-consent-list">' + t.punkte().map(p => '<li>' + p + '</li>').join('') + '</ul>' +
        (braucht ? '<p class="ki-small">' + L('Dafür muss er die Einträge auch lesen können, Lesen wird mit eingeschaltet.', 'For this it also needs to read the entries, so reading is switched on too.') + '</p>' : '') +
        '<p class="ki-consent-frist">' + L('Gilt ', 'Valid ') + kiFristText(kiFristWahl) + L(', bis ', ', until ') + kiZeit(new Date(Date.now() + kiFristWahl * 86400000).toISOString()) + '</p>' +
        '<label class="ki-consent-check"><input type="checkbox" id="kiZustimmungHaken" onchange="document.getElementById(\'kiZustimmungOk\').disabled = !this.checked"><span>' + t.haken() + '</span></label>' +
        '<div class="modal-footer"><button class="btn" onclick="closeModal(\'kiZustimmung\')">' + L('Abbrechen', 'Cancel') + '</button>' +
        '<button class="btn btn-cta" id="kiZustimmungOk" disabled onclick="kiRechtGeben(\'' + recht + '\')">' + t.knopf() + '</button></div>';
    openModal('kiZustimmung');
}

function kiFristText(tage) { return tage === 1 ? L('einen Tag', 'one day') : L(tage + ' Tage', tage + ' days'); }

function kiZeit(iso) {
    return new Date(iso).toLocaleString(mwlLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function kiNeueRechte(patch) {
    const jetzt = new Date().toISOString();
    const alt = kiRechteAktiv() ? kiRechte : { lesen: false, aendern: false, loeschen: false, seit: {}, umfang: 'alle', zeugen: true };
    const neu = Object.assign({}, alt, { seit: Object.assign({}, alt.seit) }, patch);
    ['lesen', 'aendern', 'loeschen'].forEach(r => { if (neu[r] && !alt[r]) neu.seit[r] = jetzt; if (!neu[r]) delete neu.seit[r]; });
    if (!neu.bis || patch.bis) neu.bis = patch.bis || new Date(Date.now() + kiFristWahl * 86400000).toISOString();
    return neu;
}

async function kiRechtGeben(recht) {
    if (!document.getElementById('kiZustimmungHaken').checked) return;
    const patch = { [recht]: true };
    if (recht !== 'lesen') patch.lesen = true;
    if (!kiRechteAktiv()) patch.bis = new Date(Date.now() + kiFristWahl * 86400000).toISOString();
    try {
        await kiRechteSchreiben(kiNeueRechte(patch));
        kiProtokoll('recht', KI_RECHT_TEXT[recht].knopf() + L(' bis ', ' until ') + kiZeit(kiRechte.bis), '');
        await kiLogSpeichern();
        closeModal('kiZustimmung');
        showToast(L('Erlaubt bis ', 'Allowed until ') + kiZeit(kiRechte.bis), 'success');
    } catch (e) {
        showToast(L('Speichern fehlgeschlagen — bist du online?', 'Saving failed — are you online?'), 'error');
    }
    kiRender();
}

async function kiRechtUmschalten(recht, an) {
    if (an) { kiZustimmungOeffnen(recht); kiRender(); return; }
    const patch = { [recht]: false };
    // Ohne Lesen keine Kopie — Aendern/Loeschen brauchen sie (ids), die Datenbank verlangt es auch.
    if (recht === 'lesen') { patch.aendern = false; patch.loeschen = false; }
    try {
        await kiRechteSchreiben(kiNeueRechte(patch));
        kiProtokoll('recht', L('Recht entzogen: ', 'Right removed: ') + ({ lesen: L('Lesen', 'Read'), aendern: L('Ändern', 'Change'), loeschen: L('Löschen', 'Delete') })[recht], '');
        await kiLogSpeichern();
    } catch (e) {
        showToast(L('Speichern fehlgeschlagen — bist du online?', 'Saving failed — are you online?'), 'error');
    }
    kiRender();
}

async function kiAlleEntziehen() {
    try {
        await kiRechteSchreiben({ lesen: false, aendern: false, loeschen: false });
        kiProtokoll('recht', L('Alle erweiterten Rechte entzogen, Lesekopie gelöscht', 'All extended rights removed, reading copy deleted'), '');
        await kiLogSpeichern();
        showToast(L('Rechte entzogen, Lesekopie gelöscht', 'Rights removed, reading copy deleted'), 'info');
    } catch (e) {
        showToast(L('Entziehen fehlgeschlagen — bitte erneut versuchen', 'Removing failed — please try again'), 'error');
    }
    kiRender();
}

async function kiFristSetzen(tage) {
    kiFristWahl = tage;
    if (!kiRechteAktiv()) { kiRender(); return; }
    try {
        await kiRechteSchreiben(kiNeueRechte({ bis: new Date(Date.now() + tage * 86400000).toISOString() }));
        showToast(L('Gilt jetzt bis ', 'Now valid until ') + kiZeit(kiRechte.bis), 'success');
    } catch (e) {
        showToast(L('Speichern fehlgeschlagen — bist du online?', 'Saving failed — are you online?'), 'error');
    }
    kiRender();
}

async function kiUmfangSetzen(feld, wert) {
    if (!kiRechteAktiv()) return;
    try { await kiRechteSchreiben(kiNeueRechte({ [feld]: wert })); }
    catch (e) { showToast(L('Speichern fehlgeschlagen — bist du online?', 'Saving failed — are you online?'), 'error'); }
    kiRender();
}

function kiVergessen() {
    kiPrivKey = null;
    kiEntwuerfe = [];
    kiPending = null;
    kiRechte = null;
    kiLog = null;
    clearTimeout(kiKopieTimer);
    kiRender();
}

// ── Einschalten / Ausschalten ─────────────────────────────────────────────
async function kiEinschalten(opts) {
    const leise = !!(opts && opts.leise);
    if (!derivedKey) return;
    const btn = document.getElementById('kiToggleBtn');
    if (btn) btn.disabled = true;
    try {
        const p = await kiSchluesselpaarErzeugen(derivedKey);
        // Ein neues Paar macht alte Entwuerfe unlesbar — die gehoeren dann weg,
        // sonst stuenden sie fuer immer als „nicht lesbar" in der Inbox.
        if (kiStatus === 'fremd') await window.vcKi.schluesselLoeschen();
        await window.vcKi.schluesselSchreiben(p.publicKey, p.privateKey);
        kiPrivKey = await kiPrivatSchluesselAuspacken(p.privateKey, derivedKey);
        kiStatus = 'an';
        kiEntwuerfe = [];
        if (!leise) showToast(L('KI-Assistent ist eingeschaltet', 'AI assistant is switched on'), 'success');
    } catch (e) {
        showToast(L('Einschalten fehlgeschlagen — bist du online und angemeldet?', 'Switching on failed — are you online and signed in?'), 'error');
    } finally {
        if (btn) btn.disabled = false;
        kiRender();
    }
}

async function kiAusschalten() {
    const offen = kiEntwuerfe.length;
    const ok = await window.mwlConfirm({
        title: L('KI-Assistent ausschalten?', 'Switch the AI assistant off?'),
        text: L('Verbundene Assistenten können danach nichts mehr einwerfen' + (kiRechteAktiv() ? ', und ihre erweiterten Rechte samt Lesekopie werden gelöscht.' : '.'),
                'Connected assistants can no longer drop anything in' + (kiRechteAktiv() ? ', and their extended rights and the reading copy are deleted.' : '.')) +
            (offen ? ' ' + L(offen + ' offene Entwürfe werden gelöscht.', offen + ' open drafts will be deleted.') : ''),
        confirmText: L('Ausschalten', 'Switch off'),
    });
    if (!ok) return;
    try {
        await window.vcKi.freigabeLoeschen();
        kiRechte = null;
        await window.vcKi.schluesselLoeschen();
        kiPrivKey = null;
        kiEntwuerfe = [];
        kiStatus = 'aus';
        try { localStorage.removeItem(KI_WUNSCH); } catch (e) { /* egal */ }
        showToast(L('KI-Assistent ist ausgeschaltet', 'AI assistant is switched off'), 'info');
    } catch (e) {
        showToast(L('Ausschalten fehlgeschlagen — bitte erneut versuchen', 'Switching off failed — please try again'), 'error');
    }
    kiRender();
}

// ── Formular ──────────────────────────────────────────────────────────────
function kiEntwurfInsFormular(d, herkunft) {
    openNewEntry();
    kiPending = herkunft;
    document.getElementById('entryModalTitle').textContent = L('Entwurf prüfen', 'Review draft');
    if (d.datum) {
        document.getElementById('entryDate').value = d.datum;
        document.getElementById('entryTime').value = d.uhrzeit || '';
    }
    selectedSeverity = d.schwere;
    selectSeverity(d.schwere);
    document.getElementById('entryCategory').value = d.kategorie;
    renderCategoryFields(d.kategorie, d.details);
    if (typeof syncCategoryPickerButton === 'function') syncCategoryPickerButton();
    document.getElementById('entryText').value = d.beschreibung;
    document.getElementById('entryWitnesses').value = d.zeugen.join(', ');

    const box = document.getElementById('kiFormHinweis');
    if (box) {
        const quelle = herkunft.draftId
            ? L('Eingeworfen über eine KI-Verbindung', 'Dropped in via an AI connection') + (d.client ? ' (' + L('laut Client: ', 'client says: ') + escapeHtml(d.client) + ')' : '')
            : L('Aus einem Chat eingefügt', 'Pasted from a chat');
        box.innerHTML =
            '<p class="ki-form-lead">' + quelle + '. ' +
            L('Prüf jede Angabe — gespeichert wird erst, was du hier bestätigst. Der Eintrag wird als „mit KI formuliert" gekennzeichnet.',
              'Check every detail — only what you confirm here gets saved. The entry is marked as "worded with AI".') + '</p>' +
            (d.kategorieUnbekannt ? '<p class="ki-form-warn">' + L('Die vorgeschlagene Kategorie gibt es nicht, deshalb steht „Sonstiges" da.', 'The suggested category does not exist, so "Other" is selected.') + '</p>' : '') +
            (d.originalworte ? '<details class="ki-form-orig"><summary>' + L('Deine Originalworte', 'Your original words') + '</summary><p>' +
                escapeHtml(d.originalworte) + '</p><small>' + L('Werden nicht gespeichert.', 'Not saved.') + '</small></details>' : '');
        box.hidden = false;
    }
}

function kiFormularZuruecksetzen() {
    kiPending = null;
    const box = document.getElementById('kiFormHinweis');
    if (box) { box.hidden = true; box.innerHTML = ''; }
}

// Von saveEntry() nach erfolgreichem Speichern eines NEUEN Eintrags gerufen.
async function kiNachSpeichern() {
    const p = kiPending;
    kiFormularZuruecksetzen();
    if (!p || !p.draftId) return;
    kiEntwuerfe = kiEntwuerfe.filter(x => x.id !== p.draftId);
    kiRender();
    try { await window.vcKi.entwurfLoeschen(p.draftId); }
    catch (e) { console.warn('[KI-Briefkasten] Entwurf bleibt liegen:', e && e.message); }
}

// ── Inbox-Aktionen ────────────────────────────────────────────────────────
function kiEntwurfOeffnen(id) {
    const e = kiEntwuerfe.find(x => x.id === id);
    if (!e || e.fehler) return;
    closeModal('kiInboxModal');
    kiEntwurfInsFormular(e.daten, { draftId: id, client: e.daten.client });
}

async function kiEntwurfVerwerfen(id) {
    const ok = await window.mwlConfirm({
        title: L('Entwurf verwerfen?', 'Discard draft?'),
        text: L('Er wird gelöscht und kann nicht zurückgeholt werden.', 'It will be deleted and cannot be restored.'),
        confirmText: L('Verwerfen', 'Discard'),
    });
    if (!ok) return;
    try {
        await window.vcKi.entwurfLoeschen(id);
        kiEntwuerfe = kiEntwuerfe.filter(x => x.id !== id);
        showToast(L('Entwurf verworfen', 'Draft discarded'), 'info');
    } catch (e) {
        showToast(L('Verwerfen fehlgeschlagen', 'Discarding failed'), 'error');
    }
    kiRender();
    if (!kiEntwuerfe.length) closeModal('kiInboxModal');
}

async function kiInboxAktualisieren() {
    const btn = document.getElementById('kiRefreshBtn');
    if (btn) btn.disabled = true;
    await kiLaden();
    if (btn) btn.disabled = false;
}

// ── Aus Chat einfuegen ────────────────────────────────────────────────────
// Kein Link mit Base64: Sprachmodelle kodieren lange Texte mit Umlauten
// unzuverlaessig. Einen JSON-Block abschreiben koennen sie.
function kiChatVorlage() {
    const kats = allCategoryEntries().filter(x => !x.cat.custom).map(x => x.key + ' = ' + catExportLabel(x.cat)).join('\n');
    const felder = allCategoryEntries().filter(x => !x.cat.custom && CATEGORY_FIELDS[x.key])
        .map(x => x.key + ': ' + CATEGORY_FIELDS[x.key].map(f => f.key + (f.options ? ' (' + f.options.map(o => o[0]).join('|') + ')' : ' (' + f.type + ')')).join(', ')).join('\n');
    return [
        L('Hilf mir, einen Vorfall aus meiner Ausbildung für mein Schatten-Berichtsheft (MyWorkLog) festzuhalten.',
          'Help me record an incident from my apprenticeship for my shadow report book (MyWorkLog).'),
        L('Frag nach, was fehlt (wann, wo, wer war dabei, wie oft, bei ausbildungsfremden Tätigkeiten die Dauer). Erfinde nichts.',
          'Ask about what is missing (when, where, who was there, how often, for non-training tasks the duration). Do not invent anything.'),
        L('Schreib die Beschreibung sachlich in der Ich-Form: erst was passiert ist, dann ein Absatz „Bewertung für die Ausbildung:". Fakten und Vermutungen trennen, keine Beleidigungen.',
          'Write the description factually in the first person: first what happened, then a paragraph "Assessment for the training:". Separate facts from assumptions, no insults.'),
        L('Gib am Ende NUR einen JSON-Codeblock in dieser Form aus:', 'At the end, output ONLY a JSON code block in this form:'),
        '{"myworklog_entwurf":1,"kategorie":"unrelated","schwere":"medium","beschreibung":"...","vorfall_datum":"2026-10-23","vorfall_uhrzeit":"14:30","zeugen":["..."],"details":{},"originalworte":"..."}',
        L('schwere: critical, high, medium, low oder note. Weglassen, was unbekannt ist.', 'schwere: critical, high, medium, low or note. Leave out what is unknown.'),
        '',
        L('Kategorien:', 'Categories:'),
        kats,
        '',
        L('Zusatzfelder (details) je Kategorie, sonst location und frequency (once|repeated|ongoing):',
          'Extra fields (details) per category, otherwise location and frequency (once|repeated|ongoing):'),
        felder,
    ].join('\n');
}

async function kiVorlageKopieren() {
    try {
        await navigator.clipboard.writeText(kiChatVorlage());
        showToast(L('Vorlage kopiert — in den Chat einfügen', 'Template copied — paste it into the chat'), 'success');
    } catch (e) {
        showToast(L('Kopieren nicht erlaubt', 'Copying not allowed'), 'error');
    }
}

// ── Ein Knopf fuer den Agenten (Wunsch des Nutzers, 24.10.2026, nach
// Cloudflares „Connect to your agent"): klicken, kopieren, im Chat einfuegen.
// Der Text erklaert dem Agenten die Einrichtung selbst — wer MCP-Server
// anlegen kann (Claude Code, Cursor …), tut es; wer nicht, nennt dem Nutzer
// den Connector-Weg.
// 🔴 KURZ halten (Nutzer 24.10.: „warum so viel"). Die erste Fassung trug die
// ganze Chat-Vorlage mit 39 Kategorien als Notfallweg — ueber 4000 Zeichen.
// Ein verbundener Agent braucht davon nichts: Kategorien liefert das Werkzeug
// schatten_kategorien, das Verhalten die `instructions` aus initialize. Wer
// kein MCP hat, nimmt den eigenen Knopf „Vorlage kopieren".
const KI_WUNSCH = 'mwl_ki_wunsch';       // Klick gemerkt → Briefkasten nach dem Anmelden von selbst an
const KI_BANNER_WEG = 'mwl_ki_banner_weg';

// Seit 24.10. nur noch EINE Zeile (Vorbild Cloudflare), Text in ki-krypto.js,
// damit App und Schatten-Seite denselben kopieren.
function kiAgentPrompt() {
    return kiAgentZeile(document.documentElement.lang === 'en');
}

function kiKopierKnopf(id) {
    return '<button type="button" class="btn btn-cta ki-copy" id="' + id + '" onclick="kiAgentKopieren(this)">' +
        '<span class="ki-copy-face ki-copy-face--an">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>' +
            L('Für deinen Assistenten kopieren', 'Copy for your assistant') + '</span>' +
        '<span class="ki-copy-face ki-copy-face--ok" aria-hidden="true">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>' +
            L('Kopiert — im Chat einfügen', 'Copied — paste it in the chat') + '</span>' +
    '</button>';
}

function kiKopieren(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    // Rueckfall fuer Browser ohne Clipboard-API (aeltere WebViews).
    return new Promise((ok, nein) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta);
        ta.select();
        const gut = document.execCommand('copy');
        ta.remove();
        gut ? ok() : nein(new Error('copy'));
    });
}

async function kiAgentKopieren(btn) {
    // ZUERST kopieren, im selben Klick: die Kopier-Erlaubnis des Browsers haengt
    // an der Nutzergeste und waere nach einem Netzabruf evtl. verfallen.
    const kopiert = kiKopieren(kiAgentPrompt());
    try { localStorage.setItem(KI_WUNSCH, '1'); } catch (e) { /* ohne Merker */ }
    try {
        await kopiert;
    } catch (e) {
        showToast(L('Kopieren nicht erlaubt — gib dem Browser die Erlaubnis und versuch es erneut', 'Copying not allowed — allow it in your browser and try again'), 'error');
        return;
    }
    if (typeof mwlEvent === 'function') mwlEvent('ki_agent_kopiert', { status: kiStatus });
    document.querySelectorAll('.ki-copy').forEach(b => b.classList.add('is-copied'));
    const banner = document.getElementById('kiConnect');
    if (banner) banner.classList.add('is-done');
    setTimeout(() => document.querySelectorAll('.ki-copy').forEach(b => b.classList.remove('is-copied')), 2600);
    // Briefkasten im Hintergrund bereitstellen — der Agent soll gleich einwerfen koennen.
    if ((kiStatus === 'aus' || kiStatus === 'fremd') && derivedKey) kiEinschalten({ leise: true });
}

function kiBannerWeg() {
    try { localStorage.setItem(KI_BANNER_WEG, '1'); } catch (e) { /* dann eben nur fuer diese Sitzung */ }
    const el = document.getElementById('kiConnect');
    if (el) { el.hidden = true; el.innerHTML = ''; }
}

function kiRenderBanner() {
    const el = document.getElementById('kiConnect');
    if (!el) return;
    let weg = false;
    try { weg = localStorage.getItem(KI_BANNER_WEG) === '1'; } catch (e) { /* zeigen */ }
    // Nur solange noch nichts verbunden ist. Laeuft der Briefkasten, uebernimmt
    // die Inbox-Leiste diesen Platz.
    // Nach dem Kopieren bleibt der Hinweis mit „Fertig" stehen, auch wenn der
    // Briefkasten dabei angesprungen ist — sonst verschwaende er, bevor man liest.
    if (!el.hidden && el.classList.contains('is-done') && derivedKey) return;
    if (weg || !derivedKey || kiStatus === 'an' || kiStatus === 'fehler') { el.hidden = true; el.innerHTML = ''; delete el.dataset.gebaut; return; }
    if (el.dataset.gebaut === kiStatus && !el.hidden) return;
    el.dataset.gebaut = kiStatus;
    el.classList.remove('is-done');
    el.hidden = false;
    el.innerHTML =
        '<span class="ki-inbox-ico">' + KI_ICON + '</span>' +
        '<div class="ki-connect-text">' +
            '<p class="ki-connect-title">' + L('Verbinde dein Schatten-Berichtsheft mit deinem KI-Assistenten', 'Connect your shadow report book to your AI assistant') + '</p>' +
            '<p class="ki-connect-sub ki-connect-sub--vorher">' + L('Erzähl dem Assistenten, was passiert ist — er trägt es hier für dich ein.', 'Tell the assistant what happened — it records it here for you.') + '</p>' +
            '<p class="ki-connect-sub ki-connect-sub--nachher">' + L('Fertig. Füg den Text bei Claude, ChatGPT & Co. ein — den Rest richtet der Assistent selbst ein.', 'Done. Paste the text into Claude, ChatGPT & co. — the assistant sets up the rest.') + '</p>' +
        '</div>' +
        kiKopierKnopf('kiCopyBanner') +
        '<button type="button" class="ki-connect-x" onclick="kiBannerWeg()" aria-label="' + L('Hinweis ausblenden', 'Hide this') + '">' + KI_SCHLIESSEN + '</button>';
}

// Sucht den ersten JSON-Block im eingefuegten Text — Chatbots setzen gern
// Saetze und ```json-Zaeune drumherum.
function kiBlockAusText(t) {
    const s = String(t || '');
    for (let i = s.indexOf('{'); i !== -1; i = s.indexOf('{', i + 1)) {
        let tiefe = 0, inStr = false, esc = false;
        for (let j = i; j < s.length; j++) {
            const c = s[j];
            if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
            if (c === '"') inStr = true;
            else if (c === '{') tiefe++;
            else if (c === '}' && --tiefe === 0) {
                try {
                    const o = JSON.parse(s.slice(i, j + 1));
                    if (o && typeof o === 'object' && (o.myworklog_entwurf || o.beschreibung)) return o;
                } catch (e) { /* naechster Kandidat */ }
                break;
            }
        }
    }
    return null;
}

function kiEinfuegenOeffnen() {
    closeModal('kiModal');
    closeModal('kiInboxModal');
    const ta = document.getElementById('kiPasteText');
    ta.value = '';
    document.getElementById('kiPasteError').textContent = '';
    openModal('kiPasteModal');
    setTimeout(() => ta.focus(), 250);
}

function kiEinfuegenUebernehmen() {
    const o = kiBlockAusText(document.getElementById('kiPasteText').value);
    const err = document.getElementById('kiPasteError');
    if (!o) {
        err.textContent = L('Kein Entwurf gefunden. Füg die ganze Antwort des Chats ein, samt JSON-Block.', 'No draft found. Paste the whole chat answer including the JSON block.');
        return;
    }
    const d = kiNormalisieren(o);
    if (d.beschreibung.length < 10) {
        err.textContent = L('Im Block fehlt die Beschreibung.', 'The block has no description.');
        return;
    }
    closeModal('kiPasteModal');
    kiEntwurfInsFormular(d, { draftId: null, client: '' });
}

// ── Oberflaeche ───────────────────────────────────────────────────────────
const KI_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2"></path><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>';
const KI_SCHLIESSEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';

function kiModalShell(id, titel, breite) {
    if (document.getElementById(id)) return;
    const el = document.createElement('div');
    el.className = 'modal-overlay';
    el.id = id;
    el.innerHTML = '<div class="modal" style="max-width:' + breite + 'px;"><div class="modal-head"><h2>' + titel + '</h2>' +
        '<button class="modal-close" onclick="closeModal(\'' + id + '\')" aria-label="' + L('Schließen', 'Close') + '">' + KI_SCHLIESSEN + '</button></div>' +
        '<div class="modal-body" id="' + id + 'Body"></div></div>';
    document.body.appendChild(el);
}

function kiModalsAnlegen() {
    kiModalShell('kiModal', L('KI-Assistent', 'AI assistant'), 540);
    kiModalShell('kiInboxModal', L('Entwürfe zum Prüfen', 'Drafts to review'), 600);
    kiModalShell('kiPasteModal', L('Entwurf aus einem Chat einfügen', 'Paste a draft from a chat'), 540);
    document.getElementById('kiPasteModalBody').innerHTML =
        '<p class="vc-lead">' + L('Füg die Antwort deines Chats ein. Gesucht wird der JSON-Block aus der Vorlage; Text drumherum stört nicht.',
            'Paste your chat\'s answer. The JSON block from the template is picked out; text around it does no harm.') + '</p>' +
        '<textarea class="form-textarea ki-paste" id="kiPasteText" rows="9" spellcheck="false" aria-label="' + L('Antwort des Chats', 'Chat answer') + '"></textarea>' +
        '<div class="lock-error" id="kiPasteError"></div>' +
        '<div class="modal-footer">' +
            '<button class="btn" onclick="kiVorlageKopieren()">' + L('Vorlage kopieren', 'Copy template') + '</button>' +
            '<button class="btn btn-cta" onclick="kiEinfuegenUebernehmen()">' + L('Prüfen', 'Review') + '</button>' +
        '</div>';
}

function kiOeffnen() {
    const m = document.getElementById('vaultMenu');
    if (m) m.classList.remove('open');
    kiRender();
    openModal('kiModal');
}

function kiInboxOeffnen() {
    kiRender();
    openModal('kiInboxModal');
}

async function kiVerbindungTrennen(clientId) {
    const v = kiVerbindungen.find(x => x.client_id === clientId);
    const ok = await window.mwlConfirm({
        title: L('Verbindung trennen?', 'Disconnect?'),
        text: L((v && v.client_name ? v.client_name : 'Der Assistent') + ' kann danach nichts mehr einwerfen, bis du ihn neu verbindest.',
                (v && v.client_name ? v.client_name : 'The assistant') + ' can no longer drop anything in until you connect it again.'),
        confirmText: L('Trennen', 'Disconnect'),
    });
    if (!ok) return;
    try {
        await window.vcKi.verbindungTrennen(clientId);
        kiVerbindungen = kiVerbindungen.filter(x => x.client_id !== clientId);
        showToast(L('Verbindung getrennt', 'Disconnected'), 'info');
    } catch (e) {
        showToast(L('Trennen fehlgeschlagen', 'Disconnecting failed'), 'error');
    }
    kiRender();
}

async function kiAdresseKopieren() {
    try {
        await navigator.clipboard.writeText(KI_MCP_URL);
        showToast(L('Adresse kopiert', 'Address copied'), 'success');
    } catch (e) {
        showToast(L('Kopieren nicht erlaubt', 'Copying not allowed'), 'error');
    }
}

function kiRenderEinrichten() {
    const body = document.getElementById('kiModalBody');
    if (!body) return;
    const facts =
        '<ul class="vc-facts">' +
        '<li>' + KI_ICON + '<span>' + L('Erzähl einem KI-Assistenten, was passiert ist. Er fragt nach, was fehlt, und legt einen Entwurf in diesen Briefkasten.',
            'Tell an AI assistant what happened. It asks about what is missing and drops a draft into this mailbox.') + '</span></li>' +
        '<li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg><span>' +
            L('Ohne deine Freigabe kann der Assistent nur Einträge und Kategorien anlegen. Der Server sieht nur verschlüsselte Entwürfe, aufschließen kann sie nur dieser Tresor. Lesen, ändern oder löschen geht erst, wenn du es ausdrücklich und befristet erlaubst.',
              'Without your permission the assistant can only add entries and categories. The server only sees encrypted drafts, and only this vault can open them. Reading, changing or deleting only works once you allow it explicitly and for a limited time.') + '</span></li>' +
        '<li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 12l2 2 4-4"></path><circle cx="12" cy="12" r="9"></circle></svg><span>' +
            L('Sobald du den Tresor öffnest, landet es als Eintrag im Heft, mit dem Vermerk „mit KI erfasst". Bearbeiten oder löschen kannst du ihn wie jeden anderen.',
              'As soon as you open the vault, it becomes an entry, marked "recorded with AI". You can edit or delete it like any other.') + '</span></li>' +
        '</ul>';
    const paste =
        '<div class="ki-paste-row"><div><p class="ki-sub">' + L('Ohne Verbindung', 'Without a connection') + '</p><p class="ki-small">' +
        L('Geht mit jedem Chat (auch Gemini) und ohne Konto: Vorlage in den Chat kopieren, Antwort hier einfügen.',
          'Works with any chat (Gemini too) and without an account: copy the template into the chat, paste the answer here.') + '</p></div>' +
        '<div class="ki-paste-actions"><button class="btn btn-sm" onclick="kiVorlageKopieren()">' + L('Vorlage kopieren', 'Copy template') + '</button>' +
        '<button class="btn btn-sm" onclick="kiEinfuegenOeffnen()">' + L('Antwort einfügen', 'Paste answer') + '</button></div></div>';

    // Der eine Knopf steht in jedem Zustand gleich da; was er nebenbei tun muss
    // (Briefkasten einschalten, alten Schluessel ersetzen), erledigt kiAgentKopieren.
    const knopf = '<div class="ki-copy-row">' + kiKopierKnopf('kiCopyModal') + '</div>' +
        '<p class="ki-small ki-copy-hint">' + L('Der Text sagt deinem Assistenten, wie er sich verbindet. Du bestätigst danach nur noch einmal mit deinem MyWorkLog-Konto.',
            'The text tells your assistant how to connect. Afterwards you only confirm once with your MyWorkLog account.') + '</p>';
    const selbst = '<details class="ki-self"><summary>' + L('Lieber selbst einrichten', 'Set it up yourself') + '</summary>' +
        '<div class="ki-url"><code>' + KI_MCP_URL + '</code><button class="btn btn-sm" onclick="kiAdresseKopieren()">' + L('Kopieren', 'Copy') + '</button></div>' +
        '<ol class="ki-steps">' +
            '<li><b>Claude</b> — ' + L('Einstellungen → Connectors → eigenen Connector hinzufügen, Adresse einfügen. Danach meldest du dich mit deinem MyWorkLog-Konto an und erlaubst den Zugriff.',
                'Settings → Connectors → add custom connector, paste the address. Then sign in with your MyWorkLog account and allow access.') + '</li>' +
            '<li><b>Claude Code</b> — <code>claude mcp add --transport http myworklog ' + KI_MCP_URL + '</code></li>' +
            '<li>' + L('Andere Apps mit MCP-Unterstützung: dieselbe Adresse als Remote-Server eintragen.', 'Other apps with MCP support: add the same address as a remote server.') + '</li>' +
        '</ol></details>';

    let teil = '';
    if (kiStatus === 'fehler') {
        teil = '<div class="vc-note">' + L('Der Briefkasten ist gerade nicht erreichbar. Prüf deine Verbindung und versuch es erneut.',
            'The mailbox cannot be reached right now. Check your connection and try again.') + '</div>' +
            '<div class="modal-footer"><button class="btn btn-cta" onclick="kiInboxAktualisieren()">' + L('Erneut versuchen', 'Try again') + '</button></div>';
    } else if (kiStatus !== 'an') {
        teil = knopf + selbst +
            (kiStatus === 'konto'
                ? '<div class="vc-note">' + L('Du bist auf diesem Gerät nicht angemeldet. Das macht nichts: Beim Verbinden fragt dein Assistent nach deinem MyWorkLog-Konto. Damit Entwürfe hier ankommen, melde dich danach auch hier an.',
                    'You are not signed in on this device. That is fine: your assistant asks for your MyWorkLog account when connecting. For drafts to arrive here, sign in here afterwards too.') +
                  ' <a href="' + L('/', '/en/') + '?cloud=login&amp;back=schatten-berichtsheft">' + L('Jetzt anmelden', 'Sign in now') + '</a></div>'
                : '') +
            (kiStatus === 'fremd'
                ? '<div class="vc-note">' + L('Der Briefkasten gehört zu einem früheren Tresor. Beim Kopieren wird er neu eingerichtet; liegende Entwürfe sind mit dem alten Schlüssel verschlossen und werden gelöscht.',
                    'The mailbox belongs to an earlier vault. Copying sets it up again; waiting drafts are locked with the old key and will be deleted.') + '</div>'
                : '');
    } else {
        teil = knopf + selbst +
            (kiVerbindungen.length
                ? '<p class="ki-sub">' + L('Verbundene Assistenten', 'Connected assistants') + '</p><ul class="ki-conn">' +
                    kiVerbindungen.map(v => '<li><span>' + escapeHtml(v.client_name || v.client_id) + '<small>' +
                        L(' seit ', ' since ') + formatDate(String(v.created_at || '').slice(0, 10)) + '</small></span>' +
                        '<button class="btn btn-sm" onclick="kiVerbindungTrennen(\'' + escapeHtml(v.client_id) + '\')">' + L('Trennen', 'Disconnect') + '</button></li>').join('') + '</ul>'
                : '') +
            kiRechteHtml() + kiProtokollHtml() +
            '<div class="modal-footer"><button class="btn btn-danger" onclick="kiAusschalten()">' + L('Ausschalten', 'Switch off') + '</button></div>';
    }
    body.innerHTML = '<p class="vc-lead">' + L('Halte Vorfälle fest, solange sie frisch sind: im Gespräch mit einem KI-Assistenten statt abends aus dem Gedächtnis.',
        'Record incidents while they are fresh: in a conversation with an AI assistant instead of from memory in the evening.') + '</p>' +
        facts + teil + paste;
}

// ── Abschnitt „Mehr Rechte" im KI-Fenster ────────────────────────────────
function kiSchalter(recht, name, desc, an) {
    return '<label class="sec-toggle ki-recht"><input type="checkbox"' + (an ? ' checked' : '') + ' onchange="kiRechtUmschalten(\'' + recht + '\', this.checked)">' +
        '<span class="sec-toggle-ui" aria-hidden="true"></span><span class="sec-toggle-txt"><span class="sec-toggle-name">' + name + '</span>' +
        '<span class="sec-toggle-desc">' + desc + '</span></span></label>';
}

function kiSegment(id, werte, aktiv, aufruf) {
    return '<div class="sec-seg" role="radiogroup" aria-labelledby="' + id + '">' + werte.map(([wert, text]) =>
        '<button type="button" class="basis-seg' + (wert === aktiv ? ' is-on' : '') + '" role="radio" aria-checked="' + (wert === aktiv) + '" onclick="' + aufruf(wert) + '">' + text + '</button>').join('') + '</div>';
}

// 🔴 Rechte gelten je MyWorkLog-KONTO. Am 12.12.2026 gab der Nutzer alle Rechte,
// der Browser war aber mit einem Zweitkonto angemeldet, der Claude-Connector mit
// dem Hauptkonto — der Assistent bekam „keine Rechte“, und nichts im Bild verriet,
// warum. Deshalb steht das Konto hier sichtbar; der Worker nennt seines ebenfalls.
function kiKontoHinweis() {
    if (!kiKontoMail) return '';
    return '<p class="ki-small ki-konto">' + L('Gilt nur für einen Assistenten, der mit diesem MyWorkLog-Konto verbunden ist: ',
        'Applies only to an assistant connected with this MyWorkLog account: ') +
        '<strong translate="no">' + escapeHtml(kiKontoMail) + '</strong></p>';
}

function kiRechteHtml() {
    const r = kiRechteAktiv() ? kiRechte : null;
    const tage = KI_FRISTEN.map(t => [t, t === 1 ? L('1 Tag', '1 day') : L(t + ' Tage', t + ' days')]);
    let html = '<section class="ki-rechte' + (r ? ' is-on' : '') + '" aria-labelledby="kiRechteH">' +
        '<div class="ki-rechte-head"><h3 class="sec-h" id="kiRechteH">' + L('Mehr Rechte', 'More rights') + '</h3>' +
        (r ? '<span class="ki-rechte-frist">' + L('bis ', 'until ') + kiZeit(r.bis) + '</span>' : '') + '</div>' +
        '<p class="ki-small">' + (r
            ? L('Danach erlischt alles von selbst, auch die Lesekopie auf dem Server.', 'After that everything ends by itself, including the reading copy on the server.')
            : L('Für eine begrenzte Zeit kannst du deinem Assistenten mehr erlauben. Jedes Recht fragt einzeln nach deiner Zustimmung.', 'For a limited time you can allow your assistant more. Each right asks for your consent separately.')) + '</p>' +
        kiKontoHinweis() +
        kiSchalter('lesen', L('Einträge lesen', 'Read entries'), L('Text, Datum, Kategorie, Schwere, Status. Anhänge nie.', 'Text, date, category, severity, status. Never attachments.'), r && r.lesen) +
        kiSchalter('aendern', L('Einträge ändern', 'Change entries'), L('Die alte Fassung bleibt im Verlauf, die Chronik vermerkt jede Änderung.', 'The old version stays in the history, the chain records every change.'), r && r.aendern) +
        kiSchalter('loeschen', L('Einträge löschen', 'Delete entries'), L('Gelöschtes liegt ' + KI_PAPIERKORB_TAGE + ' Tage im Papierkorb dieses Geräts.', 'Deleted entries stay in this device\'s bin for ' + KI_PAPIERKORB_TAGE + ' days.'), r && r.loeschen) +
        '<div class="sec-line"><span class="sec-line-lbl" id="kiFristLbl">' + (r ? L('Frist neu setzen', 'Reset period') : L('Gilt für', 'Valid for')) + '</span>' +
            kiSegment('kiFristLbl', tage, kiFristWahl, t => 'kiFristSetzen(' + t + ')') + '</div>';
    if (r && r.lesen) {
        html += '<div class="sec-line"><span class="sec-line-lbl" id="kiUmfangLbl">' + L('Lesbar sind', 'Readable') + '</span>' +
            kiSegment('kiUmfangLbl', [['alle', L('Alle', 'All')], ['90', L('90 Tage', '90 days')], ['30', L('30 Tage', '30 days')]], r.umfang || 'alle', w => 'kiUmfangSetzen(\'umfang\', \'' + w + '\')') + '</div>' +
            '<label class="sec-toggle"><input type="checkbox"' + (r.zeugen !== false ? ' checked' : '') + ' onchange="kiUmfangSetzen(\'zeugen\', this.checked)">' +
            '<span class="sec-toggle-ui" aria-hidden="true"></span><span class="sec-toggle-txt"><span class="sec-toggle-name">' + L('Zeugen mitgeben', 'Include witnesses') + '</span>' +
            '<span class="sec-toggle-desc">' + L('Namen anderer Leute gehen sonst nicht an deinen Assistenten.', 'Otherwise other people\'s names are not sent to your assistant.') + '</span></span></label>' +
            '<p class="ki-small ki-kopie-stand">' + (kiKopieStand
                ? L('Lesekopie aktualisiert ', 'Reading copy updated ') + kiZeit(kiKopieStand) + L('. Sie folgt jeder Änderung, solange der Tresor offen ist.', '. It follows every change while the vault is open.')
                : L('Die Lesekopie wird gerade angelegt.', 'The reading copy is being created.')) + '</p>';
    }
    if (r) html += '<div class="ki-rechte-weg"><button type="button" class="btn btn-sm" onclick="kiAlleEntziehen()">' + L('Alle Rechte entziehen', 'Remove all rights') + '</button></div>';
    return html + '</section>';
}

const KI_LOG_ART = {
    angelegt: () => L('Angelegt', 'Added'), geaendert: () => L('Geändert', 'Changed'), geloescht: () => L('Gelöscht', 'Deleted'),
    abgelehnt: () => L('Abgelehnt', 'Declined'), wiederhergestellt: () => L('Zurückgeholt', 'Restored'),
    recht: () => L('Freigabe', 'Permission'), abgelaufen: () => L('Abgelaufen', 'Expired'),
};

function kiProtokollHtml() {
    if (!kiLog) return '';
    const grenze = KI_PAPIERKORB_TAGE * 86400000;
    let html = '';
    if (kiLog.papierkorb.length) {
        html += '<section class="ki-korb" aria-labelledby="kiKorbH"><h3 class="sec-h" id="kiKorbH">' + L('Papierkorb', 'Bin') + '</h3><ul class="ki-list">' +
            kiLog.papierkorb.slice().reverse().map(x => {
                const t = String(x.entry.text || '');
                return '<li class="ki-item"><p class="ki-item-meta">' + L('Gelöscht ', 'Deleted ') + kiZeit(x.geloeschtAm) +
                    (x.client ? L(' von ', ' by ') + escapeHtml(x.client) : '') + L(' · bleibt bis ', ' · kept until ') + formatDate(new Date(Date.parse(x.geloeschtAm) + grenze).toISOString().slice(0, 10)) + '</p>' +
                    '<p class="ki-item-text" translate="no">' + escapeHtml(t.length > 160 ? t.slice(0, 160) + ' …' : t) + '</p>' +
                    (x.grund ? '<p class="ki-item-meta" translate="no">' + L('Grund: ', 'Reason: ') + escapeHtml(x.grund) + '</p>' : '') +
                    '<div class="ki-item-actions"><button class="btn btn-sm" onclick="kiWiederherstellen(\'' + escapeHtml(x.entry.id) + '\')">' + L('Wiederherstellen', 'Restore') + '</button></div></li>';
            }).join('') + '</ul></section>';
    }
    const log = kiLog.protokoll.slice(-8).reverse();
    if (log.length) {
        html += '<section class="ki-log-wrap" aria-labelledby="kiLogH"><h3 class="sec-h" id="kiLogH">' + L('Was der Assistent getan hat', 'What the assistant did') + '</h3><ol class="ki-log">' +
            log.map(x => '<li class="ki-log-' + escapeHtml(x.art) + '"><span class="ki-log-art">' + (KI_LOG_ART[x.art] ? KI_LOG_ART[x.art]() : escapeHtml(x.art)) + '</span>' +
                '<span class="ki-log-text" translate="no">' + escapeHtml(x.text || '') + '</span>' +
                '<time class="ki-log-zeit" datetime="' + escapeHtml(x.ts) + '">' + kiZeit(x.ts) + '</time></li>').join('') +
            '</ol><p class="ki-small">' + L('Das Protokoll bleibt auf diesem Gerät und verschlüsselt.', 'This log stays on this device, encrypted.') + '</p></section>';
    }
    return html;
}

function kiRenderInbox() {
    const body = document.getElementById('kiInboxModalBody');
    if (!body) return;
    if (!kiEntwuerfe.length) {
        body.innerHTML = '<p class="vc-lead">' + L('Keine Entwürfe. Sobald ein verbundener Assistent etwas einwirft, liegt es hier.', 'No drafts. As soon as a connected assistant drops something in, it shows up here.') + '</p>';
        return;
    }
    body.innerHTML = '<ul class="ki-list">' + kiEntwuerfe.map(e => {
        const wann = new Date(e.created_at).toLocaleString(mwlLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        if (e.fehler) {
            return '<li class="ki-item ki-item--kaputt"><p class="ki-item-meta">' + wann + '</p><p class="ki-item-text">' +
                L('Dieser Entwurf lässt sich nicht entschlüsseln.', 'This draft cannot be decrypted.') + '</p>' +
                '<div class="ki-item-actions"><button class="btn btn-sm" onclick="kiEntwurfVerwerfen(\'' + e.id + '\')">' + L('Verwerfen', 'Discard') + '</button></div></li>';
        }
        const d = e.daten;
        const cat = getCategory(d.kategorie);
        const vorschau = d.beschreibung.length > 220 ? d.beschreibung.slice(0, 220) + ' …' : d.beschreibung;
        return '<li class="ki-item">' +
            '<div class="ki-item-head"><span class="entry-category"><span class="cat-icon">' + categoryIcon(cat) + '</span><span translate="no">' + escapeHtml(cat.label) + '</span></span>' +
            '<span class="entry-severity sev-' + d.schwere + '">' + (SEVERITY_LABELS[d.schwere] || d.schwere) + '</span></div>' +
            '<p class="ki-item-meta">' + (d.datum ? L('Passiert ', 'Happened ') + formatDate(d.datum) + ' · ' : '') + L('eingeworfen ', 'dropped in ') + wann +
                (d.client ? ' · ' + L('laut Client: ', 'client says: ') + escapeHtml(d.client) : '') + '</p>' +
            '<p class="ki-item-text" translate="no">' + escapeHtml(vorschau) + '</p>' +
            '<div class="ki-item-actions">' +
                '<button class="btn btn-sm btn-cta" onclick="kiEntwurfOeffnen(\'' + e.id + '\')">' + L('Prüfen und übernehmen', 'Review and keep') + '</button>' +
                '<button class="btn btn-sm" onclick="kiEntwurfVerwerfen(\'' + e.id + '\')">' + L('Verwerfen', 'Discard') + '</button>' +
            '</div></li>';
    }).join('') + '</ul>' +
    '<p class="ki-small">' + L('Nicht übernommene Entwürfe werden nach 30 Tagen gelöscht.', 'Drafts not kept are deleted after 30 days.') + '</p>';
}

function kiRenderLeiste() {
    const el = document.getElementById('kiInbox');
    if (!el) return;
    const n = kiEntwuerfe.length;
    if (kiStatus !== 'an' || !n) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '<span class="ki-inbox-ico">' + KI_ICON + '</span>' +
        '<span class="ki-inbox-text">' + (n === 1
            ? L('Ein Entwurf wartet auf deine Prüfung', 'One draft is waiting for your review')
            : L(n + ' Entwürfe warten auf deine Prüfung', n + ' drafts are waiting for your review')) + '</span>' +
        '<button class="btn btn-sm" onclick="kiInboxOeffnen()">' + L('Ansehen', 'View') + '</button>';
}

function kiRenderMenue() {
    const st = document.getElementById('kiMenuState');
    if (!st) return;
    const an = kiStatus === 'an';
    st.textContent = an ? (kiEntwuerfe.length ? String(kiEntwuerfe.length) : L('An', 'On')) : L('Aus', 'Off');
    st.classList.toggle('is-on', an);
}

function kiRender() {
    kiRenderMenue();
    kiRenderBanner();
    kiRenderLeiste();
    kiRenderEinrichten();
    kiRenderInbox();
}

// Neu holen, wenn man vom Chat zurueck in den Tab kommt — genau dann liegt
// meist ein frischer Entwurf da. Hoechstens alle 20 s, und nur bei offenem Tresor.
let kiLetzterAbruf = 0;
document.addEventListener('visibilitychange', () => {
    if (document.hidden || kiStatus !== 'an' || !derivedKey) return;
    if (Date.now() - kiLetzterAbruf < 20000) return;
    kiLetzterAbruf = Date.now();
    kiEntwuerfeHolen().then(kiRender).catch(() => {});
});

kiModalsAnlegen();
