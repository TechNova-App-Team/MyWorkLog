import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const lies = pfad => readFileSync(new URL('../' + pfad, import.meta.url), 'utf8').split('\r\n').join('\n');
const dom = new JSDOM(lies('pages/analytics/index.html'), {
    url: 'https://myworklog.de/analytics/#product', runScripts: 'outside-only'
});
const w = dom.window;
const alle = s => [...w.document.querySelectorAll(s)];
const el = s => w.document.querySelector(s);
const abschnitte = () => alle('main > section, #liveReport').map(e => e.id);
const abrufe = [];
const tick = () => new Promise(resolve => setImmediate(resolve));

try {
    w.fetch = url => new Promise(resolve => {
        const u = new URL(url);
        abrufe.push({ pfad: u.pathname, tage: u.searchParams.get('range'),
            antworte: daten => resolve({ ok: true, json: async () => daten }) });
    });
    w.eval(lies('Assets/js/insights/insights.js'));
    await tick();
    const menu = el('.contents');
    const links = alle('.section-nav a');
    assert.equal(w.location.hash, '#product');
    assert.deepEqual(abschnitte(), ['overview', 'liveReport', 'content', 'geo', 'devices', 'suche',
        'sucheListen', 'usage', 'product', 'tech', 'infra']);
    assert.equal(links.length, 10);
    assert.equal(new Set(links.map(link => link.hash)).size, links.length);
    for (const link of links) {
        menu.open = true;
        const wechsel = new Promise(resolve => w.addEventListener('hashchange', resolve, { once: true }));
        link.click();
        await wechsel;
        assert.equal(menu.open, false);
        assert.equal(w.location.hash, link.hash);
        assert.ok(abschnitte().includes(link.hash.slice(1)));
        assert.equal(alle('main > section[hidden]').length, 0);
        if (link.hash === '#liveReport') assert.equal(el('#liveReport').open, true);
    }
    menu.open = true;
    links[2].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(menu.open, false);
    assert.equal(w.document.activeElement, menu.querySelector('summary'));
    el('[data-metric="sessions"]').click();
    assert.equal(alle('[data-metric][aria-pressed="true"]').length, 2);
    el('[data-metric="visitors"]').click();
    el('[data-metric="sessions"]').click();
    assert.deepEqual(alle('[data-metric][aria-pressed="true"]').map(b => b.dataset.metric), ['sessions']);
    el('[data-tab="entry"]').click();
    assert.deepEqual(alle('[data-group="pages"] [aria-pressed="true"]').map(b => b.dataset.tab), ['entry']);

    // Beim Wechsel läuft der erste Sammelabruf noch, die Suchantworten kommen in umgekehrter Reihenfolge.
    const haupt = () => abrufe.filter(a => a.pfad === '/');
    el('[data-range="30"]').click();
    el('[data-range="90"]').click();
    assert.deepEqual(haupt().map(a => a.tage), ['7']);
    haupt()[0].antworte({ summary: { visitors: 17 } });
    await tick();
    assert.equal(w.sessionStorage.getItem('mwl_an_cache_90'), null);
    assert.deepEqual(haupt().map(a => a.tage), ['7', '90']);
    haupt()[1].antworte({ summary: { visitors: 89 } });
    const suche = abrufe.filter(a => a.pfad === '/gsc').reverse();
    assert.equal(suche.length, 3);
    for (const a of suche) {
        a.antworte({ summe: { klicks: Number(a.tage) } });
        await tick();
    }
    assert.equal(el('#kVisitors').textContent, '89');
    assert.equal(JSON.parse(w.sessionStorage.getItem('mwl_an_cache_90')).data.summary.visitors, 89);
    assert.equal(el('#gscKlicks').textContent, '90');
    assert.equal(el('#notice').hidden, true);

    // Nach erfolgreichem Abruf darf ein Fehler beim Wechsel die alten 90 Tage nicht als 24 h ausgeben.
    el('[data-range="1"]').click();
    assert.equal(el('#overview').getAttribute('aria-busy'), 'true');
    assert.equal(el('#suche').getAttribute('aria-busy'), 'true');
    const fehler = [];
    w.console.error = (...args) => fehler.push(args.join(' '));
    haupt().at(-1).antworte({ error: 'Testfehler' });
    abrufe.filter(a => a.pfad === '/gsc').at(-1).antworte({ summe: { klicks: 15 } });
    await tick();
    assert.equal(fehler.length, 1);
    assert.ok(fehler[0].includes('Testfehler'));
    assert.equal(el('#overview').hidden, true);
    assert.equal(el('#notice').hidden, false);
    assert.equal(el('#suche').hidden, false);
    assert.equal(el('#suche').hasAttribute('aria-busy'), false);
    assert.equal(el('#gscKlicks').textContent, '15');
    assert.equal(el('#liveReport').hidden, false);
    el('#retryBtn').click();
    assert.equal(haupt().length, 4);
    assert.equal(haupt().at(-1).tage, '1');
    haupt().at(-1).antworte({ summary: { visitors: 8 } });
    await tick();
    assert.equal(el('#overview').hidden, false);
    assert.equal(el('#overview').hasAttribute('aria-busy'), false);
    assert.equal(el('#kVisitors').textContent, '8');
    assert.equal(el('#notice').hidden, true);
    console.log('Analytics: Sprungziele, Inhaltsmenü, Kennzahlen, Listen, Zeitraumwechsel und Fehlerbehandlung OK');
} finally {
    w.close();
}
