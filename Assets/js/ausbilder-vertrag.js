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

    function leiste(text, knopf, tun) {
        $('avHinweis').textContent = text;
        const k = $('avKnopf');
        k.hidden = !knopf;
        if (knopf) { k.textContent = knopf; k.removeAttribute('onclick'); k.onclick = tun; }
    }
    const drucken = () => { ereignis({ schritt: 'drucken' }); window.print(); };

    function zeigeAnnahme(vorgabe, senden, mitKonto) {
        document.body.classList.add('ist-online');
        for (const n of Object.keys(vorgabe)) if (feld(n) && !feld(n).value) feld(n).value = vorgabe[n] || '';
        leiste(mitKonto
            ? L('Tragen Sie Ihren Betrieb ein und nehmen Sie den Vertrag am Ende der Seite an. Kosten entstehen nicht.', 'Enter your company and accept the agreement at the end of the page. It is free of charge.')
            : L('Ihr Betrieb führt Berichtshefte mit MyWorkLog. Dafür braucht er diesen Vertrag zum Datenschutz. Sie können ihn am Ende der Seite annehmen, ohne Konto und ohne Kosten.',
                'Your company keeps training records with MyWorkLog. This requires a data protection agreement. You can accept it at the end of the page, without an account and free of charge.'),
        L('Zur Annahme', 'Go to acceptance'), () => { box.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
        box.hidden = false;
        box.innerHTML = '<section class="annahme" aria-labelledby="avAnT"><h2 id="avAnT">' + L('Vertrag für den Betrieb annehmen', 'Accept the agreement for the company') + '</h2>' +
            '<p>' + L('Gespeichert werden Ihre Angaben auf diesem Blatt, der Zeitpunkt und die Fassung vom ' + fassungTag(FASSUNG) + '. Den vollständigen Vertrag bekommen Sie per E-Mail.',
                'We store the details you enter on this sheet, the time and the version of ' + fassungTag(FASSUNG) + '. You will receive the complete agreement by email.') +
            (en ? ' The German version is legally binding: <a href="/ausbilder/vertrag/' + esc(location.hash) + '">read it here</a>.' : '') + '</p>' +
            '<form novalidate><div class="annahme-wer">' +
            '<label><span>' + L('Ihr Name', 'Your name') + '</span><input data-feld="name" autocomplete="name" maxlength="120"></label>' +
            '<label><span>' + L('Ihre Funktion im Betrieb', 'Your position in the company') + '</span><input data-feld="funktion" autocomplete="organization-title" maxlength="80" placeholder="' +
            L('z. B. Geschäftsführerin, Inhaber, Prokuristin', 'e.g. managing director, owner') + '"></label></div>' +
            '<label class="annahme-haken"><input type="checkbox" id="avHaken"><span>' + esc(erklaerung(FASSUNG)) + '</span></label>' +
            '<p class="annahme-fehler" id="avFehler" role="alert" hidden></p>' +
            '<button type="submit" class="annahme-knopf">' + L('Vertrag für den Betrieb annehmen', 'Accept for the company') + '</button></form>' +
            (mitKonto ? '<div class="annahme-weiter" id="avWeiter"><h3>' + L('Entscheidet das bei Ihnen jemand anderes?', 'Does someone else decide this?') + '</h3>' +
                '<p>' + L('Schicken Sie der Person einen Link. Sie liest und nimmt den Vertrag ohne Konto an.', 'Send them a link. They can read and accept the agreement without an account.') + '</p>' +
                '<button type="button" class="annahme-zweit" id="avLinkKnopf">' + L('Link erzeugen', 'Create link') + '</button></div>' : '') + '</section>';
        for (const n of ['name', 'funktion']) if (vorgabe[n]) feld(n).value = vorgabe[n];
        box.querySelector('form').addEventListener('submit', e => { e.preventDefault(); abschicken(senden, mitKonto); });
        if (mitKonto) $('avLinkKnopf').addEventListener('click', linkErzeugen);
        ereignis({ schritt: 'gesehen', weg: mitKonto ? 'konto' : 'link' });
    }

    function fehler(text, el) {
        const f = $('avFehler');
        f.textContent = text; f.hidden = !text;
        document.querySelectorAll('.ist-falsch').forEach(x => { x.classList.remove('ist-falsch'); x.removeAttribute('aria-invalid'); });
        if (!el) return;
        el.classList.add('ist-falsch'); el.setAttribute('aria-invalid', 'true');
        el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    async function abschicken(senden, mitKonto) {
        const d = { fassung: FASSUNG, sha256: SHA, berechtigt: $('avHaken').checked };
        const pflicht = [['firma', 2, L('Bitte tragen Sie oben auf dem Blatt die Firma ein.', 'Please enter the company at the top of the sheet.')],
            ['anschrift', 8, L('Bitte tragen Sie oben auf dem Blatt die vollständige Anschrift ein.', 'Please enter the full address at the top of the sheet.')],
            ['email', 6, L('Bitte tragen Sie oben auf dem Blatt eine gültige E-Mail-Adresse ohne Umlaute ein. Dorthin geht der Vertrag.', 'Please enter a valid email address at the top of the sheet. The agreement is sent there.')],
            ['name', 3, L('Bitte tragen Sie Ihren Vor- und Nachnamen ein.', 'Please enter your first and last name.')],
            ['funktion', 2, L('Bitte tragen Sie Ihre Funktion im Betrieb ein.', 'Please enter your position in the company.')]];
        for (const [n, min, text] of pflicht) {
            d[n] = feld(n).value.trim();
            if (d[n].length < min || (n === 'email' && !/^[A-Z0-9._%+-]{1,64}@[A-Z0-9-]{1,63}([.][A-Z0-9-]{1,63})*[.][A-Z]{2,24}$/i.test(d[n]))) return fehler(text, feld(n));
        }
        d.datenschutz = feld('datenschutz').value.trim();
        if (!d.berechtigt) return fehler(L('Bitte bestätigen Sie, dass Sie den Betrieb vertreten dürfen.', 'Please confirm that you may represent the company.'), $('avHaken'));
        fehler('');
        const k = box.querySelector('.annahme-knopf');
        k.disabled = true;
        try {
            const v = await senden(d);
            ereignis({ schritt: 'angenommen', weg: v.weg });
            await zeigeAngenommen(v, mitKonto);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (e) {
            k.disabled = false;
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
            w.innerHTML = '<h3>' + L('Link für die zuständige Person', 'Link for the person in charge') + '</h3>' +
                '<p>' + L('Er gilt 14 Tage und wird nur jetzt angezeigt. Wer ihn hat, kann den Vertrag annehmen, geben Sie ihn also nur an diese Person.',
                    'It is valid for 14 days and only shown now. Anyone who has it can accept the agreement, so only give it to that person.') + '</p>' +
                '<input class="annahme-link" readonly value="' + esc(link) + '" aria-label="' + L('Link', 'Link') + '">' +
                '<div class="annahme-knoepfe"><button type="button" class="annahme-zweit">' + L('Link kopieren', 'Copy link') + '</button>' +
                '<a class="annahme-zweit" href="mailto:?subject=' + encodeURIComponent(betreff) + '&body=' + encodeURIComponent(text) + '">' + L('E-Mail schreiben', 'Write email') + '</a></div>';
            const ein = w.querySelector('input'), kop = w.querySelector('button');
            ein.addEventListener('focus', () => ein.select());
            kop.addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(link); kop.textContent = L('Kopiert', 'Copied'); } catch (e) { ein.focus(); kop.textContent = L('Bitte von Hand kopieren', 'Please copy by hand'); }
            });
            ereignis({ schritt: 'link' });
        } catch (e) { k.disabled = false; fehler(e.message); }
    }

    async function zeigeAngenommen(v, mitKonto) {
        document.body.classList.remove('ist-online');
        document.body.classList.add('ist-angenommen');
        // Gezeigt wird immer, was angenommen wurde. Steht auf der Seite inzwischen eine neuere Fassung, kommt der alte
        // Wortlaut aus der Datenbank (nur Deutsch, das ist die massgebliche Fassung).
        if (v.fassung !== FASSUNG || v.sha256 !== SHA) {
            const html = await BHB2B.vertragText(v.fassung);
            if (!html) throw new Error(L('Der angenommene Wortlaut lässt sich gerade nicht laden.', 'The accepted wording cannot be loaded right now.'));
            [...blatt.children].forEach(k => { if (k !== box) k.remove(); });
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
        leiste(L('Angenommen am ' + tag(v.angenommen_at) + ' für ' + v.firma + '.', 'Accepted on ' + tag(v.angenommen_at) + ' for ' + v.firma + '.') +
            (neu ? L(' Der Vertrag geht in den nächsten Minuten auch an ' + v.email + '.', ' The agreement is also sent to ' + v.email + ' within a few minutes.') : ''),
        L('Als PDF speichern', 'Save as PDF'), drucken);
        const z = (a, b) => '<tr><th>' + a + '</th><td>' + b + '</td></tr>';
        box.hidden = false;
        box.innerHTML = '<section class="annahme ist-fertig"><h2>' + (papier ? L('Auf Papier unterschrieben', 'Signed on paper') : L('Elektronisch angenommen', 'Accepted electronically')) + '</h2><table>' +
            z(L('Für den Betrieb', 'For the company'), esc(v.name) + ', ' + esc(v.funktion)) +
            z(L('Zeitpunkt', 'Time'), esc(tag(v.angenommen_at, true)) + L(' Uhr', ' (Berlin time)')) +
            (papier ? '' : z(L('Erklärung', 'Declaration'), esc(erklaerung(v.fassung)))) +
            z(L('Für MyWorkLog', 'For MyWorkLog'), L('Sven Kunz, Inhaber', 'Sven Kunz, owner') + (papier ? '' : L(', durch das verbindliche Angebot dieser Fassung', ', by making this version a binding offer'))) +
            z(L('Fassung', 'Version'), esc(v.fassung) + '<br><small>SHA-256 ' + esc(v.sha256) + '</small>') + '</table>' +
            (mitKonto ? '<p class="annahme-zurueck"><a class="annahme-knopf" href="' + L('/ausbilder/', '/en/ausbilder/') + '">' + L('Weiter zur Ausbilder-Übersicht', 'Continue to the trainer overview') + '</a></p>'
                : '<p class="annahme-zurueck">' + L('Sie müssen nichts weiter tun. Ihre Ausbilder können jetzt Azubis einladen.', 'There is nothing left for you to do. Your trainers can now invite apprentices.') + '</p>') + '</section>';
    }

    async function start() {
        const h = location.hash.match(/^#annehmen=(.*)$/);
        if (h) {
            leiste(L('Der Vertrag wird geladen.', 'Loading the agreement.'), '');
            try {
                const l = await BHB2B.vertragLinkLesen(h[1]);
                if (l.vertrag) return await zeigeAngenommen(l.vertrag, false);
                if (l.aktiv) return leiste(L('Ihr Betrieb hat den Vertrag schon angenommen. Sie müssen nichts mehr tun.', 'Your company has already accepted the agreement. There is nothing left for you to do.'), '');
                return zeigeAnnahme({ firma: l.betrieb }, d => BHB2B.vertragLinkAnnehmen(h[1], d), false);
            } catch (e) {
                return leiste(e instanceof TypeError ? L('Keine Verbindung. Bitte laden Sie die Seite neu.', 'No connection. Please reload the page.') : e.message, '');
            }
        }
        if (!BHB2B.angemeldet()) return;
        const [st, v] = await Promise.all([BHB2B.status(), BHB2B.vertragStand(true)]);
        if (!st || st.rolle !== 'ausbilder' || !v) return;
        if (v.vertrag) return zeigeAngenommen(v.vertrag, true);
        if (v.pause) return leiste(L('Der Vertrag lässt sich gerade nicht online annehmen. Fragen beantworten wir unter info@myworklog.de.', 'The agreement cannot be accepted online right now. Questions: info@myworklog.de.'),
            L('Drucken oder als PDF speichern', 'Print or save as PDF'), drucken);
        if (!v.offen) return leiste(L('In Kürze können Sie den Vertrag hier online annehmen. Sie bekommen dann eine E-Mail.', 'You will soon be able to accept the agreement here online. We will email you then.'),
            L('Drucken oder als PDF speichern', 'Print or save as PDF'), drucken);
        betriebId = st.betriebId;
        zeigeAnnahme({ firma: st.name, email: st.kontoEmail, name: st.anzeigeName }, d => BHB2B.vertragAnnehmen({ ...d, betrieb: betriebId }), true);
    }
    start().catch(e => console.warn('[Vertrag]', e && e.message));
    window.addEventListener('hashchange', () => location.reload());
})();
