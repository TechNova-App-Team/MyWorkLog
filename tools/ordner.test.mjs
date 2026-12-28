// ═══ ORDNER TEST ═══
// Die Navigation der App und der eigenen Seiten (Assets/js/ordner.js). Der Test fuehrt das ECHTE Skript in jsdom
// aus und haelt fest, was beim Einbau am 28.12.2026 schiefging oder abgelehnt wurde:
//  1. Ein Ziel ohne Seite, Ansicht, Symbol oder Funktion faellt sonst erst beim Antippen auf.
//  2. Keine feste Leiste oben auf dem Blatt: sie nahm jeder Seite 50 px und wurde sofort abgelehnt.
//  3. Herunterladen steht neben Hochladen. Vorher gab es im Ruecken nur Hochladen.
//  4. Ein fremder Link auf /#ordner=cloud darf nichts hochladen (alter Stand ueberschriebe den neuen).
//
// Lauf: node tools/ordner.test.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(WURZEL, p), 'utf8').split('\r\n').join('\n');
let gut = 0, fehl = 0;
const ok = (n, b, mehr = '') => { if (b) gut++; else { fehl++; console.log('  FEHLER ' + n + (mehr ? '  → ' + mehr : '')); } };
const dateien = (ordner, endung) => readdirSync(path.join(WURZEL, ordner)).flatMap((n) => {
    const p = ordner + '/' + n;
    return statSync(path.join(WURZEL, p)).isDirectory() ? dateien(p, endung) : p.endsWith(endung) ? [p] : [];
});
const JS = lies('Assets/js/ordner.js'), CSS = lies('Assets/css/ordner.css');

function lauf({ url = 'https://test.invalid/', lang = 'de', app = true, handy = false, vorher = {}, sitzung = {}, global = {} } = {}) {
    const dom = new JSDOM(`<!DOCTYPE html><html lang="${lang}"${handy ? '' : ' style="--ord-lage: links"'}><body><main id="mainContent"></main></body></html>`,
        { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
    const w = dom.window;
    for (const k in vorher) w.localStorage.setItem(k, vorher[k]);
    for (const k in sitzung) w.sessionStorage.setItem(k, sitzung[k]);
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
    w.switchTab = (id) => w.mwlOrdner.markieren(id);
    Object.assign(w, global);
    const s = w.document.createElement('script');
    if (app) s.setAttribute('data-app', '');
    s.textContent = JS;
    w.document.body.prepend(s);
    const $ = (q) => w.document.querySelector(q), $$ = (q) => [...w.document.querySelectorAll(q)];
    return { w, $, $$, klick: (q) => $(q).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })) };
}

// ── Jedes Ziel fuehrt irgendwohin ──
const A = lauf();
const ZIELE = A.w.mwlOrdner.ZIELE, ids = Object.keys(ZIELE);
ok('es gibt ueberhaupt Ziele', ids.length > 20, String(ids.length));
const markup = dateien('components', '.html').map(lies).join('\n') + lies('index.template.html');
const skripte = [...dateien('components', '.js'), ...dateien('Assets/js', '.js').filter((p) => !p.includes('archflow'))].map(lies).join('\n');
for (const id of ids) {
    const z = ZIELE[id];
    ok(`${id}: Name und Symbol`, !!z.name && /<(path|rect|circle)/.test(A.w.mwlOrdner.icon(id)));
    ok(`${id}: genau ein Weg`, [z.ansicht, z.url, z.tu].filter(Boolean).length === 1);
    if (z.ansicht) ok(`${id}: Ansicht vorhanden`, markup.includes(`id="view-${id}"`));
    if (z.url) ok(`${id}: Seite vorhanden`, existsSync(path.join(WURZEL, 'pages', z.url.replace(/#.*/, ''), 'index.html')), z.url);
    if (z.tu) { const f = (/(\w+)\(/.exec(String(z.tu).replace('() =>', '')) || [])[1]; ok(`${id}: Funktion ${f} vorhanden`, new RegExp(`function ${f}\\(|window\\.${f} ?=`).test(skripte)); }
}
for (const el of A.$$('#ordner [data-ziel]')) ok('Eintrag kennt sein Ziel', !!ZIELE[el.dataset.ziel], el.dataset.ziel);

// ── PC: offener Reiter traegt seine Unterziele ──
ok('Dashboard offen', A.$('.ord-gruppe.offen').dataset.gruppe === 'zeiten' && A.$('.ord-ziel[aria-current]').dataset.ziel === 'dashboard');
A.klick('.ord-reiter[data-reiter="planen"]');
ok('Reiter wechselt die Ansicht', A.$('.ord-gruppe.offen').dataset.gruppe === 'planen' && A.$$('.ord-gruppe.offen').length === 1 && A.$('.ord-streifen.da .an').dataset.ziel === 'urlaubsplaner');
ok('PC: keine Lasche', !A.$('#ordner').classList.contains('lasche') && A.$('.ord-reiter[data-reiter="planen"]').getAttribute('aria-expanded') === 'true' && A.$('.ord-reiter[data-reiter="zeiten"]').getAttribute('aria-expanded') === 'false');
ok('offener Reiter ist gekennzeichnet, auch wenn sein Eintrag verborgen ist', A.$$('.ord-reiter[aria-current="true"]').length === 1);

// ── Der Reiter fuehrt dorthin, wo man zuletzt war, auch wenn das beim Laden eine eigene Seite war ──
const P = lauf({ sitzung: { mwl_reiter_planen: 'aufgaben' } }), planen = '.ord-reiter[data-reiter="planen"]';
ok('Reiter ist ein Link auf die eigene Seite', P.$(planen).getAttribute('href') === '/aufgaben/');
P.w.switchTab('goals'); P.w.switchTab('dashboard'); P.klick(planen);
ok('danach gilt die Ansicht der App', P.$('.ord-gruppe.offen').dataset.gruppe === 'planen' && P.$('.ord-ziel[aria-current]').dataset.ziel === 'goals' && /#ordner=goals$/.test(P.$(planen).href));

// ── War das Skript einer Ansicht offline nicht da, laedt der zweite Klick es nach ──
{
    let n = 0, da = false;
    const V = lauf({ global: { viewScriptsReady: () => da } }); V.w.switchTab = (id) => { n++; V.w.mwlOrdner.markieren(id); };
    V.$('#mainContent').scrollTo = () => {};
    V.klick('.ord-ziel[data-ziel="performance"]'); V.klick('.ord-ziel[data-ziel="performance"]'); ok('ohne Skript: jeder Klick laedt', n === 2, String(n));
    da = true; V.klick('.ord-ziel[data-ziel="performance"]'); ok('mit Skript: nur nach oben', n === 2, String(n));
}

// ── Umsortieren schreibt nur die Reihenfolge, nie den ganzen Stand dieses Tabs ──
{
    const Z = lauf({ vorher: { tg_pro_data: JSON.stringify({ entries: [1], settings: { name: 'A' } }) }, global: { save() { throw new Error('save() darf hier nicht laufen'); } } });
    Z.w.eval("var data = { entries: [1], settings: { name: 'A' } }");
    const s = '.ord-streifen[data-zu="zeiten"]', reihe = () => Z.$$(s + ' .ord-ziel').map((e) => e.dataset.ziel).join(), stand = () => JSON.parse(Z.w.localStorage.getItem('tg_pro_data'));
    const zieh = (art, wer, dropEffect) => { const e = new Z.w.Event(art, { bubbles: true, cancelable: true }); e.dataTransfer = { setData() {}, dropEffect }; e.clientY = 5; Z.$(wer).dispatchEvent(e); };
    const erste = reihe(), wer = s + ' [data-ziel="performance"]';
    Z.w.localStorage.setItem('tg_pro_data', JSON.stringify({ entries: [1, 2], settings: { name: 'B' } }));   // ein anderer Tab hat gespeichert
    zieh('dragstart', wer); zieh('dragover', wer); ok('Ziehen ordnet um', reihe() !== erste);
    zieh('dragend', wer, 'none'); ok('Abbruch stellt die Reihenfolge wieder her und schreibt nichts', reihe() === erste && !stand().settings.nav);
    zieh('dragstart', wer); zieh('dragover', wer); zieh('dragend', wer, 'move');
    ok('Reihenfolge gespeichert, Eintraege des anderen Tabs bleiben', stand().entries.length === 2 && stand().settings.name === 'B' && stand().settings.navSortiert === true && stand().settings.nav.length > 5 && reihe() !== erste);
    // Der andere Tab sortiert „Planen“ um, dieser danach wieder „Zeiten“: beides bleibt.
    const g = stand(), pl = ['goals', 'aufgaben', 'urlaubsplaner'];
    g.settings.nav = g.settings.nav.filter((n) => !pl.includes(n.id)).concat(pl.map((id) => ({ id, visible: true })));
    Z.w.localStorage.setItem('tg_pro_data', JSON.stringify(g));
    const zweite = s + ' [data-ziel="yearview"]'; zieh('dragstart', zweite); zieh('dragover', zweite); zieh('dragend', zweite, 'move');
    const folge = stand().settings.nav.map((n) => n.id);
    ok('Umsortieren in zwei Tabs: die andere Gruppe bleibt', folge.filter((id) => pl.includes(id)).join() === pl.join() && folge.length === new Set(folge).size && folge.filter((id) => reihe().split(',').includes(id)).join() === reihe(), folge.join());
}

// ── Handy: Lasche nur nach einem Tipp ──
const H = lauf({ handy: true }), auf = () => H.$('#ordner').classList.contains('lasche');
ok('Handy: beim Laden zu', !auf());
H.klick('.ord-reiter[data-reiter="schule"]'); ok('Handy: Reiter zeigt seine Unterziele', auf() && H.$('.ord-reiter[data-reiter="schule"]').getAttribute('aria-expanded') === 'true');
H.w.document.body.dispatchEvent(new H.w.Event('pointerdown', { bubbles: true })); ok('Handy: Beruehrung der Seite schliesst', !auf());
H.klick('.ord-reiter[data-reiter="schule"]'); ok('Handy: Tipp auf den offenen Reiter klappt auf', auf());
H.klick('.ord-streifen.da [data-ziel="ihk"]'); ok('Handy: Auswahl schliesst und wechselt', !auf() && H.$('.ord-ziel[aria-current]').dataset.ziel === 'ihk');

// ── Nichts Festes oben ──
ok('keine Leiste oben auf dem Blatt', !/ord-kopf/.test(JS + CSS) && !A.$('#ordner header'));
const oben = [...CSS.matchAll(/--ord-t:\s*([^;]+);/g)].map((m) => m[1].trim());
ok('--ord-t ist nur der Platz fuer Kamera und Statusleiste', oben.length >= 3 && oben.every((x) => /^(0px( !important)?|env\(safe-area-inset-top, 0px\))$/.test(x)), oben.join(' | '));

// ── Cloud ──
ok('Hoch- und Herunterladen nebeneinander', A.$$('.ord-wolken [data-ziel]').map((e) => e.dataset.ziel).join() === 'cloud,cloudholen');
ok('beide auch im Fach (Handy)', ['cloud', 'cloudholen'].every((id) => A.$(`.ord-fach [data-ziel="${id}"]`)));
ok('abgemeldet kein Herunterladen', /\[data-cloud="aus"\] \[data-ziel="cloudholen"\][^{]*\{ display: none !important; \}/.test(CSS) && A.$('#ordner').dataset.cloud === 'aus');
const anmeldung = { 'sb-x-auth-token': '{}' };
async function ankunft(ziel, sitzung, vorher, kennung = '&k1') {
    const ruf = [];
    const c = lauf({ url: `https://test.invalid/#ordner=${ziel}${kennung}`, vorher, sitzung, global: {
        cloudSync: { isLoggedIn: () => !!vorher['sb-x-auth-token'] }, quickCloudSync: () => ruf.push('hoch'), quickCloudDownload: () => ruf.push('runter'), openSettingsCloudTab: () => ruf.push('einstellungen') } });
    c.w.mwlOrdner.ankommen(); await new Promise((r) => setTimeout(r, 20)); c.w.close();
    return ruf.join();
}
const klick = (ziel, vor = 0) => ({ mwl_ordner_tu: `${ziel} k1 ${Date.now() - vor}` });
ok('eigener Klick laedt hoch', await ankunft('cloud', klick('cloud'), anmeldung) === 'hoch');
ok('eigener Klick laedt herunter', await ankunft('cloudholen', klick('cloudholen'), anmeldung) === 'runter');
ok('alter Klick (abgebrochener Seitenwechsel) laedt nichts', await ankunft('cloud', klick('cloud', 60000), anmeldung) === 'einstellungen');
ok('fremder Link gleich nach einem abgebrochenen Klick laedt nichts', await ankunft('cloud', klick('cloud'), anmeldung, '') === 'einstellungen' && await ankunft('cloud', klick('cloud'), anmeldung, '&k2') === 'einstellungen');
ok('fremder Link laedt nichts hoch', await ankunft('cloud', {}, anmeldung, '') === 'einstellungen');
ok('Klick auf Hochladen loest kein Herunterladen aus', await ankunft('cloudholen', klick('cloud'), anmeldung) === 'einstellungen');
ok('abgemeldet: Einstellungen', await ankunft('cloud', klick('cloud'), {}) === 'einstellungen');
{
    const K = lauf({ url: 'https://test.invalid/preise/', app: false, vorher: anmeldung }), k = '.ord-knopf[data-ziel="cloud"]';
    K.klick(k); const [was, kennung] = K.w.sessionStorage.getItem('mwl_ordner_tu').split(' ');
    ok('Klick auf einer eigenen Seite traegt die Kennung in Adresse und Sitzung', was === 'cloud' && kennung.length > 5 && K.$(k).getAttribute('href') === '/#ordner=cloud&' + kennung);
}

// ── Eigene Seiten und Englisch ──
const R = lauf({ url: 'https://test.invalid/en/rechte-checker/', lang: 'en', app: false, vorher: { tg_pro_data: '{"settings":{"name":"A B"}}' } });
ok('Seite kennt ihren Reiter', R.$('.ord-gruppe.offen').dataset.gruppe === 'heft' && R.$('.ord-ziel.an').dataset.ziel === 'rechte-checker');
ok('EN: Links bleiben englisch', R.$('.ord-reiter[data-reiter="heft"]').getAttribute('href') === '/en/berichtsheft/' && R.$('.ord-ziel[data-ziel="goals"]').getAttribute('href') === '/en/#ordner=goals');
ok('EN: keine deutschen Reste', !/[äöüß]|Hochladen|Suche|Mehr/.test(R.$('#ordner').textContent), R.$('#ordner').textContent.replace(/\s+/g, ' '));

// ── Einbau ──
const quellen = dateien('pages', '.html').filter((p) => !p.startsWith('pages/en/'));
const mit = quellen.filter((p) => lies(p).includes('/Assets/js/ordner.js'));
ok('mehrere Seiten tragen den Ordner', mit.length > 10, String(mit.length));
for (const p of mit) {
    const h = lies(p);
    ok(p + ': Stil dabei', h.includes('/Assets/css/ordner.css'));
    ok(p + ': Skript ohne defer direkt hinter <body>', /<body[^>]*>\s*(?:<script>(?:(?!<\/script>)[\s\S])*<\/script>\s*)?<script src="\/Assets\/js\/ordner\.js/.test(h));
}
const TPL = lies('index.template.html');
ok('App: Stil und Skript mit data-app', TPL.includes('/Assets/css/ordner.css') && /<script[^>]*src="\/Assets\/js\/ordner\.js[^>]*data-app|<script[^>]*data-app[^>]*src="\/Assets\/js\/ordner\.js/.test(TPL));
const alt = /\b(mobNavInner|mobNavSwitch|sidebarAvatar|sidebarCollapseBtn|toggleSidebar|sidebar_keep_closed|navbar-sidebar\.js|mobile-nav-extras)\b/;
for (const p of ['index.template.html', ...dateien('components', '.js'), ...dateien('components', '.html'), ...dateien('components', '.css')]) ok(p + ': keine Reste der alten Seitenleiste', !alt.test(lies(p)), (alt.exec(lies(p)) || [])[0]);

for (const x of [A, H, R]) x.w.close();
console.log(`ordner: ${gut} ok, ${fehl} Fehler`);
process.exit(fehl ? 1 : 0);
