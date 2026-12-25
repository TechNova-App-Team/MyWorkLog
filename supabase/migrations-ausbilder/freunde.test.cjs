// „Freunde einladen“ gegen eine nachgestellte Live-Datenbank (basis-vor-002.sql + 002 + basis-vor-003.sql, gitignored).
// Weder Zugangsdaten noch Netz: NODE_PATH=<ordner mit @electric-sql/pglite> node <diese Datei>
// Gleichzeitige Aufrufe prueft PGlite nicht (nur eine Verbindung), dafuer Lokales/zwilling/stress-freunde.mjs.
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

let gut = 0, fehl = 0;
const ok = (b, n) => { b ? gut++ : fehl++; console.log((b ? '  ok   ' : '  FEHL ') + n); };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const KEY = 'test-schluessel-0123456789-abcdefghijkl';
const lies = p => readFileSync(p, 'utf8').split('\r\n').join('\n');
const TAG = 86400000, nah = (a, b) => Math.abs(new Date(a) - new Date(b)) < 60000;

// Der Abzug in einzelne Anweisungen zerlegt ($$-Koerper bleiben ganz): was PGlite nicht kennt, faellt einzeln aus.
function anweisungen(sql) {
    const aus = []; let i = 0, start = 0, marke = null, str = false;
    while (i < sql.length) {
        if (marke) { if (sql.startsWith(marke, i)) { i += marke.length; marke = null; } else i++; continue; }
        if (str) { if (sql[i] === "'") str = false; i++; continue; }
        if (sql.startsWith('--', i)) { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e; continue; }
        const m = sql[i] === '$' && /^[$][A-Za-z_]*[$]/.exec(sql.slice(i, i + 40));
        if (m) { marke = m[0]; i += marke.length; continue; }
        if (sql[i] === "'") { str = true; i++; continue; }
        if (sql[i] === ';') { aus.push(sql.slice(start, i + 1)); start = i + 1; }
        i++;
    }
    return aus;
}

// md5(prosrc) der echten Datenbank, gelesen am 25.12.2026: der Test soll gegen DAS laufen, was live steht.
const LIVE = {
    'private.hat_pass': 'b99ec8dabde032d62210cc66a9ae3a65', 'private.lizenz_fuer_ausbilder': '3ef29333097308a6832d5dda3660154d',
    'private.lizenz_log': '48e34e623936e3b70d0238d2ed2b3f23', 'private.pass_dienst_pruefen': '8a906e5f90d0fb91960a4e7d2b491aeb',
    'public.betrieb_lizenz_dienst_buchen': '66e21dc7d291bbc699ce5d8822094960', 'public.betrieb_lizenz_dienst_pruefen': 'e36a73d67f9b759dd1ab24f897f4b19d',
    'public.betrieb_lizenz_entziehen': 'f1c91eef8442d83ad7e8da758f88a356', 'public.konto_loeschen': '02c9f24a84f06095891d43f351474478',
    'public.pass_dienst_buchen': '29bd1d7f627530c4f46e85e64b4c8b13', 'public.pass_dienst_entziehen': 'e2b8b191a96055035405c6e24bf65e48',
    'public.pass_dienst_lesen': 'c608ae9a75e16973d5088b320683d794',
};

(async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create role authenticator; create role supabase_auth_admin;
      create schema extensions; create extension pgcrypto schema extensions;
      create schema auth;
      create table auth.users (id uuid primary key, email varchar(255), email_confirmed_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz);
      create table auth.identities (user_id uuid, provider text, identity_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.konto', true), '')::uuid $$;
      grant usage on schema auth, extensions to anon, authenticated;`);
    for (const s of anweisungen(lies(join(__dirname, 'basis-vor-002.sql')))) {
        try { await db.exec(s); } catch (e) { try { await db.exec('rollback'); } catch { /* keine Transaktion offen */ } }
    }
    await db.exec('reset role; set search_path = public; set check_function_bodies = on;');
    await db.exec(lies(join(__dirname, '002_firmenpostfach.sql')));
    // Der Abzug kennt pass_dienst_lesen/hat_pass schon in aelterer Form, basis-vor-003 hebt sie auf den Live-Stand
    await db.exec(lies(join(__dirname, 'basis-vor-003.sql')));
    // Live gibt Supabase jeder neuen public-Funktion EXECUTE fuer alle; ohne das waere die Rechte-Pruefung unten geschenkt
    await db.exec('alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;');
    const ist = (await db.query(`select n.nspname||'.'||p.proname f, md5(replace(p.prosrc, chr(13), '')) m from pg_proc p join pg_namespace n on n.oid = p.pronamespace`)).rows;
    const schief = Object.keys(LIVE).filter(f => !ist.some(z => z.f === f && z.m === LIVE[f]));
    ok(schief.length === 0, 'Grundlage gleicht der Live-Datenbank in ' + Object.keys(LIVE).length + ' Funktionen' + (schief.length ? ' AUSSER ' + schief : ''));
    const hatPassVorher = LIVE['private.hat_pass'];
    await db.exec(lies(process.env.FREUNDE_SQL || join(__dirname, '003_freunde.sql')));
    ok(true, 'Migration laeuft durch');
    await db.query(`insert into private.pass_dienst (schluessel_hash) values (extensions.digest($1::text, 'sha256'))`, [KEY]);

    const antworten = [];
    const eins = async (sql, a = []) => Object.values((await db.query(sql, a)).rows[0] || {})[0];
    // Wie der Browser: Rolle authenticated + eigene Konto-Id
    const als = async (n, fn, ...a) => {
        await db.exec(`set test.konto = '${n ? id(n) : ''}'; set role authenticated`);
        try { const r = await eins(`select public.${fn}(${a.map((_, i) => '$' + (i + 1)).join(',')})`, a); antworten.push(JSON.stringify(r)); return r; }
        finally { await db.exec('reset role'); }
    };
    // Wie der ai-proxy: Rolle anon + Schluessel
    const dienst = async (fn, ...a) => {
        await db.exec('set role anon');
        try { return (await db.query(`select * from public.${fn}(${['$1', ...a.map((_, i) => '$' + (i + 2))].join(',')})`, [KEY, ...a])).rows; }
        finally { await db.exec('reset role'); }
    };
    const konto = (n, mail, tage = 0, best = true) => db.query(
        `insert into auth.users (id, email, email_confirmed_at, created_at) values ($1, $2, case when $4 then now() end, now() - make_interval(days => $3))`, [id(n), mail, tage, best]);
    // Laesst fuer die Einladung von Konto n die Zeit vergehen
    const vorbei = (n, tage, stunden = 0) => db.query(
        `update private.freund_einladungen set gebunden_am = gebunden_am - make_interval(days => $2, hours => $3), tag1 = tag1 - $2::int, tag2 = tag2 - $2::int,
           fertig_am = fertig_am - make_interval(days => $2) where geworben = $1`, [id(n), tage, stunden]);
    const zeile = async n => (await db.query('select * from private.freund_einladungen where geworben = $1', [id(n)])).rows[0];
    const bonus = async n => (await db.query('select tage, grund, von, bis, id from private.pass_bonus where user_id = $1 order by erhalten_am, id', [id(n)])).rows;
    const lesen = async n => (await dienst('pass_dienst_lesen', id(n)))[0];
    const fehler = async p => { try { await p; return null; } catch (e) { return e.code; } };

    // ── Zugang ──
    const fuer = ['freund_stand()', 'freund_tag()', 'freund_annehmen(text)', 'freund_aktivieren(uuid)'];
    for (const f of fuer) {
        const r = async rolle => eins('select has_function_privilege($1, $2, $3)', [rolle, 'public.' + f, 'execute']);
        ok(await r('authenticated') && !await r('anon') && !await r('service_role'), f + ': nur angemeldet');
    }
    const helfer = (await db.query(`select p.oid::regprocedure::text f, has_function_privilege('authenticated', p.oid, 'execute') a, has_function_privilege('anon', p.oid, 'execute') b
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and (p.proname like 'freund%' or p.proname in ('berlin_tag','mail_normal','bonus_bis'))`)).rows;
    ok(helfer.length === 8 && helfer.every(h => !h.a && !h.b), `${helfer.length} Helfer in private: fuer Browser gesperrt`);
    const lesenRecht = async rolle => eins(`select has_function_privilege($1, 'public.pass_dienst_lesen(text,uuid)', 'execute')`, [rolle]);
    ok(await lesenRecht('anon') && await lesenRecht('service_role') && !await lesenRecht('authenticated'), 'pass_dienst_lesen: Rechte wie vorher (anon, service_role)');
    ok(await fehler(db.query(`select * from public.pass_dienst_lesen('falscher-schluessel-0123456789-abcdef', $1)`, [id(1)])) === '42501', 'pass_dienst_lesen: falscher Schluessel abgewiesen');
    const tabellen = (await db.query(`select c.relname, c.relrowsecurity rls, has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') a, has_table_privilege('anon', c.oid, 'select,insert,update,delete') b
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname in ('freund_codes','freund_einladungen','pass_bonus','freund_geheimnis')`)).rows;
    ok(tabellen.length === 4 && tabellen.every(t => t.rls && !t.a && !t.b), '4 Tabellen: RLS an, keine Rechte');
    ok(await eins(`select count(*) = 7 and bool_and(p.prosecdef and 'search_path=""' = any (p.proconfig)) from pg_proc p where p.proname in ('freund_stand','freund_tag','freund_annehmen','freund_aktivieren','pass_dienst_lesen','pass_dienst_buchen','pass_dienst_entziehen')`), 'oeffentliche Funktionen: security definer mit leerem search_path');
    for (const [f, a] of [['freund_stand', []], ['freund_tag', []], ['freund_annehmen', ['ABCDEFGH']], ['freund_aktivieren', [id(1)]]]) ok((await als(0, f, ...a)).grund === 'anmelden', f + ' ohne Konto: anmelden');

    // ── Kalendertag und Adressen ──
    const bt = t => eins('select private.berlin_tag($1::timestamptz)::text', [t]);
    ok(await bt('2026-12-25 22:59:59+00') === '2026-12-25' && await bt('2026-12-25 23:00:00+00') === '2026-12-26', 'Winter: der Tag wechselt um 23 Uhr UTC');
    ok(await bt('2026-07-01 21:59:59+00') === '2026-07-01' && await bt('2026-07-01 22:00:00+00') === '2026-07-02', 'Sommer: der Tag wechselt um 22 Uhr UTC');
    const sqlOhneKommentar = lies(join(__dirname, '003_freunde.sql')).split('\n').map(z => z.split('--')[0]).join('\n');
    ok(!sqlOhneKommentar.includes('current_date') && !sqlOhneKommentar.includes('now()::date') && sqlOhneKommentar.includes('private.berlin_tag(now())'), 'nirgends der UTC-Tag');
    const mn = m => eins('select private.mail_normal($1)', [m]);
    ok(await mn(' M.a.x+Test@GoogleMail.com ') === 'max@gmail.com' && await mn('max@gmail.com') === 'max@gmail.com', 'Gmail: Punkte, +Zusatz, googlemail');
    ok(await mn('M.a.x+Test@firma.de') === 'm.a.x@firma.de', 'andere Anbieter: Punkte bleiben, +Zusatz faellt weg');
    ok(await mn('+nur@firma.de') === '+nur@firma.de', 'Adresse, die mit + beginnt, wird nicht leer');

    // ── Code und Stand ──
    await konto(1, 'werber@firma.de', 100);
    await konto(2, 'anderer@firma.de', 100);
    await konto(3, 'unbestaetigt@firma.de', 0, false);
    const s1 = await als(1, 'freund_stand');
    const CODE = s1.code;
    ok(s1.ok && /^[A-HJKMNP-Z2-9]{8}$/.test(CODE), 'erster Aufruf legt einen Code an: 8 Zeichen ohne I, L, O, 0, 1');
    ok((await als(1, 'freund_stand')).code === CODE, 'zweiter Aufruf: derselbe Code');
    const CODE2 = (await als(2, 'freund_stand')).code;
    ok(CODE2 !== CODE, 'anderes Konto: anderer Code');
    ok(JSON.stringify(Object.keys(s1).sort()) === JSON.stringify(['bonus_bis', 'code', 'eingeladen', 'freunde', 'guthaben_tage', 'gutschriften', 'ok', 'pass_bis', 'praemien_30', 'praemien_max']), 'Stand traegt genau die Felder des Bauplans');
    ok(s1.freunde.length === 0 && s1.gutschriften.length === 0 && s1.guthaben_tage === 0 && s1.praemien_30 === 0 && s1.praemien_max === 4 && s1.bonus_bis === null && s1.pass_bis === null && s1.eingeladen === null, 'leerer Stand: leere Listen und null');
    ok((await als(3, 'freund_stand')).grund === 'mail' && await eins('select count(*)::int from private.freund_codes where user_id = $1', [id(3)]) === 0, 'unbestaetigte Adresse: kein Stand, kein Code');

    // ── Annehmen: jede Absage, danach die Gegenprobe ──
    await konto(10, 'freund10@web.de');
    ok((await als(3, 'freund_annehmen', CODE)).grund === 'mail', 'unbestaetigt: mail');
    ok((await als(10, 'freund_annehmen', 'ZZZZZZZZ')).grund === 'code' && (await als(10, 'freund_annehmen', null)).grund === 'code' && (await als(10, 'freund_annehmen', "' or 1=1")).grund === 'code', 'unbekannter, leerer, kaputter Code: code');
    ok((await als(1, 'freund_annehmen', CODE)).grund === 'selbst', 'eigener Code: selbst');
    await konto(11, 'alt@web.de', 4);
    ok((await als(11, 'freund_annehmen', CODE)).grund === 'alt', 'Konto 4 Tage alt: alt');
    await konto(12, 'zwei@web.de', 2);
    ok((await als(12, 'freund_annehmen', CODE)).ok === true, 'Gegenprobe: 2 Tage altes Konto geht');
    await konto(13, 'We.rber+neu@firma.de');
    await db.query(`update auth.users set email = 'werber+neu@firma.de' where id = $1`, [id(13)]);
    ok((await als(13, 'freund_annehmen', CODE)).grund === 'doppelt', 'Zweitkonto mit +Zusatz: doppelt');
    await konto(14, 'f.r.a@gmail.com', 50); await konto(15, 'fra+1@googlemail.com');
    ok((await als(15, 'freund_annehmen', CODE)).grund === 'doppelt', 'Gmail-Punkte und googlemail: doppelt');
    {
        const frisch = async (n, mail, best) => db.query("insert into auth.users (id, email, email_confirmed_at, created_at) values ($1, $2, case when $3 then now() end, now())", [id(n), mail, best]);
        await frisch(901, 'halb+x@gmail.com', false); await frisch(902, 'halb@gmail.com', true);
        ok((await als(902, 'freund_annehmen', CODE)).ok === true, 'unbestätigte Registrierung derselben Adresse sperrt den Besitzer nicht aus');
        await db.query('update auth.users set email_confirmed_at = now() where id = $1', [id(901)]);
        ok(['doppelt', 'schon'].includes((await als(901, 'freund_annehmen', CODE)).grund), 'Gegenprobe: später bestätigt gibt es dafür keine zweite Einladung');
        await db.query('delete from private.freund_einladungen where geworben = $1', [id(902)]); await db.query('delete from auth.users where id in ($1, $2)', [id(901), id(902)]);
    }
    const a10 = await als(10, 'freund_annehmen', ' ' + CODE.slice(0, 4).toLowerCase() + '-' + CODE.slice(4) + ' ');
    ok(a10.ok && a10.zustand === 'wartet' && a10.tage === 1 && a10.gezaehlt === true, 'neues Konto: angenommen (Kleinschreibung, Strich und Leerzeichen egal), der Tag zaehlt als erster');
    ok(await eins(`select $1::timestamptz = ((private.berlin_tag(now()) + 15)::timestamp at time zone 'Europe/Berlin') - interval '1 second'`, [a10.frist]), 'Frist: Ende des 14. Tages in Berlin');
    ok((await als(10, 'freund_annehmen', CODE2)).grund === 'schon' && (await zeile(10)).werber === id(1), 'zweiter Code: schon, nicht umgehaengt');
    const nochmal = await als(10, 'freund_annehmen', CODE);
    ok(nochmal.ok && nochmal.tage === 1 && await eins('select count(*)::int from private.freund_einladungen where geworben = $1', [id(10)]) === 1, 'derselbe Code noch einmal: gleicher Stand, keine zweite Zeile');
    // Zwei neue Konten gegenseitig
    await konto(16, 'erst@web.de', 2); await konto(17, 'dann@web.de', 1);
    const c16 = (await als(16, 'freund_stand')).code, c17 = (await als(17, 'freund_stand')).code;
    ok((await als(16, 'freund_annehmen', c17)).grund === 'selbst', 'juengeres Konto kann kein aelteres werben: selbst');
    ok((await als(17, 'freund_annehmen', c16)).ok === true, 'Gegenprobe: andersherum geht es');
    ok(await eins('select octet_length(adresse_hash) from private.freund_einladungen where geworben = $1', [id(10)]) === 32
        && !await eins(`select adresse_hash = extensions.digest('freund10@web.de', 'sha256') from private.freund_einladungen where geworben = $1`, [id(10)]), 'Adresse nur als Hash mit Geheimnis, nicht nachrechenbar');

    // ── Zwei Tage ──
    ok((await als(1, 'freund_tag')).zustand === 'keine', 'nicht eingeladen: keine');
    const t1 = await als(10, 'freund_tag');
    ok(t1.zustand === 'wartet' && t1.tage === 1 && t1.gezaehlt === true && (await zeile(10)).tag2 === null, 'gleicher Tag noch einmal: bleibt bei 1');
    await db.query(`update private.freund_einladungen set gebunden_am = now() - interval '9 hours' where geworben = $1`, [id(10)]);
    ok((await als(10, 'freund_tag')).tage === 1 && (await zeile(10)).tag2 === null, 'gleicher Kalendertag 9 Stunden spaeter: bleibt bei 1');
    // Annahme um 23:30, jetzt 1 Uhr: neuer Kalendertag, aber keine 6 Stunden
    await db.query(`update private.freund_einladungen set tag1 = tag1 - 1, gebunden_am = now() - interval '5 hours 59 minutes' where geworben = $1`, [id(10)]);
    const frueh = await als(10, 'freund_tag');
    ok(frueh.zustand === 'wartet' && frueh.tage === 1 && frueh.gezaehlt === false, 'neuer Tag, aber keine 6 Stunden: zaehlt noch nicht und sagt das (gezaehlt false)');
    await db.query(`update private.freund_einladungen set gebunden_am = now() - interval '6 hours 1 minute' where geworben = $1`, [id(10)]);
    const t2 = await als(10, 'freund_tag');
    ok(t2.zustand === 'fertig' && t2.tage === 2 && t2.gezaehlt === true, 'Gegenprobe: nach 6 Stunden fertig');
    let b10 = await bonus(10), b1 = await bonus(1);
    ok(b10.length === 1 && b10[0].tage === 7 && b10[0].grund === 'eingeladen' && b10[0].von === null, 'Freund: 7 Tage als Gutschrift, laeuft noch nicht');
    ok(b1.length === 1 && b1[0].tage === 7 && b1[0].grund === 'geworben', 'Werber: 7 Tage');
    await als(10, 'freund_tag'); await als(10, 'freund_annehmen', CODE); await als(10, 'freund_stand');
    ok((await bonus(10)).length === 1 && (await bonus(1)).length === 1, 'weitere Aufrufe: keine zweite Praemie');

    await vorbei(12, 14);
    ok((await als(12, 'freund_stand')).eingeladen.zustand === 'wartet' && (await zeile(12)).tag2 === null, 'Stand ansehen zaehlt keinen Tag');
    ok((await als(12, 'freund_tag')).zustand === 'fertig', 'Tag 14 nach der Annahme: zaehlt noch');
    await vorbei(17, 15);
    const spaet = await als(17, 'freund_tag');
    ok(spaet.zustand === 'abgelaufen' && spaet.tage === 1 && spaet.gezaehlt === true && (await bonus(17)).length === 0, 'Tag 15: abgelaufen, keine Praemie');
    ok((await als(17, 'freund_annehmen', c16)).zustand === 'abgelaufen' && (await als(17, 'freund_annehmen', CODE)).grund === 'schon', 'abgelaufen bleibt abgelaufen, auch mit neuem Code');

    // ── Praemien des Werbers: 7, 7, 7, 9, nichts ──
    let n = 20;
    const fertigMachen = async (code) => { const m = n++; await konto(m, `freund${m}@web.de`); await als(m, 'freund_annehmen', code); await vorbei(m, 1); const r = await als(m, 'freund_tag'); return { m, r }; };
    await fertigMachen(CODE); await fertigMachen(CODE);
    const tage = async k => (await bonus(k)).filter(b => b.grund === 'geworben').map(b => b.tage).sort().join();
    ok(await tage(1) === '7,7,7,9', 'vierter Freund in 30 Tagen: 9 statt 7 (' + await tage(1) + ')');
    const fuenf = await fertigMachen(CODE);
    ok(fuenf.r.zustand === 'fertig' && await tage(1) === '7,7,7,9' && (await bonus(fuenf.m))[0].tage === 7 && !(await zeile(fuenf.m)).werber_praemie, 'fuenfter Freund: er bekommt 7, der Werber nichts');
    const st1 = await als(1, 'freund_stand');
    ok(st1.praemien_30 === 4 && st1.guthaben_tage === 30 && st1.gutschriften.length === 4 && st1.gutschriften.every(g => /^\d{4}-\d\d-\d\d$/.test(g.erhalten_am)) && st1.gutschriften.every(g => Object.keys(g).sort().join() === 'erhalten_am,grund,id,tage'), 'Stand des Werbers: 4 Praemien, 30 Tage Guthaben');
    ok(st1.freunde.length === 5 && st1.freunde.filter(f => f.praemie).length === 4 && st1.freunde.every(f => Object.keys(f).sort().join() === 'praemie,seit,tage,zustand' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(f.seit)), 'je Freund nur Zustand, Tage, Praemie und das Datum ohne Uhrzeit');
    await db.query(`update private.freund_einladungen set fertig_am = fertig_am - interval '31 days' where geworben = $1`, [id(10)]);
    const sechs = await fertigMachen(CODE);
    ok(sechs.r.zustand === 'fertig' && await tage(1) === '7,7,7,7,9', 'faellt eine Praemie aus den 30 Tagen, gibt es wieder eine, aber keine zweiten 9 Tage');
    ok((await als(1, 'freund_stand')).praemien_30 === 4, 'nie mehr als 4 im Fenster');

    // ── Tagesbremse ──
    const heute = await eins(`select count(*)::int from private.freund_einladungen where private.berlin_tag(fertig_am) = private.berlin_tag(now())`);
    await db.query(`insert into private.freund_einladungen (adresse_hash, tag1, tag2, gebunden_am, fertig_am) select extensions.digest('voll' || g, 'sha256'), private.berlin_tag(now()) - 2, private.berlin_tag(now()) - 1, now() - interval '2 days', now() from generate_series(1, $1::int) g`, [49 - heute]);
    const n50 = await fertigMachen(CODE2);
    ok(n50.r.zustand === 'fertig', 'Einladung 50 des Tages geht noch');
    const n51 = await fertigMachen(CODE2);
    ok(n51.r.zustand === 'wartet' && n51.r.tage === 2 && n51.r.gezaehlt === true && (await bonus(n51.m)).length === 0 && await tage(2) === '7', 'Einladung 51: wartet mit 2 Tagen, keine Praemie');
    await vorbei(n51.m, 20);
    await db.exec(`update private.freund_einladungen set fertig_am = fertig_am - interval '1 day' where adresse_hash in (select extensions.digest('voll' || g, 'sha256') from generate_series(1, 50) g)`);
    const nach = await als(n51.m, 'freund_stand');
    ok(nach.eingeladen.zustand === 'fertig' && nach.guthaben_tage === 7 && await tage(2) === '7,7', 'am naechsten Tag bucht schon das Oeffnen der Seite nach, die zwei Tage verfallen nicht (auch nach 20 Tagen)');

    // ── Aktivieren ──
    const g10 = (await als(10, 'freund_stand')).gutschriften[0].id;
    ok((await als(1, 'freund_aktivieren', g10)).grund === 'weg' && (await bonus(10))[0].von === null, 'fremde Gutschrift: weg, bleibt unberuehrt');
    ok((await als(10, 'freund_aktivieren', id(999))).grund === 'weg', 'unbekannte Gutschrift: weg');
    ok(await lesen(10) === undefined, 'Gutschrift ohne Aktivieren ist kein Pass');
    const an = await als(10, 'freund_aktivieren', g10);
    ok(an.ok && nah(an.bis, Date.now() + 7 * TAG), 'aktiviert: 7 Tage ab jetzt');
    const an2 = await als(10, 'freund_aktivieren', g10);
    ok(an2.ok && an2.bis === an.bis, 'doppelter Klick: gleiches Ende, nichts doppelt');
    const st10 = await als(10, 'freund_stand');
    ok(st10.guthaben_tage === 0 && st10.gutschriften.length === 0 && nah(st10.bonus_bis, an.bis) && st10.pass_bis === null, 'Stand danach: Guthaben leer, Bonus laeuft, kein gekaufter Pass');
    const g1 = (await als(1, 'freund_stand')).gutschriften;
    await als(1, 'freund_aktivieren', g1.find(g => g.tage === 7).id);
    const kette = await als(1, 'freund_aktivieren', g1.find(g => g.tage === 9).id);
    ok(nah(kette.bis, Date.now() + 16 * TAG), 'zweite Gutschrift haengt hinten an: 7 + 9 = 16 Tage');
    await db.query(`update private.pass_bonus set von = von - interval '8 days', bis = bis - interval '8 days' where user_id = $1`, [id(10)]);
    ok((await als(10, 'freund_aktivieren', g10)).grund === 'weg' && (await als(10, 'freund_stand')).bonus_bis === null && await lesen(10) === undefined, 'abgelaufener Bonus: weg, kein Pass mehr');

    // ── Worker liest: alter und neuer Stand ──
    const l1 = await lesen(1);
    ok(l1.nur_bonus === true && nah(l1.bis, kette.bis) && l1.stripe_sitzung === null, 'laufender Bonus: bis = Bonus-Ende, nur_bonus');
    // Wortgleich zu passVonKonto im ai-proxy vor dieser Aenderung
    const alterWorker = z => z ? { bis: Date.parse(z.bis), sitzung: z.stripe_sitzung } : null;
    ok(alterWorker(JSON.parse(JSON.stringify(l1))).bis > Date.now() && alterWorker(await lesen(2)) === null, 'alter Worker: versteht die Antwort, Konto ohne alles bleibt null');
    ok(await eins(`select md5(replace(prosrc, chr(13), '')) from pg_proc where proname = 'hat_pass'`) === hatPassVorher && !await eins('select private.hat_pass($1)', [id(1)]), 'hat_pass unveraendert: ein Bonus zaehlt dort nicht');

    // ── Kauf waehrend des Bonus, dann Erstattung ──
    const cs = x => 'cs_live_' + x.padEnd(12, 'x');
    const jahre = async (t, j) => (await db.query('select $1::timestamptz + make_interval(years => $2) t', [t, j])).rows[0].t;
    const kauf = async (k, sitzung, j) => Object.values((await dienst('pass_dienst_buchen', id(k), j, cs(sitzung), 1499, false))[0])[0];
    const weg = async (k, sitzung, j) => Object.values((await dienst('pass_dienst_entziehen', id(k), cs(sitzung), j, 'erstattet'))[0])[0];
    const k1 = await kauf(1, 'kaufA', 2);
    ok(nah(k1, await jahre(kette.bis, 2)), 'Kauf waehrend Bonus: 2 Jahre ab Bonus-Ende, kein Tag verloren');
    let l = await lesen(1);
    ok(l.nur_bonus === false && nah(l.bis, k1) && l.stripe_sitzung === cs('kaufA'), 'nach dem Kauf: kein reiner Bonus mehr');
    ok(nah(await kauf(1, 'kaufA', 2), k1), 'gleiche Zahlung noch einmal gemeldet: gleiches Ende wie bisher');
    const rest = (await als(1, 'freund_stand')).gutschriften[0].id;
    ok((await als(1, 'freund_aktivieren', rest)).grund === 'pass' && (await als(1, 'freund_stand')).gutschriften.some(g => g.id === rest), 'mit gekauftem Pass: nicht aktivierbar, Gutschrift bleibt');
    const k2 = await kauf(1, 'kaufB', 3);
    ok(nah(k2, await jahre(k1, 3)), 'zweiter Kauf haengt an den ersten');
    ok(nah(await weg(1, 'kaufA', 2), await jahre(k2, -2)) && (await lesen(1)).nur_bonus === false, 'ein Kauf erstattet: der andere bleibt samt Bonustagen');
    ok(nah(await weg(1, 'kaufB', 3), Date.now()), 'letzter Kauf erstattet: Kauf endet jetzt');
    l = await lesen(1);
    ok(l.nur_bonus === true && nah(l.bis, kette.bis) && !await eins('select private.hat_pass($1)', [id(1)]), 'danach laeuft genau der Rest vom Bonus weiter');
    ok((await als(1, 'freund_aktivieren', rest)).ok === true, 'und die naechste Gutschrift laesst sich wieder aktivieren');
    // Ohne Bonus alles wie bisher
    const k3 = await kauf(2, 'kaufC', 2);
    ok(nah(k3, await jahre(new Date(), 2)), 'Kauf ohne Bonus: 2 Jahre ab jetzt, wie bisher');
    const k4 = await kauf(2, 'kaufD', 2);
    ok(nah(await weg(2, 'kaufD', 2), await jahre(k4, -2)) && nah(await weg(2, 'kaufC', 2), Date.now()), 'Erstattung ohne Bonus: Jahre dieses Kaufs ab, wie bisher');
    ok((await lesen(2)).nur_bonus === false, 'abgelaufener Kauf ohne Bonus: nicht nur_bonus');
    await weg(2, 'kaufE', 2);
    ok(new Date(await kauf(2, 'kaufE', 2)) <= new Date() , 'vor der Buchung erstattet: schaltet weiter nichts frei');

    // ── Firmenlizenz waehrend des Bonus ──
    await konto(5, 'chef@betrieb.de', 100);
    await db.query('insert into public.betriebe (id,name,angelegt_von,domain_token) values ($1,$2,$3,$4)', [id(101), 'Muster GmbH', id(5), 'tok']);
    await db.query(`insert into public.betrieb_mitglieder (betrieb_id,user_id,rolle,anzeige_name) values ($1,$2,'ausbilder','Chef'), ($1,$3,'azubi','Azubi')`, [id(101), id(5), id(fuenf.m)]);
    const azubi = fuenf.m;
    await als(azubi, 'freund_aktivieren', (await als(azubi, 'freund_stand')).gutschriften[0].id);
    ok((await lesen(azubi)).nur_bonus === true, 'Azubi hat einen laufenden Bonus');
    const pruef = Object.values((await dienst('betrieb_lizenz_dienst_pruefen', id(5), id(101), [id(azubi)]))[0])[0];
    ok(pruef.ok === true, 'Betrieb darf trotzdem einen Pass fuer den Azubi kaufen');
    await dienst('betrieb_lizenz_dienst_buchen', cs('firmaA'), id(101), 2, [id(azubi)], 1499, id(5), false);
    const liz = (await db.query('select * from public.betrieb_lizenzen')).rows[0];
    l = await lesen(azubi);
    ok(liz.zustand === 'aktiv' && liz.azubi === id(azubi) && l.nur_bonus === false && nah(l.bis, liz.bis), 'Lizenz sofort zugewiesen, zaehlt als Pass');
    await db.query(`insert into private.pass_bonus (user_id, tage, grund) values ($1, 7, 'geworben')`, [id(azubi)]);
    const gA = await als(azubi, 'freund_stand');
    ok(nah(gA.pass_bis, liz.bis) && (await als(azubi, 'freund_aktivieren', gA.gutschriften[0].id)).grund === 'pass', 'mit Firmenlizenz: Stand zeigt sie, Aktivieren sagt pass');
    await db.exec(`set test.konto = '${id(5)}'`); await db.query('select public.betrieb_lizenz_entziehen($1)', [liz.id]);
    ok((await lesen(azubi)).nur_bonus === true && (await als(azubi, 'freund_aktivieren', gA.gutschriften[0].id)).ok, 'Lizenz entzogen: Bonus laeuft weiter, Gutschrift wieder aktivierbar');

    // ── Konto loeschen ──
    const loesche = async k => { await db.exec(`set test.konto = '${id(k)}'; set role authenticated`); try { await db.query('select public.konto_loeschen()'); } finally { await db.exec('reset role'); } };
    const vorher = (await als(2, 'freund_stand')).freunde.length;
    await konto(60, 'weg@web.de'); await als(60, 'freund_annehmen', CODE2); await vorbei(60, 1); await als(60, 'freund_tag');
    await konto(61, 'offen@web.de'); await als(61, 'freund_annehmen', CODE2);
    await als(60, 'freund_stand');
    await loesche(60); await loesche(61);
    ok(await eins('select count(*)::int from auth.users where id in ($1, $2)', [id(60), id(61)]) === 0 && await eins('select count(*)::int from private.pass_bonus where user_id = $1', [id(60)]) === 0
        && await eins('select count(*)::int from private.freund_codes where user_id = $1', [id(60)]) === 0, 'Freund geloescht: Konto, Code und Gutschrift weg');
    const f2 = (await als(2, 'freund_stand')).freunde;
    ok(f2.length === vorher + 2 && f2[0].zustand === 'abgelaufen' && f2[1].zustand === 'fertig', 'Werber behaelt seine Praemie, der offene Freund gilt als abgelaufen');
    await konto(62, 'Weg+neu@web.de');
    ok((await als(62, 'freund_annehmen', CODE2)).grund === 'schon', 'geloescht und mit derselben Adresse neu angelegt: schon');
    await konto(63, 'wirklich-neu@web.de');
    ok((await als(63, 'freund_annehmen', CODE2)).ok, 'Gegenprobe: andere Adresse geht');
    await konto(64, 'werber64@web.de', 50);
    const c64 = (await als(64, 'freund_stand')).code;
    await konto(65, 'freund65@web.de'); await als(65, 'freund_annehmen', c64); await vorbei(65, 1);
    await loesche(64);
    ok((await als(65, 'freund_tag')).zustand === 'fertig' && (await bonus(65)).length === 1, 'Werber geloescht: der Freund bekommt seine 7 Tage trotzdem');
    await konto(66, 'freund66@web.de');
    ok((await als(66, 'freund_annehmen', c64)).grund === 'code', 'Code eines geloeschten Kontos: code');

    // ── Aufraeumen nach 12 Monaten ──
    const da = () => eins('select count(*)::int from private.freund_einladungen');
    const alle = await da();
    await db.query(`update private.freund_einladungen set gebunden_am = now() - interval '12 months 1 day' where geworben = $1`, [id(65)]);
    await db.query(`update private.freund_einladungen set gebunden_am = now() - interval '11 months 28 days' where geworben = $1`, [id(63)]);
    await db.exec('select private.freund_aufraeumen()');
    ok(await da() === alle - 1 && await zeile(65) === undefined && !!await zeile(63), 'nach 12 Monaten geloescht, davor nicht');
    ok((await bonus(65)).length === 1, 'die Gutschrift ueberlebt das Aufraeumen');

    // ── Dauerwerber: alle 8 Tage ein Freund, 90 Tage lang ──
    await konto(6, 'dauer@firma.de', 200);
    const c6 = (await als(6, 'freund_stand')).code;
    for (let tag = 0; tag <= 90; tag += 8) {
        if (tag) {
            await db.query(`update private.freund_einladungen set gebunden_am = gebunden_am - interval '8 days', tag1 = tag1 - 8, tag2 = tag2 - 8, fertig_am = fertig_am - interval '8 days' where werber = $1`, [id(6)]);
            await db.query(`update private.pass_bonus set erhalten_am = erhalten_am - interval '8 days' where user_id = $1`, [id(6)]);
        }
        await fertigMachen(c6);
    }
    const reihe = (await db.query(`select tage, extract(epoch from now() - erhalten_am) / 86400 vor from private.pass_bonus where user_id = $1 order by erhalten_am`, [id(6)])).rows.map(z => ({ tage: z.tage, vor: Number(z.vor) }));
    const fenster = reihe.map(x => reihe.filter(y => y.vor >= x.vor && y.vor < x.vor + 30).reduce((s, y) => s + y.tage, 0));
    ok(reihe.length === 12 && Math.max(...fenster) === 30, 'nie mehr als 30 Tage Gutschrift in 30 Tagen (' + reihe.map(x => x.tage).join() + ')');
    ok(reihe.filter(x => x.tage === 9).length === 3, 'Gegenprobe: die 9 Tage kommen wieder, sobald die letzten aus dem Fenster sind');

    // ── Nichts Fremdes in den Antworten ──
    const fremd = t => t.includes('@') || t.includes('00000000-0000-4000-8000-') || t.includes('adresse');
    ok(antworten.filter(fremd).length === 0, `keine Adresse und keine Konto-Id in ${antworten.length} Antworten`);
    ok(antworten.length > 80 && fremd('{"x":"' + id(1) + '"}') && fremd('a@b.de'), 'Gegenprobe: die Suche wuerde beides finden');

    console.log(`\n${gut} ok, ${fehl} Fehler`);
    process.exit(fehl ? 1 : 0);
})().catch(e => { console.error('ABBRUCH', e.message, e.where || '', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
