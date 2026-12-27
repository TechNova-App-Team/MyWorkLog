import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { JSDOM } from 'jsdom';
import { setTimeout as pause } from 'node:timers/promises';

const lesen = p => readFileSync(p, 'utf8').split('\r\n').join('\n');
const quelle = lesen('Assets/js/ausbilder-rahmenplan.js');
const verzeichnis = JSON.parse(lesen('Assets/data/rahmenplaene/verzeichnis.json'));
let pruefungen = 0;
function ok(wert, text) {
    assert.ok(wert, text);
    pruefungen++;
}

const {
    lernziele, abschnitte
} = new Function(quelle.replace('window.AusbilderRahmenplan = anzeigen;', 'return {lernziele,abschnitte};')
    .replace('(function () {', 'return (function () {'))();
const berufe = new Set();
for (const b of verzeichnis.berufe) {
    const plan = JSON.parse(lesen('Assets/data/rahmenplaene/' + b.id + '.json'));
    const varianten = new Set(abschnitte(plan, b).map(a => a.variante).filter(Boolean));
    if (!varianten.size) varianten.add('');
    for (const v of varianten) {
        const g = lernziele(plan, b, v);
        ok(g.length > 0, 'Keine Ziele: ' + b.m + ' ' + v);
        const alle = g.flatMap(p => p.ziele);
        ok(alle.every(z => z.key.length <= 4000), 'Zielschlüssel zu lang');
        if (b.m === 'Fachlagerist') ok(g.length === 11, 'Lagerlogistik gehört nicht zum Fachlageristen');
        if (b.m === 'Fachinformatiker' && v === 'Systemintegration') {
            ok(g.some(p => p.titel.includes('Netzwerken')) && !g.some(p => p.titel.includes('kundenspezifischen Software')), 'Fachrichtung');
        }
    }
    berufe.add(b.m);
}
ok(berufe.size >= 300, 'Berufskatalog geladen');

for (const [sprache, ohneTabelle] of [['de'], ['en'], ['de', true]]) {
    const {window:w} = new JSDOM(lesen('pages/ausbilder/index.html'), {
        url: 'https://test.invalid/ausbilder/?demo=stand', runScripts:'outside-only', pretendToBeVisual:true
    });
    const d = w.document;
    w.matchMedia = () => ({ matches: false });
    w.HTMLElement.prototype.scrollIntoView = () => {};
    d.documentElement.lang = sprache;
    const $ = sel => d.querySelector(sel);
    const klick = sel => { assert.ok($(sel), sel); $(sel).click(); };
    const warten = async test => {
        for(let i=0; i<80; i++) { if (test()) return; await pause(5); }
        assert.fail('Zeitüberschreitung: ' + test + ' ' + $('.arp-status')?.textContent);
    };
    w.BHB2B = { client: () => assert.fail('Demo darf keine Verbindung zur Datenbank öffnen') };
    w.fetch = async url => {
        assert.match(url, /^\/Assets\/data\/rahmenplaene\/[a-z0-9_-]+\.json/);
        return {ok:true,json:async()=>JSON.parse(lesen(url.slice(1).split('?')[0]))};
    };
    w.eval(quelle);
    const laden = new Promise(resolve => {
        d.head.appendChild = skript => {
            delete d.head.appendChild;
            w.eval(lesen('Assets/js/ausbilder-demo.js'));
            if (ohneTabelle) {
                const demo = w.MWLAusbilderDemo;
                w.MWLAusbilderDemo = b => { demo(b); b.ausbildungsstand = async () => { throw Object.assign(new Error(), { code: 'PGRST205' }); }; };
            }
            resolve(skript.onload());
        };
    });
    w.eval([...d.scripts].find(s=>s.textContent.includes('function demoStarten()')).textContent);
    await laden;
    if (ohneTabelle) {
        ok(!$('#abkR-stand') && $('.abk-reiter.is-an').dataset.ansicht==='pruefen', 'Vor der Migration fehlt der Reiter, der Rest steht');
        w.close();
        continue;
    }
    const bereit = () => $('.arp-liste [data-zeigen]');
    const zahl = k => Number($('[data-filterwert="' + k + '"] b').textContent);
    await warten(bereit);
    ok($('.abk-reiter.is-an').dataset.ansicht==='stand', 'Reiter');
    ok($('.arp-filter').textContent.includes(sprache==='de'?'Vermittelt':'Taught'), 'Sprache');
    // Ein Lernziel, zu dem noch nichts eingetragen ist: die Demo startet mit einem Zwischenstand.
    const auf = async () => {
        const offen = '.arp-abschnitte .arp-feld:not(.is-voll):not(.is-woche)';
        const nr = $(offen).dataset.feld;
        klick(offen);
        await warten(()=>$('.arp-rechts [data-ziel="' + nr + '"]'));
    };
    const taste = k => '[data-aktion="' + k + '"]';
    const markiert = k => $(taste(k))?.getAttribute('aria-pressed')==='true';
    ok(zahl('vermittelt') > 40 && zahl('prioritaet') === 2 && $('.arp-feld.is-woche'), 'Demo zeigt einen Zwischenstand: vermittelt, Priorität und Wochen');
    ok(d.querySelectorAll('.arp-felder .arp-feld').length === zahl('alle') && zahl('alle') === zahl('offen') + zahl('vermittelt'), 'Genau ein Feld je Lernziel');
    const suchen = text => {
        const feld = $('.ab-plan input[type=search]');
        feld.value = text;
        feld.dispatchEvent(new w.Event('input'));
    };
    const plan = $('.ab-plan');
    suchen('netz');
    const treffer = () => [...d.querySelectorAll('.arp-liste [data-zeigen]')].map(e => e.dataset.zeigen);
    const erwartet = treffer();
    ok(plan.classList.contains('zeigt-treffer') && erwartet.length > 1 && erwartet.length < zahl('alle'), 'Schmale Suche zeigt direkt die passenden Lernziele');
    klick('.arp-liste [data-zeigen]');
    ok(plan.dataset.tiefe === '2' && $('.arp-rechts [data-ziel]').dataset.ziel === erwartet[0], 'Treffer öffnet das richtige Lernziel');
    klick('[data-zurueck="1"]');
    ok(plan.dataset.tiefe === '0' && $('.ab-plan input[type=search]').value === 'netz', 'Zurück zur Suche mit unveränderter Eingabe');
    assert.deepEqual(treffer(), erwartet);
    suchen('kein-solches-lernziel');
    ok(plan.classList.contains('zeigt-treffer') && $('.arp-leer') && !treffer().length, 'Kein Treffer ist auch schmal sichtbar');
    suchen('');
    ok(!plan.classList.contains('zeigt-treffer') && bereit(), 'Leere Suche zeigt wieder Abschnitte');
    klick('[data-azi="1"]');
    await warten(bereit);
    const jonas = zahl('vermittelt');
    ok($('[data-az]').value==='1' && jonas > 0, 'Namen schalten das Auswahlfeld');
    klick('[data-azi="0"]');
    await warten(bereit);
    await auf();
    const ziel1 = $('.arp-rechts [data-ziel]').dataset.ziel;
    ok(!markiert('vermittelt') && !markiert('prioritaet') && !$('.arp-beleg'), 'Leeres Lernziel gewählt');
    klick(taste('prioritaet'));
    await warten(()=>markiert('prioritaet'));
    ok(!markiert('vermittelt'), 'Priorität ≠ vermittelt');
    klick(taste('wahl'));
    ok($('.arp-wahl select').options.length>0, 'Wochen zur Auswahl');
    ok(/[A-ZÄÖÜ]/.test($('.arp-wahl p').textContent), 'Vorschau zeigt den Wortlaut der Woche, nicht den kleingeschriebenen Suchtext');
    klick(taste('zuordnen'));
    await warten(()=>$('.arp-beleg'));
    ok(!markiert('vermittelt'), 'Verknüpfung bestätigt keine Vermittlung');
    klick(taste('vermittelt'));
    await warten(()=>markiert('vermittelt'));
    klick('[data-laden]');
    await warten(bereit);
    ok($('.arp-beleg') && markiert('vermittelt'), 'Änderungen bleiben nach erneutem Laden');
    klick('.arp-beleg [data-wz]');
    ok($('.abk-reiter.is-an').dataset.ansicht==='pruefen', 'Beleg öffnet Wochenstapel');
    klick('[data-ansicht="stand"]');
    await warten(bereit);
    ok($('.arp-rechts [data-ziel]').dataset.ziel===ziel1, 'Nach dem Öffnen einer Woche steht dasselbe Lernziel da');
    klick('[data-filterwert="prioritaet"]');
    ok($('.arp-beleg') && zahl('prioritaet')===3, 'Prioritätenfilter');
    klick(taste('loesen'));
    await warten(()=>!$('.arp-beleg'));
    ok(markiert('vermittelt'), 'Lösen behält Bestätigung');
    const wechseln = i => { $('[data-az]').value=String(i); $('[data-az]').dispatchEvent(new w.Event('change')); };
    wechseln(1);
    await warten(bereit);
    ok(zahl('vermittelt')===jonas,'Azubis getrennt');
    const original = w.BHB2B.ausbildungsstand;
    w.BHB2B.ausbildungsstand = async (b,id,plan,rev) => {
        if (plan) throw Object.assign(new Error(),{code:'KONFLIKT'});
        return original(b,id,plan,rev);
    };
    await auf();
    klick(taste('vermittelt'));
    await warten(()=>/Team hat|team changed/.test($('.arp-status').textContent));
    ok(!markiert('vermittelt'),'Kein Überschreiben bei veraltetem Stand');
    w.BHB2B.ausbildungsstand = async (...args) => {if(args[2]) throw new Error('offline');return original(...args);};
    klick(taste('vermittelt'));
    await warten(()=>/Nicht gespeichert|Not saved/.test($('.arp-status').textContent));
    ok(!markiert('vermittelt'),'Netzfehler zeigt alten Stand');
    w.BHB2B.ausbildungsstand = original;
    klick('[data-aendern]');
    const beruf = $('[name="beruf"]');
    beruf.value=String(verzeichnis.berufe.findIndex(b=>b.m==='Fachlagerist'));
    beruf.dispatchEvent(new w.Event('change'));
    await warten(()=>$('form.arp-form [type="submit"]:enabled'));
    let gefragt = 0;
    w.confirm = () => gefragt++ > 0;
    klick('form.arp-form [type="submit"]');
    ok($('form.arp-form'), 'Ohne Zustimmung bleibt der alte Plan');
    klick('form.arp-form [type="submit"]');
    await warten(bereit);
    ok($('.arp-inhalt h2').textContent.includes('Fachlagerist'), 'Wechsel gespeichert');
    ok(gefragt===2 && zahl('vermittelt')===0, 'Der Wechsel entfernt Zuordnungen erst nach Rückfrage');
    let gespeichert = null, abgleichen;
    const timer = w.setTimeout;
    w.setTimeout = (fn, ms) => ms === 60000 ? (abgleichen = fn) : timer(fn, ms);
    w.BHB2B.ausbildungsstand = async (betrieb, id, plan, revision, kurz) => {
        if (plan) {
            assert.equal(revision, gespeichert?.revision);
            gespeichert = { ...plan, revision:revision ? 'drei' : 'eins' };
        }
        return kurz && gespeichert ? { revision: gespeichert.revision } : gespeichert;
    };
    const root = $('.ab-plan');
    w.AusbilderRahmenplan(root, {betriebId:'b',azubis:[{userId:'a',name:'<b>Test</b>',berichte:[]}]},
        {abL:(de,en)=>sprache==='de'?de:en,esc:s=>String(s??'').replaceAll('<','&lt;')});
    await warten(()=>$('form.arp-form'));
    ok(!$('.ab-plan b') && $('[data-az]').textContent==='<b>Test</b>', 'Name bleibt Text');
    const neu = $('[name="beruf"]');
    neu.value=String(verzeichnis.berufe.findIndex(b=>b.m==='Fachinformatiker'));
    neu.dispatchEvent(new w.Event('change'));
    await warten(()=>$('[name="variante"]').options.length===5);
    $('[name="variante"]').value='Systemintegration';
    $('[name="beginn"]').value='2024-09-01';
    await abgleichen();
    ok($('[name="beginn"]').value==='2024-09-01', 'Leerer Stand behält Eingaben');
    gespeichert = {revision:'team'};
    await abgleichen();
    ok(/Neuer Stand|New changes/.test($('.arp-status').textContent) && $('[name="variante"]').value==='Systemintegration',
        'Parallele Ersteinrichtung wird gemeldet und überschreibt die Eingabe nicht');
    gespeichert = null;
    klick('form.arp-form [type="submit"]');
    await warten(bereit);
    ok(gespeichert.beginn==='2024-09-01' && gespeichert.variante==='Systemintegration', 'Erstanlage ohne bisherigen Plan');
    const fi = JSON.parse(lesen('Assets/data/rahmenplaene/fiausbv.json'));
    const ziel = lernziele(fi,verzeichnis.berufe[neu.value],'Anwendungsentwicklung')[0].ziele[0].key;
    gespeichert = {...gespeichert,revision:'zwei',variante:'Anwendungsentwicklung',
        ziele:{[ziel]:{prioritaet:false, vermittelt:false, wochen:['woche-zurueckgegeben']}}};
    await abgleichen();
    ok($('.arp-inhalt h2').textContent.includes('Anwendungsentwicklung'), 'Aktualisierung aus dem Team');
    await auf();
    klick(taste('prioritaet'));
    await warten(()=>markiert('prioritaet'));
    ok(!$('.arp-beleg') && gespeichert.ziele[ziel].wochen[0]==='woche-zurueckgegeben',
        'Ausgeblendete Zuordnungen gehen beim Priorisieren nicht verloren');
    w.BHB2B.ausbildungsstand=async()=>{throw Object.assign(new Error(),{code:'PGRST205'});};
    klick('[data-laden]');
    await warten(()=>/freigeschaltet|enabled/.test($('.arp-status').textContent));
    ok(!bereit(),'Ohne Migration keine Scheinbestätigung');
    w.close();
}

// Der Demo-Weg ersetzt die Datenbankmethoden. Deshalb die echten PostgREST-Filter zusätzlich prüfen.
{
    const {window:w}=new JSDOM('',{url:'https://test.invalid/',runScripts:'outside-only'});
    w.SUPABASE_CONFIG={URL:'https://test.invalid', ANON_KEY:'test'};
    w.localStorage.setItem('sb-test-auth-token','{}');
    const aufrufe=[];
    let antwort={data:null};
    w.supabase={createClient:()=>({
        auth:{getSession:async()=>({data:{session:{user:{id:'trainer'}}}})},
        from(tabelle) {
            const abfrage={tabelle,filter:{}};
            aufrufe.push(abfrage);
            return {
                select(s){abfrage.spalten=s;return this;},
                eq(k,v){abfrage.filter[k]=v;return this;},
                insert(p){abfrage.insert=p;return this;},
                update(p){abfrage.update=p;return this;},
                order(){return this;},
                limit(){return {data:[{betrieb_id:'betrieb',rolle:'ausbilder'}]};},
                maybeSingle(){return tabelle==='betriebe'?{data:{name:'Test'}}:antwort;}
            };
        }
    })};
    w.eval(lesen('Assets/js/berichtsheft/bh-b2b.js'));
    const laden=w.BHB2B.ausbildungsstand;
    await assert.rejects(laden('anderer','azubi'));
    ok(await laden('betrieb','azubi')===null,'Kein Plan');
    antwort={data:{revision:'neu'}};
    await laden('betrieb','azubi',{beruf:'fiausbv'});
    assert.deepEqual(aufrufe.at(-1).insert.azubi_id,'azubi');
    await laden('betrieb','azubi',{ziele:{}},'alt');
    assert.deepEqual(aufrufe.at(-1).filter,{betrieb_id:'betrieb',azubi_id:'azubi',revision:'alt'});
    await laden('betrieb','azubi',null,null,true);
    ok(aufrufe.at(-1).spalten==='revision','Abgleich lädt nur Revision');
    antwort={data:null};
    await assert.rejects(laden('betrieb','azubi',{ziele:{}},'alt'),{code:'KONFLIKT'});
    antwort={error:{code:'23505'}};
    await assert.rejects(laden('betrieb','azubi',{beruf:'fiausbv'}),{code:'KONFLIKT'});
    w.close();
}
console.log('Ausbildungsstand: '+pruefungen+' OK');
