// 005_abgezeichnete_woche_bleibt.sql gegen eine Wegwerf-Datenbank mit denselben Regeln wie live.
// NODE_PATH=<ordner mit @electric-sql/pglite> node <diese Datei>
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
let fehl = 0;
const ok = (b, n) => { if (!b) fehl++; console.log((b ? '  ok   ' : '  FEHL ') + n); };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
(async () => {
    const db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create schema auth; create schema private;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create table public.berichte (id uuid primary key, azubi_id uuid not null references auth.users on delete cascade, inhalt jsonb);
      create table public.freigaben (id uuid primary key, bericht_id uuid not null references public.berichte on delete cascade);
      alter table public.berichte enable row level security; alter table public.freigaben enable row level security;
      create policy "berichte_select" on public.berichte for select using (azubi_id = auth.uid());
      create policy "berichte_delete" on public.berichte for delete using (azubi_id = auth.uid());
      create policy "freigaben_select" on public.freigaben for select using (exists (select 1 from public.berichte b where b.id = bericht_id and b.azubi_id = auth.uid()));
      grant usage on schema public, auth, private to authenticated; grant select, delete on public.berichte to authenticated; grant select on public.freigaben to authenticated;
      insert into auth.users values ('${id(1)}'), ('${id(2)}');`);
    const fuellen = () => db.exec(`reset role; delete from public.berichte;
      insert into public.berichte values ('${id(10)}','${id(1)}','{}'), ('${id(11)}','${id(1)}','{}'), ('${id(12)}','${id(2)}','{}');
      insert into public.freigaben values ('${id(20)}','${id(10)}');`);
    const als = async (u, sql) => { await db.exec(`select set_config('test.uid','${id(u)}',false); set role authenticated;`); const r = await db.query(sql); await db.exec('reset role'); return r.affectedRows; };
    const frei = async () => (await db.query('select count(*)::int n from public.freigaben')).rows[0].n;

    await fuellen();
    ok(await als(1, `delete from public.berichte where id='${id(10)}'`) === 1 && await frei() === 0, 'Gegenprobe vorher: die Luecke ist da, Woche und Entscheidung verschwinden');
    await db.exec(readFileSync(join(__dirname, '005_abgezeichnete_woche_bleibt.sql'), 'utf8'));
    await fuellen();
    ok(await als(1, `delete from public.berichte where id='${id(10)}'`) === 0 && await frei() === 1, 'abgezeichnete Woche bleibt samt Entscheidung');
    ok(await als(1, `delete from public.berichte where id='${id(11)}'`) === 1, 'offene Woche laesst sich weiter loeschen');
    ok(await als(1, `delete from public.berichte where id='${id(12)}'`) === 0, 'fremde Woche weiter nicht');
    await db.query(`delete from auth.users where id='${id(1)}'`);
    ok(await frei() === 0, 'Kontoloeschung raeumt weiter alles weg');
    console.log(fehl ? fehl + ' Fehler' : 'alles gruen'); process.exit(fehl ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
