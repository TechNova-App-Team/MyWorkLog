// ═══ RECHTE-BRIEF MODULE ═══
// Macht aus der E-Mail-Vorlage einer Fallseite (/rechte-checker/<id>/) ein kleines
// Formular: ein Feld je [Platzhalter], Häkchen für bedingte Absätze, Vorschau, Kopieren,
// Als E-Mail öffnen. Ohne JS bleibt die Vorlage als Text stehen (gebaut von
// tools/rechte-seiten.mjs), dieses Skript setzt sich nur darüber.
//
// Nichts verlässt den Browser und nichts wird gespeichert — kein localStorage, kein
// Netzaufruf. Die Seite sagt das in einem Satz; wer das ändert, muss den Satz ändern.
//
// Zwei Sorten eckiger Klammern stehen in den 90 Vorlagen (gezählt 02.12.2026):
//  - Lücken: [Datum], [Name des Ausbilders], [Hier den Sachverhalt … schildern]
//  - bedingte Absätze: [Falls minderjährig: Gemäß § 16 JArbSchG …], [und ob ggf. ein
//    Tarifvertrag …], [bzw. mir … [Betrag] zu erstatten] und die Marke
//    „[Falls minderjährig: ] Gemäß …“, die den REST des Absatzes meint.
// Ein Absatz als Eingabefeld wäre falsch (man müsste den Gesetzestext abtippen), deshalb
// werden sie zu Häkchen. Regel in istAbsatz(); tools/rechte-checker.test.mjs hält sie
// gegen alle echten Vorlagen, DE und EN.
//
// Gleiche Lücke = ein Feld ([Datum] im Betreff und im Text ist derselbe Tag). Ausnahme:
// mehrfach in EINER Zeile („von [Uhrzeit] bis [Uhrzeit]“) oder in Aufzählungszeilen
// („- [Datum]: [Beschreibung]“ dreimal) — dann ein Feld je Stelle.
(function (root) {
    'use strict';

    var TEXT = {
        de: {
            hinweis: 'Bleibt in deinem Browser: nichts wird gesendet oder gespeichert.',
            felder: 'Ausfüllen', absaetze: 'Absätze, die auf dich zutreffen',
            vorschau: 'Vorschau', offen: function (n) { return n === 1 ? '1 Lücke offen' : n + ' Lücken offen'; },
            fertig: 'Alles ausgefüllt', mail: 'Als E-Mail öffnen', betreff: 'Betreff'
        },
        en: {
            hinweis: 'Stays in your browser: nothing is sent or stored.',
            felder: 'Fill in', absaetze: 'Paragraphs that apply to you',
            vorschau: 'Preview', offen: function (n) { return n === 1 ? '1 gap left' : n + ' gaps left'; },
            fertig: 'All filled in', mail: 'Open as email', betreff: 'Subject'
        }
    };

    var BEDINGUNG = /^((?:Falls|If)\b[^:\[\]]{0,40}):\s*/;

    function woerter(s) { return s.trim().split(/\s+/).filter(Boolean).length; }

    // Ist der Klammerinhalt ein ganzer (bedingter) Textteil statt einer Lücke?
    function istAbsatz(inhalt) {
        if (inhalt.indexOf('[') >= 0) return true;
        var n = woerter(inhalt);
        if (BEDINGUNG.test(inhalt) && n >= 4) return true;
        if (/^(und|and|bzw\.|or)\s/.test(inhalt) && n >= 4) return true;
        if (/[.!?]$/.test(inhalt) && !/etc\.$/i.test(inhalt) && n >= 6) return true;
        return false;
    }
    // „[Falls minderjährig: ]“ — nur die Bedingung, der Text folgt nach der Klammer.
    function istMarke(inhalt) { return /^(?:Falls|If)\b[^:\[\]]{0,40}:\s*$/.test(inhalt); }

    // Passende schließende Klammer (Verschachtelung zählt mit), -1 ohne.
    function schliesst(s, auf) {
        var tiefe = 0;
        for (var i = auf; i < s.length; i++) {
            if (s[i] === '[') tiefe++;
            else if (s[i] === ']') { tiefe--; if (tiefe === 0) return i; }
        }
        return -1;
    }

    function kuerzen(s, max) {
        s = s.replace(/\s+/g, ' ').trim();
        if (s.length <= max) return s;
        var t = s.slice(0, max - 1);
        return t.slice(0, t.lastIndexOf(' ') > 20 ? t.lastIndexOf(' ') : t.length).replace(/[,;:–-]$/, '') + '…';
    }

    // Welche Lücken bekommen ein eigenes Feld je Stelle? Antwort: Map inhalt → true.
    function getrennteLuecken(text) {
        var zeilen = text.split('\n'), stellen = {};
        zeilen.forEach(function (z, zi) {
            var liste = /^\s*(?:[-•]|\d+\.)\s/.test(z), m, re = /\[([^\[\]]*)\]/g;
            while ((m = re.exec(z))) (stellen[m[1]] = stellen[m[1]] || []).push({ zeile: zi, liste: liste });
        });
        var aus = {};
        Object.keys(stellen).forEach(function (k) {
            var s = stellen[k];
            if (s.length < 2) return;
            var gleicheZeile = s.some(function (a, i) { return s.some(function (b, j) { return i !== j && a.zeile === b.zeile; }); });
            var listen = s.filter(function (a) { return a.liste; }).length;
            if (gleicheZeile || listen >= 2) aus[k] = true;
        });
        return aus;
    }

    // Baut das Modell: { betreff: Teile, text: Teile, felder: [...], absaetze: [...] }.
    // Teile = Strings und {feld:key} / {absatz:key, teile:[…]}.
    function zerlege(betreff, text) {
        var felder = [], feldIndex = {}, absaetze = [], zaehler = {};
        var getrennt = getrennteLuecken(text);

        function feldFuer(inhalt, zeile, imBetreff) {
            var key = inhalt, label = inhalt.trim();
            // „- Ort: [...]“: ohne Wort in der Klammer trägt die Zeile davor die Bedeutung
            if (!/[0-9A-Za-zÄÖÜäöüß]/.test(label)) {
                var vor = zeile.replace(/^\s*(?:[-•]|\d+\.)\s*/, '').replace(/\[[^\]]*\]/g, '').replace(/[:\s]+$/, '').trim();
                label = vor || label;
            }
            if (getrennt[inhalt]) {
                if (imBetreff) { key = inhalt + '#1'; }
                else { zaehler[inhalt] = (zaehler[inhalt] || 0) + 1; key = inhalt + '#' + zaehler[inhalt]; }
                if (label === inhalt.trim()) label = label + ' ' + key.split('#')[1];
            }
            if (!feldIndex[key]) {
                feldIndex[key] = { key: key, label: label, roh: inhalt, mehrzeilig: /schilder|beschreib|Sachverhalt|Begründung|Situation|Wortlaut|describe|facts|description|reason|situation|wording/i.test(inhalt) };
                felder.push(feldIndex[key]);
            }
            return { feld: key };
        }

        function absatzFuer(inhalt, rest) {
            var m = inhalt.match(BEDINGUNG), label, an;
            if (m) { label = m[1]; an = false; }
            else { label = kuerzen(inhalt.replace(/\[([^\]]*)\]/g, '$1'), 200); an = true; }
            var key = 'a' + absaetze.length;
            var a = { key: key, label: label, vorschau: m ? kuerzen((inhalt.slice(m[0].length) || rest).replace(/\[([^\]]*)\]/g, '$1'), 320) : '', an: an };
            absaetze.push(a);
            return a;
        }

        // zeileVon: die Zeile des Originals, in der eine Stelle steht (für Listen-Labels)
        function teile(s, imBetreff) {
            var aus = [], i = 0, puffer = '';
            while (i < s.length) {
                if (s[i] !== '[') { puffer += s[i++]; continue; }
                var zu = schliesst(s, i);
                if (zu < 0) { puffer += s[i++]; continue; }
                var inhalt = s.slice(i + 1, zu);
                if (puffer) { aus.push(puffer); puffer = ''; }
                if (!imBetreff && istAbsatz(inhalt)) {
                    var a = absatzFuer(inhalt, '');
                    var innen = inhalt.replace(BEDINGUNG, '');
                    aus.push({ absatz: a.key, teile: teile(innen, false) });
                } else {
                    var zs = s.lastIndexOf('\n', i) + 1, ze = s.indexOf('\n', zu);
                    aus.push(feldFuer(inhalt, s.slice(zs, ze < 0 ? s.length : ze), imBetreff));
                }
                i = zu + 1;
            }
            if (puffer) aus.push(puffer);
            return aus;
        }

        var textTeile = [];
        text.split('\n\n').forEach(function (abs, n) {
            if (n) textTeile.push('\n\n');
            var m = abs.match(/^\[([^\[\]]*)\]\s*/);
            if (m && istMarke(m[1])) {
                var rest = abs.slice(m[0].length);
                var a = absatzFuer(m[1], rest);
                textTeile.push({ absatz: a.key, teile: teile(rest, false) });
            } else {
                Array.prototype.push.apply(textTeile, teile(abs, false));
            }
        });
        // Betreff zuletzt zerlegen, damit Felder in Textreihenfolge stehen; [Datum] im
        // Betreff landet so auf demselben Feld wie im Text.
        var betreffTeile = teile(betreff, true);
        return { betreff: betreffTeile, text: textTeile, felder: felder, absaetze: absaetze };
    }

    // Steuerzeichen als Marken: \x01…\x02 offene Lücke, \x03…\x04 eingesetzter Wert,
    // \x05 = weggelassener Absatz. Erst aufräumen, dann zu Text oder HTML machen.
    function rohFuellen(teile, modell, werte, an) {
        var s = '';
        teile.forEach(function (t) {
            if (typeof t === 'string') { s += t; return; }
            if (t.feld) {
                var f = modell.felder.filter(function (x) { return x.key === t.feld; })[0];
                var w = (werte[t.feld] || '').trim();
                s += w ? '\x03' + w + '\x04' : '\x01[' + f.roh + ']\x02';
                return;
            }
            s += an[t.absatz] ? rohFuellen(t.teile, modell, werte, an) : '\x05';
        });
        return s;
    }
    function aufraeumen(s) {
        return s.replace(/^[ \t]*\x05[ \t]*\n/gm, '')
            .replace(/\x05/g, '')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/([^\n]) {2,}/g, '$1 ')
            .replace(/ +([,.;:])/g, '$1')
            .replace(/,([.!?])/g, '$1')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function fuelle(modell, werte, an) {
        var b = aufraeumen(rohFuellen(modell.betreff, modell, werte, an));
        var t = aufraeumen(rohFuellen(modell.text, modell, werte, an));
        var offen = (b + t).split('\x01').length - 1;
        var klar = function (s) { return s.replace(/[\x01-\x05]/g, ''); };
        var html = function (s) {
            return esc(s).replace(/\x01/g, '<mark class="rf-brief-luecke">').replace(/\x02/g, '</mark>')
                .replace(/\x03/g, '<span class="rf-brief-wert">').replace(/\x04/g, '</span>');
        };
        return { betreff: klar(b), text: klar(t), betreffHtml: html(b), textHtml: html(t), offen: offen };
    }

    function mailto(betreff, text) {
        return 'mailto:?subject=' + encodeURIComponent(betreff) + '&body=' + encodeURIComponent(text);
    }

    // ── Oberfläche ──────────────────────────────────────────────────────────
    var SCHLOSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    var MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';

    function melde(aktion) {
        if (typeof mwlEvent === 'function') mwlEvent('rechte_brief', { aktion: aktion, fall: document.body.getAttribute('data-fall') });
    }

    function aufbauen(box) {
        var ausgabe = box.querySelector('.email-output'), textEl = box.querySelector('.email-text');
        var titelEl = box.querySelector('.email-output-title'), kopf = box.querySelector('.email-output-header');
        if (!ausgabe || !textEl || !titelEl || box.querySelector('.rf-brief')) return;
        var lang = document.documentElement.lang === 'en' ? 'en' : 'de', T = TEXT[lang];
        var modell = zerlege(box.getAttribute('data-betreff') || '', textEl.textContent);
        if (!modell.felder.length && !modell.absaetze.length) return;
        var werte = {}, an = {};
        modell.absaetze.forEach(function (a) { an[a.key] = a.an; });
        var uid = 'rfb' + Math.random().toString(36).slice(2, 7);

        var form = document.createElement('div');
        form.className = 'rf-brief';
        var h = '<p class="rf-brief-hinweis">' + SCHLOSS + '<span>' + esc(T.hinweis) + '</span></p>';
        if (modell.felder.length) {
            h += '<p class="rf-brief-marke">' + esc(T.felder) + '</p><div class="rf-brief-felder">';
            modell.felder.forEach(function (f, i) {
                var id = uid + '-f' + i;
                // EN-Vorlagen schreiben klein ([name of trainer]); als Beschriftung groß anfangen
                h += '<div class="rf-brief-feld' + (f.mehrzeilig ? ' is-breit' : '') + '"><label for="' + id + '">' + esc(f.label.charAt(0).toUpperCase() + f.label.slice(1)) + '</label>' +
                    (f.mehrzeilig ? '<textarea id="' + id + '" rows="3" data-key="' + esc(f.key) + '" autocomplete="off"></textarea>'
                        : '<input id="' + id + '" type="text" data-key="' + esc(f.key) + '" autocomplete="off" spellcheck="false">') + '</div>';
            });
            h += '</div>';
        }
        if (modell.absaetze.length) {
            h += '<fieldset class="rf-brief-absaetze"><legend class="rf-brief-marke">' + esc(T.absaetze) + '</legend>';
            modell.absaetze.forEach(function (a, i) {
                var id = uid + '-a' + i;
                h += '<label class="rf-brief-haken" for="' + id + '"><input type="checkbox" id="' + id + '" data-absatz="' + a.key + '"' + (a.an ? ' checked' : '') + '>' +
                    '<span class="rf-brief-haken-text"><span>' + esc(a.label) + '</span>' + (a.vorschau ? '<small>' + esc(a.vorschau) + '</small>' : '') + '</span></label>';
            });
            h += '</fieldset>';
        }
        h += '<p class="rf-brief-marke rf-brief-vorschau-marke"><span>' + esc(T.vorschau) + '</span><span class="rf-brief-stand" aria-live="polite"></span></p>';
        form.innerHTML = h;
        box.insertBefore(form, ausgabe);
        box.classList.add('is-formular');

        // „Als E-Mail öffnen“ neben „Kopieren“; ein echter Link, damit Mittelklick & Co. gehen
        var mail = document.createElement('a');
        mail.className = 'email-copy-btn rf-brief-mail';
        mail.innerHTML = MAIL + '<span>' + esc(T.mail) + '</span>';
        var knoepfe = document.createElement('div');
        knoepfe.className = 'rf-brief-knoepfe';
        var kopieren = kopf.querySelector('.email-copy-btn');
        if (kopieren) knoepfe.appendChild(kopieren);
        knoepfe.appendChild(mail);
        kopf.appendChild(knoepfe);
        mail.addEventListener('click', function () { melde('mail'); });
        if (kopieren) kopieren.addEventListener('click', function () { melde('kopiert'); });

        var stand = form.querySelector('.rf-brief-stand');
        function zeichne() {
            var r = fuelle(modell, werte, an);
            titelEl.innerHTML = esc(T.betreff) + ': ' + r.betreffHtml;
            textEl.innerHTML = r.textHtml;
            stand.textContent = r.offen ? T.offen(r.offen) : T.fertig;
            stand.classList.toggle('is-fertig', !r.offen);
            mail.href = mailto(r.betreff, r.text);
        }
        form.addEventListener('input', function (e) {
            var k = e.target.getAttribute('data-key');
            if (k !== null) { werte[k] = e.target.value; zeichne(); }
        });
        form.addEventListener('change', function (e) {
            var k = e.target.getAttribute('data-absatz');
            if (k !== null) { an[k] = e.target.checked; zeichne(); }
        });
        zeichne();
    }

    root.RcBrief = { zerlege: zerlege, fuelle: fuelle, mailto: mailto, istAbsatz: istAbsatz, TEXT: TEXT };

    if (typeof document !== 'undefined' && document.querySelectorAll) {
        var los = function () { Array.prototype.forEach.call(document.querySelectorAll('.fall-mail[data-betreff]'), aufbauen); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los);
        else los();
    }
})(typeof window !== 'undefined' ? window : globalThis);
