#!/usr/bin/env node
/**
 * Faehrt alle tools/*.test.mjs und meldet am Ende, was durchfiel.
 *
 * WARUM NICHT `for t in tools/*.test.mjs; do node "$t"; done`: das bricht beim
 * ersten Fehlschlag ab (oder verschluckt ihn ganz), und unter PowerShell laeuft
 * es gar nicht. Hier sieht man in EINEM Durchgang alle kaputten Tests.
 *
 * `npm run test:all` — dieselbe Liste wie in der GitHub Action.
 *
 * Gleichzeitig, hoechstens 12 und nie mehr als Kerne: nacheinander dauerte es rund 6 Minuten, so
 * rund 2 (01.01.2027; turbo-abbruch allein wartet 112 s auf echte Zeitgrenzen). Was rot ist, laeuft
 * danach einzeln noch einmal, erst dieses Ergebnis zaehlt: so faellt kein Test nur durch Gedraenge.
 */

import { readdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
// pass/tests/ liegt gitignored (Code der Pass-Funktionen geht nie ins Repo) — lokal
// laufen die Tests mit, in CI gibt es den Ordner nicht.
const PASS = path.join(TOOLS, '..', 'pass', 'tests');
// workers/ ist ebenso gitignored; die Offline-Tests der Worker (fetch/KV als Attrappe) liefen
// bis 17.11.2026 nur, wenn man sie von Hand rief — die Audit-Faelle dort also nie mit.
const WORKERS = path.join(TOOLS, '..', 'workers');
const workerTests = existsSync(WORKERS)
  ? readdirSync(WORKERS, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(d =>
      readdirSync(path.join(WORKERS, d.name)).filter(f => f.endsWith('.test.mjs')).sort()
        .map(f => path.join('..', 'workers', d.name, f)))
  : [];
const tests = [
  ...readdirSync(TOOLS).filter(f => f.endsWith('.test.mjs')).sort(),
  ...(existsSync(PASS) ? readdirSync(PASS).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('..', 'pass', 'tests', f)) : []),
  ...workerTests,
];

// Exit 2 heisst "uebersprungen, mit Begruendung" — aktuell nur
// umfrage-worker.test.mjs, dessen Quelle (workers/) gitignored ist und auf einem
// Runner gar nicht existiert. Ein uebersprungener Test darf NICHT als gruen
// durchgehen: sonst meldet die Zeile am Ende eine Deckung, die es nicht gibt.
const durchgefallen = [];
const uebersprungen = [];

const ALLEIN = /stamp-diff\.test/;   // schreibt eine Seite im Repo um und wieder zurueck
const ZUERST = /turbo-abbruch|strom\.test|doppelseite|strip-comments|freunde-client/;   // die langsamsten

const lauf = t => new Promise(fertig => {
  let aus = '';
  const p = spawn(process.execPath, [path.join(TOOLS, t)]);
  p.stdout.on('data', d => { aus += d; });
  p.stderr.on('data', d => { aus += d; });
  p.on('close', code => fertig({ t, code, aus }));
});
const zeige = e => process.stdout.write(`──────── ${e.t}\n${e.aus}`);

const rot = [];
const werte = e => {
  if (e.code === 2) { zeige(e); uebersprungen.push(e.t); }
  else if (e.code === 0) zeige(e);
  else rot.push(e.t);
};
const schlange = tests.filter(t => !ALLEIN.test(t)).sort((a, b) => ZUERST.test(b) - ZUERST.test(a));
await Promise.all(Array.from({ length: Math.min(12, availableParallelism()) }, async () => {
  while (schlange.length) werte(await lauf(schlange.shift()));
}));
for (const t of tests.filter(t => ALLEIN.test(t))) werte(await lauf(t));
for (const t of rot) {
  const e = await lauf(t);
  zeige(e);
  if (e.code === 0) console.log(`  (${t} war im gleichzeitigen Lauf rot, einzeln gruen)`);
  else durchgefallen.push(t);
}

const gelaufen = tests.length - uebersprungen.length;
console.log('');
if (durchgefallen.length === 0) {
  console.log(`✓ ${gelaufen}/${gelaufen} gelaufene Tests gruen.`);
  if (uebersprungen.length) {
    console.log(`  ${uebersprungen.length} uebersprungen: ${uebersprungen.join(', ')}`);
  }
  process.exit(0);
}
console.error(`✗ ${durchgefallen.length} von ${gelaufen} gelaufenen Tests durchgefallen:`);
durchgefallen.forEach(t => console.error('    ' + t));
if (uebersprungen.length) console.error(`  (${uebersprungen.length} uebersprungen: ${uebersprungen.join(', ')})`);
process.exit(1);
