/**
 * Skill-Verzeichnis fuer KI-Agenten: /.well-known/agent-skills/index.json
 * (Agent Skills Discovery RFC v0.2.0, gesucht u. a. von isitagentready.com).
 *
 *   node tools/agent-skills.test.mjs            pruefen (laeuft in run-tests)
 *   node tools/agent-skills.test.mjs --schreiben index.json aus den SKILL.md neu erzeugen
 *
 * Der `digest` ist sha256 ueber die AUSGELIEFERTEN Bytes. Deshalb steht
 * `.well-known/agent-skills/** -text` in .gitattributes: mit core.autocrlf=true
 * laege die Datei lokal mit CRLF da, Cloudflare klont mit LF — lokal gruen, live
 * falsche Pruefsumme (dieselbe Falle wie vis-network, CLAUDE.md „integrity“).
 * Nach jeder Aenderung an einer SKILL.md: --schreiben, sonst schlaegt dieser Test an.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORDNER = path.join(ROOT, '.well-known', 'agent-skills');
const INDEX = path.join(ORDNER, 'index.json');
const SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';
const NAME_OK = /^[a-z0-9]+(-[a-z0-9]+)*$/;

let ok = 0, fail = 0;
const pruefe = (bed, name) => { if (bed) ok++; else { fail++; console.log('  FEHLER: ' + name); } };

function vorspann(text) {
  if (!text.startsWith('---\n')) return null;
  const ende = text.indexOf('\n---\n', 4);
  if (ende < 0) return null;
  const felder = {};
  for (const zeile of text.slice(4, ende).split('\n')) {
    const i = zeile.indexOf(':');
    if (i > 0) felder[zeile.slice(0, i).trim()] = zeile.slice(i + 1).trim();
  }
  return felder;
}

const ordner = readdirSync(ORDNER, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
const soll = { $schema: SCHEMA, skills: [] };
for (const name of ordner) {
  const datei = path.join(ORDNER, name, 'SKILL.md');
  pruefe(existsSync(datei), name + ': SKILL.md vorhanden');
  if (!existsSync(datei)) continue;
  const bytes = readFileSync(datei);
  const text = bytes.toString('utf8');
  pruefe(!bytes.includes(0x0d), name + ': nur LF (sonst stimmt der digest live nicht)');
  const vs = vorspann(text);
  pruefe(!!vs, name + ': Vorspann mit --- vorhanden');
  if (!vs) continue;
  pruefe(NAME_OK.test(name) && vs.name === name, name + ': name im Vorspann = Ordnername, nur a-z0-9 und -');
  pruefe((vs.description || '').length >= 40 && vs.description.length <= 1024, name + ': description 40–1024 Zeichen');
  pruefe(/^# /m.test(text), name + ': hat eine Ueberschrift');
  soll.skills.push({
    name,
    type: 'skill-md',
    description: vs.description,
    url: '/.well-known/agent-skills/' + name + '/SKILL.md',
    digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
  });
}

const sollText = JSON.stringify(soll, null, 2) + '\n';
if (process.argv.includes('--schreiben')) {
  writeFileSync(INDEX, sollText);
  console.log('index.json geschrieben: ' + soll.skills.map(s => s.name).join(', '));
} else {
  pruefe(existsSync(INDEX), 'index.json vorhanden');
  const ist = existsSync(INDEX) ? readFileSync(INDEX) : Buffer.alloc(0);
  pruefe(!ist.includes(0x0d), 'index.json nur LF');
  pruefe(ist.toString('utf8') === sollText, 'index.json passt zu den SKILL.md (sonst: node tools/agent-skills.test.mjs --schreiben)');
}

pruefe(soll.skills.length > 0, 'Gegenprobe: es gibt ueberhaupt Skills zu pruefen');
console.log('agent-skills: ' + ok + ' ok, ' + fail + ' fehlgeschlagen');
process.exit(fail ? 1 : 0);
