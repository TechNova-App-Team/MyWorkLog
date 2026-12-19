import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const lies = pfad => readFileSync(new URL('../' + pfad, import.meta.url), 'utf8').split('\r\n').join('\n');
const aktion = lies('Assets/js/pass-aktion.js');
const start = Date.parse('2026-12-18T23:00:00Z');
const ende = Date.parse('2027-01-04T23:00:00Z');
function seite(name, werben = true) {
    const { window: w } = new JSDOM(lies('pages/' + name + '/index.html'), {
        url: 'http://localhost:5001/' + name + '/', runScripts: 'outside-only'
    });
    w.mwlPassWerben = () => werben;
    w.Date.now = () => start - 1;
    w.eval(aktion);
    return w;
}
function zeit(w, jetzt) {
    w.Date.now = () => jetzt;
    w.document.dispatchEvent(new w.Event('visibilitychange'));
}
for (const name of ['kaufen', 'preise']) {
    const w = seite(name);
    const doc = w.document;
    const preise = () => Array.from(doc.querySelectorAll('.kf-option b, #prStaffel dd span'), el => el.lastChild.textContent);
    const normal = ['9,99 €', '14,99 €', '17,99 €'];
    assert.deepEqual(preise(), normal);
    assert.equal(doc.querySelector('.pass-aktion'), null);
    zeit(w, start);
    assert.match(doc.querySelector('.pass-aktion').textContent, /4. Januar 2027/);
    if (name === 'preise') assert.match(doc.querySelector('#pass.pass-reduziert .pr-tarif-marke').textContent, /20 % Rabatt bis 4. Januar 2027/);
    zeit(w, ende - 1);
    assert.equal(doc.querySelectorAll('.pass-aktion').length, 1);
    assert.deepEqual(preise(), ['7,99 €', '11,99 €', '14,39 €']);
    assert.deepEqual(Array.from(doc.querySelectorAll('.pass-alt'), el => el.textContent), normal);
    assert.deepEqual(Array.from(doc.querySelectorAll('.kf-monat, .pr-monat'), el => el.textContent.split(' ')[1]), ['34', '34', '30']);
    if (name === 'kaufen') {
        const zahlungen = [];
        w.MWLPass = { angemeldet: () => true, kasse: async (dauer, cent) => {
            zahlungen.push([dauer, cent]);
            return { ok: false, fehler: 'preis' };
        }};
        w.eval(lies('Assets/js/kaufen.js'));
        await new Promise(resolve => w.addEventListener('load', resolve, { once: true }));
        for (const radio of doc.querySelectorAll('.kf-option input')) {
            radio.click();
            assert.ok(doc.getElementById('kfKaufenText').textContent.endsWith(radio.dataset.preis + ' €'));
            doc.getElementById('kfKaufen').click();
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(doc.getElementById('kfKaufen').disabled, false);
        }
        assert.deepEqual(zahlungen, [['2',799],['3',1199],['4',1439]]);
        assert.match(doc.getElementById('kfMeldung').textContent, /Preis hat sich geändert/);
    }
    zeit(w, ende);
    assert.deepEqual(preise(), normal);
    assert.equal(doc.querySelector('.pass-aktion, .pass-alt, .pass-reduziert'), null);
    if (name === 'kaufen') assert.match(doc.getElementById('kfKaufenText').textContent, /17,99 €/);
    w.close();
}
for (const werben of [true, false]) {
    const w = seite('berichtsheft', werben);
    zeit(w, start);
    const band = w.document.querySelector('.pass-aktion');
    assert.equal(!!band, werben);
    if (werben) {
        assert.equal(band.querySelector('a').pathname, '/kaufen/');
        band.querySelector('button').click();
        assert.equal(w.document.querySelector('.pass-aktion'), null);
    }
    w.close();
}
// Fußzeile (ph-init.js): vor dem Start normal, in der Aktion der Aktionssatz, nach dem Ende wieder
// normal. Bis 19.12.2026 blendete der Ende-Timer das ganze Band aus statt den Satz zurückzusetzen.
const phInit = lies('Assets/js/ph-init.js');
for (const [art, jetzt] of [['davor', start - 1], ['drin', start], ['danach', ende]]) {
    const { window: w } = new JSDOM('<!doctype html><html lang="de"><body><div id="footerPass" hidden><span class="footer-pass-text">Normal</span><a href="/preise/">x</a></div></body></html>',
        { url: 'http://localhost:5001/berichtsheft/', runScripts: 'outside-only' });
    const timer = [];
    w.setTimeout = (fn, ms) => { timer.push([fn, ms]); return timer.length; };
    w.Date.now = () => jetzt;
    w.eval(phInit);
    const satz = () => w.document.querySelector('.footer-pass-text').textContent;
    assert.equal(w.document.getElementById('footerPass').hidden, false, 'Band sichtbar (' + art + ')');
    if (art === 'drin') {
        assert.match(satz(), /4\. Januar 2027/);
        const ab = timer.find(([, ms]) => ms === ende - start);
        assert.ok(ab, 'Ende-Timer gestellt');
        w.Date.now = () => ende;
        ab[0]();
        assert.equal(satz(), 'Normal');
        assert.equal(w.document.getElementById('footerPass').hidden, false, 'Band bleibt nach dem Ende');
    } else assert.equal(satz(), 'Normal', 'kein Aktionssatz (' + art + ')');
    w.close();
}
console.log('Weihnachtsaktion OK – Zeitgrenzen, Endpreise, Monatswerte, Kaufknopf, Preiswechsel, Hinweis und Fußzeile');
