#!/usr/bin/env node
// ═══ TEST: Avatar-Kürzel (automatisch & custom) ═══
//
// Prueft:
// 1. Automatische Kuerzel-Berechnung aus dem Namen:
//    - Mehrwort-Namen: Erster Buchstabe des ersten + letzten Wortes ("Max Mustermann" → "MM")
//    - Einzelwort-Namen: Erste zwei Buchstaben ("Max" → "MA")
//    - Leer: Personen-Symbol
// 2. Custom Avatar-Kuerzel (data.settings.avatarInitials):
//    - Wenn gesetzt, ueberschreibt es das automatische Kuerzel ("HK")
//    - Trimmung & Uppercase (" hk " → "HK")
//    - Maximal 2 Zeichen ("ABC" → "AB")
//    - Wenn geleert/entfernt, greift wieder das automatische Kuerzel
// 3. Ordnerruecken und Profilmenue (#popoverAvatar) zeigen dasselbe.
// 4. Input-Feld #confAvatarInitials in components/modals/modals.html existiert mit maxlength="2".
//
// Aufruf: node tools/avatar-initials.test.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fehler = 0;
const ok = (b, txt) => { console.log(`  ${b ? 'OK  ' : 'FAIL'}   ${txt}`); if (!b) fehler++; };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

console.log('\n── Markup & UI-Elemente ───────────────────────────────────────');
const modalsHtml = lies('components/modals/modals.html');
const modalDoc = new JSDOM(modalsHtml).window.document;

const input = modalDoc.getElementById('confAvatarInitials');
ok(!!input, '#confAvatarInitials im Modals-Markup vorhanden');
ok(input && input.getAttribute('maxlength') === '2', '#confAvatarInitials hat maxlength="2"');
ok(input && input.classList.contains('st-field'), '#confAvatarInitials nutzt .st-field (Zeilen-Eingabe der Einstellungen)');
ok(input && input.closest('.profile-card') !== null, '#confAvatarInitials liegt in der Profilkarte (das Skript sucht es dort)');

ok(!!new JSDOM(lies('components/profil/profil.html')).window.document.getElementById('popoverAvatar'), '#popoverAvatar in profil.html vorhanden');

console.log('\n── JS-Logik & Verhalten ───────────────────────────────────────');
// Das echte ordner.js schreibt die Kuerzel: in den Ruecken, ins Fach und ins Profilmenue.
const dom = new JSDOM('<!DOCTYPE html><html><body><div id="popoverAvatar">SK</div></body></html>', { url: 'https://test.invalid/', runScripts: 'dangerously', pretendToBeVisual: true });
const win = dom.window;
win.data = { settings: { name: 'Max Mustermann', avatarInitials: '' } };
global.data = win.data;
const skript = win.document.createElement('script');
skript.setAttribute('data-app', '');
skript.textContent = lies('Assets/js/ordner.js');
win.document.body.prepend(skript);
const schreiben = () => win.mwlOrdner.stand();
const ruecken = () => win.document.querySelector('.ord-unten [data-initialen]');

// Test 1: Name mit 2 Wörtern, kein Custom Initials
global.data.settings.name = 'Max Mustermann';
global.data.settings.avatarInitials = '';
schreiben();
ok(ruecken().textContent === 'MM', 'Automatisches Kuerzel (2 Woerter): "Max Mustermann" → "MM" im Ruecken');
ok(win.document.getElementById('popoverAvatar').textContent === 'MM', 'Automatisches Kuerzel (2 Woerter): "Max Mustermann" → "MM" in #popoverAvatar');

// Test 2: Name mit 1 Wort
global.data.settings.name = 'Sven';
global.data.settings.avatarInitials = '';
schreiben();
ok(ruecken().textContent === 'SV', 'Automatisches Kuerzel (1 Wort): "Sven" → "SV"');

// Test 3: Name mit 3 Wörtern (erstes und letztes Wort)
global.data.settings.name = 'Hans Peter Mueller';
global.data.settings.avatarInitials = '';
schreiben();
ok(ruecken().textContent === 'HM', 'Automatisches Kuerzel (3 Woerter): "Hans Peter Mueller" → "HM"');

// Test 4: Custom Initials gesetzt
global.data.settings.name = 'Max Mustermann';
global.data.settings.avatarInitials = 'HK';
schreiben();
ok(ruecken().textContent === 'HK', 'Custom Kuerzel "HK" ueberschreibt automatische Kuerzel im Ruecken');
ok(win.document.getElementById('popoverAvatar').textContent === 'HK', 'Custom Kuerzel "HK" ueberschreibt automatische Kuerzel in #popoverAvatar');

// Test 5: Custom Initials mit Kleinbuchstaben und Leerzeichen
global.data.settings.avatarInitials = '  xy  ';
schreiben();
ok(ruecken().textContent === 'XY', 'Custom Kuerzel "  xy  " getrimmt und gross: "XY"');

// Test 6: Custom Initials mit 3 Zeichen wird auf 2 gekuerzt
global.data.settings.avatarInitials = 'DEV';
schreiben();
ok(ruecken().textContent === 'DE', 'Custom Kuerzel "DEV" gekuerzt auf 2 Zeichen: "DE"');

// Test 7: Custom Initials zurueckgesetzt (leer) -> Fallback wieder aktiv
global.data.settings.avatarInitials = '';
global.data.settings.name = 'Hans Klaus';
schreiben();
ok(ruecken().textContent === 'HK', 'Nach Leeren von custom initials: Fallback auf "Hans Klaus" → "HK"');

// Test 8: Weder Name noch Custom Initials
global.data.settings.name = '';
global.data.settings.avatarInitials = '';
schreiben();
ok(!!ruecken().querySelector('svg') && ruecken().textContent === '', 'Ohne Name und ohne Custom: Personen-Symbol statt eines erfundenen Buchstabens');

console.log('');
if (fehler) { console.error(`✗ ${fehler} Pruefung(en) durchgefallen.`); process.exit(1); }
console.log('✓ Avatar-Kuerzel: alle Pruefungen gruen.');
