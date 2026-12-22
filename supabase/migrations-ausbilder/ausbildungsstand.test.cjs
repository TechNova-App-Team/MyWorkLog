// Separater Lauf mit PGlite. Weder Zugangsdaten noch eine Netzwerkverbindung zur Supabase.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

(async () => {
    const db = new PGlite();
    const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
    const rollen = [[1,11,'ausbilder'], [1,12,'ausbilder'], [1,13,'azubi'], [2,21,'ausbilder'], [2,22,'azubi']];
    await db.exec(`
      create role authenticated;
      create role anon;
      create schema private;
      create table public.betrieb_mitglieder (betrieb_id uuid, user_id uuid, rolle text, primary key (betrieb_id, user_id));
      insert into public.betrieb_mitglieder values
        ${rollen.map(([b,u,r]) => "('" + id(b) + "','" + id(u) + "','" + r + "')").join(',')};
      create function private.ist_mitglied(b uuid, r text default null)
      returns boolean language sql stable security definer as $$
        select exists(select from public.betrieb_mitglieder where betrieb_id=b
          and user_id=current_setting('test.konto')::uuid and (r is null or rolle=r));
      $$;
      grant usage on schema private to authenticated;
      grant select on public.betrieb_mitglieder to authenticated;
      alter table public.betrieb_mitglieder enable row level security;
      create policy team on public.betrieb_mitglieder for select using (private.ist_mitglied(betrieb_id));
    `);
    await db.exec(readFileSync(join(__dirname, '001_ausbildungsstand.sql'), 'utf8').split('\r\n').join('\n'));
    const konto = n => db.exec("reset role; set role authenticated; set test.konto = '" + id(n) + "'");
    const t = 'public.b2b_ausbildungsstand';
    const lesen = async () => (await db.query('select * from ' + t)).rows;
    const anlegen = (betrieb, azubi) => db.query(`insert into ${t} (betrieb_id,azubi_id,beruf,beruf_index) values ($1,$2,'fiausbv',0) returning *`, [id(betrieb),id(azubi)]);
    const aendern = (revision, ziele) => db.query(`update ${t} set ziele=$1 where revision=$2 returning *`, [JSON.stringify(ziele),revision]);
    const marke = { ziel: { prioritaet: true, vermittelt: false, wochen: [id(51)] } };
    await db.exec('set role anon');
    await assert.rejects(lesen, { code: '42501' });
    await konto(11);
    await assert.rejects(anlegen(1,12), { code: '42501' });
    await assert.rejects(anlegen(1,22), { code: '42501' });
    await assert.rejects(anlegen(2,22), { code: '42501' });
    const alt = (await anlegen(1,13)).rows[0].revision;
    await konto(12);
    assert.equal((await lesen())[0].revision,alt);
    await assert.rejects(anlegen(1,13), { code: '23505' });
    const neu = (await aendern(alt,marke)).rows[0].revision;
    assert.notEqual(neu,alt);
    await konto(11);
    assert.equal((await aendern(alt,{})).rows.length,0);
    assert.deepEqual((await lesen())[0].ziele,marke);
    await assert.rejects(aendern(neu,{falsch:{}}), { code: '23514' });
    await assert.rejects(db.exec('update '+t+' set revision=gen_random_uuid()'), {code:'42501'});
    await assert.rejects(db.exec('delete from '+t), {code:'42501'});
    for (const n of [13,21]) {
        await konto(n);
        assert.equal((await lesen()).length,0);
        assert.equal((await aendern(neu,{})).rows.length,0);
    }
    await db.exec("reset role; delete from public.betrieb_mitglieder where user_id='" + id(13) + "'");
    assert.equal((await lesen()).length,0);
    console.log('OK: Team, Rollentrennung, Betriebsgrenzen, Format, konkurrierende Änderungen und Austritt');
    await db.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
