// ═══ AUSBILDER-VERTRAG MODULE ═══
// /ausbilder/vertrag/: aus dem Blatt zum Ausdrucken wird ein Vertrag, den der Betrieb online annimmt.
// Vier Zustaende: Papier (ohne Anmeldung, nichts verlaesst den Browser), Annahme als Ausbilder, Annahme ueber den Link
// #annehmen=… ohne Konto, angenommen. Was gilt, entscheidet die Datenbank (010_vertrag_annahme.sql), hier steht nur die
// Oberflaeche. Der Wortlaut der Erklaerung ist derselbe wie dort in vertrag_eintragen().
(function () {
    'use strict';
    const en = document.documentElement.lang === 'en';
    const L = (de, e) => en ? e : de;
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, z => '&#' + z.charCodeAt(0) + ';');
    const blatt = $('avBlatt'), box = $('avAnnahme');
    if (!blatt || !box || !window.BHB2B) return;
    const FASSUNG = blatt.dataset.fassung, SHA = blatt.dataset.sha256;
    const feld = n => document.querySelector('[data-feld="' + n + '"]');
    const ereignis = o => { if (typeof mwlEvent === 'function') mwlEvent('b2b_vertrag', o); };
    const tag = (iso, zeit) => new Date(iso).toLocaleString(en ? 'en-GB' : 'de-DE', Object.assign(
        { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' }, zeit ? { hour: '2-digit', minute: '2-digit' } : {})).replace(/^(\d+\.?) /, '$1\xa0');
    const fassungTag = f => tag(f.slice(0, 10) + 'T12:00:00Z');
    const erklaerung = f => L('Ich bin berechtigt, den genannten Betrieb bei diesem Vertrag zu vertreten. Ich nehme das Angebot von MyWorkLog in der Fassung ' + f + ' mit den Anlagen 1 bis 3 im Namen des Betriebs an.',
        'I am authorised to represent the named company in this agreement. I accept the offer from MyWorkLog, version ' + f + ' with Annexes 1 to 3, on behalf of the company.');

    const form = $('avForm');
    // Oberer Teil der Spalte. knoepfe: [Beschriftung, Ziel oder Funktion], der erste ist der wichtigste.
    function lage(titel, text, knoepfe) {
        $('avLage').innerHTML = '<h2 id="avTitel" tabindex="-1">' + esc(titel) + '</h2><p>' + esc(text) + '</p>' + (knoepfe || []).map((k, i) =>
            typeof k[1] === 'string' ? '<a class="knopf' + (i ? ' ist-zweit' : '') + '" href="' + k[1] + '">' + k[0] + '</a>'
                : '<button type="button" class="knopf' + (i ? ' ist-zweit' : '') + '" data-k="' + i + '">' + k[0] + '</button>').join('');
        $('avLage').querySelectorAll('button').forEach(b => b.addEventListener('click', knoepfe[+b.dataset.k][1]));
    }
    // Vorlesen und Tabulator folgen dem Quelltext, nicht dem Bild: schmal gehoert die Lage vor das Blatt.
    const schmal = window.matchMedia('(max-width:1060px)'), ordnen = () => (schmal.matches ? document.querySelector('.pult') : $('avRand')).prepend($('avLage'));
    ordnen(); schmal.addEventListener('change', ordnen);
    const NEU_LADEN = [L('Erneut laden', 'Reload'), () => location.reload()];
    const ZUR_UEBERSICHT = [L('Zur Ausbilder-Übersicht', 'To the trainer overview'), L('/ausbilder/', '/en/ausbilder/')];
    function stempelfeld(v, neu) {
        $('avStempel').hidden = false;
        $('avStempel').innerHTML = '<span>' + L('Für den Betrieb', 'For the company') + '</span>' + (v ? '<span class="stempel' + (neu ? ' ist-neu' : '') + '" aria-hidden="true"><b>' +
            L('Angenommen', 'Accepted') + '</b><small>' + new Date(v.angenommen_at).toLocaleDateString(en ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }) + '</small></span>' : '');
    }
    const drucken = () => { ereignis({ schritt: 'drucken' }); window.print(); };
    const DRUCKEN = [L('Drucken oder als PDF speichern', 'Print or save as PDF'), drucken];

    function zeigeAnnahme(vorgabe, senden, mitKonto) {
        document.body.classList.add('ist-online');
        for (const n of Object.keys(vorgabe)) if (feld(n) && !feld(n).value) feld(n).value = vorgabe[n] || '';
        lage(L('Vertrag für den Betrieb annehmen', 'Accept the agreement for the company'), mitKonto
            ? L('Er kostet nichts. Tragen Sie Ihren Betrieb auf dem Blatt ein und lesen Sie den Vertrag.', 'It is free of charge. Enter your company on the sheet and read the agreement.')
            : L('Ihr Betrieb führt Berichtshefte mit MyWorkLog und braucht dafür diesen Vertrag zum Datenschutz. Er kostet nichts, und Sie brauchen kein Konto.',
                'Your company keeps training records with MyWorkLog and needs this data protection agreement for it. It is free of charge and you do not need an account.'));
        // Oben, damit es vor dem Ausfuellen auffaellt: oft darf der Ausbilder den Betrieb gar nicht vertreten.
        if (mitKonto) $('avLage').insertAdjacentHTML('beforeend', '<div class="annahme-weiter" id="avWeiter"><p>' + L('Entscheidet das bei Ihnen jemand anderes?', 'Does someone else decide this?') +
            ' <button type="button" id="avLinkKnopf">' + L('Link für die Person erzeugen', 'Create a link for them') + '</button></p></div>');
        stempelfeld();
        form.hidden = false;
        form.innerHTML = '<form novalidate>' +
            '<label><span>' + L('Ihr Name', 'Your name') + '</span><input data-feld="name" autocomplete="name" maxlength="120"></label>' +
            '<label><span>' + L('Ihre Funktion im Betrieb', 'Your position in the company') + '</span><input data-feld="funktion" autocomplete="organization-title" maxlength="80" placeholder="' +
            L('z. B. Geschäftsführerin', 'e.g. managing director') + '"></label>' +
            '<label class="annahme-haken"><input type="checkbox" id="avHaken"><span>' + esc(erklaerung(FASSUNG)).replace(FASSUNG, '<span class="fest">$&</span>') + '</span></label>' +
            '<p class="annahme-fehlt" id="avFehlt"></p>' +
            '<p class="annahme-fehler" id="avFehler" role="alert" hidden></p>' +
            '<button type="submit" class="knopf">' + L('Vertrag für den Betrieb annehmen', 'Accept for the company') + '</button>' +
            '<p>' + L('Gespeichert werden Ihre Angaben, der Zeitpunkt und die Fassung vom ' + fassungTag(FASSUNG) + '. Den vollständigen Vertrag bekommen Sie per E-Mail.',
                'We store your details, the time and the version of ' + fassungTag(FASSUNG) + '. You will receive the complete agreement by email.') +
            (en ? ' The German version is legally binding: <a href="/ausbilder/vertrag/' + esc(location.hash) + '">read it here</a>.' : '') + '</p></form>' +
            '<button type="button" class="knopf ist-still" id="avDruck">' + DRUCKEN[0] + '</button>';
        $('avDruck').addEventListener('click', drucken);
        for (const n of ['name', 'funktion']) if (vorgabe[n]) feld(n).value = vorgabe[n];
        form.querySelector('form').addEventListener('submit', e => { e.preventDefault(); abschicken(senden, mitKonto); });
        // Firma, Anschrift und E-Mail stehen auf dem Blatt, der Knopf daneben: was dort noch leer ist, sagt diese Zeile.
        const namen = { firma: L('Firma', 'Company'), anschrift: L('Anschrift', 'Address'), email: L('E-Mail', 'Email') };
        const fehlt = () => {
            const leer = Object.keys(namen).filter(n => !feld(n).value.trim());
            $('avFehlt').hidden = !leer.length;
            $('avFehlt').innerHTML = L('Auf dem Blatt fehlt noch: ', 'Still missing on the sheet: ') + leer.map(n => '<button type="button" data-zu="' + n + '">' + namen[n] + '</button>').join(', ');
        };
        fehlt();
        blatt.addEventListener('input', fehlt);
        document.querySelector('.pult').addEventListener('input', e => { if (e.target.classList.contains('ist-falsch')) fehler(''); });
        $('avFehlt').addEventListener('click', e => { const n = e.target.dataset.zu; if (n) hin(feld(n)); });
        $('avDaumen').hidden = false;
        $('avDaumen').innerHTML = '<button type="button" class="knopf">' + L('Zur Annahme', 'Go to acceptance') + '</button>';
        $('avDaumen').firstChild.addEventListener('click', () => hin(feld('name')));
        if (window.IntersectionObserver) new IntersectionObserver(e => { if (!form.hidden) $('avDaumen').hidden = e[0].isIntersecting; }).observe(form);
        if (mitKonto) $('avLinkKnopf').addEventListener('click', linkErzeugen);
        ereignis({ schritt: 'gesehen', weg: mitKonto ? 'konto' : 'link' });
    }

    // Der Satz steht am Feld, das gemeint ist: am Handy liegen Anschrift und Knopf rund 20 Bildschirme auseinander.
    function fehler(text, el) {
        const f = $('avFehler');
        if (!f) return;   // Link zu einem schon angenommenen Vertrag: es gab nie ein Formular
        document.querySelectorAll('.ist-falsch').forEach(x => { x.classList.remove('ist-falsch'); x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
        if (el) el.closest('label').after(f); else form.querySelector('[type=submit]').before(f);
        f.textContent = text; f.hidden = !text;
        if (!el) return;
        el.classList.add('ist-falsch'); el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'avFehler');
        hin(el);
    }
    function hin(el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

    async function abschicken(senden, mitKonto) {
        const d = { fassung: FASSUNG, sha256: SHA, berechtigt: $('avHaken').checked };
        const pflicht = [['firma', 2, L('Bitte tragen Sie die Firma ein.', 'Please enter the company.')],
            ['anschrift', 8, L('Bitte tragen Sie die vollständige Anschrift ein.', 'Please enter the full address.')],
            ['email', 6, L('Bitte tragen Sie eine gültige E-Mail-Adresse ohne Umlaute ein. Dorthin geht der Vertrag.', 'Please enter a valid email address. The agreement is sent there.')],
            ['name', 3, L('Bitte tragen Sie Ihren Vor- und Nachnamen ein.', 'Please enter your first and last name.')],
            ['funktion', 2, L('Bitte tragen Sie Ihre Funktion im Betrieb ein.', 'Please enter your position in the company.')]];
        for (const [n, min, text] of pflicht) {
            d[n] = feld(n).value.trim();
            if (d[n].length < min || (n === 'email' && !/^[A-Z0-9._%+-]{1,64}@[A-Z0-9-]{1,63}([.][A-Z0-9-]{1,63})*[.][A-Z]{2,24}$/i.test(d[n]))) return fehler(text, feld(n));
        }
        d.datenschutz = feld('datenschutz').value.trim();
        if (!d.berechtigt) return fehler(L('Bitte bestätigen Sie, dass Sie den Betrieb vertreten dürfen.', 'Please confirm that you may represent the company.'), $('avHaken'));
        fehler('');
        const k = form.querySelector('[type=submit]'), text = k.textContent;
        k.disabled = true; k.textContent = L('Wird gespeichert …', 'Saving …');
        try {
            const v = await senden(d);
            // Hatte ihn in einem zweiten Fenster schon jemand angenommen, kommt dessen Nachweis zurueck: nicht noch einmal zaehlen
            if (['firma', 'name', 'email'].every(n => String(v[n]).toLowerCase() === d[n].toLowerCase())) ereignis({ schritt: 'angenommen', weg: v.weg });
            await zeigeAngenommen(v, mitKonto, true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (e) {
            if (e.hint === 'vertrag_schon') return schonAngenommen();
            if (e.hint === 'vertrag_zu') return zu(L('Gerade nicht möglich', 'Not possible right now'), e.message, mitKonto);
            k.disabled = false; k.textContent = text;
            fehler(e instanceof TypeError ? L('Keine Verbindung. Ihre Angaben stehen noch da, bitte versuchen Sie es gleich noch einmal.', 'No connection. Your details are still here, please try again in a moment.') : e.message);
        }
    }

    let betriebId;   // der Betrieb, mit dem die Seite geoeffnet wurde
    async function linkErzeugen() {
        const w = $('avWeiter'), k = $('avLinkKnopf');
        k.disabled = true;
        try {
            const link = location.origin + location.pathname + '#annehmen=' + await BHB2B.vertragLinkAnlegen(betriebId);
            const betreff = L('Vertrag zum Datenschutz für unsere Berichtshefte', 'Data protection agreement for our training records');
            const text = L('Hallo,\n\nwir prüfen die Berichtshefte unserer Azubis mit MyWorkLog. Dafür braucht unser Betrieb einen Vertrag zur Auftragsverarbeitung, er kostet nichts. Bitte lies ihn und nimm ihn über diesen Link an:\n\n',
                'Hello,\n\nwe review our apprentices’ training records with MyWorkLog. Our company needs a data processing agreement for this, it is free of charge. Please read and accept it via this link:\n\n') +
                link + L('\n\nDer Link gilt 14 Tage.', '\n\nThe link is valid for 14 days.');
            w.classList.add('ist-offen');
            w.innerHTML = '<h3>' + L('Link für die zuständige Person', 'Link for the person in charge') + '</h3>' +
                '<p>' + L('Damit liest und nimmt sie den Vertrag ohne Konto an. Der Link gilt 14 Tage und wird nur jetzt angezeigt. Wer ihn hat, kann annehmen, geben Sie ihn also nur an diese Person.',
                    'They can read and accept the agreement with it, without an account. The link is valid for 14 days and only shown now. Anyone who has it can accept, so only give it to that person.') + '</p>' +
                '<input class="annahme-link" readonly value="' + esc(link) + '" aria-label="' + L('Link', 'Link') + '">' +
                '<div><button type="button" class="knopf ist-zweit">' + L('Link kopieren', 'Copy link') + '</button>' +
                '<a class="knopf ist-zweit" href="mailto:?subject=' + encodeURIComponent(betreff) + '&body=' + encodeURIComponent(text) + '">' + L('E-Mail schreiben', 'Write email') + '</a></div>';
            const ein = w.querySelector('input'), kop = w.querySelector('button');
            ein.addEventListener('focus', () => ein.select());
            kop.addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(link); kop.textContent = L('Kopiert', 'Copied'); } catch (e) { ein.focus(); kop.textContent = L('Bitte von Hand kopieren', 'Please copy by hand'); }
            });
            ereignis({ schritt: 'link' });
        } catch (e) { k.disabled = false; w.querySelectorAll('.annahme-fehler').forEach(x => x.remove()); w.insertAdjacentHTML('beforeend', '<p class="annahme-fehler" role="alert">' + esc(e.message) + '</p>'); }
    }

    // Das Formular ist weg, das Blatt bleibt zum Lesen.
    function zu(titel, text, mitKonto) {
        fehler(''); form.hidden = true; $('avDaumen').hidden = true; $('avStempel').hidden = true;
        document.body.classList.remove('ist-online');
        lage(titel, text, mitKonto ? [ZUR_UEBERSICHT, DRUCKEN] : [DRUCKEN]);
        $('avTitel').focus(); window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    const schonAngenommen = () => zu(L('Schon angenommen', 'Already accepted'), L('Ihr Betrieb hat den Vertrag schon angenommen. Sie müssen nichts mehr tun.', 'Your company has already accepted the agreement. There is nothing left for you to do.'));

    async function zeigeAngenommen(v, mitKonto, frisch) {
        let html;
        fehler(''); form.hidden = true; $('avDaumen').hidden = true;
        if (v.fassung !== FASSUNG || v.sha256 !== SHA) {
            html = await BHB2B.vertragText(v.fassung).catch(() => '');
            // Lieber kein Blatt als das falsche: gezeigt und gedruckt wuerde sonst die heutige Fassung.
            if (!html) {
                blatt.hidden = true;
                return lage(L('Vertrag angenommen', 'Agreement accepted'), L('Am ' + tag(v.angenommen_at) + ' für ' + v.firma + '. Der angenommene Wortlaut lässt sich gerade nicht laden.',
                    'On ' + tag(v.angenommen_at) + ' for ' + v.firma + '. The accepted wording cannot be loaded right now.'), mitKonto ? [NEU_LADEN, ZUR_UEBERSICHT] : [NEU_LADEN]);
            }
        }
        document.body.classList.remove('ist-online');
        document.body.classList.add('ist-angenommen');
        // Gezeigt wird immer, was angenommen wurde. Steht auf der Seite inzwischen eine neuere Fassung, kommt der alte
        // Wortlaut aus der Datenbank (nur Deutsch, das ist die massgebliche Fassung).
        if (html) {
            [...blatt.children].forEach(k => { if (k !== box && k !== $('avStempel')) k.remove(); });
            box.insertAdjacentHTML('beforebegin', html);
            document.querySelectorAll('b[data-feld]').forEach(b => { b.textContent = v[b.dataset.feld] || ''; });
            // Die Fusszeile im Druck nennt sonst die neueste Fassung
            const stil = document.createElement('style');
            stil.textContent = '@media print { ' + ['@page', '@page vertrag-en'].map(s => s + ' { @bottom-left { content:"Vertrag zur Auftragsverarbeitung, MyWorkLog, Fassung ' + fassungTag(v.fassung) + '"; } }').join(' ') + ' }';
            document.head.appendChild(stil);
        } else {
            for (const n of ['firma', 'anschrift', 'datenschutz', 'email']) { const f = feld(n); f.value = v[n] || ''; f.readOnly = true; }
        }
        const papier = v.weg === 'papier', neu = !papier && Date.now() - new Date(v.angenommen_at) < 36e5;
        form.innerHTML = '';
        stempelfeld(v, frisch);
        const satz = L('Am ' + tag(v.angenommen_at) + ' für ' + v.firma + '.', 'On ' + tag(v.angenommen_at) + ' for ' + v.firma + '.') +
            (neu ? L(' Der Vertrag geht in den nächsten Minuten auch an ' + v.email + '.', ' The agreement is also sent to ' + v.email + ' within a few minutes.') : '') +
            (mitKonto ? '' : L(' Sie müssen nichts weiter tun. Ihre Ausbilder können jetzt Azubis einladen.', ' There is nothing left for you to do. Your trainers can now invite apprentices.'));
        const pdf = [L('Als PDF speichern', 'Save as PDF'), drucken];
        lage(papier ? L('Auf Papier unterschrieben', 'Signed on paper') : L('Vertrag angenommen', 'Agreement accepted'), satz, mitKonto ? [ZUR_UEBERSICHT, pdf] : [pdf]);
        if (frisch) $('avTitel').focus({ preventScroll: true });
        const z = (a, b) => '<tr><th>' + a + '</th><td>' + b + '</td></tr>';
        box.hidden = false;
        box.innerHTML = '<section class="annahme"><h2>' + (papier ? L('Auf Papier unterschrieben', 'Signed on paper') : L('Elektronisch angenommen', 'Accepted electronically')) + '</h2><table>' +
            z(L('Für den Betrieb', 'For the company'), esc(v.name) + ', ' + esc(v.funktion)) +
            z(L('Zeitpunkt', 'Time'), esc(tag(v.angenommen_at, true)) + L(' Uhr', ' (Berlin time)')) +
            (papier ? '' : z(L('Erklärung', 'Declaration'), esc(erklaerung(v.fassung)))) +
            z(L('Für MyWorkLog', 'For MyWorkLog'), L('Sven Kunz, Inhaber', 'Sven Kunz, owner') + (papier ? '' : L(', durch das verbindliche Angebot dieser Fassung', ', by making this version a binding offer'))) +
            z(L('Fassung', 'Version'), esc(v.fassung) + '<br><small>SHA-256 ' + esc(v.sha256) + '</small>') + '</table></section>';
    }

    const stoerung = () => lage(L('Keine Verbindung', 'No connection'), L('Ob Ihr Betrieb den Vertrag schon angenommen hat, lässt sich gerade nicht abrufen.', 'We cannot check right now whether your company has already accepted the agreement.'), [NEU_LADEN, DRUCKEN]);
    async function start() {
        const h = location.hash.match(/^#annehmen=(.*)$/);
        if (h) {
            lage(L('Vertrag zum Datenschutz', 'Data protection agreement'), L('Wird geladen …', 'Loading …'));
            try {
                const l = await BHB2B.vertragLinkLesen(h[1]);
                if (l.vertrag) return await zeigeAngenommen(l.vertrag, false);
                if (l.aktiv) return schonAngenommen();
                return zeigeAnnahme({ firma: l.betrieb }, d => BHB2B.vertragLinkAnnehmen(h[1], d), false);
            } catch (e) {
                return lage(L('Der Link lässt sich nicht öffnen', 'This link cannot be opened'), e instanceof TypeError ? L('Keine Verbindung. Bitte laden Sie die Seite neu.', 'No connection. Please reload the page.') : e.message);
            }
        }
        if (!BHB2B.angemeldet()) return;
        const [st, v] = await Promise.all([BHB2B.status(), BHB2B.vertragStand(true)]);
        if (BHB2B.statusLage() === 'fehler' || (st && st.rolle === 'ausbilder' && !v)) return stoerung();
        if (!st || st.rolle !== 'ausbilder') return;
        if (v.vertrag) return zeigeAngenommen(v.vertrag, true);
        if (v.pause) return lage(L('Gerade nicht möglich', 'Not possible right now'), L('Der Vertrag lässt sich gerade nicht online annehmen. Fragen beantworten wir unter info@myworklog.de.', 'The agreement cannot be accepted online right now. Questions: info@myworklog.de.'), [ZUR_UEBERSICHT, DRUCKEN]);
        if (!v.offen) return lage(L('Noch nicht freigeschaltet', 'Not open yet'), L('Lesen und ausdrucken können Sie den Vertrag schon. Online annehmen geht, sobald uns die Unterschrift unseres E-Mail-Anbieters vorliegt. Sie bekommen dann eine E-Mail. Erst nach Ihrer Annahme kommen neue und geänderte Wochen bei Ihnen an.',
            'You can already read and print the agreement. You can accept it online as soon as we have the signature of our email provider. We will email you then. New and changed weeks only reach you after you have accepted it.'), [ZUR_UEBERSICHT, DRUCKEN]);
        betriebId = st.betriebId;
        zeigeAnnahme({ firma: st.name, email: st.kontoEmail, name: st.anzeigeName }, d => BHB2B.vertragAnnehmen({ ...d, betrieb: betriebId }), true);
    }
    start().catch(e => { console.warn('[Vertrag]', e && e.message); if (BHB2B.angemeldet()) stoerung(); });
    window.addEventListener('hashchange', () => location.reload());
})();
