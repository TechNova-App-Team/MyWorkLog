// ═══ BH-B2B-UI ═══
// Die Karte "Betrieb & IHK" auf der Berichtsheft-Seite und ihre Verdrahtung
// mit dem lokalen Berichtsbestand.
//
// Sprache laeuft wie in bh-freigabe.js ueber b2bL(de, en) — die Karte wird
// komplett in JS gebaut, die i18n-Pipeline fasst sie nicht an. Auf /en/ steht
// document.documentElement.lang === 'en', dann greift der englische Zweig.
//
// Die eigentliche Server-Logik liegt in bh-b2b.js (window.BHB2B). Diese Datei
// rendert nur und ruft dort an.

(function () {
    'use strict';

    function b2bL(de, en) { return document.documentElement.lang === 'en' ? en : de; }

    const STATUS_KEY = 'bh_b2b_status';   // letzter bekannter Stand, gegen Fehlalarm bei Funkloch
    let betrieb, inhalt, push;

    function kopfMenue(karte, symbol, titel) {
        const menue = document.createElement('details');
        menue.className = 'bh-status';
        menue.name = 'bh-status';
        menue.innerHTML = '<summary class="btn-vault"><svg class="icon" aria-hidden="true"><use href="#i-' + symbol + '"/></svg><span></span></summary>';
        const knopf = menue.firstElementChild;
        knopf.lastElementChild.textContent = titel;
        knopf.title = titel;
        knopf.setAttribute('aria-label', titel);
        karte.textContent = b2bL('Wird geladen …', 'Loading …');
        karte.hidden = false;
        menue.append(karte);
        document.querySelector('.header-right').prepend(menue);
        document.addEventListener('click', function (e) {
            if (menue.open && !e.composedPath().includes(menue)) menue.open = false;
        });
        document.addEventListener('keydown', function (e) {
            if (menue.open && e.key === 'Escape') {
                menue.open = false;
                knopf.focus();
            }
        });
        return menue;
    }

    function betriebsStatus(text, zustand) {
        const knopf = betrieb.firstElementChild;
        knopf.title = b2bL('Betrieb', 'Company') + ' · ' + text;
        knopf.setAttribute('aria-label', knopf.title);
        knopf.dataset.status = zustand;
        if (zustand === 'frei' && !betrieb.open) knopf.dataset.mess = 'betrieb_verbinden';
        else delete knopf.dataset.mess;
    }

    function statusMerken(s) {
        if (push) push.classList.toggle('mit-ausbilder', !!s && s.rolle === 'azubi');
        try {
            if (s) localStorage.setItem(STATUS_KEY, JSON.stringify(Object.assign({ at: Date.now() }, s)));
            else localStorage.removeItem(STATUS_KEY);
        } catch (e) { /* Privatmodus */ }
    }
    function statusErinnerung() {
        try { return JSON.parse(localStorage.getItem(STATUS_KEY) || 'null'); }
        catch (e) { return null; }
    }

    function el() { return document.getElementById('b2bCard'); }

    // Eigenstaendig statt auf escapeHtml() (bh-bericht.js) zu bauen: dessen
    // Rueckfall war der ROHE Text, und hier landen Namen und Anmerkungen, die
    // ein anderes Konto (Ausbilder) geschrieben hat.
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function toast(msg, art) {
        if (typeof showToast === 'function') showToast(msg, art || 'info');
    }

    // Rueckfrage in der Gestaltung der Seite (bh-ui-helfer.js). Die Datei wird
    // NACH dieser geladen — deshalb erst beim Klick nachsehen, nicht hier oben.
    // Fehlt sie wider Erwarten, bleibt die Browser-Rueckfrage: eine Loeschung
    // ohne jede Rueckfrage waere die schlechtere Notlage.
    function frage(o) {
        if (typeof bhConfirm === 'function') return bhConfirm(o);
        return Promise.resolve(confirm([o.title, o.code, o.text].filter(Boolean).join('\n\n')));
    }

    // ── Rendern ──────────────────────────────────────────────────────

    function schale(pillOn, pillText, inner) {
        return '' +
            '<div class="b2b-head">' +
            '<svg class="icon"><use href="#i-tie"/></svg>' +
            '<span class="b2b-title">' + b2bL('Betrieb &amp; IHK', 'Company &amp; chamber') + '</span>' +
            '<span class="b2b-pill ' + (pillOn ? 'is-on' : 'is-off') + '">' + esc(pillText) + '</span>' +
            '</div>' + inner;
    }

    // Online oder Papier steht in jeder unverbundenen Ansicht ganz oben, immer an derselben Stelle:
    // beim Umstellen wechselt nur, was darunter steht. Umschalter: bhAbgabeWahl() in bh-papier.js.
    const wahl = () => '<div class="b2b-wahl">' + bhAbgabeWahl('betrieb') + '</div>';

    function zeigePapier() {
        betriebsStatus(b2bL('Unterschrift auf Papier', 'Signed on paper'), 'papier');
        el().innerHTML = schale(true, b2bL('Auf Papier', 'On paper'), wahl() +
            '<div class="b2b-offen" id="b2bPapier"></div>' +
            '<div class="b2b-body"><span class="b2b-muted">' +
            b2bL('Fertige Wochen drucken, unterschreiben lassen, abhaken. Das Häkchen ist deine eigene Notiz, gültig ist die Unterschrift auf dem Blatt.',
                'Print finished weeks, get them signed, tick them off. The tick is your own note, what counts is the signature on the sheet.') + '</span></div>');
        bhPapierMenue();
        el().hidden = false;
    }

    function zeigeAnon() {
        el().innerHTML = schale(false, b2bL('Nicht verbunden', 'Not connected'), wahl() +
            '<div class="b2b-body">' +
            b2bL(
                'Diese Verbindung braucht ein MyWorkLog-Konto. Danach gibst du hier den Einladungscode deines Betriebs ein oder legst als Ausbilder selbst einen Betrieb an.',
                'This connection needs a MyWorkLog account. After that you enter your company’s invite code here or, as a trainer, create a company yourself.'
            ) +
            '<span class="b2b-muted">' + b2bL(
                'Ohne Konto bleibt alles wie bisher. Der Link- und QR-Weg zum Ausbilder funktioniert weiter.',
                'Without an account nothing changes. The link and QR route to your trainer still works.'
            ) + '</span>' +
            '<div class="b2b-actions" style="margin-top:12px;">' +
            '<a class="btn btn-secondary" href="/?cloud=login">' +
            '<svg class="icon"><use href="#i-refresh"/></svg><span>' +
            b2bL('In MyWorkLog anmelden', 'Sign in to MyWorkLog') + '</span></a>' +
            '</div></div>');
        el().hidden = false;
    }

    let segRolle = 'azubi';

    function zeigeFrei() {
        const azubiAktiv = segRolle === 'azubi';
        const form = azubiAktiv
            ? ('<div class="b2b-form" id="b2bForm">' +
                '<input class="form-input" id="b2bCode" autocomplete="off" spellcheck="false" ' +
                'placeholder="' + b2bL('Einladungscode, z. B. ABC-DEF-GHJ', 'Invite code, e.g. ABC-DEF-GHJ') + '">' +
                '<input class="form-input" id="b2bName" autocomplete="name" maxlength="80" ' +
                'placeholder="' + b2bL('Dein Name, wie ihn der Ausbilder sieht', 'Your name as your trainer sees it') + '">' +
                '<div class="b2b-hint">' + b2bL(
                    'Den Einladungscode bekommst du von deinem Ausbilder oder Ausbildungsbetrieb.',
                    'You get the invite code from your trainer or company.') + '</div>' +
                '<div class="b2b-warn">' + b2bL(
                    'Tritt nur mit einem Code bei, den du von deinem echten Ausbilder hast. Wer einen Betrieb anlegt, wird von MyWorkLog nicht geprüft. Nach dem Beitritt sieht dieser Betrieb deine Berichte.',
                    'Only join with a code you got from your actual trainer. MyWorkLog does not verify who creates a company. After joining, that company can read your reports.') + '</div>' +
                '<div class="b2b-fehler" id="b2bFehler" hidden></div>' +
                '<div class="b2b-actions">' +
                '<button class="btn btn-primary" id="b2bJoinBtn" onclick="b2bBeitreten()">' +
                '<svg class="icon"><use href="#i-check"/></svg><span>' + b2bL('Beitreten', 'Join') + '</span></button>' +
                '</div></div>')
            : ('<div class="b2b-form" id="b2bForm">' +
                '<input class="form-input" id="b2bBetrieb" autocomplete="organization" maxlength="120" ' +
                'placeholder="' + b2bL('Name des Ausbildungsbetriebs', 'Name of the training company') + '">' +
                '<input class="form-input" id="b2bName" autocomplete="name" maxlength="80" ' +
                'placeholder="' + b2bL('Dein Name (Ausbilder)', 'Your name (trainer)') + '">' +
                '<div class="b2b-hint">' + b2bL(
                    'Du wirst der erste Ausbilder. Danach lädst du deine Azubis mit einem Code ein.',
                    'You become the first trainer. Then you invite your apprentices with a code.') + '</div>' +
                '<div class="b2b-warn">' + b2bL(
                    'MyWorkLog prüft nicht, ob Sie bei diesem Betrieb beschäftigt sind. Der Eintrag ist selbst angelegt und ersetzt keine Bestätigung der Kammer.',
                    'MyWorkLog does not verify that you work at this company. The entry is self-created and is not a chamber confirmation.') + '</div>' +
                '<div class="b2b-fehler" id="b2bFehler" hidden></div>' +
                '<div class="b2b-actions">' +
                '<button class="btn btn-primary" id="b2bFoundBtn" onclick="b2bBetriebAnlegen()">' +
                '<svg class="icon"><use href="#i-plus"/></svg><span>' + b2bL('Betrieb anlegen', 'Create company') + '</span></button>' +
                '</div></div>');

        el().innerHTML = schale(false, b2bL('Nicht verbunden', 'Not connected'), wahl() +
            '<div class="b2b-body">' +
            b2bL('Verbinde dein Berichtsheft mit deinem Ausbildungsbetrieb.',
                'Connect your training record to your company.') +
            '</div>' +
            '<div class="b2b-seg" role="tablist">' +
            '<button class="' + (azubiAktiv ? 'is-active' : '') + '" onclick="b2bSeg(\'azubi\')">' +
            b2bL('Ich bin Azubi', 'I am an apprentice') + '</button>' +
            '<button class="' + (!azubiAktiv ? 'is-active' : '') + '" onclick="b2bSeg(\'ausbilder\')">' +
            b2bL('Ich bin Ausbilder', 'I am a trainer') + '</button>' +
            '</div>' + form);
        el().hidden = false;
    }

    // Der Azubi bestaetigt EINMAL, dass der Betrieb der richtige ist. Beitreten
    // heisst „dieser Betrieb darf meine Berichte lesen" — und wer einen Betrieb
    // anlegt, wird nirgends geprueft. Vor der Bestaetigung wird nichts
    // hochgeladen.
    const OK_KEY = 'bh_b2b_ok';
    // Gilt fuer DIESES Konto in DIESEM Betrieb, bis die Verbindung endet. Vorher stand hier nur der Betrieb: nach einem Austritt und
    // neuen Beitritt oder fuer ein zweites Konto am selben Geraet ging das Heft ohne Nachfrage hoch.
    function bestaetigt(st) {
        try {
            return localStorage.getItem(OK_KEY) === st.betriebId + '|' + st.userId;
        } catch (e) { return false; }
    }
    // Die alte Form einmal uebernehmen, und zwar fuer das Konto, das hier zuletzt verbunden war (gemerkter Stand von VOR dieser
    // Sitzung). Es laedt ohnehin schon hoch. Jedes andere Konto wird gefragt.
    (function () {
        try {
            const w = localStorage.getItem(OK_KEY), s = statusErinnerung();
            if (!w || w.indexOf('|') > 0) return;
            if (s && s.rolle === 'azubi' && s.userId && s.betriebId === w) setBestaetigt(s);
            else bestaetigungWeg();   // sonst uebernaehme sie beim naechsten Laden, wer bis dahin angemeldet ist
        } catch (e) { /* Privatmodus: es wird neu gefragt */ }
    })();
    function setBestaetigt(st) { try { localStorage.setItem(OK_KEY, st.betriebId + '|' + st.userId); } catch (e) { /* Privatmodus */ } }
    function bestaetigungWeg() { try { localStorage.removeItem(OK_KEY); } catch (e) { /* Privatmodus */ } }

    // Wie der Betrieb bestaetigt wurde — dort, wo der Azubi entscheidet, nicht
    // im Kleingedruckten danach. Gezeigt wird, was BELEGT ist (die Domain),
    // nicht der frei getippte Name: ob brush-zahn.com sein Betrieb ist, weiss
    // der Azubi selbst am besten.
    function domainZeile(st) {
        if (!st.nachgewiesen) {
            return '<span class="b2b-domno">' + b2bL(
                'Noch nicht bestätigt: Der Betriebsname ist frei gewählt, und abzeichnen kann dieser Betrieb erst nach der Bestätigung.',
                'Not confirmed yet: the company name is freely chosen, and this company can only sign off once confirmed.') + '</span>';
        }
        let text;
        if (st.nachweisArt === 'manuell') text = b2bL('Von MyWorkLog geprüft', 'Checked by MyWorkLog');
        else if (st.nachweisArt === 'email') text = b2bL('Ausbilder mit Firmenadresse @', 'Trainer uses a company address @') + esc(st.domain);
        else text = b2bL('Domain per DNS nachgewiesen: ', 'Domain proven via DNS: ') + esc(st.domain);
        if (st.impressumUrl) text += b2bL(' · Name steht im Impressum', ' · name found in the legal notice');
        // Die staerkste Aussage beim E-Mail-Weg: nicht der Ausbilder selbst,
        // sondern das Postfach aus dem Impressum hat zugestimmt.
        if (st.firmaEmail) text += b2bL(' · Firma hat über ', ' · company agreed via ') + esc(st.firmaEmail) + b2bL(' zugestimmt', '');
        return '<span class="b2b-domok">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' +
            '<span>' + text + '</span></span>';
    }

    function zeigeBestaetigen(st) {
        betriebsStatus(b2bL('Bitte bestätigen', 'Please confirm'), 'offen');
        el().innerHTML = schale(false, b2bL('Bitte bestätigen', 'Please confirm'),
            '<div class="b2b-body">' +
            b2bL('Du bist beigetreten bei ', 'You joined ') +
            '<strong>' + esc(st.name || b2bL('einem Betrieb ohne Namen', 'a company with no name')) + '</strong>' +
            b2bL('. Ab der Bestätigung kann dieser Betrieb dein ganzes Heft lesen und abzeichnen, auch Wochen aus einem früheren Betrieb. Was dort schon abgezeichnet ist, bleibt abgezeichnet.',
                '. Once confirmed, this company can read and sign off your whole report book, including weeks from a previous company. Weeks already signed off there stay signed off.') +
            domainZeile(st) +
            '<span class="b2b-muted">' + b2bL(
                'Stimmt der Betrieb nicht mit deinem Ausbildungsbetrieb überein, löse die Verbindung.',
                'If the company does not match your training company, disconnect.') + '</span>' +
            '<div class="b2b-actions" style="margin-top:14px;">' +
            '<button class="btn btn-primary" onclick="b2bBestaetigen()">' +
            '<svg class="icon"><use href="#i-check"/></svg><span>' +
            b2bL('Ja, das ist mein Betrieb', 'Yes, that is my company') + '</span></button>' +
            '<button class="btn btn-ghost" onclick="b2bVerbindungLoesen()">' +
            b2bL('Nein, Verbindung lösen', 'No, disconnect') + '</button>' +
            '</div></div>');
        el().hidden = false;
    }

    // `wartet`: dem Betrieb fehlt der Vertrag zum Datenschutz. Dann nimmt die Datenbank nichts an, und die Woche bleibt hier.
    // 'pause': er kann ihn gerade gar nicht annehmen. Dann nicht so klingen, als laege es am Betrieb.
    function zeigeAzubi(st, offline, wartet) {
        const status = offline ? 'Offline' : wartet === 'pause' ? b2bL('Pausiert', 'Paused') : wartet ? b2bL('Wartet auf Betrieb', 'Waiting for company') : b2bL('Abgleich aktiv', 'Sync enabled');
        betriebsStatus(status, offline ? 'offline' : wartet ? 'offen' : 'aktiv');
        el().innerHTML = schale(!offline && !wartet, status,
            '<div class="b2b-body">' + (wartet === 'pause'
                ? b2bL('Zurzeit gehen keine neuen oder geänderten Wochen an ', 'At the moment no new or changed weeks go to ') + '<strong>' + esc(st.name || b2bL('deinen Betrieb', 'your company')) + '</strong>' +
                  b2bL('. MyWorkLog schließt mit deinem Betrieb erst noch einen Vertrag zum Datenschutz. Schreib ganz normal weiter: Deine Wochen bleiben auf diesem Gerät und gehen danach von selbst hoch.',
                       '. MyWorkLog and your company still have to conclude a data protection agreement. Just keep writing: your weeks stay on this device and are uploaded automatically afterwards.')
                : wartet
                ? '<strong>' + esc(st.name || b2bL('Dein Betrieb', 'Your company')) + '</strong>' +
                  b2bL(' muss noch den Vertrag zum Datenschutz mit MyWorkLog annehmen. Bis dahin bleiben neue und geänderte Wochen auf diesem Gerät. Danach gehen sie von selbst hoch, du musst nichts tun.',
                       ' still has to accept the data protection agreement with MyWorkLog. Until then new and changed weeks stay on this device. After that they are uploaded automatically, you do not have to do anything.')
                : b2bL('Deine Berichte werden mit ', 'Your reports are shared with ') +
            '<strong>' + esc(st.name || b2bL('deinem Betrieb', 'your company')) + '</strong>' +
            b2bL(' geteilt und dort abgezeichnet. Eine abgezeichnete Woche ist hier gesperrt, bis der Ausbilder sie wieder freigibt.',
                ' and signed off there. A signed-off week is locked here until your trainer releases it again.')) +
            domainZeile(st) +
            // Firmenpass (seit 19.11.2026): der Azubi muss sehen, dass sein Pass vom Betrieb kommt
            // und dass der Betrieb ihn jederzeit zuruecknehmen darf (Entscheidung des Nutzers).
            '<span class="b2b-muted" id="b2bLizenz" hidden></span>' +
            '<span class="b2b-muted">' + (offline
                ? b2bL('Offline. Stand vom letzten Abgleich.', 'Offline. Last synced state.')
                : wartet ? b2bL('Entscheidungen zu älteren Wochen siehst du weiterhin.', 'You still see decisions on older weeks.')
                : b2bL('Abgleich läuft bei jedem Öffnen automatisch.', 'Syncs automatically each time you open the page.')) +
            '</span>' +
            '<div class="b2b-actions" style="margin-top:12px;">' +
            '<button class="btn btn-ghost" onclick="b2bVerbindungLoesen()">' +
            b2bL('Verbindung lösen', 'Disconnect') + '</button>' +
            '</div></div>');
        el().hidden = false;
        if (!offline && window.BHB2B && BHB2B.meineLizenz) lizenzZeigen();
    }
    async function lizenzZeigen() {
        const l = await BHB2B.meineLizenz();
        const z = document.getElementById('b2bLizenz');
        // Nur 'aktiv': nach dem Austritt gibt es diese Zeile nicht mehr (keine Verbindung = kein Panel)
        if (!z || !l || l.zustand !== 'aktiv') return;
        const bis = datumKurz(l.bis);
        z.textContent = b2bL('Deinen Ausbildungs-Pass hat dein Betrieb bezahlt (bis ' + bis + '). Der Betrieb kann ihn jederzeit zurücknehmen, auch wenn du die Verbindung löst.',
            'Your company paid for your training pass (until ' + bis + '). The company can take it back at any time, including if you disconnect.');
        z.hidden = false;
    }

    function datumKurz(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE',
            { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    let umzugGemeldet = false;   // je Seitenaufruf ein Hinweis, der Abgleich laeuft auch bei jedem Tab-Wechsel

    // Der eben erzeugte Code { id, code }. Die Datenbank kennt nur seinen Pruefwert, nach dem Neuladen ist er weg.
    let frischerCode = null;

    function zeigeAusbilder(st, einladungen, azubiN) {
        const liste = (einladungen || []).map(function (e) {
            const zustand = e.benutzt
                ? b2bL('benutzt', 'used')
                : e.abgelaufen
                    ? b2bL('abgelaufen', 'expired')
                    : b2bL('offen bis ', 'valid until ') + datumKurz(e.laeuftAb);
            // Loeschen nur, solange der Code nicht eingeloest ist — ein
            // benutzter Code belegt, auf welchem Weg ein Azubi in den Betrieb
            // kam. Dieselbe Grenze steht in der Policy `einl_delete`; hier
            // wird sie nur angezeigt.
            const loeschbar = !e.benutzt;
            const frisch = frischerCode && frischerCode.id === e.id;
            const code = frisch ? frischerCode.code : e.kopierbar ? e.code : '';
            const name = b2bL('Einladung vom ', 'Invitation from ') + datumKurz(e.erstelltAt);
            return '<div class="b2b-code ' + (e.benutzt || e.abgelaufen ? 'is-used' : '') + '">' +
                (code ? '<code>' + esc(code) + '</code>' : '<span class="b2b-code-name">' + esc(name) + '</span>') +
                (!code || e.benutzt || e.abgelaufen ? ''
                    : '<button class="b2b-copy" onclick="b2bCodeKopieren(\'' + esc(code) + '\')">' +
                      b2bL('Kopieren', 'Copy') + '</button>') +
                // Seit es Vertretungscodes gibt, sind zwei Sorten in der
                // Liste. Ohne Marke sieht ein Code, der jemanden zum
                // Abzeichnen berechtigt, aus wie einer fuer einen Azubi.
                (e.rolle === 'ausbilder'
                    ? '<span class="b2b-code-state">' + b2bL('Vertretung', 'Deputy') + '</span>' : '') +
                '<span class="b2b-code-state">' + esc(zustand) + '</span>' +
                (loeschbar
                    ? '<button class="b2b-code-weg" onclick="b2bCodeLoeschen(\'' + esc(e.id) + '\')" ' +
                      'aria-label="' + esc(b2bL(name + ' löschen', 'Delete ' + name.toLowerCase())) + '" ' +
                      'title="' + esc(b2bL('Einladung löschen', 'Delete invitation')) + '">' +
                      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
                      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                      '<path d="M18 6 6 18M6 6l12 12"/></svg></button>'
                    : '') +
                (frisch ? '<span class="b2b-code-hinweis">' + b2bL(
                    'Gib den Code jetzt weiter. Nach dem Schließen der Seite lässt er sich nicht mehr anzeigen.',
                    'Pass the code on now. Once you close this page it cannot be shown again.') + '</span>' : '') +
                '</div>';
        }).join('');

        el().innerHTML = schale(true, b2bL('Verbunden', 'Connected'),
            '<div class="b2b-body">' +
            '<strong>' + esc(st.name) + '</strong> · ' + b2bL('Ausbilder', 'Trainer') +
            (azubiN != null ? ' · ' + azubiN + ' ' + (azubiN === 1 ? b2bL('Azubi', 'apprentice') : b2bL('Azubis', 'apprentices')) : '') +
            '<span class="b2b-muted">' + b2bL(
                'Die Sammelansicht deiner Azubis und die offenen Freigaben liegen in der Ausbilder-Ansicht.',
                'The overview of your apprentices and the open approvals are in the trainer view.') + '</span>' +
            '</div>' +
            // 🔴 „Meine Berichtshefte" darunter liegt in localStorage und
            // gehoert dem GERAET, nicht dem angemeldeten Konto. Als Ausbilder
            // wird diese Liste nie abgeglichen: der Hochlade-Weg ist auf die
            // Azubi-Rolle beschraenkt (bhb2bBerichtHoch), und Freigaben holt
            // nur der Azubi-Zweig. Eine Rueckgabe erscheint hier also nie —
            // die Liste sieht dabei exakt aus wie eine, an der nichts
            // auszusetzen ist. Genau so gemeldet („geht immer noch ned"),
            // waehrend in Wahrheit nur das falsche Konto angemeldet war.
            // Also hinschreiben, statt es plausibel aussehen zu lassen.
            (eigeneBerichte() ? '<span class="b2b-muted" style="display:block;margin-top:10px;">' + b2bL(
                'Die Berichte weiter unten liegen auf diesem Gerät und gehören nicht zu diesem Ausbilder-Konto. Sie werden nicht mit dem Betrieb abgeglichen. Freigaben und Rückgaben erscheinen dort erst, wenn das Azubi-Konto angemeldet ist.',
                'The reports below are stored on this device and do not belong to this trainer account. They are not synced with the company. Approvals and returns only appear there once the apprentice account is signed in.') +
                '</span>' : '') +
            (liste ? '<div class="b2b-codes">' + liste + '</div>' : '') +
            '<div class="b2b-actions" style="margin-top:12px;">' +
            '<a class="btn btn-primary" href="' + b2bL('/ausbilder/', '/en/ausbilder/') + '">' +
            '<svg class="icon"><use href="#i-tie"/></svg><span>' + b2bL('Zur Ausbilder-Ansicht', 'Open trainer view') + '</span></a>' +
            '<button class="btn btn-secondary" id="b2bCodeBtn" onclick="b2bNeuerCode()">' +
            '<svg class="icon"><use href="#i-plus"/></svg><span>' + b2bL('Neuer Einladungscode', 'New invite code') + '</span></button>' +
            '</div>');
        el().hidden = false;
    }

    // Liegen auf diesem Geraet ueberhaupt Berichte? `reports` ist ein Global
    // aus bh-basis.js und existiert erst nach loadReports() — der typeof-Guard
    // ist deshalb noetig, nicht vorsichtshalber gesetzt.
    function eigeneBerichte() {
        return typeof reports !== 'undefined' && Array.isArray(reports) && reports.length > 0;
    }

    function fehlerZeigen(msg) {
        const f = document.getElementById('b2bFehler');
        if (f) { f.textContent = msg; f.hidden = false; }
        else toast(msg, 'error');
    }

    window.b2bKarteNeu = function () { aktualisieren(false); };

    function nichtMitglied(anon) {
        // Die Karte wird neu gebaut: wer mit der Tastatur umstellt, bleibt auf dem Umschalter.
        const fokus = document.activeElement && document.activeElement.closest('#b2bCard .bh-wahl');
        if (bhPapier()) zeigePapier();
        else {
            betriebsStatus(b2bL('Mit dem Ausbildungsbetrieb verbinden', 'Connect to your training company'), 'frei');
            anon ? zeigeAnon() : zeigeFrei();
        }
        if (fokus) el().querySelector('.bh-wahl [aria-pressed="true"]').focus();
    }

    window.b2bSeg = function (rolle) {
        segRolle = rolle;
        zeigeFrei();
    };

    window.b2bBestaetigen = async function () {
        try {
            const st = await BHB2B.status(true);
            if (st) setBestaetigt(st);
        } catch (e) { /* ohne Status nichts merken */ }
        await aktualisieren(true);
    };

    window.b2bBeitreten = async function () {
        const code = (document.getElementById('b2bCode') || {}).value || '';
        const name = (document.getElementById('b2bName') || {}).value || '';
        if (!code.trim()) { fehlerZeigen(b2bL('Bitte den Einladungscode eingeben.', 'Please enter the invite code.')); return; }
        const btn = document.getElementById('b2bJoinBtn');
        if (btn) btn.disabled = true;
        try {
            await BHB2B.einladungEinloesen(code, name);
            toast(b2bL('Mit dem Betrieb verbunden.', 'Connected to the company.'), 'success');
            await aktualisieren(true);
        } catch (e) {
            fehlerZeigen(e && e.message || b2bL('Beitritt fehlgeschlagen.', 'Could not join.'));
            if (btn) btn.disabled = false;
        }
    };

    window.b2bBetriebAnlegen = async function () {
        const bt = (document.getElementById('b2bBetrieb') || {}).value || '';
        const name = (document.getElementById('b2bName') || {}).value || '';
        if (!bt.trim()) { fehlerZeigen(b2bL('Bitte den Namen des Betriebs eingeben.', 'Please enter the company name.')); return; }
        const btn = document.getElementById('b2bFoundBtn');
        if (btn) btn.disabled = true;
        try {
            await BHB2B.betriebGruenden(bt, name);
            toast(b2bL('Betrieb angelegt.', 'Company created.'), 'success');
            await aktualisieren(true);
        } catch (e) {
            fehlerZeigen(e && e.message || b2bL('Anlegen fehlgeschlagen.', 'Could not create.'));
            if (btn) btn.disabled = false;
        }
    };

    // Bewusst mit Rueckfrage: der Code ist unwiederbringlich weg, und wer ihn
    // schon verschickt hat, macht damit still eine Einladung ungueltig, die
    // beim Azubi noch im Chat steht.
    window.b2bCodeLoeschen = async function (id) {
        const ok = await frage({
            title: b2bL('Einladung löschen?', 'Delete invitation?'),
            text: b2bL('Wer den Code schon bekommen hat, kann damit nicht mehr beitreten. Bereits verbundene Azubis bleiben im Betrieb.',
                       'Anyone who already received the code will no longer be able to join. Trainees already connected stay in the company.'),
            confirmText: b2bL('Einladung löschen', 'Delete invitation')
        });
        if (!ok) return;
        try {
            await BHB2B.einladungLoeschen(id);
            toast(b2bL('Einladung gelöscht.', 'Invitation deleted.'), 'success');
            await aktualisieren(true);
        } catch (e) {
            toast(e && e.message || b2bL('Einladung konnte nicht gelöscht werden.', 'Could not delete the invitation.'), 'error');
        }
    };

    window.b2bNeuerCode = async function () {
        const btn = document.getElementById('b2bCodeBtn');
        if (btn) btn.disabled = true;
        try {
            frischerCode = await BHB2B.einladungErstellen(14);
            let kopiert = true;
            try { await navigator.clipboard.writeText(frischerCode.code); } catch (e) { kopiert = false; }
            toast(b2bL('Neuer Code: ', 'New code: ') + frischerCode.code + (kopiert ? b2bL(' (kopiert)', ' (copied)') : ''), 'success');
            await aktualisieren(true);
        } catch (e) {
            toast(e && e.message || b2bL('Code konnte nicht erstellt werden.', 'Could not create a code.'), 'error');
            if (btn) btn.disabled = false;
        }
    };

    window.b2bCodeKopieren = async function (code) {
        try {
            await navigator.clipboard.writeText(code);
            toast(b2bL('Code kopiert', 'Code copied'), 'success');
        } catch (e) {
            toast(b2bL('Bitte von Hand kopieren: ', 'Please copy manually: ') + code, 'info');
        }
    };

    window.b2bVerbindungLoesen = async function () {
        const ok = await frage({
            title: b2bL('Verbindung zum Betrieb lösen?', 'Disconnect from the company?'),
            text: b2bL('Dein Heft bleibt dir komplett erhalten, abgezeichnete Wochen bleiben abgezeichnet. Der Betrieb bekommt nichts Neues mehr und behält eine Kopie vom jetzigen Stand. Verbindest du später einen anderen Betrieb, geht dein ganzes Heft mit.',
                       'You keep your whole report book, and signed-off weeks stay signed off. The company receives nothing new and keeps a copy of the current state. If you connect another company later, your whole book goes with you.'),
            confirmText: b2bL('Verbindung lösen', 'Disconnect')
        });
        if (!ok) return;
        try {
            await BHB2B.austreten();
            bestaetigungWeg();
            toast(b2bL('Verbindung gelöst.', 'Disconnected.'), 'info');
            await aktualisieren(true);
        } catch (e) {
            toast(e && e.message || b2bL('Konnte nicht gelöst werden.', 'Could not disconnect.'), 'error');
        }
    };

    // ── Abgleich Berichte <-> Server ─────────────────────────────────

    // Serverseitige Freigaben in den lokalen Bestand ziehen. Der Server
    // gewinnt: nur Berichte anfassen, zu denen es wirklich eine Freigabe
    // gibt — eine lokale Link-Freigabe ohne Server-Gegenstueck bleibt.
    //
    // Weicht der lokale Inhalt von der Pruefsumme der Freigabe ab (die Woche
    // wurde nach dem Abzeichnen doch noch geaendert — anderes Geraet, Import),
    // wird `approval.stale` gesetzt: die Freigabe bleibt sichtbar, aber der
    // Eintrag wird NICHT gesperrt und nicht auf „signed" gestellt. Der Rest
    // der Seite (bhIsLocked, Badge) liest `stale`.
    async function freigabenEinspielen(map) {
        if (!map || typeof reports === 'undefined' || !Array.isArray(reports)) return 0;
        let n = 0;
        for (const r of reports) {
            const a = map[String(r.id)];
            // Nach einem Betriebswechsel gilt die Rueckgabe des frueheren Betriebs nicht mehr, die Woche ist wieder offen.
            if (a === null && r.approval && r.approval.server) { delete r.approval; n++; }
            if (!a) continue;
            const geprueft = JSON.stringify(r);
            if (a.state === 'approved' && a.pruefsumme && BHB2B.berichtVeraendert) {
                try {
                    a.stale = await BHB2B.berichtVeraendert(Object.assign({}, r, { approval: a }));
                } catch (e) { a.stale = false; }
            }
            // Signatur des Ausbilder-Geraets pruefen (falls vorhanden) + TOFU.
            if (a.state === 'approved' && BHB2B.freigabePruefen) {
                try {
                    const p = await BHB2B.freigabePruefen(Object.assign({}, r, { approval: a }));
                    if (p) { a.sigStatus = p.sig; a.sigTrust = p.trust; }
                } catch (e) { /* ohne Pruefung */ }
            }
            // Waehrend der Pruefungen geaendert oder neu geladen: a.stale gilt fuer den alten Text und
            // sperrte sonst den neuen als „abgezeichnet". Naechster Abgleich holt es nach.
            if (!reports.includes(r) || JSON.stringify(r) !== geprueft) continue;
            const vorher = JSON.stringify(r.approval || null);
            r.approval = a;
            // status spiegeln wie im Link-Weg (bh-freigabe.js). Eine ungueltige
            // Signatur ist der staerkste Manipulationshinweis — dann NICHT sperren.
            if (a.state === 'approved' && !a.stale && a.sigStatus !== 'ungueltig') r.status = 'signed';
            else if (r.status === 'signed') r.status = 'complete';
            if (JSON.stringify(r.approval) !== vorher) n++;
        }
        if (n && typeof saveToStorage === 'function' && !saveToStorage()) return 0;
        return n;
    }

    // Auf dem Server gibt es je Azubi, Ausbildungsjahr und KW EINE Zeile. Stehen KW 48/2025 und KW 48/2026
    // im selben Ausbildungsjahr, ueberschriebe die zweite beim Ausbilder die erste, samt Freigabe-Bezug.
    // Den Platz behaelt, was zuerst angelegt wurde. → die andere Woche oder null
    function platzBelegt(report) {
        const alter = r => String(r.createdAt || '') + '|' + r.id;
        return reports.find(r => r.id !== report.id && r.year === report.year && r.week === report.week && r.dateFrom && report.dateFrom
            && Math.abs(new Date(r.dateFrom) - new Date(report.dateFrom)) > 7 * 864e5 && alter(r) < alter(report)) || null;
    }

    // Gezaehlt, weil es sonst niemand meldet: der Azubi sieht seine Woche im Heft, der Ausbilder vermisst nichts.
    // 'heft' laeuft bei jedem Oeffnen: je Sitzung hoechstens einmal.
    function platzMelden(report, andere, anzahl, wann) {
        if (wann === 'heft') try {
            if (sessionStorage.getItem('bh_kw_doppelt')) return;
            sessionStorage.setItem('bh_kw_doppelt', '1');
        } catch (e) { /* gesperrt: lieber doppelt melden als gar nicht */ }
        const kw = r => r.week + '/' + reportCalendarYear(r);
        if (typeof mwlEvent === 'function') mwlEvent('b2b_kw_doppelt', { anzahl, wann });
        if (typeof showToast === 'function') showToast(b2bL(
            'KW ' + kw(report) + ' ist im Heft, geht aber noch nicht an deinen Betrieb: KW ' + kw(andere) + ' steht im selben Ausbildungsjahr. Stell es in einer der beiden Wochen richtig.',
            'Week ' + kw(report) + ' is in your book but not sent to your company yet: week ' + kw(andere) + ' has the same training year. Correct it in one of the two weeks.'), 'warning');
    }

    async function berichteHochladen() {
        if (typeof reports === 'undefined' || !Array.isArray(reports) || !reports.length) return;
        // Je Woche den Stand von JETZT, als Kopie: das Hochladen dauert, dazwischen wird gespeichert, geloescht
        // oder ein gescheitertes Speichern zurueckgenommen. Aendert sich die Woche waehrend sie hochgeht,
        // geht sie noch einmal — sonst koennte die alte Fassung zuletzt ankommen.
        try {
            // Mit Datum: alte Importe koennen in zwei Jahren dieselbe id tragen
            for (const { id, dateFrom } of reports.filter(r => !platzBelegt(r))) {
                const jetzt = () => JSON.stringify(reports.find(r => r.id === id && r.dateFrom === dateFrom));
                let stand;
                while ((stand = jetzt()) && await BHB2B.berichtHoch(JSON.parse(stand)) && jetzt() !== stand) { /* noch einmal */ }
                if (BHB2B.vertragAbgelehnt && BHB2B.vertragAbgelehnt()) return;   // dann lehnt der Server jede ab
            }
            const wartet = reports.filter(r => platzBelegt(r));
            if (wartet.length) platzMelden(wartet[0], platzBelegt(wartet[0]), wartet.length, 'heft');
        } catch (e) { /* still, Geraet bleibt Wahrheit */ }
    }

    // Von viewReport() gerufen: den Freigabe-Verlauf vom Server in die
    // Detailansicht nachladen. Zeigt nichts, wenn kein Betrieb verbunden ist
    // oder es keine Freigaben gibt.
    window.b2bFuelleFreigabeVerlauf = async function (report) {
        const box = document.getElementById('viewFreigabeVerlauf');
        if (!box || typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet() || !BHB2B.freigabeVerlauf) return;
        let d;
        try { d = await BHB2B.freigabeVerlauf(report.id); } catch (e) { return; }
        if (!d || !d.eintraege || !d.eintraege.length) return;

        const zeilen = d.eintraege.map(function (f) {
            const wann = new Date(f.erstellt_at).toLocaleDateString(mwlLocaleSafe(),
                { day: '2-digit', month: '2-digit', year: 'numeric' });
            const was = f.entscheidung === 'approved' ? b2bL('bestätigt', 'approved')
                : f.widerruft ? b2bL('Freigabe widerrufen', 'approval revoked')
                : b2bL('zurückgegeben', 'sent back');
            // Die Adresse stempelt der Server. Steht hier die eigene oder eine
            // fremde Privatadresse, sieht das jeder Pruefer.
            const wer = (f.ausbilder_name ? ' · ' + esc(f.ausbilder_name) : '') +
                (f.ausbilder_email ? ' (' + esc(f.ausbilder_email) + ')' : '');
            const note = f.anmerkung ? ': ' + esc(f.anmerkung) : '';
            return '<li style="margin-bottom:4px;">' + esc(wann) + ': ' + was + wer + note + '</li>';
        }).join('');

        const p = report.approval && BHB2B.freigabePruefen
            ? await BHB2B.freigabePruefen(report).catch(function () { return null; })
            : null;
        let sigZeile = '';
        if (p && p.sig === 'gueltig') {
            sigZeile = '<p style="margin-top:8px;font-size:0.78rem;color:var(--success);">' +
                b2bL('Signatur des Ausbilder-Geräts gültig.', 'Trainer device signature valid.') +
                // Seit es Urlaubsvertretungen gibt (mehrere Ausbilder je
                // Betrieb), ist ein anderes Geraet der NORMALFALL und kein
                // Verdacht. Deshalb steht hier der Name statt einer Warnung —
                // der Azubi soll sehen, WER unterschrieben hat, nicht raten,
                // ob etwas faul ist.
                (p.trust === 'other-device'
                    ? ' ' + (report.approval && report.approval.by
                        ? b2bL('Unterschrieben von ' + esc(report.approval.by) + '. Anderes Gerät als bei der ersten Freigabe.',
                               'Signed by ' + esc(report.approval.by) + '. A different device than the first approval.')
                        : b2bL('(anderes Gerät als beim ersten Mal)', '(different device than the first time)'))
                    : '') +
                '</p>';
        } else if (p && p.sig === 'ungueltig') {
            sigZeile = '<p style="margin-top:8px;font-size:0.78rem;color:var(--danger);font-weight:600;">' +
                b2bL('Die Signatur dieser Freigabe stimmt nicht.', 'The signature of this approval does not match.') + '</p>';
        }

        box.innerHTML = '<div style="margin-bottom:2rem;">' +
            '<h3 style="font-size:1rem;margin-bottom:0.75rem;color:var(--primary);display:flex;align-items:center;gap:8px;">' +
            '<svg class="icon" style="width:16px;height:16px"><use href="#i-shield"/></svg> ' +
            b2bL('Freigabe-Verlauf', 'Approval history') + '</h3>' +
            '<div style="background:rgba(255,255,255,0.03);padding:1.25rem 1.5rem;border-radius:var(--radius-sm);border:1px solid var(--border);font-size:0.88rem;line-height:1.6;">' +
            '<ul style="margin:0;padding-left:18px;">' + zeilen + '</ul>' +
            (d.ketteOk
                ? '<p style="margin-top:8px;font-size:0.78rem;color:var(--text-muted);">' +
                  b2bL('Reihenfolge über Prüfsummen verkettet und stimmig.', 'Order is checksum-linked and consistent.') + '</p>'
                : '<p style="margin-top:8px;font-size:0.78rem;color:var(--danger);font-weight:600;">' +
                  b2bL('Die verkettete Reihenfolge stimmt nicht.', 'The linked order does not hold.') + '</p>') +
            sigZeile +
            '</div></div>';
    };

    // Von saveReport() gerufen (bh-bericht.js). Einzelner Bericht, sofort.
    window.b2bOnReportSaved = async function (report) {
        report = JSON.parse(JSON.stringify(report));   // Stand von JETZT, nicht der nach den Netzabfragen
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet()) return;
        if (erOffen.length) erZeichnen();
        try {
            const st = await BHB2B.status();
            // Ohne Gegenbestaetigung geht nichts an den Betrieb (siehe zeigeBestaetigen).
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                const andere = platzBelegt(report);
                if (andere) return platzMelden(report, andere, 1, 'woche');
                await BHB2B.berichtHoch(report);
            }
        } catch (e) { /* egal */ }
    };

    // Gegenstueck zu b2bOnReportSaved: was lokal in den Papierkorb wandert,
    // wird auch auf dem Server als geloescht_at markiert (Soft-Delete).
    window.b2bOnReportDeleted = async function (id) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet()) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.berichtLoeschen(id, false);
            }
        } catch (e) { /* egal */ }
    };

    window.b2bOnReportsDeleted = async function (ids) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet() || !Array.isArray(ids)) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.berichteLoeschen(ids, false);
            }
        } catch (e) { /* egal */ }
    };

    // Wiederherstellung aus dem Papierkorb (hebt geloescht_at auf).
    window.b2bOnReportRestored = async function (report) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet() || !report) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.berichtWiederherstellen(report.id);
            }
        } catch (e) { /* egal */ }
    };

    window.b2bOnReportsRestored = async function (reports) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet() || !Array.isArray(reports)) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.berichteWiederherstellen(reports.map(r => r.id));
            }
        } catch (e) { /* egal */ }
    };

    // Endgültiges Löschen (Hard-Delete).
    window.b2bOnReportHardDeleted = async function (id) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet()) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.berichtLoeschen(id, true);
            }
        } catch (e) { /* egal */ }
    };

    // Papierkorb komplett leeren (Hard-Delete aller gelöschten Zeilen).
    window.b2bOnTrashEmptied = async function (ids) {
        if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet()) return;
        try {
            const st = await BHB2B.status();
            if (st && st.rolle === 'azubi' && bestaetigt(st)) {
                await BHB2B.papierkorbLeeren(ids);
            }
        } catch (e) { /* egal */ }
    };

    // ── Erinnerung des Ausbilders an fehlende Wochen ────────────────
    // Steht OBEN im Container, nicht an der Karte: die Karte liegt unter dem
    // Kalender, und eine Erinnerung, die man erst suchen muss, erinnert nicht.
    // Wochen, die inzwischen auf diesem Geraet angelegt sind, fallen aus der
    // Liste — der Hinweis zeigt, was NOCH fehlt, nicht was einmal fehlte.
    let erOffen = [];

    function erMontag(iso) {
        const d = new Date(String(iso || '') + 'T12:00:00');
        if (isNaN(d)) return null;
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return d;
    }
    function erIso(d) {
        const m = d.getMonth() + 1, t = d.getDate();
        return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (t < 10 ? '0' : '') + t;
    }
    function erKw(d) {
        const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        u.setUTCDate(u.getUTCDate() + 4 - (u.getUTCDay() || 7));
        return Math.ceil((((u - Date.UTC(u.getUTCFullYear(), 0, 1)) / 86400000) + 1) / 7);
    }

    function erNochFehlend(wochen) {
        const da = new Set();
        if (typeof reports !== 'undefined' && Array.isArray(reports)) {
            reports.forEach(function (r) { const mo = erMontag(r.dateFrom); if (mo) da.add(erIso(mo)); });
        }
        return wochen.filter(function (w) { return !da.has(w); });
    }

    function erZeichnen() {
        let box = document.getElementById('b2bErinnerung');
        if (!erOffen.length) { if (box) box.remove(); return; }
        if (!inhalt) return;
        if (!box) {
            box = document.createElement('div');
            box.id = 'b2bErinnerung';
            box.setAttribute('role', 'status');
            inhalt.prepend(box);
        }
        const neueste = erOffen[0];
        const alle = new Set();
        erOffen.forEach(function (e) { (e.wochen || []).forEach(function (w) { alle.add(w); }); });
        const angefragt = [...alle].sort();
        const fehlt = erNochFehlend(angefragt);
        const wer = neueste.ausbilder_name ? esc(neueste.ausbilder_name) : b2bL('Dein Ausbilder', 'Your trainer');
        const wann = datumKurz(neueste.erstellt_at);

        let text, chips = '';
        if (!angefragt.length) {
            text = b2bL('erinnert dich an dein Berichtsheft. Bisher ist keine Woche beim Betrieb angekommen.',
                'is reminding you about your report book. No week has reached the company yet.');
        } else if (!fehlt.length) {
            text = b2bL('hat an fehlende Wochen erinnert. Alle sind jetzt angelegt.',
                'reminded you about missing weeks. All of them are in now.');
        } else {
            text = b2bL(fehlt.length === 1 ? 'erinnert dich an eine fehlende Woche:' : 'erinnert dich an ' + fehlt.length + ' fehlende Wochen:',
                fehlt.length === 1 ? 'is reminding you about one missing week:' : 'is reminding you about ' + fehlt.length + ' missing weeks:');
            const zeigen = fehlt.slice(0, 12);
            chips = '<div class="b2b-er-wochen">' + zeigen.map(function (w) {
                const d = erMontag(w);
                return '<button type="button" class="b2b-er-woche" onclick="b2bErWoche(\'' + w + '\')">' +
                    'KW ' + erKw(d) + ' <span>' + esc(d.toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit' })) + '</span></button>';
            }).join('') +
                (fehlt.length > zeigen.length ? '<span class="b2b-er-mehr">+' + (fehlt.length - zeigen.length) + '</span>' : '') +
                '</div>';
        }

        box.className = 'b2b-er' + (fehlt.length ? ' is-offen' : '');
        box.innerHTML =
            '<svg class="b2b-er-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>' +
            '<div class="b2b-er-text">' +
            '<p><strong>' + wer + '</strong> ' + text + '</p>' + chips +
            (wann ? '<span class="b2b-er-wann">' + b2bL('Gesendet am ', 'Sent on ') + esc(wann) + '</span>' : '') +
            '</div>' +
            '<button type="button" class="btn btn-ghost b2b-er-ok" onclick="b2bErGelesen()">' +
            (fehlt.length ? b2bL('Verstanden', 'Got it') : b2bL('Erledigt', 'Done')) + '</button>';
    }

    async function erLaden() {
        if (!BHB2B.erinnerungenOffen) return;
        erOffen = await BHB2B.erinnerungenOffen().catch(function () { return []; });
        erZeichnen();
        if (erOffen.length && typeof mwlEvent === 'function') mwlEvent('b2b_erinnerung_gezeigt', { anzahl: erOffen.length });
    }

    // Neuen Bericht fuer genau diese Woche oeffnen, samt dem, was dort offen blieb.
    window.b2bErWoche = function (montag) {
        if (typeof openNewReportModal !== 'function') return;
        const d = erMontag(montag);
        if (!d) return;
        openNewReportModal({ montag: erIso(d) });
        if (typeof mwlEvent === 'function') mwlEvent('b2b_erinnerung_woche', {});
    };

    window.b2bErGelesen = async function () {
        const ids = erOffen.map(function (e) { return e.id; });
        erOffen = [];
        erZeichnen();
        if (ids.length) await BHB2B.erinnerungenGelesen(ids);
    };

    // ── Zustand bestimmen und rendern ───────────────────────────────

    let laeuft = false, wartUhr = 0;

    async function aktualisieren(frisch) {
        if (laeuft) return;
        laeuft = true;
        clearTimeout(wartUhr);
        try {
            if (typeof BHB2B === 'undefined' || !BHB2B || !BHB2B.angemeldet()) {
                statusMerken(null);
                nichtMitglied(true);
                return;
            }

            let st = null, netzfehler = false;
            try { st = await BHB2B.status(frisch); }
            catch (e) { netzfehler = true; }
            if (!st && BHB2B.statusLage && BHB2B.statusLage() === 'fehler') netzfehler = true;

            if (!st && !netzfehler) {
                // sicher keine Mitgliedschaft — aber nur glauben, wenn wir
                // gerade online sind; sonst koennte es ein stiller Fehler sein
                const erinnerung = statusErinnerung();
                if (erinnerung && navigator.onLine === false) {
                    st = erinnerung; netzfehler = true;
                } else {
                    statusMerken(null);
                    bestaetigungWeg();
                    nichtMitglied(false);
                    return;
                }
            }
            if (!st && netzfehler) {
                const erinnerung = statusErinnerung();
                if (!erinnerung) { nichtMitglied(false); return; }
                st = erinnerung;
            }

            statusMerken(st);

            if (st.rolle === 'ausbilder') {
                betriebsStatus(netzfehler ? 'Offline' : b2bL('Ausbilder', 'Trainer'), netzfehler ? 'offline' : 'ausbilder');
                zeigeAusbilder(st, [], null);
                if (!netzfehler) {
                    const [einl, azubis] = await Promise.all([
                        BHB2B.einladungenListe().catch(function () { return []; }),
                        BHB2B.azubiListe().catch(function () { return []; })
                    ]);
                    zeigeAusbilder(st, einl, azubis.length);
                }
                return;
            }

            // 🔴 Die Gegenbestaetigung gilt nur fuer den HINWEG. Sie ist die
            // Zustimmung des Azubis, dass seine Berichte an diesen Betrieb
            // gehen — vor ihr wird nichts hochgeladen.
            //
            // Der RUECKWEG hing bis v6.9.2 am selben `return` und fiel damit
            // komplett aus: eine Rueckgabe des Ausbilders erreichte das Geraet
            // nie, `report.approval` blieb leer, und in „Meine Berichtshefte"
            // fehlten Badge, Begruendung und Farbmarke. Sichtbar war die
            // Entscheidung nur in der Detailansicht, weil
            // b2bFuelleFreigabeVerlauf() sie direkt vom Server holt und diesen
            // Gatter gar nicht kennt — genau die gemeldete Asymmetrie
            // („taucht nur unter Freigabe-Verlauf auf").
            //
            // Das war auch sachlich falsch herum: eine Entscheidung ueber den
            // EIGENEN Bericht ist die Information des Azubis. Sie ihm
            // vorzuenthalten, weil auf DIESEM Geraet ein Haken fehlt, haelt
            // ihn genau von dem ab, worum gebeten wurde. Und ohne den Haken
            // gaebe es die Freigabe gar nicht — hochgeladen wurde der Bericht
            // ja irgendwann, sonst haette der Ausbilder nichts zu entscheiden.
            const offen = !bestaetigt(st);
            const vertrag = netzfehler || !BHB2B.vertragStand ? null : await BHB2B.vertragStand(frisch);
            const fehltVertrag = v => !!v && !v.aktiv && (v.offen ? 'betrieb' : 'pause');
            let wartet = fehltVertrag(vertrag);
            if (offen) zeigeBestaetigen(st); else zeigeAzubi(st, netzfehler || !navigator.onLine, wartet);
            if (netzfehler) return;
            // Unabhaengig von der Gegenbestaetigung: die Erinnerung ist eine
            // Nachricht an den Azubi, kein Hochladen.
            erLaden();
            // Scheitert der Umzug, auch nichts einzeln hochladen: sonst waere das Heft auf zwei Betriebe verteilt.
            // Der naechste Abgleich versucht es wieder.
            if (!offen && !wartet) {
                if (await BHB2B.heftUmziehen()) {
                    await berichteHochladen();
                    const abgelehnt = () => !!BHB2B.vertragAbgelehnt && BHB2B.vertragAbgelehnt();
                    wartet = false;
                    if (abgelehnt()) {
                        const neu = await BHB2B.vertragStand(true);
                        wartet = fehltVertrag(neu) || 'pause';   // Stand unbekannt: neutral
                        // Genau dazwischen angenommen: gleich noch einmal statt erst in 5 Minuten
                        if (neu && neu.aktiv) { await berichteHochladen(); wartet = abgelehnt() && 'pause'; }
                    }
                    if (wartet) zeigeAzubi(st, false, wartet);
                }
                else if (navigator.onLine && !umzugGemeldet) {
                    umzugGemeldet = true;
                    toast(b2bL('Der Abgleich mit deinem Betrieb hat gerade nicht geklappt. Er startet beim nächsten Öffnen erneut, dein Heft ist hier sicher.',
                               'Syncing with your company did not work just now. It will try again next time you open this page, your book is safe here.'), 'warning');
                }
            }
            // Bleibt das Heft offen liegen, waehrend der Betrieb annimmt, soll es ohne Neuladen weitergehen.
            if (wartet) wartUhr = setTimeout(erneutAbgleichen, 5 * 60000);
            const map = await BHB2B.freigabenRunter();
            const geaendert = await freigabenEinspielen(map);
            if (geaendert) {
                if (typeof loadReports === 'function') loadReports();
                else if (typeof updateUI === 'function') updateUI();
            }
        } finally {
            laeuft = false;
        }
    }

    window.b2bUiInit = function () {
        if (!el()) return;
        // Erinnerungen vom Ausbilder bleiben im Heft, auch wenn das Menü zu ist.
        inhalt = el().parentElement;
        betrieb = kopfMenue(el(), 'tie', b2bL('Betrieb', 'Company'));
        betrieb.addEventListener('toggle', function () {
            const knopf = betrieb.firstElementChild;
            if (knopf.dataset.status !== 'frei') return;
            if (betrieb.open) delete knopf.dataset.mess;
            else knopf.dataset.mess = 'betrieb_verbinden';
        });
        push = document.getElementById('bhPushKarte');
        if (push && window.MWLErinnerung) {
            kopfMenue(push, 'bell', b2bL('Erinnerung', 'Reminder'));
            // Der Betriebsabgleich kann bei vielen Wochen dauern. Die Glocke ist lokal bedienbar.
            window.MWLErinnerung.zeichne(push, { ausbilder: true });
            window.MWLErinnerung.kontoNachziehen();
        }
        if (new URLSearchParams(location.search).get('betrieb') === '1') betrieb.open = true;
        aktualisieren(false);
    };

    window.addEventListener('offline', function () {
        const st = statusErinnerung();
        if (betrieb && st && betrieb.firstElementChild.dataset.status === 'aktiv') zeigeAzubi(st, true);
    });

    // Bei Rueckkehr auf den Tab neu abgleichen (der Ausbilder hat evtl.
    // in der Zwischenzeit abgezeichnet).
    function erneutAbgleichen() {
        if (!document.hidden && el() && !el().hidden) {
            const st = statusErinnerung();
            if (st && st.rolle === 'azubi') aktualisieren(true);
        }
    }
    document.addEventListener('visibilitychange', erneutAbgleichen);
    window.addEventListener('online', erneutAbgleichen);
})();
