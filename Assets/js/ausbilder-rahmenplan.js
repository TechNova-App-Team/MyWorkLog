(function () {
    'use strict';
    const pfad = '/Assets/data/rahmenplaene/';
    const ZURUECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
    let auswahl;   // Azubi, Abschnitt und Lernziel, damit der Weg über eine Woche hierher zurückführt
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

    const planVon = (katalog, beruf) => laden(encodeURIComponent(beruf.id) + '.json?v=' + encodeURIComponent(katalog.v || katalog.stand));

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

    // Zeilen des Berichts ohne Aufzaehlungszeichen. `wochenText` waere hier falsch: dort stehen
    // auch Abteilung und Schreibart („IT-Support daily …“) mitten im Wortlaut.
    function berichtsZeilen(b, wochenText) {
        const i = b.inhalt || {};
        const teile = [...Object.values(i.dailyActivities || {}), i.activities, i.instruction, i.school]
            .filter(t => typeof t === 'string').join('\n').split('\n')
            .map(z => z.replace(/^[\s•*–-]+/, '').trim()).filter(Boolean);
        return teile.length ? [...new Set(teile)] : [wochenText(b)].filter(Boolean);
    }

    const schlagworte = text => [...new Set(text.toLowerCase().match(/[a-zäöüß]{6,}/g) || [])];

    // Zeilen mit einem Wort aus dem Lernziel zuerst: dafuer wurde die Woche zugeordnet.
    function auszug(zeilen, text, anzahl) {
        const worte = schlagworte(text);
        const passend = zeilen.filter(z => worte.some(w => z.toLowerCase().includes(w)));
        return [...passend, ...zeilen.filter(z => !passend.includes(z))].slice(0, anzahl);
    }

    function anzeigen(root, daten, { abL: L, esc, fmtDate, suchText, wochenText, standVon, demo }) {
        const NAMEN_MAX = 4;   // darueber wird die Zeile laenger als die Seite: Auswahlfeld wie im Reiter „Prüfen“
        const $ = sel => root.querySelector(sel);
        const azubis = daten.azubis;
        let ai = azubis.findIndex(a => a.userId === auswahl?.id && daten.betriebId === auswahl.betrieb);
        if (ai < 0) ai = 0;
        // Aus einer geoeffneten Woche zurueck steht wieder dasselbe Lernziel da.
        let gruppe = auswahl?.id === azubis[ai].userId ? auswahl.gruppe || 0 : 0;
        let zielKey = auswahl?.id === azubis[ai].userId ? auswahl.ziel || null : null;
        let tiefe = zielKey ? auswahl.tiefe || 0 : 0;   // schmal: 0 Abschnitte, 1 Lernziele, 2 Lernziel
        let stand, katalog, plan, beruf, gruppen, ziele, wochen;
        let gezeigt = -1;   // Nummer des Lernziels, das rechts steht
        let lauf = 0, filter = 'alle', suche = '', speichert = false;
        const abgleich = (...args) => BHB2B.ausbildungsstand(daten.betriebId, azubis[ai].userId, ...args);
        const name = b => b.w ? b.m + ' / ' + b.w : b.m;
        const azubiName = (a, i) => a.name || L('Azubi ', 'Apprentice ') + (i + 1);
        const option = (wert, text, an) => '<option value="' + esc(wert) + '"' + (an ? ' selected' : '') + '>' + esc(text) + '</option>';
        const planFuer = b => planVon(katalog, b);
        const zielStand = z => stand.ziele[z.key] || { prioritaet: false, vermittelt: false, wochen: [] };
        const belege = z => zielStand(z).wochen.filter(id => wochen.has(id));
        const woche = b => L('KW ', 'Week ') + b.kw + ', ' + fmtDate(b.datum_von);
        const wochenZahl = n => n === 1 ? L('1 Woche', '1 week') : n + L(' Wochen', ' weeks');
        const merken = () => { auswahl = { betrieb: daten.betriebId, id: azubis[ai].userId, gruppe, ziel: zielKey, tiefe }; };

        const namenZeigen = azubis.length > 1 && azubis.length <= NAMEN_MAX;
        root.innerHTML = '<header class="arp-kopf">' +
            (namenZeigen
                ? '<div class="arp-namen" role="group" aria-label="' + L('Azubi', 'Apprentice') + '">' + azubis.map((a, i) =>
                    '<button type="button" data-azi="' + i + '" aria-pressed="' + (i === ai) + '">' + esc(azubiName(a, i)) + '</button>').join('') + '</div>'
                : azubis.length === 1 ? '<p class="arp-namen"><span>' + esc(azubiName(azubis[0], 0)) + '</span></p>' : '') +
            // Das Auswahlfeld bleibt die eine Quelle; die Namen darueber schalten nur dieses Feld.
            '<label class="arp-az"' + (azubis.length <= NAMEN_MAX ? ' hidden' : '') + '>' + L('Azubi', 'Apprentice') + '<select data-az>' +
            azubis.map((a, i) => option(i, azubiName(a, i), i === ai)).join('') + '</select></label>' +
            '<div class="arp-abgleich"><p class="arp-status" role="status"></p>' +
            '<button type="button" class="arp-text" data-laden>' + L('Stand aktualisieren', 'Refresh progress') + '</button></div></header>' +
            '<div class="arp-inhalt"></div>';
        const box = $('.arp-inhalt'), status = $('.arp-status');
        const hinweis = demo ? L('Demo: Änderungen bleiben in diesem Tab.', 'Demo: changes stay in this tab.')
            : L('Gemeinsam im Ausbilderteam. Der Plan wird einmal pro Minute abgeglichen.', 'Shared with trainers. The plan syncs once a minute.');

        // „is-ruhig“: der Dauerhinweis. Schmal steht er unten, eine echte Meldung oben.
        const sagen = text => { status.textContent = text; status.classList.toggle('is-ruhig', text === hinweis); };

        async function start(meldung) {
            const nr = ++lauf;
            sagen(L('Ausbildungsstand wird geladen …', 'Loading training progress…'));
            box.replaceChildren();
            try {
                const [liste, aktuell] = await Promise.all([laden('verzeichnis.json'), abgleich()]);
                if (nr !== lauf || !root.isConnected) return;
                katalog = liste;
                stand = aktuell;
                beruf = stand && liste.berufe.find(b => b.id === stand.beruf && b.i === stand.beruf_index);
                sagen(meldung || hinweis);
                if (!beruf) return einrichten();
                const quelle = await planFuer(beruf);
                if (nr !== lauf || !root.isConnected) return;
                plan = quelle;
                zeichnen();
            } catch (e) {
                if (nr !== lauf) return;
                // In der Einzelansicht ist der Knopf zum erneuten Laden ausgeblendet.
                root.dataset.tiefe = 0;
                sagen(['42P01', 'PGRST205'].includes(e.code)
                    ? L('Der gemeinsame Rahmenplan ist noch nicht freigeschaltet.', 'The shared plan is not enabled yet.')
                    : L('Laden fehlgeschlagen. Bitte den Stand erneut aktualisieren.', 'Loading failed. Please refresh progress.'));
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
                    sagen(L('Neuer Stand im Team. Bitte aktualisieren Sie vor der nächsten Änderung.',
                        'New changes from the team. Please refresh before editing.'));
                } else {
                    await start(L('Änderungen aus dem Team geladen.', 'Team changes loaded.'));
                }
            } catch {
                if (nr === lauf && !speichert) sagen(L('Teamabgleich fehlgeschlagen. Bitte Stand aktualisieren.',
                    'Could not sync with the team. Please refresh.'));
            } finally {
                if (root.isConnected) setTimeout(teamAbgleichen, 60000);
            }
        }

        function einrichten() {
            const nr = ++lauf;
            root.dataset.tiefe = 0;
            box.innerHTML = '<form class="arp-form"><div class="arp-form-kopf"><h2>' + (stand
                    ? L('Ausbildungsplan ändern', 'Edit training plan') : L('Ausbildungsplan einrichten', 'Set up training plan')) + '</h2>' +
                '<p>' + L('Beruf und Schwerpunkt bestimmen, welche Lernziele der Verordnung hier stehen.',
                    'Occupation and specialisation decide which goals of the regulation appear here.') + '</p></div>' +
                '<label><span>' + L('Ausbildungsberuf', 'Occupation') + '</span><select required name="beruf">' +
                option('', L('Beruf wählen', 'Choose occupation'), !beruf) +
                katalog.berufe.map((b, i) => option(i, name(b), b === beruf)).join('') + '</select></label>' +
                '<label hidden><span>' + L('Fachrichtung oder Schwerpunkt', 'Specialisation') + '</span><select name="variante"></select></label>' +
                '<label><span>' + L('Ausbildungsbeginn (optional)', 'Training start (optional)') + '</span>' +
                '<input type="date" min="1950-01-01" max="2200-12-31" name="beginn" value="' + esc(stand?.beginn) + '"></label>' +
                '<p class="arp-info"></p><div class="arp-form-fuss"><button class="arp-haupt" type="submit" disabled>' + L('Plan speichern', 'Save plan') + '</button>' +
                (stand ? '<button class="arp-text" data-laden type="button">' + L('Abbrechen', 'Cancel') + '</button>' : '') + '</div></form>';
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
                vonVorn();
                sichern({ beruf: b.id, beruf_index: b.i, beginn: form.elements.beginn.value || null,
                    variante: variante.value, ziele: wechsel || !stand ? {} : stand.ziele }, true);
            };
        }

        function vonVorn() {
            filter = 'alle'; suche = ''; gruppe = 0; zielKey = null; tiefe = 0;
        }

        async function sichern(neu, wechsel) {
            if (speichert) return;
            speichert = true;
            root.setAttribute('aria-busy', 'true');
            sagen(L('Wird gespeichert …', 'Saving…'));
            const key = document.activeElement?.dataset.aktion;
            const gesperrt = root.querySelectorAll('button:enabled, select:enabled, input:enabled');
            gesperrt.forEach(el => { el.disabled = true; });
            try {
                const gespeichert = await abgleich(neu, stand?.revision);
                if (!root.isConnected) return;
                const text = demo ? hinweis : L('Für das Ausbilderteam gespeichert.', 'Saved for the training team.');
                if (wechsel) return start(text);
                stand = gespeichert;
                sagen(text);
                malen();
                if (key) ($('.arp-rechts [data-aktion="' + key + '"]') || $('[data-filterwert="' + filter + '"]'))?.focus({ preventScroll: true });
            } catch (e) {
                if (e.code === 'KONFLIKT') {
                    return start(L('Das Team hat den Stand geändert. Ihre Änderung wurde nicht gespeichert. Bitte erneut prüfen.',
                        'The team changed this plan. Your edit was not saved. Review the refreshed plan.'));
                }
                if (!wechsel) malen();
                sagen(e.hint === 'vertrag_fehlt' ? e.message : L('Nicht gespeichert. Bitte Verbindung prüfen und Stand aktualisieren.', 'Not saved. Check your connection and refresh.'));
            } finally {
                gesperrt.forEach(el => { el.disabled = false; });
                root.removeAttribute('aria-busy');
                speichert = false;
            }
        }

        const kategorien = [
            ['alle', L('Alle', 'All'), () => true],
            ['offen', L('Offen', 'Not confirmed'), z => !zielStand(z).vermittelt],
            ['vermittelt', L('Vermittelt', 'Taught'), z => zielStand(z).vermittelt],
            ['ohne', L('Ohne Woche', 'No week linked'), z => !belege(z).length],
            ['prioritaet', L('Priorität', 'Priority'), z => zielStand(z).prioritaet]
        ];
        const passt = z => kategorien.find(k => k[0] === filter)[2](z) &&
            (gruppen[z.gruppe].titel + ' ' + z.text).toLowerCase().includes(suche.toLowerCase().trim());
        const sucht = () => !!suche.trim();
        const feldArt = z => zielStand(z).vermittelt ? 'is-voll' : belege(z).length ? 'is-woche' : '';
        const feldWort = z => zielStand(z).vermittelt ? L('vermittelt', 'taught')
            : belege(z).length ? L('Woche zugeordnet', 'week linked') : L('offen', 'open');
        const zeitraum = g => g.fenster.map(f => f.von + '–' + f.bis).join(', ');

        function zeichnen() {
            gruppen = lernziele(plan, beruf, stand.variante);
            ziele = gruppen.flatMap((g, i) => g.ziele.map(z => Object.assign(z, { gruppe: i })));
            ziele.forEach((z, i) => { z.nr = i; });
            wochen = new Map(azubis[ai].berichte.filter(b => ['approved', 'ihk', 'open', 'nachgebessert'].includes(standVon(b)))
                .sort((a, b) => String(b.datum_von).localeCompare(String(a.datum_von))).map(b => [b.id, b]));
            if (!gruppen[gruppe]) gruppe = 0;
            if (!ziele.some(z => z.key === zielKey)) { zielKey = null; tiefe = 0; }
            const monat = monatSeit(stand.beginn);
            const zeit = monat === null ? '' : monat === 0 ? L('Noch nicht begonnen.', 'Not started yet.')
                : L(monat + '. Ausbildungsmonat.', 'Training month ' + monat + '.');
            const ungenutzt = Object.keys(stand.ziele).some(k => !ziele.some(z => z.key === k));
            const gemeinsam = !stand.variante && abschnitte(plan, beruf).some(a => a.variante);
            box.innerHTML = '<div class="arp-titel"><h2>' + esc(name(beruf)) + (stand.variante ? ', ' + esc(stand.variante) : '') + '</h2>' +
                '<p>' + (zeit ? zeit + ' ' : '') + L('Grundlage ist die ', 'Based on ') + '<a target="_blank" rel="noopener noreferrer" href="' + esc(plan.quelle) + '">' +
                esc(plan.abk || plan.titel) + '</a>. <button type="button" class="arp-text" data-aendern>' + L('Plan ändern', 'Edit plan') + '</button></p>' +
                (gemeinsam ? '<p class="arp-achtung">' + L('Nur gemeinsame Inhalte ausgewählt. Schwerpunkte können unter „Plan ändern“ ergänzt werden, soweit verfügbar.',
                    'Only shared topics selected. Choose an available specialisation under “Edit plan”.') + '</p>' : '') +
                (ungenutzt ? '<p class="arp-achtung" role="alert">' + L('Einige gespeicherte Ziele fehlen in dieser Fassung. Bitte prüfen Sie die Verordnung.',
                    'Some saved goals are missing from this version. Please check the regulation.') + '</p>' : '') + '</div>' +
                '<div class="arp-leiste"><div class="arp-filter" role="group" aria-label="' + L('Lernziele filtern', 'Filter goals') + '"></div>' +
                '<input type="search" aria-label="' + L('Lernziele suchen', 'Search goals') +
                '" placeholder="' + L('Lernziele suchen', 'Search goals') + '" value="' + esc(suche) + '"></div>' +
                '<div class="arp-plan"><nav class="arp-links" aria-label="' + L('Abschnitte der Verordnung', 'Sections of the regulation') + '">' +
                '<p class="arp-legende" aria-hidden="true"><span><i class="arp-feld is-voll"></i>' + L('vermittelt', 'taught') + '</span><span><i class="arp-feld is-woche"></i>' +
                L('Woche zugeordnet', 'week linked') + '</span><span><i class="arp-feld"></i>' + L('noch nichts', 'nothing yet') + '</span></p>' +
                '<div class="arp-abschnitte"></div>' +
                '<p class="arp-fussnote">' + L('Gezeigt werden die verfügbaren Inhalte der Verordnung. Gleichen Sie Schwerpunkte und Wahlthemen mit Ihrem betrieblichen Plan ab.',
                    'Available topics are shown in the original German. Check specialisations and electives against your company plan.') + '</p></nav>' +
                '<div class="arp-mitte"><button type="button" class="arp-zurueck" data-zurueck="0">' + ZURUECK + L('Alle Abschnitte', 'All sections') + '</button>' +
                '<div class="arp-liste"></div></div><div class="arp-rechts"></div></div>';
            $('input[type=search]').oninput = e => {
                suche = e.target.value;
                tiefe = 0;
                $('.arp-mitte').scrollTop = 0;
                malen(true);
            };
            malen();
        }

        const trefferIn = i => gruppen[i].ziele.filter(passt);
        const ersterTreffer = () => gruppen.findIndex((g, i) => trefferIn(i).length);

        // `nurListen`: beim Tippen in der Suche bleibt rechts alles stehen, sonst ginge eine offene Wochenwahl verloren.
        function malen(nurListen) {
            const gefiltert = filter !== 'alle' || sucht();
            root.dataset.tiefe = tiefe;
            // Schmal direkt die Treffer zeigen. Der Umweg über den Abschnitt löschte die Suche.
            root.classList.toggle('zeigt-treffer', sucht() || (gefiltert && ersterTreffer() < 0));
            // Am PC ist rechts nie leer: ohne eigene Wahl steht dort das erste Ziel des Abschnitts, bei dem
            // eine Woche liegt und die Bestaetigung fehlt, sonst das erste.
            const wartet = z => belege(z).length && !zielStand(z).vermittelt;
            if (!nurListen) gezeigt = (ziele.find(z => z.key === zielKey) || trefferIn(gruppe).find(wartet) || trefferIn(gruppe)[0] || gruppen[gruppe].ziele[0]).nr;
            $('.arp-filter').innerHTML = kategorien.map(([id, titel, test]) =>
                '<button type="button" data-filterwert="' + id + '" aria-pressed="' + (filter === id) + '">' + titel + ' <b>' +
                ziele.filter(test).length + '</b></button>').join('');
            $('.arp-abschnitte').innerHTML = gruppen.map((g, i) => {
                const treffer = trefferIn(i);
                const fertig = g.ziele.filter(z => zielStand(z).vermittelt).length, belegt = g.ziele.filter(z => belege(z).length).length;
                return '<button type="button" data-gruppe="' + i + '"' + (i === gruppe && !sucht() ? ' aria-current="true"' : '') +
                    (treffer.length ? '' : ' class="is-leer"') + '><span class="arp-abschnitt-t">' + esc(g.titel) + '</span>' +
                    '<span class="arp-felder" aria-hidden="true">' + g.ziele.map(z => '<i class="arp-feld ' + feldArt(z) +
                        (gefiltert && !treffer.includes(z) ? ' is-fern' : '') + '" data-feld="' + z.nr + '" title="' + esc(z.text) + '"></i>').join('') + '</span>' +
                    '<span class="arp-abschnitt-n">' + (gefiltert ? L(treffer.length + ' von ' + g.ziele.length + ' passen', treffer.length + ' of ' + g.ziele.length + ' match')
                        : L(fertig + ' von ' + g.ziele.length + ' vermittelt', fertig + ' of ' + g.ziele.length + ' taught') +
                          (belegt ? '<span class="arp-sr">, ' + belegt + L(' mit Woche', ' with a week') + '</span>' : '')) + '</span></button>';
            }).join('');
            const liste = $('.arp-liste');
            if (sucht()) {
                const n = ziele.filter(passt).length;
                liste.innerHTML = '<h3>' + (n === 1 ? L('1 Treffer', '1 match') : n + L(' Treffer', ' matches')) + '</h3>' + gruppen.map((g, i) => {
                    const treffer = trefferIn(i);
                    return treffer.length ? '<h4>' + esc(g.titel) + '</h4>' + treffer.map(zeile).join('') : '';
                }).join('') + (n ? '' : '<p class="arp-leer">' + L('Kein Lernziel enthält diesen Text.', 'No goal contains this text.') + '</p>');
            } else {
                const g = gruppen[gruppe], treffer = trefferIn(gruppe), zeit = zeitraum(g);
                const prio = g.ziele.filter(z => zielStand(z).prioritaet).length;
                const angaben = [zeit ? L('Monate ', 'Months ') + esc(zeit) : '', g.pflicht ? '' : L('Wahlbereich', 'Elective'),
                    prio ? L('Priorität für ', 'Priority for ') + prio : ''].filter(Boolean).join(', ');
                liste.innerHTML = '<h3>' + esc(g.titel) + '</h3>' + (angaben ? '<p class="arp-angaben">' + angaben + '</p>' : '') +
                    (treffer.map(zeile).join('') || '<p class="arp-leer">' + L('In diesem Abschnitt passt kein Lernziel zum Filter.', 'No goal in this section matches the filter.') + '</p>');
            }
            if (!nurListen) zielZeigen();
            merken();
        }

        function zeile(z) {
            const s = zielStand(z), n = belege(z).length;
            const neben = [s.prioritaet ? '<span class="arp-prio">' + L('Priorität', 'Priority') + '</span>' : '', n ? '<span>' + wochenZahl(n) + '</span>' : ''].join('');
            return '<button type="button" class="arp-zeile" data-zeigen="' + z.nr + '"' + (z.nr === gezeigt ? ' aria-current="true"' : '') + '>' +
                '<i class="arp-feld ' + feldArt(z) + '" aria-hidden="true"></i><span class="arp-zeile-t">' + esc(z.text) + '<span class="arp-sr">, ' + feldWort(z) + '</span></span>' +
                (neben ? '<span class="arp-zeile-n">' + neben + '</span>' : '') + '</button>';
        }

        function zielZeigen() {
            const z = ziele[gezeigt];
            const s = zielStand(z), ids = belege(z);
            const schalter = (key, titel) => '<button type="button" class="arp-schalter" data-aktion="' + key + '" aria-pressed="' + s[key] + '">' +
                '<i class="arp-feld' + (s[key] ? ' is-voll' : '') + '" aria-hidden="true"></i>' + titel + '</button>';
            $('.arp-rechts').innerHTML = '<button type="button" class="arp-zurueck" data-zurueck="1">' + ZURUECK + L('Zurück zu den Lernzielen', 'Back to the goals') + '</button>' +
                '<section data-ziel="' + z.nr + '"><h3>' + esc(z.text) + '</h3>' +
                '<div class="arp-belege">' + ids.map(id => beleg(wochen.get(id), z)).join('') +
                (ids.length ? '' : '<p class="arp-still">' + (wochen.size ? L('Noch keine Woche zugeordnet.', 'No week linked yet.')
                    : L('Noch keine einreichbare Woche vorhanden.', 'No eligible report weeks yet.')) + '</p>') +
                (ids.length < s.wochen.length ? '<p class="arp-still">' + L('Eine frühere Zuordnung ist nicht mehr verfügbar.', 'A previously linked week is unavailable.') + '</p>' : '') +
                (wochen.size > ids.length ? '<button type="button" class="arp-still-knopf" data-aktion="wahl" aria-expanded="false">' + L('Woche zuordnen', 'Link week') + '</button>' : '') +
                '<div class="arp-wahl"></div></div>' +
                '<div class="arp-urteil"><p>' + L('Eine Woche belegt, was im Heft steht. Ob das Lernziel vermittelt ist, bestätigt Ihr Ausbildungsteam.',
                    'A week documents what is in the report book. Your training team confirms whether the goal has been taught.') + '</p>' +
                '<div class="arp-werkzeug">' + schalter('vermittelt', L('Vermittelt', 'Taught')) + schalter('prioritaet', L('Priorität', 'Priority')) + '</div></div></section>';
        }

        const kuliZeilen = (b, z, n) => auszug(berichtsZeilen(b, wochenText), z.text, n).map(esc).join('<br>');

        function beleg(b, z) {
            return '<article class="arp-beleg"><div class="arp-blatt"><p class="arp-blatt-kopf">' + esc(woche(b)) + '</p>' +
                '<p class="arp-blatt-text">' + kuliZeilen(b, z, 3) + '</p></div>' +
                '<div class="arp-beleg-fuss"><button type="button" class="arp-text" data-wz="' + esc(b.id) + '" data-ai="' + ai + '">' + L('Woche öffnen', 'Open week') + '</button>' +
                '<button type="button" class="arp-text" data-aktion="loesen" data-id="' + esc(b.id) + '">' + L('Zuordnung lösen', 'Unlink') + '</button></div></article>';
        }

        function wochenWahl(btn, z) {
            const ziel = $('.arp-wahl');
            const an = !ziel.childElementCount;
            btn.setAttribute('aria-expanded', String(an));
            if (!an) return ziel.replaceChildren();
            const worte = schlagworte(z.text), nah = [], rest = [];
            [...wochen.values()].filter(b => !zielStand(z).wochen.includes(b.id))
                .forEach(b => (worte.some(w => suchText(b).includes(w)) ? nah : rest).push(b));
            const block = (titel, liste) => liste.length ? '<optgroup label="' + titel + '">' + liste.map(b => option(b.id, woche(b), false)).join('') + '</optgroup>' : '';
            ziel.innerHTML = '<label>' + L('Woche auswählen', 'Select week') + '<select>' +
                block(L('Gleiche Wörter wie im Lernziel', 'Same words as in the goal'), nah) + block(L('Weitere Wochen', 'Other weeks'), rest) +
                '</select></label><div class="arp-blatt"><p class="arp-blatt-text"></p></div>' +
                '<button type="button" class="arp-haupt" data-aktion="zuordnen">' + L('Zuordnung speichern', 'Save link') + '</button>';
            const feld = ziel.querySelector('select');
            feld.onchange = () => { ziel.querySelector('p').innerHTML = kuliZeilen(wochen.get(feld.value), z, 5); };
            feld.onchange();
            feld.focus();
        }

        // Schmal loesen sich Abschnitte, Lernziele und Lernziel ab: jede Ansicht beginnt oben.
        function gehe(neu, fokus) {
            tiefe = neu;
            malen();
            if (window.innerWidth < 900) root.scrollIntoView({ block: 'start' });
            $(fokus)?.focus({ preventScroll: true });
        }

        $('[data-az]').onchange = e => {
            ai = Number(e.target.value);
            root.querySelectorAll('[data-azi]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.azi) === ai)));
            vonVorn();
            merken();
            start();
        };
        root.onkeydown = e => {
            const schritt = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : null;
            const hier = schritt && e.target.closest('[data-gruppe], [data-zeigen]');
            if (!hier) return;
            let ziel = hier[schritt];
            while (ziel && ziel.tagName !== 'BUTTON') ziel = ziel[schritt];
            if (!ziel) return;
            e.preventDefault();
            ziel.focus();
        };
        root.onclick = e => {
            const btn = e.target.closest('button');
            if (!btn || speichert) return;
            if (btn.hasAttribute('data-laden')) return start();
            if (btn.hasAttribute('data-aendern')) return einrichten();
            if (btn.dataset.azi) {
                if (Number(btn.dataset.azi) === ai) return;
                const feld = $('[data-az]');
                feld.value = btn.dataset.azi;
                return feld.onchange({ target: feld });
            }
            if (btn.dataset.zurueck) {
                if (sucht()) return gehe(0, '.arp-zeile[aria-current]');
                const hin = Number(btn.dataset.zurueck);
                return gehe(hin, hin ? '.arp-zeile[aria-current]' : '[data-gruppe="' + gruppe + '"]');
            }
            if (btn.dataset.filterwert) {
                filter = btn.dataset.filterwert;
                tiefe = 0;
                $('.arp-mitte').scrollTop = 0;
                if (!trefferIn(gruppe).length) gruppe = Math.max(0, ersterTreffer());
                malen(!!zielKey);
                $('[data-filterwert="' + filter + '"]').focus({ preventScroll: true });
                return;
            }
            if (btn.dataset.gruppe) {
                gruppe = Number(btn.dataset.gruppe);
                const feld = e.target.closest('[data-feld]');
                zielKey = feld ? ziele[Number(feld.dataset.feld)].key : null;
                if (sucht()) { suche = ''; $('input[type=search]').value = ''; }
                $('.arp-mitte').scrollTop = 0;
                $('.arp-rechts').scrollTop = 0;
                return gehe(1, window.innerWidth < 900 ? '[data-zurueck="0"]' : '[data-gruppe="' + gruppe + '"]');
            }
            if (btn.dataset.zeigen) {
                const z = ziele[Number(btn.dataset.zeigen)];
                zielKey = z.key;
                gruppe = z.gruppe;
                $('.arp-rechts').scrollTop = 0;
                return gehe(2, window.innerWidth < 900 ? '[data-zurueck="1"]' : '[data-zeigen="' + z.nr + '"]');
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
            // Das bearbeitete Ziel bleibt stehen, auch wenn es nicht mehr zum Filter passt.
            zielKey = z.key;
            const { revision, ...neu } = stand;
            neu.ziele = { ...stand.ziele };
            if (wert.wochen.length || wert.prioritaet || wert.vermittelt) neu.ziele[z.key] = wert;
            else delete neu.ziele[z.key];
            sichern(neu, false);
        };
        if (!demo) setTimeout(teamAbgleichen, 60000);
        start();
    }
    // Fuer den Zwischenstand der Demo (ausbilder-demo.js): er soll auf echte Lernziele zeigen.
    anzeigen.lernzielKeys = async (id, index, variante) => {
        const katalog = await laden('verzeichnis.json');
        const beruf = katalog.berufe.find(b => b.id === id && b.i === index);
        return lernziele(await planVon(katalog, beruf), beruf, variante).flatMap(g => g.ziele.map(z => z.key));
    };
    window.AusbilderRahmenplan = anzeigen;
})();
