// Mitlesen im Berichtsheft-Assistenten (02.12.2026): der Chat schickt `X-MWL-Stream: 1`,
// der Worker antwortet mit text/event-stream (delta / neustart / fertig), und die Antwort
// erscheint, waehrend sie geschrieben wird.
//
//   node tools/ais-chat-strom.test.mjs
//
// Festgehalten wird, was dabei schiefgehen kann:
//  - Halbes JSON: "antwort" muss schon lesbar sein, bevor das Anfuehrungszeichen zu ist;
//    ein halbes Escape am Ende darf nicht als Muell erscheinen.
//  - Ein Tag erscheint erst, wenn sein Objekt geschlossen ist (sonst springt er).
//  - `fertig` traegt die Antwort des alten Wegs + die X-MWL-Koepfe; denken() laeuft darauf
//    UNVERAENDERT weiter (Stufe, Kontingent kommen aus den Koepfen in fertig).
//  - Bricht der Stream ab, fragt denken() GENAU EINMAL ohne Stream nach.
//  - Ohne TextDecoder/ReadableStream (alte Browser, die Test-Sandbox der anderen Tests)
//    geht der Kopf gar nicht erst raus.
import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { ladeEngine, pruefrahmen } from './berichtsheft-laden.mjs';

const t = pruefrahmen();
const CHAT = readFileSync(new URL('../Assets/js/berichtsheft/ais-chat.js', import.meta.url), 'utf8').split('\r\n').join('\n');
const CSS = readFileSync(new URL('../Assets/css/berichtsheft/ai-chat.css', import.meta.url), 'utf8').split('\r\n').join('\n');

let fetchImpl = async () => { throw new Error('kein fetch erwartet'); };
function frisch(mitStrom = true) {
    const e = ladeEngine({
        fetchImpl: (...a) => fetchImpl(...a),
        globals: mitStrom ? { AbortController, TextDecoder, ReadableStream, Response, Headers } : { AbortController },
    });
    runInContext(CHAT, e.sandbox, { filename: 'ais-chat.js' });
    e.AIStudio.init();
    e.sandbox.getWeekNumber = () => 49;
    e.AIStudio.konfigSetzen({ beruf: 'sysadmin', lehrjahr: 2, umfang: 'mittel', form: 'stichpunkte' });
    return { e, I: e.sandbox.AISChat._intern, C: e.CLOUD };
}

// ── 1. Halbes JSON lesen ────────────────────────────────────────────────
t.gruppe('teilAntwort: halbes Modell-JSON');
{
    const { I } = frisch();
    const ganz = JSON.stringify({
        antwort: 'Montag steht drin: "Server" gepatcht.\nDanach Mittag. Grüße ä',
        einstellungen: {},
        days: [
            { day: 'Montag', entries: ['Server {neu} gepatcht', 'Backups geprüft'], schule: false, thema: '', status: '' },
            { day: 'Dienstag', entries: ['Tickets bearbeitet'], schule: false, thema: '', status: '' },
        ],
    });
    // Wie ein Modell, das \u-Escapes schreibt (manche tun das fuer Umlaute).
    const mitU = ganz.replace('ä', String.fromCharCode(92) + 'u00e4');
    const kandidaten = [];
    for (let n = 0; n <= mitU.length; n++) kandidaten.push(I.teilAntwort(mitU.slice(0, n)));
    t.ok(kandidaten.length > 100, 'es gibt ueberhaupt Teilstaende zu pruefen', String(kandidaten.length));
    const voll = kandidaten[kandidaten.length - 1];
    t.ok(voll.antwort === 'Montag steht drin: "Server" gepatcht.\nDanach Mittag. Grüße ä' && voll.antwortFertig, 'ganzer Text: antwort mit Escapes korrekt und als fertig erkannt', JSON.stringify(voll.antwort));
    t.ok(voll.days.length === 2 && voll.days[0].entries[0] === 'Server {neu} gepatcht', 'ganzer Text: beide Tage, Klammer im String stoert nicht');
    // Jeder Teilstand ist ein Praefix des Endtexts — nie ein halbes Escape, nie ein Backslash.
    const schlecht = kandidaten.filter(k => !voll.antwort.startsWith(k.antwort) || k.antwort.includes(String.fromCharCode(92)));
    t.ok(schlecht.length === 0, 'jeder Teilstand von antwort ist Praefix des Endtexts (kein halbes Escape)', schlecht.slice(0, 2).map(k => JSON.stringify(k.antwort)).join(' | '));
    const wachsend = kandidaten.filter(k => k.antwort).length;
    t.ok(wachsend > 40, 'antwort erscheint schon, bevor sie fertig ist', String(wachsend));
    const halbFertig = kandidaten.find(k => k.antwort.length > 5 && !k.antwortFertig);
    t.ok(!!halbFertig, 'Gegenprobe: es gibt Staende mit offener antwort (antwortFertig false)');
    // Tage nur geschlossen: die Zahl springt genau an den schliessenden Klammern.
    const ersterTag = kandidaten.findIndex(k => k.days.length === 1);
    // Nicht das erste '}' nach "Montag" — das steht in "Server {neu} gepatcht" (im String).
    const zuMontag = mitU.indexOf('"status":""}', mitU.indexOf('"Montag"')) + '"status":""}'.length;
    t.ok(ersterTag === zuMontag, 'Montag erscheint genau mit seiner schliessenden Klammer', ersterTag + ' vs ' + zuMontag);
    t.ok(kandidaten.slice(0, zuMontag).every(k => k.days.length === 0), 'vorher kein halber Tag');

    t.ok(I.teilAntwort('```json\n{"antwort": "Hallo').antwort === 'Hallo', 'Code-Zaun davor stoert nicht');
    t.ok(I.teilAntwort('{"days":[{"day":"Montag","entries":[]}],"antwort":"Zuletzt"}').antwort === 'Zuletzt', 'antwort hinter days wird gefunden');
    t.ok(I.teilAntwort('{"antwort": 5}').antwort === '', 'antwort kein String → leer, kein Absturz');
    t.ok(I.teilAntwort('Ich schreibe dir gleich').antwort === '', 'Prosa ohne JSON → nichts zeigen');
    const halbU = I.teilAntwort('{"antwort":"a' + String.fromCharCode(92) + 'u00');
    t.ok(halbU.antwort === 'a', 'halbes \\u-Escape am Ende wird weggelassen', JSON.stringify(halbU.antwort));
}

// ── 2. SSE lesen ────────────────────────────────────────────────────────
const sseRes = (bloecke, kopf = {}) => {
    const enc = new TextEncoder();
    const roh = bloecke.join('');
    // In kleine Stuecke schneiden, mitten durch Ereignisse und UTF-8-Zeichen.
    const bytes = enc.encode(roh);
    const stuecke = [];
    for (let i = 0; i < bytes.length; i += 7) stuecke.push(bytes.slice(i, i + 7));
    return new Response(new ReadableStream({ start(c) { stuecke.forEach(s => c.enqueue(s)); c.close(); } }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream', ...kopf } });
};
const ev = (name, daten) => 'event: ' + name + '\ndata: ' + JSON.stringify(daten) + '\n\n';
const ANTWORT = JSON.stringify({ antwort: 'Montag ist eingetragen: Server gepatcht.', einstellungen: {}, days: [{ day: 'Montag', entries: ['Server gepatcht'], schule: false, thema: '', status: '' }] });
const GEMINI = { candidates: [{ content: { parts: [{ text: ANTWORT }], role: 'model' }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 }, modelVersion: 'x' };
const KOPF = { 'x-mwl-stufe': 'schnell', 'x-mwl-kontingent': '1200/100000', 'x-mwl-schnell': '1200/40000' };
const fertigEv = ev('fertig', { status: 200, json: GEMINI, kopf: KOPF });
const deltas = (text, n = 9) => { const a = []; for (let i = 0; i < text.length; i += n) a.push(ev('delta', { t: text.slice(i, i + n) })); return a; };

t.gruppe('streamLesen: SSE in Stuecken');
{
    const { I } = frisch();
    const staende = [];
    const res = await I.streamLesen(sseRes([': warte\n\n', ...deltas('{"antwort": "Erst falsch'), ev('neustart', {}), ...deltas(ANTWORT), fertigEv]), (s) => staende.push(s));
    t.ok(staende.length > 5, 'beiStrom wird je Stueck gerufen', String(staende.length));
    const iNeu = staende.indexOf(null);
    t.ok(iNeu > 0 && staende.slice(0, iNeu).some(s => s.antwort.startsWith('Erst')), 'neustart ruft beiStrom(null), davor stand der verworfene Text');
    t.ok(staende.slice(iNeu + 1).every(s => !s.antwort.startsWith('Erst')), 'nach neustart nichts mehr vom verworfenen Text');
    t.ok(staende[staende.length - 1].antwort === 'Montag ist eingetragen: Server gepatcht.', 'letzter Stand = ganze antwort');
    t.ok(res.status === 200 && res.headers.get('X-MWL-Stufe') === 'schnell', 'Response aus fertig: Status und Koepfe (Gross/klein egal)');
    const j = await res.json();
    t.ok(JSON.stringify(j) === JSON.stringify(GEMINI), 'Response-Body = JSON des alten Wegs, unveraendert');
    let warf = '';
    try { await I.streamLesen(sseRes(deltas(ANTWORT)), () => { }); } catch (e) { warf = e.message; }
    t.ok(warf === 'strom', 'Stream ohne fertig → Fehler (denken() fragt dann ohne Stream nach)', warf);
}

// ── 3. denken() mit Stream ──────────────────────────────────────────────
t.gruppe('denken(): Kopf, Mitlesen, unveraenderter Rest');
{
    const { I, C } = frisch();
    C.Stufe.set('schnell');
    const aufrufe = [];
    fetchImpl = async (url, init) => { aufrufe.push({ url, kopf: init.headers }); return sseRes([...deltas(ANTWORT), fertigEv]); };
    const staende = [];
    const obj = await I.denken('Montag Server gepatcht', '', (s) => staende.push(s));
    t.ok(aufrufe.length === 1 && aufrufe[0].kopf['X-MWL-Stream'] === '1' && aufrufe[0].kopf['X-MWL-Art'] === 'chat', 'ein Aufruf, mit X-MWL-Stream: 1 und X-MWL-Art: chat');
    t.ok(staende.some(s => s && s.antwort && s.antwort.length < obj.antwort.length), 'antwort erschien in Teilen, bevor sie fertig war');
    t.ok(obj.antwort === 'Montag ist eingetragen: Server gepatcht.' && obj.days.length === 1, 'Ergebnis wie beim alten Weg');
    t.ok(C.Stufe.zuletzt === 'schnell', 'Stufe aus den Koepfen in fertig gelesen', String(C.Stufe.zuletzt));
    const k = C.Kontingent.stand();
    t.ok(!!k && k.verbraucht === 1200, 'Kontingent aus den Koepfen in fertig gelesen', JSON.stringify(k));
}
{
    const { I } = frisch();
    const aufrufe = [];
    fetchImpl = async (url, init) => {
        aufrufe.push(init.headers);
        if (aufrufe.length === 1) return sseRes(deltas(ANTWORT).slice(0, 3));   // bricht ab, kein fertig
        return new Response(JSON.stringify(GEMINI), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const staende = [];
    const obj = await I.denken('Montag Server gepatcht', '', (s) => staende.push(s));
    t.ok(aufrufe.length === 2 && aufrufe[0]['X-MWL-Stream'] === '1' && !('X-MWL-Stream' in aufrufe[1]), 'Abbruch → genau EIN zweiter Aufruf, ohne Stream-Kopf', aufrufe.length + '');
    t.ok(staende[staende.length - 1] === null, 'vor dem Nachfragen wird die Anzeige zurueckgesetzt');
    t.ok(obj.antwort.startsWith('Montag ist eingetragen'), 'Ergebnis kommt aus dem zweiten Aufruf');
}
{
    const { I, C } = frisch();
    let n = 0;
    fetchImpl = async () => { n++; return new Response(JSON.stringify({ error: 'leer', kontingent: true }), { status: 429, headers: { 'Content-Type': 'application/json' } }); };
    let warf = '';
    try { await I.denken('hallo', '', () => { }); } catch (e) { warf = e.message; }
    t.ok(warf === 'limit' && n === 1, 'Fehler-JSON trotz Stream-Kopf: alter Weg (limit), kein zweiter Aufruf', warf + ' ' + n);
    t.ok(C.Kontingent.stand() && C.Kontingent.stand().erschoepft, 'Kontingent als erschoepft gemerkt');
}
{
    const { I } = frisch(false);
    const aufrufe = [];
    fetchImpl = async (url, init) => {
        aufrufe.push(init.headers);
        const body = GEMINI;
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, clone() { return this; } };
    };
    t.ok(I.streamFaehig() === false, 'Sandbox ohne TextDecoder/ReadableStream: nicht stream-faehig');
    await I.denken('hallo', '', () => { });
    t.ok(aufrufe.length === 1 && !('X-MWL-Stream' in aufrufe[0]), 'ohne Faehigkeit geht der Kopf nicht raus');
    const { I: I2 } = frisch();
    aufrufe.length = 0;
    await I2.denken('hallo', '');
    t.ok(aufrufe.length === 1 && !('X-MWL-Stream' in aufrufe[0]), 'ohne beiStrom (andere Aufrufer) kein Kopf');
}

// ── 4. Anzeige ──────────────────────────────────────────────────────────
t.gruppe('Anzeige der Blase');
{
    const { I } = frisch();
    const h = I.stromHTML({ antwort: '**Montag** steht <b>drin', tage: [{ index: 0, entries: ['Server gepatcht'], isSchoolDay: false, schoolTopic: '', dayStatus: '' }] });
    t.ok(h.includes('is-tippt') && h.includes('is-strom'), 'ersetzt die Warte-Blase (gleiche Klasse is-tippt)');
    t.ok(!h.includes('<b>drin') && h.includes('&lt;b&gt;'), 'Modelltext wird escaped');
    // BHText (Fett, Listen) laedt diese Sandbox nicht — gleiche Darstellung heisst: derselbe Helfer.
    t.ok(CHAT.includes("eintragHtml(st.antwort.slice(0, 600))") && CHAT.includes("(n.text ? '<p class=\"aic-text\">' + eintragHtml(n.text)"), 'Mitlesen und fertige Antwort nutzen denselben Helfer (eintragHtml)');
    t.ok(h.includes('aic-tag') && h.includes('Server gepatcht'), 'fertiger Tag in Kartenform');
    t.ok(/\.aic-n\.is-strom\s*\{\s*animation:\s*none/.test(CSS), 'CSS: kein Einblenden je Stueck (sonst Flackern)');
    t.ok(/prefers-reduced-motion[^}]*\{\s*\.aic-strom-feder\s*\{\s*animation:\s*none/.test(CSS), 'CSS: Schreibmarke ruht bei reduzierter Bewegung');
}

t.abschluss('ais-chat-strom');
