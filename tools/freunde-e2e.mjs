// Live-Durchlauf „Freunde einladen“ gegen die ECHTE Supabase, mit den zwei Testkonten.
//
// Bewusst KEIN *.test.mjs: braucht Netz, Passwoerter und dazwischen SQL-Schritte. Erst ausfuehren,
// wenn 003_freunde.sql live ist (sonst Ausstieg mit Code 2, ohne etwas anzulegen).
// Passwoerter wie bei b2b-e2e.mjs aus B2B_E2E_TRAINER_PW / B2B_E2E_AZUBI_PW.
//
//   node tools/freunde-e2e.mjs rechte      Rechte + Ablehnungen, die alte Konten erreichen
//   (SQL: jung)                            Azubi-Konto kuenstlich eine Stunde alt
//   node tools/freunde-e2e.mjs annehmen    Azubi nimmt den Code des Ausbilders an
//   (SQL: tag2)                            Annahme um einen Tag zurueckdatieren
//   node tools/freunde-e2e.mjs fertig      zweiter Tag, Gutschriften, Aktivieren, Pass am Worker
//   (SQL: weg)                             aufraeumen, IMMER, auch nach einem Abbruch
//   node tools/freunde-e2e.mjs sql <name>  gibt den SQL-Schritt aus (jung | tag2 | weg | kontrolle)
//
// Aufraeumen geht nur per SQL: die Tabellen liegen in `private`, kein Client kommt daran, und genau
// das prueft `rechte`. Der Ausbilder wirbt, der Azubi ist der Freund.

import { readFileSync } from 'node:fs';

const cfg = readFileSync(new URL('../config/supabase-config.js', import.meta.url), 'utf8');
const BASE = cfg.match(/URL:\s*'([^']+)'/)[1];
const ANON = cfg.match(/ANON_KEY:\s*'([^']+)'/)[1];
const PROXY = 'https://ai-proxy.myworklog.de';
const TRAINER = 'e2e-trainer@b2b-test.invalid', AZUBI = 'e2e-azubi@b2b-test.invalid';
const FUNKTIONEN = { freund_stand: {}, freund_annehmen: { p_code: 'AAAAAAAA' }, freund_tag: {}, freund_aktivieren: { p_bonus: '00000000-0000-4000-8000-000000000000' } };

const TEST = `(select id from auth.users where email in ('${TRAINER}', '${AZUBI}'))`;
const SQL = {
    jung: `update auth.users set created_at = now() - interval '1 hour' where email = '${AZUBI}' returning created_at;`,
    tag2: `update private.freund_einladungen set tag1 = tag1 - 1, gebunden_am = gebunden_am - interval '1 day'
 where geworben = (select id from auth.users where email = '${AZUBI}') and tag2 is null returning tag1, gebunden_am;`,
    weg: `delete from private.pass_bonus where user_id in ${TEST};
delete from private.freund_einladungen where werber in ${TEST} or geworben in ${TEST};
delete from private.freund_codes where user_id in ${TEST};
update auth.users set created_at = '2026-09-07 12:57:53.466882+00' where email = '${AZUBI}';`,
    kontrolle: `select (select count(*) from private.pass_bonus where user_id in ${TEST}) bonus,
 (select count(*) from private.freund_einladungen where werber in ${TEST} or geworben in ${TEST}) einladungen,
 (select count(*) from private.freund_codes where user_id in ${TEST}) codes,
 (select created_at from auth.users where email = '${AZUBI}') azubi_angelegt;`,
};

const schritt = process.argv[2] || 'rechte';
if (schritt === 'sql') {
    if (!SQL[process.argv[3]]) { console.log('sql <' + Object.keys(SQL).join(' | ') + '>'); process.exit(1); }
    console.log(SQL[process.argv[3]]);
    process.exit(0);
}
if (!['rechte', 'annehmen', 'fertig'].includes(schritt)) { console.log('Schritt: rechte | annehmen | fertig | sql <name>'); process.exit(1); }
if (!process.env.B2B_E2E_TRAINER_PW || !process.env.B2B_E2E_AZUBI_PW) {
    console.log('uebersprungen: B2B_E2E_TRAINER_PW und/oder B2B_E2E_AZUBI_PW nicht gesetzt.');
    process.exit(2);
}

let gut = 0, fehl = 0;
function ok(bed, name, zusatz) {
    if (bed) { gut++; console.log('  ok   ' + name); }
    else { fehl++; console.log('  FEHL ' + name + (zusatz === undefined ? '' : '  ' + JSON.stringify(zusatz).slice(0, 300))); }
}
async function login(email, password) {
    const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    const j = await r.json();
    if (!j.access_token) throw new Error(`Login ${email}: ${j.error_description || j.msg || r.status}`);
    return { tok: j.access_token, id: j.user.id };
}
async function rpc(tok, name, args) {
    const r = await fetch(`${BASE}/rest/v1/rpc/${name}`, {
        method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
}
const tageBis = (iso) => (new Date(iso).getTime() - Date.now()) / 86400000;

// Nichts ausfuehren, was es noch nicht gibt: 404 PGRST202 = Funktion unbekannt.
const probe = await rpc(ANON, 'freund_stand', {});
if (probe.status === 404) { console.log('003_freunde.sql ist noch nicht live, nichts ausgefuehrt.'); process.exit(2); }

console.log('Freunde einladen gegen ' + BASE + ', Schritt ' + schritt + '\n');
const tr = await login(TRAINER, process.env.B2B_E2E_TRAINER_PW);
const az = await login(AZUBI, process.env.B2B_E2E_AZUBI_PW);

const stand = async (k) => (await rpc(k.tok, 'freund_stand')).body;
// Der Werber darf nichts erfahren, was den Freund benennt, und umgekehrt.
function ohnePerson(s, fremd, wer) {
    const t = JSON.stringify(s);
    ok(!t.includes('@') && !t.includes(fremd.id) && !/"(name|email|user_id|werber|geworben)":/.test(t), wer + ': keine Namen, Adressen oder Konto-Ids der anderen Seite', s);
}

if (schritt === 'rechte') {
    for (const [f, a] of Object.entries(FUNKTIONEN)) {
        const r = await rpc(ANON, f, a);
        ok((r.status === 401 || r.status === 403) && r.body?.code === '42501', `${f}: ohne Anmeldung gesperrt`, r);
    }
    for (const t of ['freund_codes', 'freund_einladungen', 'pass_bonus', 'freund_geheimnis']) {
        const h = { apikey: ANON, Authorization: 'Bearer ' + tr.tok };
        const a = await fetch(`${BASE}/rest/v1/${t}?select=*`, { headers: h });
        const b = await fetch(`${BASE}/rest/v1/${t}?select=*`, { headers: { ...h, 'Accept-Profile': 'private' } });
        ok(a.status === 404 && b.status === 406, `Tabelle ${t} ist ueber die API nicht erreichbar`, [a.status, b.status]);
    }
    const lesen = await rpc(tr.tok, 'pass_dienst_lesen', { p_schluessel: 'x'.repeat(40), p_user: tr.id });
    ok(lesen.status >= 400, 'pass_dienst_lesen bleibt fuer angemeldete Konten gesperrt', lesen);
    const lesenAnon = await rpc(ANON, 'pass_dienst_lesen', { p_schluessel: 'x'.repeat(40), p_user: tr.id });
    ok(lesenAnon.status >= 400 && lesenAnon.body?.message === 'kein Zugriff', 'pass_dienst_lesen ohne richtigen Schluessel: kein Zugriff', lesenAnon);

    const [s1, s2] = await Promise.all([stand(tr), stand(tr)]);
    const s3 = await stand(az);
    ok(s1?.ok === true && /^[A-HJKMNP-Z2-9]{8}$/.test(s1.code || ''), 'Stand liefert einen Code aus dem Alphabet ohne I, L, O, 0, 1', s1);
    ok(s1?.code && s1.code === s2?.code, 'zwei gleichzeitige Aufrufe ergeben denselben Code', [s1?.code, s2?.code]);
    ok(s3?.code && s3.code !== s1?.code, 'jedes Konto hat seinen eigenen Code');
    ok(Array.isArray(s1?.freunde) && s1.freunde.length === 0 && s1.praemien_30 === 0 && s1.praemien_max === 4 && s1.guthaben_tage === 0 && !s1.bonus_bis,
        'leerer Anfangsstand', s1);

    const eigen = await rpc(az.tok, 'freund_annehmen', { p_code: s3?.code });
    ok(eigen.body?.ok === false && ['selbst', 'alt'].includes(eigen.body.grund), 'der eigene Code geht nicht', eigen);
    const alt = await rpc(az.tok, 'freund_annehmen', { p_code: s1?.code });
    ok(alt.body?.ok === false && alt.body.grund === 'alt', 'ein altes Konto kann nicht eingeladen werden', alt);
    for (const c of ['ZZZZZZZZ', '', '%', '<b>', null, 'A'.repeat(5000)]) {
        const r = await rpc(az.tok, 'freund_annehmen', { p_code: c });
        ok(r.status === 200 && r.body?.ok === false, 'unbrauchbarer Code wird sauber abgelehnt: ' + String(c).slice(0, 12), r);
    }
    const tag = await rpc(az.tok, 'freund_tag');
    ok(tag.body?.ok === true && tag.body.zustand === 'keine', 'ohne Einladung zaehlt kein Tag', tag);
    const akt = await rpc(az.tok, 'freund_aktivieren', FUNKTIONEN.freund_aktivieren);
    ok(akt.body?.ok === false && akt.body.grund === 'weg', 'eine erfundene Gutschrift laesst sich nicht aktivieren', akt);
    console.log('\nWeiter: SQL-Schritt „jung“, dann: annehmen');
}

if (schritt === 'annehmen') {
    const codeTr = (await stand(tr))?.code, codeAz = (await stand(az))?.code;
    const eigen = await rpc(az.tok, 'freund_annehmen', { p_code: codeAz });
    ok(eigen.body?.grund === 'selbst', 'junges Konto: der eigene Code wird als eigener erkannt', eigen);
    // fuenf gleichzeitig: genau eine Zuordnung, keine 500
    const viele = await Promise.all(Array.from({ length: 5 }, () => rpc(az.tok, 'freund_annehmen', { p_code: codeTr })));
    ok(viele.every(r => r.status === 200), 'fuenf gleichzeitige Annahmen: kein Serverfehler', viele.map(r => r.status));
    const ja = viele.filter(r => r.body?.ok === true);
    ok(ja.length === 5 && ja.every(r => r.body.tage === 1 && r.body.zustand === 'wartet'), 'alle fuenf sehen dieselbe angenommene Einladung', viele.map(r => r.body));
    ok(ja[0]?.body.tage === 1 && Math.abs(tageBis(ja[0].body.frist) - 14) < 1.1, 'Tag 1 zaehlt sofort, Frist 14 Tage', ja[0]?.body);
    const nochmal = await rpc(az.tok, 'freund_annehmen', { p_code: codeTr });
    ok(nochmal.body?.ok === true && nochmal.body.tage === 1 && nochmal.body.gezaehlt === true, 'derselbe Link noch einmal: Stand statt Absage, kein zweiter Tag', nochmal);
    const kreis = await rpc(tr.tok, 'freund_annehmen', { p_code: codeAz });
    ok(kreis.body?.ok === false, 'der Werber kann sich nicht vom Freund einladen lassen', kreis);
    const heute = await Promise.all([rpc(az.tok, 'freund_tag'), rpc(az.tok, 'freund_tag'), rpc(az.tok, 'freund_tag')]);
    ok(heute.every(r => r.body?.zustand === 'wartet' && r.body.tage === 1), 'dreimal am selben Tag bleibt ein Tag', heute.map(r => r.body));
    const sTr = await stand(tr), sAz = await stand(az);
    ok(sTr?.freunde?.length === 1 && sTr.freunde[0].zustand === 'wartet' && sTr.guthaben_tage === 0, 'der Werber sieht genau eine wartende Einladung', sTr);
    ok(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(sTr?.freunde?.[0]?.seit || ''), 'der Werber sieht nur das Datum, keine Uhrzeit', sTr?.freunde);
    ok(sAz?.eingeladen?.zustand === 'wartet' && sAz.guthaben_tage === 0, 'der Freund sieht seinen Fortschritt', sAz);
    ohnePerson(sTr, az, 'Werber'); ohnePerson(sAz, tr, 'Freund');
    console.log('\nWeiter: SQL-Schritt „tag2“, dann: fertig');
}

if (schritt === 'fertig') {
    const viele = await Promise.all(Array.from({ length: 6 }, () => rpc(az.tok, 'freund_tag')));
    ok(viele.every(r => r.status === 200 && r.body?.zustand === 'fertig'), 'zweiter Tag, sechs gleichzeitig: fertig, kein Serverfehler', viele.map(r => r.body));
    let sTr = await stand(tr), sAz = await stand(az);
    ok(sAz?.gutschriften?.length === 1 && sAz.gutschriften[0].tage === 7 && sAz.gutschriften[0].grund === 'eingeladen', 'Freund: genau EINE Gutschrift ueber 7 Tage', sAz?.gutschriften);
    ok(sTr?.gutschriften?.length === 1 && sTr.gutschriften[0].tage === 7 && sTr.gutschriften[0].grund === 'geworben' && sTr.praemien_30 === 1,
        'Werber: genau EINE Gutschrift ueber 7 Tage', sTr);
    ohnePerson(sTr, az, 'Werber'); ohnePerson(sAz, tr, 'Freund');
    ok(!sAz?.bonus_bis && !sTr?.bonus_bis, 'nichts laeuft, bevor jemand aktiviert');

    const bonusAz = sAz?.gutschriften?.[0]?.id;
    const fremd = await rpc(tr.tok, 'freund_aktivieren', { p_bonus: bonusAz });
    ok(fremd.body?.ok === false && fremd.body.grund === 'weg', 'eine fremde Gutschrift laesst sich nicht aktivieren', fremd);
    const an = await Promise.all(Array.from({ length: 4 }, () => rpc(az.tok, 'freund_aktivieren', { p_bonus: bonusAz })));
    ok(an.every(r => r.status === 200) && an.some(r => r.body?.ok === true), 'viermal gleichzeitig aktivieren: kein Serverfehler', an.map(r => r.body));
    sAz = await stand(az);
    ok(sAz?.bonus_bis && Math.abs(tageBis(sAz.bonus_bis) - 7) < 0.1 && sAz.guthaben_tage === 0 && !sAz.pass_bis, 'der Bonus laeuft genau 7 Tage, die Gutschrift ist verbraucht', sAz);
    const danach = await rpc(az.tok, 'freund_tag');
    sTr = await stand(tr);
    ok(danach.body?.zustand === 'fertig' && sTr?.gutschriften?.length === 1, 'weiteres Oeffnen gibt keine zweite Praemie', danach);

    // Worker: der Bonus muss wie ein Pass ausliefern. Das Token selbst wird nie ausgegeben.
    const frei = await fetch(PROXY + '/pass/freischalten', {
        method: 'POST', headers: { Origin: 'https://myworklog.de', Authorization: 'Bearer ' + az.tok, 'Content-Type': 'application/json' }, body: '{}',
    });
    const d = await frei.json().catch(() => null);
    ok(frei.status === 200 && !!d?.token && Math.abs(tageBis(d.passBis || d.bis) - 7) < 0.1, 'Worker gibt mit laufendem Bonus ein Pass-Token bis zum Bonus-Ende', { status: frei.status, bis: d?.passBis });
    ok(d?.bonus === true, 'Worker sagt dazu, dass es nur ein Bonus ist (erst nach dem Worker-Deploy)', d && { bonus: d.bonus });
    if (d?.token) {
        const p = await fetch(PROXY + '/pass/paket?art=css', { headers: { Origin: 'https://myworklog.de', Authorization: 'Bearer ' + d.token } });
        ok(p.status === 200, 'das Pass-Paket wird mit dem Bonus ausgeliefert', p.status);
    }
    const ohne = await fetch(PROXY + '/pass/freischalten', {
        method: 'POST', headers: { Origin: 'https://myworklog.de', Authorization: 'Bearer ' + tr.tok, 'Content-Type': 'application/json' }, body: '{}',
    });
    ok(ohne.status === 404, 'eine nicht aktivierte Gutschrift gibt noch keinen Pass', ohne.status);
    console.log('\nJetzt aufraeumen: SQL-Schritt „weg“, danach „kontrolle“ (0, 0, 0 und 2026-09-07)');
}

console.log(`\n${gut} ok, ${fehl} Fehler`);
if (fehl) console.log('Aufraeumen nicht vergessen: node tools/freunde-e2e.mjs sql weg');
process.exit(fehl ? 1 : 0);
