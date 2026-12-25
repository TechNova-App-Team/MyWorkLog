// Separater Lauf mit PGlite gegen den Schema-Abzug (Lokales/zwilling/schema-prod.sql, gitignored).
// Weder Zugangsdaten noch Netz: NODE_PATH=<ordner mit @electric-sql/pglite> node <diese Datei>
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');

let gut = 0, fehl = 0;
const ok = (b, n) => { b ? gut++ : fehl++; console.log((b ? '  ok   ' : '  FEHL ') + n); };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const sha = s => createHash('sha256').update(s).digest('hex');
const KEY = 'test-schluessel-0123456789-abcdefghijkl';
const lies = p => readFileSync(p, 'utf8').split('\r\n').join('\n');

// Der Abzug in einzelne Anweisungen zerlegt ($$-Koerper bleiben ganz): was PGlite nicht kennt, faellt einzeln aus.
function anweisungen(sql) {
    const aus = []; let i = 0, start = 0, marke = null, str = false;
    while (i < sql.length) {
        if (marke) { if (sql.startsWith(marke, i)) { i += marke.length; marke = null; } else i++; continue; }
        if (str) { if (sql[i] === "'") str = false; i++; continue; }
        if (sql.startsWith('--', i)) { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e; continue; }
        const m = sql[i] === '$' && /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40));
        if (m) { marke = m[0]; i += marke.length; continue; }
        if (sql[i] === "'") { str = true; i++; continue; }
        if (sql[i] === ';') { aus.push(sql.slice(start, i + 1)); start = i + 1; }
        i++;
    }
    return aus;
}

(async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create role authenticator; create role supabase_auth_admin;
      create schema extensions; create extension pgcrypto schema extensions;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz);
      create table auth.identities (user_id uuid, provider text, identity_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.konto', true), '')::uuid $$;
      grant usage on schema auth, extensions to anon, authenticated;`);
    let aus = 0;
    for (const s of anweisungen(lies(join(__dirname, '../../Lokales/zwilling/schema-prod.sql')))) {
        try { await db.exec(s); } catch (e) { aus++; try { await db.exec('rollback'); } catch { /* keine Transaktion offen */ } }
    }
    await db.exec(`reset role; set search_path = public; set check_function_bodies = on;`);
    const da = (await db.query(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname||'.'||p.proname in ('public.firma_anfrage_anlegen','public.firma_anfrage_verwerfen','private.firma_anfrage_zustand',
        'private.betrieb_nachgewiesen','private.pass_dienst_pruefen','private.ist_freemail','public.betriebe_domain_schutz')`)).rows[0].n;
    ok(da === 7, `Schema-Abzug geladen: ${da}/7 gebrauchte Funktionen (${aus} Anweisungen ohne Belang uebersprungen)`);
    if (da !== 7) process.exit(1);
    await db.exec(lies(join(__dirname, '002_firmenpostfach.sql')));
    ok(true, 'Migration laeuft durch');

    await db.query(`insert into private.pass_dienst (schluessel_hash) values (extensions.digest($1::text, 'sha256'))`, [KEY]);
    const konten = [[1, 'max.privat@gmail.com'], [2, 'azubi@gmail.com'], [3, 'fremd@gmail.com'], [4, 'chef@klein.de']];
    for (const [n, m] of konten) await db.query('insert into auth.users (id,email,email_confirmed_at) values ($1,$2,now())', [id(n), m]);
    for (let n = 10; n < 40; n++) await db.query('insert into auth.users (id,email,email_confirmed_at) values ($1,$2,now())', [id(n), `k${n}@gmail.com`]);
    const betrieb = async (n, name, chef) => {
        await db.query('insert into public.betriebe (id,name,angelegt_von,domain_token) values ($1,$2,$3,$4)', [id(n), name, id(chef), 'tok' + n]);
        await db.query(`insert into public.betrieb_mitglieder (betrieb_id,user_id,rolle,anzeige_name) values ($1,$2,'ausbilder','Max Muster')`, [id(n), id(chef)]);
    };
    await betrieb(101, 'Muster GmbH', 1);
    await db.query(`insert into public.betrieb_mitglieder (betrieb_id,user_id,rolle,anzeige_name) values ($1,$2,'azubi','Azubi')`, [id(101), id(2)]);

    const ruf = async (fn, ...a) => (await db.query(`select public.${fn}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a)).rows[0].r;
    const frei = async n => (await db.query('select private.betrieb_nachgewiesen($1) r', [id(n)])).rows[0].r;
    const b = async n => (await db.query('select * from public.betriebe where id=$1', [id(n)])).rows[0];
    const uhr = (tab, sp, wo, wert) => db.exec(`update ${tab} set ${sp} = ${sp} - interval '${wert}' where ${wo}`);
    const leeren = () => db.exec('delete from private.mail_zaehler');
    const abgelehnt = async p => { try { await p; return null; } catch (e) { return e.code; } };

    // ── Zugang ──
    ok(await abgelehnt(ruf('postfach_dienst_anlegen', 'falscher-schluessel-0123456789-abcdef', id(1), id(101), 'a@b.de', 'x')) === '42501', 'falscher Schluessel: kein Zugriff');
    for (const rolle of ['anon', 'authenticated']) {
        await db.exec('set role ' + rolle);
        ok(await abgelehnt(db.query('select * from private.postfach_codes')) === '42501', rolle + ' liest keine Codes');
        ok(await abgelehnt(ruf('firma_anfrage_widerrufen', 'x')) === '42501', rolle + ' ruft Widerruf nicht direkt');
        await db.exec('reset role');
    }

    // ── Code anfordern ──
    const anl = (u, bt, mail, code) => ruf('postfach_dienst_anlegen', KEY, id(u), id(bt), mail, sha(code));
    const ein = (u, bt, code) => ruf('postfach_dienst_einloesen', KEY, id(u), id(bt), sha(code));
    ok((await anl(2, 101, 'azubi@muster.de', '1')).grund === 'keine_rolle', 'Azubi bekommt keinen Code');
    ok((await anl(3, 101, 'fremd@muster.de', '1')).grund === 'keine_rolle', 'Fremder bekommt keinen Code');
    ok((await anl(1, 101, 'max@gmx.de', '1')).grund === 'freemail', 'Freemail zaehlt nicht als Firmenpostfach');
    for (const m of ['', 'max', 'max@muster', 'max@muster.de\r\nBcc: x@y.de', 'a b@muster.de', 'max@-muster.de'])
        ok((await anl(1, 101, m, '1')).grund === 'adresse_ungueltig', 'ungueltig: ' + JSON.stringify(m));
    ok((await anl(1, 101, ' Max@Muster.DE ', 'c1')).email === 'max@muster.de', 'Adresse wird vereinheitlicht');
    ok((await b(101)).domain === null && !(await frei(101)), 'Anfordern allein aendert am Betrieb nichts');

    // ── Code einloesen ──
    ok((await ein(3, 101, 'c1')).grund === 'keine_rolle', 'richtiger Code, falsches Konto: nichts');
    ok((await ein(1, 101, 'falsch')).uebrig === 4, 'falscher Code: vier Versuche uebrig');
    for (let i = 0; i < 3; i++) await ein(1, 101, 'falsch');
    ok((await ein(1, 101, 'falsch')).grund === 'zu_viele', 'fuenfter Fehlversuch sperrt');
    ok((await ein(1, 101, 'c1')).grund === 'zu_viele', 'danach hilft auch der richtige Code nicht');
    await anl(1, 101, 'max@muster.de', 'c2');
    ok((await ein(1, 101, 'c1')).ok === false, 'alter Code gilt nach neuem nicht mehr');
    await uhr('private.postfach_codes', 'laeuft_ab_at', 'eingeloest_at is null and ersetzt_at is null', '31 minutes');
    ok((await ein(1, 101, 'c2')).grund === 'abgelaufen', 'Code laeuft nach 30 Minuten ab');
    await leeren(); await anl(1, 101, 'max@muster.de', 'c3');
    ok((await ein(1, 101, 'c3')).domain === 'muster.de', 'richtiger Code belegt die Domain');
    ok((await b(101)).nachweis_art === 'email' && !(await frei(101)), 'Domain allein schaltet NICHT frei');
    ok((await ein(1, 101, 'c3')).grund === 'kein_code', 'Code gilt nur einmal');

    // ── Anfrage an die Firma ──
    const frag = (u, bt, an, tok) => ruf('firma_dienst_anlegen', KEY, id(bt), id(u), an, sha(tok));
    const impressum = (n, ...m) => db.query(`update public.betriebe set impressum_geprueft_at=now(), impressum_url='https://www.'||domain||'/impressum', impressum_emails=$2 where id=$1`, [id(n), m]);
    ok((await frag(1, 101, 'info@muster.de', 't0')).grund === 'kein_impressum', 'ohne Impressum keine Anfrage');
    await impressum(101, 'info@muster.de', 'max@muster.de');
    ok((await frag(1, 101, 'opfer@fremd.de', 't0')).grund === 'adresse_fremd', 'nur Adressen aus dem Impressum');
    ok((await frag(1, 101, 'max@muster.de', 't0')).grund === 'eigene_adresse', 'eigene Adresse gesperrt, solange es eine andere gibt');
    const f1 = await frag(1, 101, 'info@muster.de', 't1');
    ok(f1.ok && f1.ausbilder_postfach === 'max@muster.de', 'Anfrage nennt das belegte Firmenpostfach');
    ok((await ruf('firma_anfrage_lesen', sha('t1'))).zustand === 'offen' && !(await frei(101)), 'Lesen des Links bestaetigt nichts');
    ok((await ruf('firma_anfrage_entscheiden', sha('t1'), true)).ok && await frei(101), 'Ja der Firma schaltet frei');
    ok((await ruf('firma_anfrage_entscheiden', sha('t1'), true)).ok === false, 'zweites Ja aendert nichts');
    ok(!!(await ruf('firma_anfrage_lesen', sha('t1'))).gilt_bis, 'Link zeigt danach das Ablaufdatum');
    ok((await anl(1, 101, 'max@anders.de', 'c4')).grund === 'schon_bestaetigt', 'freigeschalteter Betrieb laesst sich nicht umhaengen');
    const m1 = await db.query('select * from public.firma_dienst_meldungen($1)', [KEY]);
    ok(m1.rows.length === 1 && m1.rows[0].entscheidung === 'bestaetigt' && m1.rows[0].selbst === false, 'Meldung an den Betreiber liegt bereit');
    await db.query('select public.firma_dienst_gemeldet($1,$2)', [KEY, [m1.rows[0].id]]);
    ok((await db.query('select * from public.firma_dienst_meldungen($1)', [KEY])).rows.length === 0, 'und kommt nur einmal');

    // ── Bestaetigter Betrieb laesst sich auf keinem Weg umhaengen ──
    await db.query("insert into public.betrieb_mitglieder (betrieb_id,user_id,rolle,anzeige_name) values ($1,$2,'ausbilder','Zweiter')", [id(101), id(4)]);
    await db.query("insert into auth.identities values ($1,'email',$2)", [id(4), { email: 'chef@klein.de', email_verified: true }]);
    await db.exec("grant usage on schema public, private to authenticated; set test.konto='" + id(4) + "'; set role authenticated");
    ok((await ruf('betrieb_domain_aus_email', id(101))).schon === 'email', 'zweiter Ausbilder: Anmelde-Adresse aendert nichts');
    ok(await abgelehnt(db.query("update public.betriebe set domain='klein.de' where id=$1", [id(101)])) === '42501', 'zweiter Ausbilder: Domain von Hand wird abgelehnt');
    await db.exec('reset role');
    ok((await b(101)).domain === 'muster.de' && await frei(101), 'Nachweis steht unveraendert');
    await db.query('delete from public.betrieb_mitglieder where betrieb_id=$1 and user_id=$2', [id(101), id(4)]);
    ok(await abgelehnt(db.query("update public.betriebe set impressum_url='https://boese.de/impressum', impressum_geprueft_at=now(), impressum_emails='{ich@boese.de}' where id=$1", [id(101)])) !== null, 'Impressum-Treffer einer anderen Domain wird nicht gespeichert');
    ok(await abgelehnt(db.query("update public.betriebe set impressum_url='https://muster.de.boese.de/x', impressum_geprueft_at=now() where id=$1", [id(101)])) !== null, 'auch nicht, wenn sie nur so anfaengt');
    ok(await abgelehnt(impressum(101, 'info@muster.de', 'max@muster.de')) === null, 'der richtige schon');

    // ── Ablauf und Erneuerung ──
    const alter = async t => { await db.exec(`update public.betriebe set firma_bestaetigt_at = now() - interval '${t}' where id='${id(101)}';
        update private.firma_anfragen set entschieden_at = now() - interval '${t}', erstellt_at = now() - interval '${t}' where entscheidung='bestaetigt'`); await leeren(); };
    await alter('10 months');
    ok((await frag(1, 101, 'info@muster.de', 't2')).grund === 'schon_bestaetigt', 'nach 10 Monaten noch keine neue Anfrage noetig');
    await alter('11 months 5 days');
    await uhr('public.betriebe', 'impressum_geprueft_at', "id='" + id(101) + "'", '40 days');
    ok((await frag(1, 101, 'info@muster.de', 't3')).grund === 'impressum_alt', 'Erneuerung verlangt ein frisch gelesenes Impressum');
    await impressum(101, 'info@muster.de', 'max@muster.de');
    ok((await frag(1, 101, 'info@muster.de', 't3')).ok && await frei(101), 'im letzten Monat erneuerbar, ohne Sperre');
    ok((await ruf('firma_anfrage_lesen', sha('t3'))).bisher === true, 'die Firma erfaehrt, dass schon ein Ja laeuft');
    ok((await ruf('firma_anfrage_entscheiden', sha('t3'), false)).ok && !(await frei(101)), 'Nein auf die Erneuerung nimmt das alte Ja zurueck');
    ok((await frag(1, 101, 'info@muster.de', 't4')).grund === 'abgelehnt', 'nach einem Nein 7 Tage Pause');
    await uhr('private.firma_anfragen', 'entschieden_at', 'true', '8 days'); await uhr('private.firma_anfragen', 'erstellt_at', 'true', '8 days');
    await leeren(); await frag(1, 101, 'info@muster.de', 't5'); await ruf('firma_anfrage_entscheiden', sha('t5'), true);
    ok(await frei(101), 'neu bestaetigt');
    await db.exec(`update public.betriebe set firma_bestaetigt_at = now() - interval '12 months 1 day' where id='${id(101)}'`);
    ok(!(await frei(101)), 'nach 12 Monaten laeuft das Ja ab');

    // ── Widerruf ──
    await leeren(); await uhr('private.firma_anfragen', 'erstellt_at', 'true', '2 days');
    ok((await frag(1, 101, 'info@muster.de', 't6')).ok, 'nach Ablauf neue Anfrage moeglich');
    ok((await ruf('firma_anfrage_widerrufen', sha('t6'))).ok === false, 'offene Anfrage laesst sich nicht widerrufen');
    await ruf('firma_anfrage_entscheiden', sha('t6'), true);
    ok(await frei(101), 'wieder freigeschaltet');
    ok((await ruf('firma_anfrage_widerrufen', sha('t1'))).ok === false && await frei(101), 'alter Link widerruft die neue Bestaetigung nicht');
    ok((await ruf('firma_anfrage_widerrufen', sha('t6'))).ok && !(await frei(101)), 'aktueller Link nimmt das Ja zurueck');
    ok((await ruf('firma_anfrage_lesen', sha('t6'))).zustand === 'widerrufen', 'Zustand danach: widerrufen');
    ok((await frag(1, 101, 'info@muster.de', 't7')).grund === 'abgelehnt', 'nach dem Widerruf 7 Tage Pause');

    // ── Widerruf waehrend einer Erneuerung ──
    const stand = async (u, bt) => { await db.exec("set test.konto='" + id(u) + "'"); return ruf('firma_anfrage_stand', id(bt)); };
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '9 days', entschieden_at = entschieden_at - interval '9 days'");
    await leeren(); await frag(1, 101, 'info@muster.de', 'w1'); await ruf('firma_anfrage_entscheiden', sha('w1'), true);
    await db.query("update private.firma_anfragen set entschieden_at = now() - interval '11 months 5 days', erstellt_at = now() - interval '11 months 6 days' where token_hash=$1", [sha('w1')]);
    await db.query("update public.betriebe set firma_bestaetigt_at = (select entschieden_at from private.firma_anfragen where token_hash=$2) where id=$1", [id(101), sha('w1')]);
    ok((await frag(1, 101, 'info@muster.de', 'w2')).ok && await frei(101), 'Erneuerung laeuft, altes Ja gilt noch');
    ok((await stand(1, 101)).zustand === 'offen', 'Cockpit zeigt die offene Erneuerung');
    ok((await ruf('firma_anfrage_widerrufen', sha('w1'))).ok && !(await frei(101)), 'die Firma nimmt das alte Ja zurueck');
    ok((await ruf('firma_anfrage_entscheiden', sha('w2'), true)).ok === false && !(await frei(101)), 'der Link der Erneuerung schaltet nicht wieder frei');
    ok((await stand(1, 101)).zustand === 'widerrufen', 'Cockpit zeigt den Widerruf, nicht die entwertete Erneuerung');
    ok((await frag(1, 101, 'info@muster.de', 'w3')).grund === 'abgelehnt', 'und die Pause von 7 Tagen gilt');
    await db.query('select public.firma_dienst_gemeldet($1, (select array_agg(id) from public.firma_dienst_meldungen($1)))', [KEY]);
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '9 days', entschieden_at = entschieden_at - interval '9 days'");
    await leeren(); await frag(1, 101, 'info@muster.de', 'w4'); await ruf('firma_anfrage_entscheiden', sha('w4'), true); await ruf('firma_anfrage_widerrufen', sha('w4'));
    ok((await db.query('select entscheidung from public.firma_dienst_meldungen($1)', [KEY])).rows.map(x => x.entscheidung).sort().join() === 'bestaetigt,widerrufen', 'Ja und Widerruf kurz nacheinander sind zwei Meldungen');

    // ── Versandfehler der mittleren von drei Anfragen ──
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '9 days', entschieden_at = entschieden_at - interval '9 days'"); await leeren();
    const zust = async x => (await ruf('firma_anfrage_lesen', sha(x))).zustand;
    for (const x of ['v1', 'v2', 'v3']) { ok((await frag(1, 101, 'info@muster.de', x)).ok, 'Anfrage ' + x); await leeren(); }
    await ruf('firma_dienst_verwerfen', KEY, sha('v2'));
    ok(await zust('v1') === 'ersetzt' && await zust('v3') === 'offen', 'v2 scheitert spaet: nur v3 gilt, v1 lebt nicht wieder auf');
    await ruf('firma_dienst_verwerfen', KEY, sha('v3'));
    ok(await zust('v1') === 'offen', 'scheitert auch v3, gilt der zuletzt zugestellte Link v1');

    // ── Zwei eigene Postfaecher ──
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '2 days'"); await leeren();
    await anl(1, 101, 'buero@muster.de', 'e1'); await ein(1, 101, 'e1'); await impressum(101, 'buero@muster.de', 'max@muster.de');
    ok((await frag(1, 101, 'buero@muster.de', 'e2')).grund === 'eigene_adresse' && (await frag(1, 101, 'max@muster.de', 'e2')).grund === 'eigene_adresse', 'zwei eigene Adressen im Impressum: keine davon geht');
    ok((await stand(1, 101)).empfaenger.length === 0, 'Cockpit bietet dann keine an');
    await impressum(101, 'buero@muster.de', 'info@muster.de', 'max@muster.de');
    ok((await stand(1, 101)).empfaenger.join() === 'info@muster.de', 'mit einer fremden dabei: nur die');
    ok((await db.query('select count(*)::int n from private.postfach_codes where eingeloest_at is not null and code_hash <> $1', [''])).rows[0].n === 0, 'eingeloeste Codes behalten keine Pruefsumme');

    // ── Fremde Adresse ausserhalb der Firmen-Domain (Chef mit t-online, Azubi mit Firmenpostfach) ──
    await impressum(101, 'max@muster.de', 'chef@t-online.de');
    ok((await stand(1, 101)).empfaenger.join() === 'chef@t-online.de', 'eigene Firmenadresse zaehlt nicht als einzige: gefragt wird der Chef bei t-online');
    ok((await frag(1, 101, 'max@muster.de', 'g1')).grund === 'eigene_adresse', 'Selbstbestaetigung bleibt zu');
    await impressum(101, 'max@muster.de', 'dsb@datenschutz-extern.de');
    ok((await stand(1, 101)).empfaenger.length === 0 && (await frag(1, 101, 'dsb@datenschutz-extern.de', 'g1')).grund === 'adresse_fremd', 'eigene Adresse plus Datenschutzstelle: niemand darf antworten');
    await impressum(101, 'chef@t-online.de', 'dsb@datenschutz-extern.de');
    ok((await stand(1, 101)).empfaenger.join() === 'chef@t-online.de', 'neben einem Postfach beim Mailanbieter faellt die Datenschutzstelle ebenfalls weg');
    await impressum(101, 'info@muster-gruppe.de');
    ok((await stand(1, 101)).empfaenger.join() === 'info@muster-gruppe.de', 'steht nur eine einzige Adresse da, ist es die der Firma');
    await impressum(101, 'info@muster.de', 'hoster@web-host.de');
    ok((await stand(1, 101)).empfaenger.join() === 'info@muster.de' && (await frag(1, 101, 'hoster@web-host.de', 'g1')).grund === 'adresse_fremd', 'gibt es eine Firmenadresse, faellt der Hoster weg');

    // ── Gefragte Adresse wird nach dem Versand als eigenes Postfach belegt ──
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '2 days'"); await leeren();
    await impressum(101, 'azubi2@muster.de', 'max@muster.de');
    ok((await frag(1, 101, 'azubi2@muster.de', 'h1')).ok && await zust('h1') === 'offen', 'Anfrage an eine zweite Adresse');
    await anl(1, 101, 'azubi2@muster.de', 'h2'); await ein(1, 101, 'h2');
    ok(await zust('h1') === 'veraltet' && (await ruf('firma_anfrage_entscheiden', sha('h1'), true)).ok === false && !(await frei(101)), 'danach schaltet der Link nicht mehr frei');

    // ── Abgelaufenes Ja: Widerruf darf die laufende Erneuerung nicht treffen ──
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '9 days', entschieden_at = entschieden_at - interval '9 days'"); await leeren();
    await impressum(101, 'info@muster.de', 'max@muster.de'); await frag(1, 101, 'info@muster.de', 'i1'); await ruf('firma_anfrage_entscheiden', sha('i1'), true);
    await db.query("update private.firma_anfragen set entschieden_at = now() - interval '12 months 1 hour', erstellt_at = now() - interval '12 months 2 hours' where token_hash=$1", [sha('i1')]);
    await db.query("update public.betriebe set firma_bestaetigt_at = (select entschieden_at from private.firma_anfragen where token_hash=$2) where id=$1", [id(101), sha('i1')]);
    ok((await frag(1, 101, 'info@muster.de', 'i2')).ok, 'nach Ablauf neu angefragt');
    ok((await ruf('firma_anfrage_widerrufen', sha('i1'))).ok === false && await zust('i2') === 'offen', 'Widerruf des abgelaufenen Ja laesst die neue Anfrage stehen');

    // ── Einzige Adresse wird erst nach dem Versand belegt: erlaubt, aber als „selbst“ gemeldet ──
    await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '9 days', entschieden_at = entschieden_at - interval '9 days'"); await leeren();
    await impressum(101, 'solo@muster.de');
    ok((await frag(1, 101, 'solo@muster.de', 's1')).ok, 'einzige Adresse gefragt');
    ok((await db.query('select selbst from private.firma_anfragen where token_hash=$1', [sha('s1')])).rows[0].selbst === false, 'da noch nicht als eigene bekannt');
    await anl(1, 101, 'solo@muster.de', 's2'); await ein(1, 101, 's2');
    ok((await ruf('firma_anfrage_entscheiden', sha('s1'), true)).ok, 'Ja geht durch');
    ok((await db.query('select selbst from private.firma_anfragen where token_hash=$1', [sha('s1')])).rows[0].selbst === true, 'und ist als Selbstbestaetigung vermerkt');

    // ── DNS loest den Weg ueber die Firma ab: kein Widerrufsknopf mehr, der ins Leere greift ──
    ok(!!(await ruf('firma_anfrage_lesen', sha('s1'))).gilt_bis, 'Gegenprobe: vorher steht das Datum da');
    await db.query("update public.betriebe set nachweis_art='dns' where id=$1", [id(101)]);
    ok((await ruf('firma_anfrage_lesen', sha('s1'))).gilt_bis === null && (await ruf('firma_anfrage_widerrufen', sha('s1'))).ok === false, 'nach dem DNS-Nachweis nicht mehr');
    await db.query("update public.betriebe set nachweis_art='email', firma_bestaetigt_at=null, firma_email=null, firma_bestaetigt_fuer=null where id=$1", [id(101)]);
    await impressum(101, 'info@muster.de', 'max@muster.de'); await db.exec("update private.firma_anfragen set erstellt_at = erstellt_at - interval '2 days'"); await leeren();

    // ── Konto geloescht, Antwort der Firma bleibt ──
    ok((await frag(1, 101, 'info@muster.de', 'k2')).ok, 'neue Anfrage');
    await ruf('firma_anfrage_entscheiden', sha('k2'), true);
    await db.query("update private.firma_anfragen set entschieden_at = entschieden_at - interval '11 months 2 days', erstellt_at = erstellt_at - interval '11 months 2 days' where token_hash=$1", [sha('k2')]);
    await db.query("update public.betriebe set firma_bestaetigt_at = (select entschieden_at from private.firma_anfragen where token_hash=$2) where id=$1", [id(101), sha('k2')]);
    ok((await frag(1, 101, 'info@muster.de', 'k3')).ok && await zust('k3') === 'offen', 'und eine offene Erneuerung');
    await db.query("insert into public.betrieb_mitglieder (betrieb_id,user_id,rolle,anzeige_name) values ($1,$2,'ausbilder','Zweiter')", [id(101), id(10)]);
    await db.query('update public.betriebe set angelegt_von=$2 where id=$1', [id(101), id(10)]);
    await db.exec("set test.konto='" + id(1) + "'"); await db.query('select public.konto_loeschen()');
    const nach = (await db.query('select angefragt_von, angefragt_email, angefragt_name, angefragt_postfach from private.firma_anfragen where token_hash=$1', [sha('k2')])).rows[0];
    ok(nach && nach.angefragt_von === null && nach.angefragt_email === '' && nach.angefragt_name === null && nach.angefragt_postfach === null, 'Konto geloescht: Name und Adressen sind aus der Anfrage raus');
    ok((await b(101)).firma_bestaetigt_fuer === null && (await db.query("select count(*)::int n from auth.users where id=$1", [id(1)])).rows[0].n === 0, 'auch am Betrieb, und das Konto ist wirklich weg');
    ok(await zust('k3') === 'veraltet', 'die offene Erneuerung gilt nicht mehr');
    ok((await db.query("select count(*)::int n from private.firma_anfragen where betrieb_id=$1 and angefragt_von is null and erstellt_at > now() - interval '24 hours'", [id(101)])).rows[0].n >= 1, 'zaehlt fuer die Tagesbremse des Betriebs aber weiter');
    const meld = (await db.query('select * from public.firma_dienst_meldungen($1)', [KEY])).rows;
    ok(meld.length > 0 && !JSON.stringify(meld).includes('max'), 'offene Meldungen enthalten sie ebenfalls nicht mehr');
    ok(await frei(101) && (await ruf('firma_anfrage_widerrufen', sha('k2'))).ok && !(await frei(101)), 'die Firma kann ihr Ja trotzdem zuruecknehmen');

    // ── Kleinbetrieb: nur eine Adresse ──
    await leeren(); await betrieb(102, 'Klein Metallbau', 4);
    await anl(4, 102, 'chef@klein.de', 'k1'); await ein(4, 102, 'k1'); await impressum(102, 'chef@klein.de');
    ok((await frag(4, 102, 'chef@klein.de', 'kt')).ok, 'einzige Adresse im Impressum darf die eigene sein');
    ok((await db.query(`select selbst from private.firma_anfragen where token_hash=$1`, [sha('kt')])).rows[0].selbst === true, 'und ist als selbst bestaetigt vermerkt');

    // ── Client kann sich nichts davon selbst setzen ──
    await db.exec(`grant usage on schema public to authenticated; set test.konto='${id(4)}'; set role authenticated`);
    await abgelehnt(db.query(`update public.betriebe set firma_bestaetigt_at=now(), nachweis_art='manuell' where id=$1`, [id(102)]));
    await db.exec('reset role');
    ok(!(await frei(102)), 'Ausbilder kann sich nicht selbst freischalten');

    // ── Bremsen ──
    await leeren();
    let r = []; for (let i = 0; i < 6; i++) r.push((await anl(4, 102, `p${i}@firma${i}.de`, 'z')).grund || 'ok');
    ok(r.filter(x => x === 'ok').length === 5 && r[5] === 'zu_oft', 'je Konto fuenf Codes am Tag');
    await leeren(); r = [];
    for (let n = 10; n < 40; n++) await betrieb(200 + n, 'Betrieb ' + n, n);
    for (let n = 10; n < 14; n++) r.push((await anl(n, 200 + n, 'opfer@ziel.de', 'z')).grund || 'ok');
    ok(r.join() === 'ok,ok,ok,ziel_voll', 'je Zieladresse drei am Tag, auch von verschiedenen Konten');
    for (let n = 14; n < 22; n++) r.push((await anl(n, 200 + n, `x${n}@ziel.de`, 'z')).grund || 'ok');
    ok(r.filter(x => x === 'ok').length === 10 && r.at(-1) === 'ziel_voll', 'je Zieldomain zehn am Tag');
    await db.query('delete from auth.users where id=$1', [id(39)]).catch(() => {});
    const vorher = (await db.query('select count(*)::int n from private.mail_zaehler')).rows[0].n;
    await db.exec(`insert into private.mail_zaehler (art,user_id,ziel_hash,ziel_domain) select 'code', gen_random_uuid(), g::text, g::text from generate_series(1, ${60 - vorher}) g`);
    ok((await anl(30, 230, 'neu@neu.de', 'z')).grund === 'tag_voll', 'insgesamt sechzig am Tag');

    // ── Bremse nach dem Anlegen: Anfrage verschwindet, alte bleibt gueltig ──
    await leeren(); await db.exec(`delete from private.firma_anfragen where betrieb_id='${id(102)}'`);
    ok((await frag(4, 102, 'chef@klein.de', 'a1')).ok, 'erste Anfrage raus');
    await db.exec(`insert into private.mail_zaehler (art,user_id,ziel_hash,ziel_domain) select 'code', gen_random_uuid(), g::text, g::text from generate_series(1, 60) g`);
    ok((await frag(4, 102, 'chef@klein.de', 'a2')).grund === 'tag_voll', 'zweite faellt in die Bremse');
    ok((await ruf('firma_anfrage_lesen', sha('a1'))).zustand === 'offen', 'der schon zugestellte Link gilt weiter');
    ok((await ruf('firma_anfrage_lesen', sha('a2'))).zustand === 'unbekannt', 'die nie verschickte Anfrage ist weg');

    // ── Taegliches Aufraeumen (Fristen aus der Datenschutzerklaerung) ──
    await leeren(); await anl(30, 230, 'alt@alt.de', 'z1'); await uhr('private.postfach_codes', 'erstellt_at', "email='alt@alt.de'", '3 days');
    await anl(31, 231, 'neu@neu.de', 'z2'); await uhr('private.mail_zaehler', 'erstellt_at', "ziel_domain='alt.de'", '32 days');
    await db.exec("insert into private.postfach_codes (betrieb_id,user_id,email,code_hash,erstellt_at) values ('" + id(230) + "','" + id(30) + "','alt@alt.de','x', now() - interval '3 days')");
    await db.query('select private.postfach_aufraeumen()');
    const rest = (await db.query("select (select count(*)::int from private.postfach_codes where email='alt@alt.de') a, (select count(*)::int from private.postfach_codes where email='neu@neu.de') n, (select count(*)::int from private.mail_zaehler where ziel_domain='alt.de') za, (select count(*)::int from private.mail_zaehler where ziel_domain='neu.de') zn, (select count(*)::int from private.postfach_codes where eingeloest_at is not null) e")).rows[0];
    ok(rest.a === 0 && rest.za === 0 && rest.n === 1 && rest.zn === 1 && rest.e > 0, 'alte Codes und Zaehler weg, frische und eingeloeste bleiben');

    console.log(`\n${gut} ok, ${fehl} Fehler`); process.exit(fehl ? 1 : 0);
})().catch(e => { console.error('ABBRUCH', e.message, e.where || ''); process.exit(1); });
