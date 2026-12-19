import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const dom = new JSDOM(['components/dashboard/dashboard.html', 'components/sidebar/sidebar.html', 'index.template.html'].map(lies).join(''), {
    url: 'https://test.invalid/', runScripts: 'outside-only', pretendToBeVisual: true
});
const w = dom.window, doc = w.document, speicher = w.localStorage;
const $ = s => doc.querySelector(s);
let anzahl = 0;
function gleich(ist, soll, grund) { assert.deepEqual(ist, soll, grund); anzahl++; }
let heute = '2026-12-20';
w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [heute + 'T09:00:00'])); }
};
w.matchMedia = () => ({ matches: true });
w.data = { entries: [], settings: {} };
const utils = lies('components/core/utils.js');
const start = utils.indexOf('function getWeek(d)');
gleich(start >= 0, true);
const dashboard = lies('components/dashboard/dashboard-neu.js');
gleich(dashboard.lastIndexOf('if (document.readyState') > 0, true);
const api = w.eval([
    utils.slice(start, utils.indexOf('\n    }', start) + 6),
    dashboard.slice(0, dashboard.lastIndexOf('if (document.readyState')),
    '({dnHeftStart,dnHeftStand,dnHeftEnde,dnRenderHeft,dnLayout,dnApplyLayout,dnResetLayout,dnOpenMenu,dnClick,dnISO})'
].join('\n'));
const original = w.eval([
    ...['bhParseDatum','bhHauptAppSettings','bhAusbildungsZeitraum'].map(n => funktion('bh-basis.js', n)),
    ...['hfYMD','hfMontag','hfAusDatum','hfLuecken'].map(n => funktion('bh-uebersicht.js', n)),
    '(liste => { window.reports = liste; return hfLuecken().map(hfYMD); })'
].join('\n'));
const bericht = (dateFrom, status = 'complete') => ({dateFrom, status});
const alt = bericht('2026-11-23'), jetzt = bericht('2026-12-14');
function vergleich(liste, erwartet) {
    const ist = Array.from(api.dnHeftStand(liste, api.dnHeftEnde()).luecken, api.dnISO);
    gleich(ist, Array.from(original(liste)), 'Abweichung vom Heft am ' + heute);
    gleich(ist.length, erwartet, 'Zahl der Lücken am ' + heute);
}
vergleich([], 0);
vergleich([alt], 2);
vergleich([alt, jetzt, jetzt, bericht('2026-12-01', 'incomplete')], 1);
vergleich([jetzt], 0);
vergleich([bericht('2000-01-03')], 519);
heute = '2026-12-21';
vergleich([alt], 3);
heute = '2027-01-04';
vergleich([jetzt], 2);
heute = '2026-04-06';
vergleich([bericht('2026-03-16')], 2);
heute = '2026-11-02';
vergleich([bericht('2026-10-12')], 2);
heute = '2026-12-20';
w.data.settings.ihk = {start:'2024-01-01', end:'2026-12-02'};
speicher.tg_pro_data = JSON.stringify(w.data);
vergleich([alt], 1);
speicher.pdf_personal_cfg = '{"ende":"23.11.2026"}';
vergleich([alt], 0);
speicher.clear();
w.data.settings = {};
vergleich([alt], 2);

let netz = 0, schreiben = 0, saves = 0;
w.fetch = () => { netz++; };
w.XMLHttpRequest.prototype.send = () => { netz++; };
w.save = () => { saves++; };
const set = w.Storage.prototype.setItem;
w.Storage.prototype.setItem = function (...args) { schreiben++; set.apply(this, args); };
const stichtag = new Date(2026, 11, 20).getTime();
const reihenfolge = () => api.dnLayout().order.join(',');
const neu = 'heft,week,today,vac,cal';
gleich(reihenfolge(), neu);
w.data.entries = [{id:'alt'}, {id:stichtag, date:'2020-01-01'}];
gleich(reihenfolge(), neu);
w.data.entries.push({id:stichtag-1});
gleich(reihenfolge(), 'week,today,vac,cal,heft');
api.dnApplyLayout();
gleich(JSON.stringify(w.data.settings), '{}');
const layout = w.data.settings.dashLayout = { order:['cal','today','vac','week'] };
gleich(reihenfolge(), 'cal,today,vac,week,heft');
layout.order.splice(1,0,'heft');
gleich(reihenfolge(), 'cal,heft,today,vac,week');
const karte = $('.dn-heft'), link = $('#dnHeftLink');
for (const heft of ['s','m','l','f']) {
    layout.size = {heft};
    api.dnApplyLayout();
    gleich(karte.dataset.size, heft);
}
api.dnHeftStart();
function zeige(liste, zustand) {
    speicher.berichtsheft_reports = JSON.stringify(liste);
    api.dnRenderHeft();
    gleich(link.dataset.zustand, zustand);
    return $('#dnHeftStand').textContent;
}
const zahlen = () => Array.from(doc.querySelectorAll('.dn-heftzahl'), z => z.textContent);
w.data.entries = Array.from({length:5}, (_,i) => ({date:'2026-12-' + (14+i),id:stichtag+i}));
gleich(zeige([], 'neu'), 'Erster Wochenbericht');
zeige([null], 'unbekannt');
zeige([{dateFrom:'2026-12-14'}], 'unbekannt');
zeige([jetzt], 'fertig');
gleich(zahlen(), []);
gleich(link.pathname, '/berichtsheft/');
zeige([alt], 'leer');
gleich(zahlen(), ['2','2']);
const tag = {...jetzt,status:'incomplete', mode:'daily',dailyActivities:{monday:'a',tuesday:'b',wednesday:'c',thursday:' ',saturday:'x'}};
gleich(zeige([tag], 'entwurf'), '3 von 5 Tagen dieser Woche geschrieben');
tag.dailyActivities.friday = 'd';
gleich(zeige([tag], 'entwurf').startsWith('4 von 5'), true);
tag.dailyActivities.thursday = 'e';
gleich(zeige([tag], 'entwurf').startsWith('5 von 5'), true);
zeige([{...tag,status:'complete'}], 'fertig');
gleich(zeige([{...tag,mode:'weekly'}], 'entwurf'), 'Bericht dieser Woche angefangen');
zeige([tag, jetzt], 'fertig');
zeige([{week:51,status:'signed'}], 'fertig');
const zurueck = {...alt,approval:{state:'rejected',note:'Geheim'}};
gleich(zeige([zurueck,tag], 'rueckgabe'), 'KW 48 zur Überarbeitung zurückgegeben, dazu 2 weitere Wochen nicht angelegt');
gleich(zeige([zurueck,{...zurueck,dateFrom:'2026-12-07'}], 'rueckgabe'), 'KW 50 zur Überarbeitung zurückgegeben, dazu 1 weitere Woche nicht angelegt');
gleich(zahlen(), ['1','1']);
gleich($('#dnHeftMobil').title, '1 Woche nicht angelegt');
zeige([alt,tag], 'entwurf');
gleich(zeige([alt,jetzt], 'luecke'), '2 Wochen nicht angelegt, die älteste ist KW 49');
doc.documentElement.lang = 'en';
gleich(zeige([alt,jetzt], 'luecke'), '2 weeks not started, earliest is Week 49');
gleich(link.pathname, '/en/berichtsheft/');
layout.hidden = ['heft'];
api.dnApplyLayout();
gleich(karte.hidden, true);
gleich(zahlen(), ['2','2']);
layout.hidden = [];
api.dnApplyLayout();
gleich(karte.hidden, false);
const menue = $('.dn-heft .dn-more');
menue.focus();
api.dnApplyLayout();
api.dnRenderHeft();
gleich(doc.activeElement, menue);
api.dnOpenMenu(menue);
gleich(doc.activeElement.dataset.dn, 'mod-size');
api.dnOpenMenu(menue);
const stil = doc.createElement('style');
stil.textContent = '.dn-menu__size { display: none; }';
doc.head.append(stil);
api.dnOpenMenu(menue);
gleich(doc.activeElement.dataset.dn, 'edit');
const fokus = doc.activeElement;
gleich(fokus.closest('.dn-menu') !== null, true);
api.dnApplyLayout();
api.dnRenderHeft();
gleich(doc.activeElement, fokus);
gleich(karte.classList.contains('has-menu'), true);
gleich(karte.querySelectorAll('.dn-menu__t').length, 0);
gleich(karte.querySelectorAll('.dn-menu__it').length, 3);
speicher.berichtsheft_reports = '{';
w.dispatchEvent(new w.StorageEvent('storage', {key:'berichtsheft_reports'}));
gleich(link.dataset.zustand, 'unbekannt');
gleich(zahlen(), []);
speicher.berichtsheft_reports = JSON.stringify([alt]);
w.dispatchEvent(new w.Event('pageshow'));
gleich(zahlen(), ['2','2']);
speicher.berichtsheft_reports = '[]';
doc.dispatchEvent(new w.Event('visibilitychange'));
gleich(zahlen(), []);
gleich([netz,schreiben,saves], [0,0,0]);
w.fetch();
speicher.setItem('probe','1');
api.dnResetLayout();
gleich([netz,schreiben,saves], [1,1,1]);
gleich(reihenfolge(), neu);
let event;
link.addEventListener('click', e => e.preventDefault());
link.click();
gleich(event, undefined);
w.mwlEvent = (...args) => { event = JSON.stringify(args); };
link.click();
gleich(event, JSON.stringify(['heft_karte',{aktion:'klick_neu'},{transport:'sendBeacon'}]));
w.close();
console.log('Dashboard-Berichtsheft: ' + anzahl + ' OK, 0 FAIL');
