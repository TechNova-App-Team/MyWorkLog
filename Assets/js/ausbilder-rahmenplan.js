(function () {
    'use strict';
    const pfad = '/Assets/data/rahmenplaene/';
    let auswahl;
    const plaene = new Map();

    async function laden(datei) {
        if (!plaene.has(datei)) {
            plaene.set(datei, fetch(pfad + datei).then(r => {
                if (!r.ok) throw new Error('Rahmenplan nicht verfügbar');
                return r.json();
            }).catch(e => { plaene.delete(datei); throw e; }));
        }
        return plaene.get(datei);
    }

    function abschnitte(plan, beruf) {
        return plan.abschnitte.filter((a, i) => {
            if (a.berufe && !a.berufe.includes(beruf.i)) return false;
            // Diese Sammelverordnungen haben im Datensatz keine Zuordnung über a.berufe.
            if (beruf.id === 'lwlogausbv') return i === beruf.i;
            if (beruf.id === 'renopatausbv_2015') return i === 0 || i === 5 || i === beruf.i + 1;
            if (beruf.id === 'tpdesign_tsysplausbv') return (i < 5 ? 0 : 1) === beruf.i;
            return true;
        });
    }

    function lernziele(plan, beruf, variante) {
        const gruppen = [], bekannt = new Set();
        for (const a of abschnitte(plan, beruf)) {
            if (a.variante && a.variante !== variante) continue;
            for (const p of a.positionen) {
                const fenster = (a.fenster || []).filter((_, i) => p.zeit?.[i] > 0);
                const gruppe = { titel: p.titel, pflicht: a.pflicht, fenster, ziele: [] };
                for (const text of p.ziele) {
                    // Nach Einfügen oder Umsortieren eines Lernziels darf keine fremde Bestätigung mitwandern.
                    const key = JSON.stringify([a.titel, p.nr, p.titel, text]);
                    if (bekannt.has(key)) continue;
                    bekannt.add(key);
                    gruppe.ziele.push({ key, text });
                }
                if (gruppe.ziele.length) gruppen.push(gruppe);
            }
        }
        return gruppen;
    }

    function monatSeit(iso) {
        if (!iso) return null;
        const heute = new Date();
        const [j, m, t] = iso.split('-').map(Number);
        return Math.max(0, (heute.getFullYear() - j) * 12 + heute.getMonth() - m + 2 - Number(heute.getDate() < t));
    }

    function anzeigen(root, daten, { abL: L, esc, fmtDate, suchText, wochenText, standVon, demo }) {
        const $ = sel => root.querySelector(sel);
        const azubis = daten.azubis;
        let ai = azubis.findIndex(a => a.userId === auswahl?.id && daten.betriebId === auswahl.betrieb);
        if (ai < 0) ai = 0;
        let stand, katalog, plan, beruf, gruppen, ziele, wochen;
        let lauf = 0, filter = 'alle', suche = '', speichert = false;
        const abgleich = (...args) => BHB2B.ausbildungsstand(daten.betriebId, azubis[ai].userId, ...args);
        const name = b => b.w ? b.m + ' / ' + b.w : b.m;
        const option = (wert, text, an) => '<option value="' + esc(wert) + '"' + (an ? ' selected' : '') + '>' + esc(text) + '</option>';
        const planFuer = b => laden(encodeURIComponent(b.id) + '.json?v=' + encodeURIComponent(katalog.v || katalog.stand));
        const zielStand = z => stand.ziele[z.key] || { prioritaet: false, vermittelt: false, wochen: [] };
        const belege = z => zielStand(z).wochen.filter(id => wochen.has(id));
        const woche = b => L('KW ', 'Week ') + b.kw + ' · ' + fmtDate(b.datum_von);
        const offen = new Set();

        root.innerHTML = '<header><label>' + L('Azubi', 'Apprentice') + '<select data-az>' +
            azubis.map((a, i) => option(i, a.name || L('Azubi ', 'Apprentice ') + (i + 1), i === ai)).join('') +
            '</select></label><button data-laden>' + L('Stand aktualisieren', 'Refresh progress') + '</button></header>' +
            '<p class="arp-status" role="status"></p><div class="arp-inhalt"></div>';
        const box = $('.arp-inhalt'), status = $('.arp-status');
        const hinweis = demo ? L('Demo · Änderungen bleiben in diesem Tab.', 'Demo · Changes stay in this tab.')
            : L('Gemeinsam im Ausbilderteam. Der Plan wird einmal pro Minute abgeglichen.', 'Shared with trainers. The plan syncs once a minute.');

        async function start(meldung) {
            const nr = ++lauf;
            status.textContent = L('Ausbildungsstand wird geladen …', 'Loading training progress…');
            box.replaceChildren();
            try {
                const [liste, aktuell] = await Promise.all([laden('verzeichnis.json'), abgleich()]);
                if (nr !== lauf || !root.isConnected) return;
                katalog = liste;
                stand = aktuell;
                beruf = stand && liste.berufe.find(b => b.id === stand.beruf && b.i === stand.beruf_index);
                status.textContent = meldung || hinweis;
                if (!beruf) return einrichten();
                const quelle = await planFuer(beruf);
                if (nr !== lauf || !root.isConnected) return;
                plan = quelle;
                zeichnen();
            } catch (e) {
                if (nr !== lauf) return;
                status.textContent = ['42P01', 'PGRST205'].includes(e.code)
                    ? L('Der gemeinsame Rahmenplan ist noch nicht freigeschaltet.', 'The shared plan is not enabled yet.')
                    : L('Laden fehlgeschlagen. Bitte den Stand erneut aktualisieren.', 'Loading failed. Please refresh progress.');
            }
        }

        async function teamAbgleichen() {
            if (!root.isConnected) return;
            const nr = lauf, revision = stand?.revision;
            try {
                const einrichtung = stand === null && $('form.arp-form');
                if (document.hidden || speichert || !(einrichtung || $('.arp-liste'))) return;
                const neu = await abgleich(null, null, true);
                if (!root.isConnected || speichert || nr !== lauf || revision !== stand?.revision || neu?.revision === revision) return;
                // Die erste Einrichtung und eine offene Wochenwahl dürfen beim Abgleich nicht verloren gehen.
                if (einrichtung || $('.arp-wahl select') || box.contains(document.activeElement)) {
                    status.textContent = L('Neuer Stand im Team. Bitte aktualisieren Sie vor der nächsten Änderung.',
                        'New changes from the team. Please refresh before editing.');
                } else {
                    await start(L('Änderungen aus dem Team geladen.', 'Team changes loaded.'));
                }
            } catch {
                if (nr === lauf && !speichert) status.textContent = L('Teamabgleich fehlgeschlagen. Bitte Stand aktualisieren.',
                    'Could not sync with the team. Please refresh.');
            } finally {
                if (root.isConnected) setTimeout(teamAbgleichen, 60000);
            }
        }

        function einrichten() {
            const nr = ++lauf;
            box.innerHTML = '<form class="arp-form"><h2>' + L('Ausbildungsrahmenplan einrichten', 'Set up training plan') + '</h2>' +
                '<label>' + L('Ausbildungsberuf', 'Occupation') + '<select required name="beruf">' +
                option('', L('Beruf wählen', 'Choose occupation'), !beruf) +
                katalog.berufe.map((b, i) => option(i, name(b), b === beruf)).join('') + '</select></label>' +
                '<label hidden>' + L('Fachrichtung oder Schwerpunkt', 'Specialisation') + '<select name="variante"></select></label>' +
                '<label>' + L('Ausbildungsbeginn (optional)', 'Training start (optional)') +
                '<input type="date" min="1950-01-01" max="2200-12-31" name="beginn" value="' + esc(stand?.beginn) + '"></label>' +
                '<p class="arp-info"></p><div><button class="arp-aktion" type="submit" disabled>' + L('Plan speichern', 'Save plan') + '</button>' +
                (stand ? '<button data-laden type="button">' + L('Abbrechen', 'Cancel') + '</button>' : '') + '</div></form>';
            const form = $('form'), feld = form.elements.beruf, variante = form.elements.variante;
            const speichern = form.querySelector('[type=submit]');
            let vorgang = 0;
            feld.onchange = async () => {
                const kennung = ++vorgang;
                speichern.disabled = true;
                variante.replaceChildren();
                variante.parentElement.hidden = true;
                const b = katalog.berufe[feld.value];
                if (!b) return;
                try {
                    const datenblatt = await planFuer(b);
                    if (nr !== lauf || kennung !== vorgang) return;
                    const teile = abschnitte(datenblatt, b);
                    const varianten = [...new Set(teile.map(a => a.variante).filter(Boolean))];
                    const allgemein = teile.some(a => !a.variante);
                    variante.required = !allgemein;
                    variante.innerHTML = option('', allgemein ? L('Nur gemeinsame Inhalte', 'Shared topics only') : L('Bitte wählen', 'Choose one'), false) +
                        varianten.map(v => option(v, v, b === beruf && v === stand?.variante)).join('');
                    variante.parentElement.hidden = !varianten.length;
                    $('.arp-info').textContent = L('Nur verfügbare Inhalte werden angezeigt. Prüfen Sie die Auswahl am betrieblichen Ausbildungsplan.',
                        'Only available topics are shown. Check the selection against the company training plan.');
                    speichern.disabled = !teile.length;
                } catch {
                    if (nr === lauf && kennung === vorgang) $('.arp-info').textContent = L('Rahmenplan konnte nicht geladen werden.', 'Could not load this training plan.');
                }
            };
            if (beruf) feld.onchange();
            form.onsubmit = e => {
                e.preventDefault();
                if (speichern.disabled || speichert) return;
                const b = katalog.berufe[feld.value];
                const wechsel = stand && (b !== beruf || stand.variante !== variante.value);
                if (wechsel && Object.keys(stand.ziele).length && !confirm(L(
                    'Der Wechsel entfernt die bisherigen Zuordnungen und Markierungen für diesen Azubi im ganzen Team. Wechseln?',
                    'Changing the plan removes this apprentice’s links and marks for the whole team. Continue?'))) return;
                filter = 'alle'; suche = ''; offen.clear();
                sichern({ beruf: b.id, beruf_index: b.i, beginn: form.elements.beginn.value || null,
                    variante: variante.value, ziele: wechsel || !stand ? {} : stand.ziele }, true);
            };
        }
        async function sichern(neu, wechsel) {
            if (speichert) return;
            speichert = true;
            root.setAttribute('aria-busy', 'true');
            status.textContent = L('Wird gespeichert …', 'Saving…');
            const fokus = document.activeElement;
            const key = fokus?.dataset.aktion, index = fokus?.closest('[data-ziel]')?.dataset.ziel;
            const gesperrt = root.querySelectorAll('button:enabled, select:enabled, input:enabled');
            gesperrt.forEach(el => { el.disabled = true; });
            try {
                const gespeichert = await abgleich(neu, stand?.revision);
                if (!root.isConnected) return;
                const text = demo ? hinweis : L('Für das Ausbilderteam gespeichert.', 'Saved for the training team.');
                if (wechsel) return start(text);
                stand = gespeichert;
                status.textContent = text;
                liste();
                if (key && index) {
                    const el = $('[data-ziel="' + index + '"] [data-aktion="' + key + '"]');
                    (el || $('[data-filterwert="' + filter + '"]'))?.focus({ preventScroll: true });
                }
            } catch (e) {
                if (e.code === 'KONFLIKT') {
                    return start(L('Das Team hat den Stand geändert. Ihre Änderung wurde nicht gespeichert. Bitte erneut prüfen.',
                        'The team changed this plan. Your edit was not saved. Review the refreshed plan.'));
                }
                if (!wechsel) liste();
                status.textContent = L('Nicht gespeichert. Bitte Verbindung prüfen und Stand aktualisieren.', 'Not saved. Check your connection and refresh.');
            } finally {
                gesperrt.forEach(el => { el.disabled = false; });
                root.removeAttribute('aria-busy');
                speichert = false;
            }
        }

        function zeichnen() {
            gruppen = lernziele(plan, beruf, stand.variante);
            ziele = gruppen.flatMap(g => g.ziele);
            ziele.forEach((z, i) => { z.nr = i; });
            wochen = new Map(azubis[ai].berichte.filter(b => ['approved', 'ihk', 'open', 'nachgebessert'].includes(standVon(b)))
                .sort((a, b) => String(b.datum_von).localeCompare(String(a.datum_von))).map(b => [b.id, b]));
            const monat = monatSeit(stand.beginn);
            const zeit = monat === null ? '' : monat === 0 ? L('Noch nicht begonnen', 'Not started yet')
                : L('Ausbildungsmonat ', 'Training month ') + monat;
            const ungenutzt = Object.keys(stand.ziele).some(k => !ziele.some(z => z.key === k));
            const gemeinsam = !stand.variante && abschnitte(plan, beruf).some(a => a.variante);
            box.innerHTML = '<header><div><h2>' + esc(name(beruf)) + (stand.variante ? ' · ' + esc(stand.variante) : '') + '</h2>' +
                '<p>' + (zeit ? zeit + ' · ' : '') + '<a target="_blank" rel="noopener noreferrer" href="' + esc(plan.quelle) + '">' +
                esc(plan.abk || plan.titel) + '</a></p></div><button data-aendern>' + L('Plan ändern', 'Edit plan') + '</button></header>' +
                '<p>' + L('Eine Woche belegt, was im Heft steht. Ob ein Lernziel vermittelt wurde, bestätigt Ihr Team separat.',
                    'Link weeks to document goals. Your team confirms separately what has been taught.') + '</p>' +
                (gemeinsam ? '<p><strong>' + L('Nur gemeinsame Inhalte ausgewählt. Schwerpunkte können unter „Plan ändern“ ergänzt werden, soweit verfügbar.',
                    'Only shared topics selected. Choose an available specialisation under “Edit plan”.') + '</strong></p>' : '') +
                '<p>' + L('Gezeigt werden die verfügbaren Inhalte der Verordnung. Gleichen Sie Schwerpunkte und Wahlthemen mit Ihrem betrieblichen Plan ab.',
                    'Available topics are shown in the original German. Check specialisations and electives against your company plan.') + '</p>' +
                (ungenutzt ? '<p role="alert">' + L('Einige gespeicherte Ziele fehlen in dieser Fassung. Bitte prüfen Sie die Verordnung.',
                    'Some saved goals are missing from this version. Please check the regulation.') + '</p>' : '') +
                '<div class="arp-leiste"><div class="arp-filter"></div><input type="search" aria-label="' + L('Lernziele suchen', 'Search goals') +
                '" placeholder="' + L('Lernziele suchen', 'Search goals') + '" value="' + esc(suche) + '"></div>' +
                '<div class="arp-liste"></div>';
            $('input[type=search]').oninput = e => { suche = e.target.value; liste(); };
            liste();
        }

        function liste() {
            const kategorien = [
                ['alle', L('Alle Ziele', 'All goals'), () => true],
                ['prioritaet', L('Priorität', 'Priority'), z => zielStand(z).prioritaet],
                ['ohne', L('Ohne Woche', 'No week linked'), z => !belege(z).length],
                ['offen', L('Vermittlung offen', 'Not confirmed'), z => !zielStand(z).vermittelt],
                ['vermittelt', L('Vermittelt', 'Taught'), z => zielStand(z).vermittelt]
            ];
            $('.arp-filter').innerHTML = kategorien.map(([id, titel, passt]) =>
                '<button data-filterwert="' + id + '" aria-pressed="' + (filter === id) + '">' + titel + ' <b>' +
                ziele.filter(passt).length + '</b></button>').join('');
            const test = kategorien.find(k => k[0] === filter)[2], q = suche.toLowerCase().trim();
            const liste = $('.arp-liste');
            liste.innerHTML = gruppen.map((g, i) => {
                const treffer = g.ziele.filter(z => test(z) && (g.titel + ' ' + z.text).toLowerCase().includes(q));
                if (!treffer.length) return '';
                const zeit = g.fenster.map(f => f.von + '–' + f.bis).join(', ');
                const prio = g.ziele.filter(z => zielStand(z).prioritaet).length;
                const fertig = g.ziele.filter(z => zielStand(z).vermittelt).length;
                return '<details data-gruppe="' + i + '"><summary><span>' + esc(g.titel) +
                    (zeit ? '<small>' + L('Monate ', 'Months ') + esc(zeit) + '</small>' : '') +
                    (!g.pflicht ? '<small>' + L('Wahlbereich', 'Elective') + '</small>' : '') +
                    (prio ? '<small class="arp-prio">' + L('Priorität für ', 'Priority for ') + prio + '</small>' : '') +
                    '</span><span><i class="arp-balken" aria-hidden="true"><i style="width:' + Math.round(fertig / g.ziele.length * 100) + '%"></i></i>' +
                    '<span>' + fertig + ' / ' + g.ziele.length + ' ' + L('vermittelt', 'taught') + '</span></span></summary><div></div></details>';
            }).join('') || '<p>' + L('Keine passenden Lernziele.', 'No matching goals.') + '</p>';
            liste.querySelectorAll('details').forEach(el => {
                const i = Number(el.dataset.gruppe), g = gruppen[i];
                const fuellen = () => {
                    if (!el.open || el.lastElementChild.childElementCount) return;
                    el.lastElementChild.innerHTML = g.ziele.filter(z => test(z) && (g.titel + ' ' + z.text).toLowerCase().includes(q)).map(zeile).join('');
                };
                el.ontoggle = () => {
                    if (!el.isConnected) return;
                    if (el.open) offen.add(i); else offen.delete(i);
                    fuellen();
                };
                if (offen.has(i) || (filter === 'prioritaet' && !q) || (q && liste.childElementCount <= 4)) {
                    el.open = true;
                    fuellen();
                }
            });
        }

        function zeile(z) {
            const s = zielStand(z), ids = belege(z);
            const schalter = (key, titel) => '<button data-aktion="' + key + '" aria-pressed="' + s[key] + '">' + titel + '</button>';
            return '<section data-ziel="' + z.nr + '"><h3>' + esc(z.text) + '</h3><div class="arp-werkzeug">' +
                schalter('prioritaet', L('Priorität', 'Priority')) + schalter('vermittelt', L('Vermittelt', 'Taught')) +
                (wochen.size > ids.length ? '<button data-aktion="wahl" aria-expanded="false">' + L('Woche zuordnen', 'Link week') + '</button>' : '') +
                '</div><div class="arp-wahl"></div>' +
                (wochen.size ? '' : '<p>' + L('Noch keine einreichbare Woche vorhanden.', 'No eligible report weeks yet.') + '</p>') +
                (ids.length < s.wochen.length ? '<p>' + L('Eine frühere Zuordnung ist nicht mehr verfügbar.', 'A previously linked week is unavailable.') + '</p>' : '') +
                ids.map(id => '<div class="arp-beleg"><button data-wz="' + esc(id) + '" data-ai="' + ai + '">' +
                    esc(woche(wochen.get(id))) + '</button><button data-aktion="loesen" data-id="' + esc(id) + '">' +
                    L('Zuordnung lösen', 'Unlink') + '</button></div>').join('') + '</section>';
        }

        function wochenWahl(btn, z) {
            const ziel = btn.closest('section').querySelector('.arp-wahl');
            const an = !ziel.childElementCount;
            btn.setAttribute('aria-expanded', String(an));
            if (!an) return ziel.replaceChildren();
            const worte = new Set(z.text.toLowerCase().match(/[a-zäöüß]{6,}/g) || []);
            const optionen = [...wochen.values()].filter(b => !zielStand(z).wochen.includes(b.id))
                .map(b => ({ b, passt: [...worte].some(w => suchText(b).includes(w)) }))
                .sort((x, y) => Number(y.passt) - Number(x.passt));
            ziel.innerHTML = '<label>' + L('Woche auswählen', 'Select week') + '<select>' +
                optionen.map(({ b, passt }) => option(b.id, (passt ? L('Worttreffer · ', 'Word match · ') : '') + woche(b), false)).join('') +
                '</select></label><p></p><button data-aktion="zuordnen">' + L('Zuordnung speichern', 'Save link') + '</button>';
            const feld = ziel.querySelector('select');
            feld.onchange = () => { ziel.querySelector('p').textContent = wochenText(wochen.get(feld.value)).slice(0, 360); };
            feld.onchange();
            feld.focus();
        }
        $('[data-az]').onchange = e => {
            ai = Number(e.target.value);
            auswahl = { betrieb: daten.betriebId, id: azubis[ai].userId };
            filter = 'alle'; suche = ''; offen.clear();
            start();
        };
        root.onclick = e => {
            const btn = e.target.closest('button');
            if (!btn || speichert) return;
            if (btn.hasAttribute('data-laden')) return start();
            if (btn.hasAttribute('data-aendern')) return einrichten();
            if (btn.dataset.filterwert) {
                filter = btn.dataset.filterwert;
                liste();
                $('[data-filterwert="' + filter + '"]').focus({ preventScroll: true });
                return;
            }
            const aktion = btn.dataset.aktion;
            if (!aktion) return;
            const reihe = btn.closest('[data-ziel]');
            const z = ziele[Number(reihe.dataset.ziel)];
            if (aktion === 'wahl') return wochenWahl(btn, z);
            // Bei Rückgabe oder Nachbesserung kann eine Woche vorübergehend ausgeblendet sein.
            const wert = { ...zielStand(z), wochen: [...zielStand(z).wochen] };
            if (aktion === 'zuordnen') {
                const id = reihe.querySelector('select').value;
                if (!wochen.has(id) || wert.wochen.includes(id)) return;
                wert.wochen.push(id);
            } else if (aktion === 'loesen') wert.wochen = wert.wochen.filter(id => id !== btn.dataset.id);
            else if (aktion === 'prioritaet' || aktion === 'vermittelt') wert[aktion] = !wert[aktion];
            else return;
            const { revision, ...neu } = stand;
            neu.ziele = { ...stand.ziele };
            if (wert.wochen.length || wert.prioritaet || wert.vermittelt) neu.ziele[z.key] = wert;
            else delete neu.ziele[z.key];
            sichern(neu, false);
        };
        if (!demo) setTimeout(teamAbgleichen, 60000);
        start();
    }
    window.AusbilderRahmenplan = anzeigen;
})();
