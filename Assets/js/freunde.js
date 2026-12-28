// ═══ FREUNDE MODULE ═══
// /freunde/: Einladungslink teilen, Stempelkarte, Pass-Tage starten. Regeln und Antworten der
// Schnittstelle MWLPass.freund stehen in .claude/notes/freunde-einladen.md.
// Der Server entscheidet alles (neues Konto? zweiter Tag? Grenze erreicht?), die Seite zeigt nur
// an, was er sagt. Darum hier keine eigene Rechnung ausser der Summe auf der Karte.
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const EN = document.documentElement.lang === 'en';
    const L = (de, en) => EN ? en : de;
    // Der Teiltext ist englisch, also auch die Seite dahinter. Der Code gilt auf beiden.
    const BASIS = L('https://myworklog.de/freunde/?c=', 'https://myworklog.de/en/freunde/?c=');
    const FELDER = 4;
    const EXTRA = '+ 2 extra';
    const GESEHEN = 'mwl_freund_stempel';   // so viele Stempel lagen beim letzten Besuch auf der Karte
    const ANMELDEN = L('/', '/en/') + '?cloud=login&back=freunde';
    const HEFT = L('/berichtsheft/', '/en/berichtsheft/');
    const ev = (aktion) => { if (typeof mwlEvent === 'function') mwlEvent('freund', { aktion }); };
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
    const freund = () => (window.MWLPass && MWLPass.freund) || null;
    const ruhig = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const angemeldet = () => !!(window.MWLPass && MWLPass.angemeldet());

    const tageT = (n) => n === 1 ? L('1 Tag', '1 day') : n + L(' Tage', ' days');
    const passT = (n) => tageT(n) + L(' Pass', ' of Pass');
    function datum(v, ohneJahr) {
        // Ein blankes Datum ist ein Kalendertag, kein Zeitpunkt: new Date('2027-01-08') waere UTC
        // und westlich von Greenwich der Vortag.
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
        const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v);
        if (isNaN(d)) return '';
        const o = { day: 'numeric', month: 'long' };
        if (!ohneJahr) o.year = 'numeric';
        if (!m) o.timeZone = 'Europe/Berlin';   // die Frist ist 23:59:59 Berliner Zeit
        return d.toLocaleDateString(L('de-DE', 'en-GB'), o);
    }
    const codeAus = (s) => { const f = freund(); return f ? f.codeSauber(s) : ''; };   // nimmt auch den ganzen Link

    // ── Karte ────────────────────────────────────────────────────────
    const HAKEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    // zahl = null: Stempel ohne Zahl (Haken)
    function feld(art, zahl, wort, unten, extra) {
        return '<li class="fr-feld is-' + art + '"><span class="fr-ring">' + (zahl === null ? HAKEN : '<b>' + esc(zahl) + '</b><i>' + esc(wort) + '</i>') + '</span>' +
            (extra ? '<em class="fr-extra">' + esc(extra) + '</em>' : '') + '<span class="fr-feld-t">' + esc(unten) + '</span></li>';
    }
    // da = Stempel der letzten 30 Tage, jemals = alle, die je einen gebracht haben.
    // Die 9 Tage gibt es hoechstens einmal in 30 Tagen. Ist schon mal ein Stempel aus dem Fenster gefallen
    // und gab es insgesamt vier, kann ein 9er noch mitten auf der Karte liegen: dann bringt der vierte nur
    // 7, und welcher Stempel wie viel wert war, sagt der Server nicht. In dem Fall keine Zahl auf den
    // Stempeln und kein „+ 2 extra“. Vier Stempel zusammen sind trotzdem immer 30 Tage.
    function karteZeichnen(da, wartet, jemals) {
        const unklar = da > 0 && jemals > da && jemals >= FELDER;
        const plus = (i) => i === FELDER - 1 && !unklar ? EXTRA : '';
        let alt = da;
        try { alt = Number(localStorage.getItem(GESEHEN) || 0); localStorage.setItem(GESEHEN, String(da)); } catch (e) {}
        let h = '';
        for (let i = 0; i < FELDER; i++) {
            const letzter = i === FELDER - 1;
            if (i < da) h += feld('da' + (i >= alt ? ' is-neu' : ''), unklar ? null : letzter ? '9' : '7', L('Tage', 'days'), L('geschafft', 'done'));
            else if (i < da + wartet) h += feld('wartet', '7', L('Tage', 'days'), L('wartet', 'waiting'), plus(i));
            else h += feld('leer', '7', L('Tage', 'days'), L('frei', 'open'), plus(i));
        }
        $('frFelder').innerHTML = h;
        // Nur frisch dazugekommene Stempel schlagen auf, nacheinander. Alte liegen einfach da.
        [...$('frFelder').querySelectorAll('.is-neu')].forEach((el, i) => el.style.setProperty('--nr', i));
        const voll = da === FELDER;
        $('frSummeL').textContent = !da ? L('Der erste Stempel bringt', 'The first stamp gets you') : unklar && !voll ? L('Volle Karte', 'Full card') : L('Zusammen', 'Total');
        $('frSumme').textContent = passT(!da ? 7 : voll || unklar ? 30 : da * 7);
    }

    // ── Kopf fuer Eingeladene und Stoerungen ─────────────────────────
    // felder: 0..2 erledigte Tage, null = keine Karte
    function gast(o) {
        $('frGastTitel').textContent = o.titel;
        $('frGastText').textContent = o.text;
        $('frGastKlein').textContent = o.klein || '';
        $('frGastKlein').hidden = !o.klein;
        const k = $('frGastKnoepfe');
        k.textContent = '';
        (o.knoepfe || []).forEach((b, i) => {
            const el = document.createElement(b.href ? 'a' : 'button');
            if (b.href) el.href = b.href; else { el.type = 'button'; el.addEventListener('click', b.tun); }
            el.className = 'fr-knopf' + (i ? '' : ' is-haupt');
            el.textContent = b.t;
            k.appendChild(el);
        });
        k.hidden = !k.childNodes.length;
        const mitKarte = typeof o.felder === 'number';
        $('frGastKarte').hidden = !mitKarte;
        $('frGast').classList.toggle('ohne-karte', !mitKarte);
        if (mitKarte) {
            $('frGastCode').textContent = o.code || '';
            $('frGastFelder').innerHTML = [1, 2].map((n) => feld(n <= o.felder ? 'da' : 'leer', String(n) + '.', L('Tag', 'day'),
                n <= o.felder ? L('geschafft', 'done') : n === 1 ? L('Konto anlegen', 'create account') : L('wieder öffnen', 'open again'))).join('');
        }
        $('frGast').hidden = false;
        $('frRegelnWerber').hidden = $('frGrenzen').hidden = !o.werber;
        // Steht oben schon eine Ueberschrift, ist „7 Tage Pass fuer euch beide“ der zweite Abschnitt
        document.body.classList.add('hat-gast');
        $('frTitel').setAttribute('aria-level', '2');
        $('frTitel').setAttribute('role', 'heading');
        $('frWerber').hidden = !o.werber;
        if (o.werber) $('frTitel').textContent = L('Lad selbst jemanden ein', 'Invite someone yourself');
    }
    function gastWeg() {
        $('frGast').hidden = true;
        $('frRegelnWerber').hidden = $('frGrenzen').hidden = false;
        $('frWerber').hidden = false;
        document.body.classList.remove('hat-gast');
        $('frTitel').removeAttribute('aria-level');
        $('frTitel').removeAttribute('role');
        $('frTitel').textContent = L('7 Tage Pass für euch beide', '7 days of Pass for both of you');
    }
    function hinweis(text) {
        $('frHinweis').textContent = text || '';
        $('frHinweis').hidden = !text;
    }

    // ── Absagen ──────────────────────────────────────────────────────
    const ABSAGE = {
        code: ['Diesen Code gibt es nicht. Prüf die acht Zeichen und gib sie unten noch einmal ein.', 'This code does not exist. Check the eight characters and enter them again below.'],
        selbst: ['Dieser Link passt nicht zu deinem Konto. Den eigenen Link oder den eines neueren Kontos kannst du nicht einlösen.', 'This link does not fit your account. You cannot redeem your own link or one from a newer account.'],
        alt: ['Einladungen gelten nur für neue Konten, deins gibt es schon länger. Einladen kannst du trotzdem.', 'Invites only work for new accounts, and yours has been around for a while. You can still invite others.'],
        schon: ['Diese Adresse wurde schon einmal eingeladen. Das geht nur einmal. Einladen kannst du trotzdem.', 'This address has been invited before. That only works once. You can still invite others.'],
        doppelt: ['Zu dieser Adresse gibt es schon ein Konto. Einladungen gelten nur für das erste.', 'There is already an account for this address. Invites only work for the first one.'],
    };
    const absage = (g) => ABSAGE[g] ? L(ABSAGE[g][0], ABSAGE[g][1]) : L('Die Einladung ließ sich gerade nicht prüfen. Versuch es später noch einmal.', 'The invite could not be checked right now. Try again later.');

    // ── Ansichten ohne Konto oder ohne Verbindung ────────────────────
    function alsGast(code) {
        $('frAnmelden').hidden = false;
        $('frLinkBlock').hidden = true;
        $('frGut').hidden = true;
        $('frStand').hidden = true;
        $('frCode').hidden = false;
        gezeigt = '';
        hinweis('');
        wenden(false);
        karteLeer();
        if (!code) { gastWeg(); return; }
        gast({
            titel: L('Du bist eingeladen', 'You are invited'),
            text: L('Leg dir ein kostenloses Konto an und öffne MyWorkLog an zwei verschiedenen Tagen. Dann bekommt ihr beide 7 Tage den Ausbildungs-Pass, du und die Person, die dir den Link geschickt hat.',
                'Create a free account and open MyWorkLog on two different days. Then you both get 7 days of the Training Pass, you and the person who sent you the link.'),
            knoepfe: [{ t: L('Kostenloses Konto anlegen', 'Create a free account'), href: ANMELDEN }],
            klein: L('MyWorkLog ist ein Berichtsheft und eine Zeiterfassung für die Ausbildung. Machst du später in einem anderen Browser weiter, gib dort in den ersten 3 Tagen nach dem Anlegen den Code von der Karte ein.',
                'MyWorkLog is a report book and time tracker for apprentices. If you continue in another browser later, enter the code from the card there within 3 days of signing up.'),
            felder: 0, code, werber: false,
        });
    }
    function karteLeer() {
        $('frFelder').innerHTML = Array.from({ length: FELDER }, (_, i) => feld('leer', '7', L('Tage', 'days'), L('frei', 'open'), i === FELDER - 1 ? EXTRA : '')).join('');
        $('frSummeL').textContent = L('Der erste Stempel bringt', 'The first stamp gets you');
        $('frSumme').textContent = passT(7);
    }
    function stoerung(grund, code) {
        // Der Knopf wird mit dem Kopf neu gebaut: ohne Fokus auf dem Titel faellt die Tastatur an den Seitenanfang,
        // und wer vorlesen laesst, erfaehrt nicht, ob der Versuch geklappt hat
        const wieder = async (e) => {
            e.currentTarget.disabled = true;
            await neuLaden();
            ($('frGast').hidden ? $('frTitel') : $('frGastTitel')).focus({ preventScroll: true });
        };
        const nochmal = [{ t: L('Noch einmal versuchen', 'Try again'), tun: wieder }];
        if (grund === 'mail') return gast({
            titel: L('Bestätige zuerst deine E-Mail-Adresse', 'Confirm your email address first'),
            text: L('Der Link steht in der Mail, die du beim Anlegen des Kontos bekommen hast. Schau auch im Spam-Ordner nach.', 'The link is in the email you got when you created your account. Check your spam folder too.') +
                (code ? L(' Für deine Einladung zählt es nur in den ersten 3 Tagen nach dem Anlegen.', ' For your invite to count, do it within 3 days of signing up.') : ''),
            knoepfe: [{ t: L('Ich habe bestätigt', 'I have confirmed'), tun: wieder }], werber: false });
        if (grund === 'netz') return gast({
            titel: L('Keine Verbindung', 'No connection'),
            text: L('Deine Karte liegt auf dem Server. Prüf dein Internet und versuch es noch einmal.', 'Your card is stored on the server. Check your internet and try again.'), knoepfe: nochmal, werber: false });
        return gast({
            titel: L('Deine Karte lädt gerade nicht', 'Your card is not loading right now'),
            text: L('Verloren ist nichts. Versuch es in ein paar Minuten noch einmal.', 'Nothing is lost. Try again in a few minutes.'), knoepfe: nochmal, werber: false });
    }

    // ── Gutschriften ─────────────────────────────────────────────────
    function gutZeichnen(s) {
        const liste = s.gutschriften || [];
        const bonus = Date.parse(s.bonus_bis || '') > Date.now() ? s.bonus_bis : null;
        const pass = Date.parse(s.pass_bis || '') > Date.now() ? s.pass_bis : null;
        const ul = $('frGutListe');
        ul.textContent = '';
        if (!liste.length && !bonus) { $('frGut').hidden = true; return; }
        const summe = s.guthaben_tage || liste.reduce((n, g) => n + g.tage, 0);
        const ersteSelbst = s.eingeladen && s.eingeladen.zustand === 'fertig' && liste.length === 1 && liste[0].grund === 'eingeladen' && !bonus;
        $('frGutTitel').textContent = !liste.length ? L('Dein Pass läuft bis ', 'Your Pass runs until ') + datum(pass || bonus)
            : ersteSelbst ? L('Geschafft, 7 Tage Pass gehören dir', 'Done, 7 days of Pass are yours')
            : L('Du hast ' + passT(summe) + ' gut', 'You have ' + passT(summe) + ' saved up');
        $('frGutText').textContent = pass && liste.length
            ? L('Dein Pass läuft noch bis ' + datum(pass) + '. Die Tage bleiben gespeichert, danach kannst du sie starten.', 'Your Pass runs until ' + datum(pass) + '. The days stay saved and you can start them after that.')
            : bonus && liste.length ? L('Gerade läuft dein Pass bis ' + datum(bonus) + '. Weitere Tage hängen sich hinten an.', 'Your Pass currently runs until ' + datum(bonus) + '. More days are added to the end.')
            : bonus ? L('Alle Funktionen sind offen, auf jedem Gerät mit deinem Konto.', 'All features are unlocked on every device with your account.')
            : L('Ab dem Start laufen die Tage am Stück. Verfallen können sie nicht, also starte sie, wenn du sie brauchst.', 'Once started, the days run in one go. They never expire, so start them when you need them.');
        liste.slice(0, 5).forEach((g, i) => {
            const li = document.createElement('li');
            li.className = 'is-schein';
            const t = document.createElement('span');
            t.className = 'fr-gut-t';
            const b = document.createElement('b'); b.textContent = passT(g.tage);
            const sm = document.createElement('small'); sm.textContent = L('vom ', 'from ') + datum(g.erhalten_am, true);
            t.append(b, sm);
            li.appendChild(t);
            if (!pass) {
                const k = document.createElement('button');
                k.type = 'button';
                k.className = 'fr-knopf' + (i ? '' : ' is-haupt');
                k.textContent = bonus ? L('Anhängen', 'Add') : L('Jetzt starten', 'Start now');
                k.setAttribute('aria-label', k.textContent + ': ' + passT(g.tage));
                k.addEventListener('click', () => starten(g.id, k));
                const ab = document.createElement('span');
                ab.className = 'fr-gut-ab';
                ab.appendChild(k);
                li.appendChild(ab);
            }
            ul.appendChild(li);
        });
        if (liste.length > 5) {
            const li = document.createElement('li');
            li.className = 'is-rest';
            li.textContent = L('und ' + (liste.length - 5) + ' weitere', 'and ' + (liste.length - 5) + ' more');
            ul.appendChild(li);
        }
        if (bonus) {
            const li = document.createElement('li');
            li.className = 'is-weiter';
            const a = document.createElement('a');
            a.className = 'fr-knopf' + (liste.length ? '' : ' is-haupt');
            a.href = HEFT;
            a.textContent = L('Zum Berichtsheft', 'Open the report book');
            li.appendChild(a);
            ul.appendChild(li);
        }
        $('frGut').hidden = false;
    }
    async function starten(id, knopf) {
        const alle = [...$('frGutListe').querySelectorAll('button')];
        alle.forEach((b) => { b.disabled = true; });
        const vorher = knopf.textContent;
        knopf.textContent = L('Startet …', 'Starting …');
        const schein = knopf.closest('li');
        schein.classList.add('is-reisst');
        $('frGutMeldung').textContent = '';
        const r = await freund().aktivieren(id).catch(() => ({ ok: false, grund: 'netz' }));
        if (r.ok) {
            await neuLaden();
            // Das Ende steht schon im Block (Titel oder Text), hier nur die Bestaetigung
            $('frGutMeldung').textContent = vorher === L('Anhängen', 'Add') ? L('Angehängt.', 'Added.') : L('Gestartet.', 'Started.');
            $('frGutTitel').focus({ preventScroll: true });
            return;
        }
        if (r.grund === 'anmelden') {
            await neuLaden();
            hinweis(L('Du bist nicht mehr angemeldet. Deine Tage sind noch da, melde dich einfach wieder an.', 'You are no longer signed in. Your days are still there, just sign in again.'));
            return;
        }
        if (r.grund === 'pass' || r.grund === 'weg') await neuLaden();
        else { knopf.textContent = vorher; schein.classList.remove('is-reisst'); alle.forEach((b) => { b.disabled = false; }); knopf.focus({ preventScroll: true }); }
        $('frGutMeldung').textContent = r.grund === 'pass' ? L('Gerade läuft schon ein Pass. Die Tage bleiben gespeichert.', 'A Pass is already running. The days stay saved.')
            : r.grund === 'weg' ? L('Diese Tage sind schon gestartet.', 'These days have already been started.')
            : r.grund === 'netz' ? L('Keine Verbindung. Die Tage sind noch da, versuch es gleich noch einmal.', 'No connection. The days are still there, try again in a moment.')
            : L('Das hat gerade nicht geklappt. Die Tage sind noch da, versuch es später noch einmal.', 'That did not work just now. The days are still there, try again later.');
    }

    // ── Link teilen ──────────────────────────────────────────────────
    let link = '';
    const teilText = () => L('Kennst du MyWorkLog? Das ist ein kostenloses Berichtsheft für die Ausbildung. Wenn du dir über meinen Link ein Konto anlegst und an zwei verschiedenen Tagen reinschaust, bekommen wir beide 7 Tage den Ausbildungs-Pass:',
        'Do you know MyWorkLog? It is a free report book for apprentices. If you create an account with my link and open it on two different days, we both get 7 days of the Training Pass:');
    function linkSetzen(code) {
        if (!code) return;
        link = BASIS + encodeURIComponent(code);
        $('frLink').textContent = link.replace('https://', '');
        $('frQrCode').textContent = code;
        $('frKopieren').disabled = $('frQr').disabled = false;
        $('frWhatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(teilText() + ' ' + link);
        $('frWhatsapp').removeAttribute('aria-disabled');
        $('frTeilenK').hidden = typeof navigator.share !== 'function';
        if (!$('frQrFeld').hidden) qrZeichnen();
    }
    function qrZeichnen() {
        const el = $('frQrBild');
        el.textContent = '';
        if (typeof QRCode === 'undefined') return false;
        const s = getComputedStyle(document.documentElement);
        // Immer dunkel auf weiss, auch im dunklen Modus: umgedrehte Codes lesen viele Kameras nicht.
        new QRCode(el, { text: link, width: 512, height: 512, colorDark: s.getPropertyValue('--qr-dunkel').trim(), colorLight: s.getPropertyValue('--qr-hell').trim(), correctLevel: QRCode.CorrectLevel.M });
        el.removeAttribute('title');
        return true;
    }
    // Die Karte dreht sich um, hinten liegt der QR-Code. Die abgewandte Seite ist fuer Tastatur und Vorlesen weg.
    let wendeZeit = 0;
    function wenden(auf) {
        clearTimeout(wendeZeit);
        const hinten = $('frQrFeld'), vorn = $('frKarte');
        if (auf) hinten.hidden = false;
        // Zurueck: die Rueckseite muss bis zum Ende der Drehung stehen bleiben (0,75 s in freunde.css)
        else wendeZeit = setTimeout(() => { hinten.hidden = true; }, 750);
        $('frWende').classList.toggle('is-gewendet', auf);
        vorn.setAttribute('aria-hidden', String(auf));
        $('frQr').setAttribute('aria-expanded', String(auf));
        $('frQrT').textContent = auf ? L('Stempel zeigen', 'Show stamps') : L('QR-Code zeigen', 'Show QR code');
    }
    async function kopieren(text) {
        try { await navigator.clipboard.writeText(text); return true; }
        catch (e) {
            const ta = document.createElement('textarea');
            ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
            ta.remove();
            return ok;
        }
    }
    let kopierZeit = 0;
    function teilenVerdrahten() {
        $('frKopieren').addEventListener('click', async () => {
            const ok = await kopieren(link);
            if (ok) ev('kopiert');
            $('frKopieren').classList.toggle('is-kopiert', ok);
            $('frKopierenT').textContent = ok ? L('Kopiert', 'Copied') : L('Link kopieren', 'Copy link');
            $('frMeldung').textContent = ok ? '' : L('Kopieren ist hier gesperrt. Halt den Link oben gedrückt und kopier ihn von Hand.', 'Copying is blocked here. Press and hold the link above and copy it by hand.');
            clearTimeout(kopierZeit);
            kopierZeit = setTimeout(() => { $('frKopieren').classList.remove('is-kopiert'); $('frKopierenT').textContent = L('Link kopieren', 'Copy link'); }, 2200);
        });
        $('frWhatsapp').addEventListener('click', (e) => { if (!link) { e.preventDefault(); return; } ev('whatsapp'); });
        $('frTeilenK').addEventListener('click', async () => {
            try { await navigator.share({ title: 'MyWorkLog', text: teilText(), url: link }); ev('geteilt'); } catch (e) { /* abgebrochen */ }
        });
        $('frQr').addEventListener('click', () => {
            const auf = !$('frWende').classList.contains('is-gewendet');
            if (auf && !qrZeichnen()) { $('frMeldung').textContent = L('Der QR-Code lädt gerade nicht. Schick den Link stattdessen.', 'The QR code is not loading right now. Send the link instead.'); return; }
            $('frMeldung').textContent = '';
            wenden(auf);
            // Am Handy liegt die Karte ueber den Knoepfen und kann schon halb aus dem Bild sein
            if ($('frPlatz').scrollIntoView) $('frPlatz').scrollIntoView({ block: 'nearest', behavior: ruhig() ? 'auto' : 'smooth' });
            if (auf) ev('qr');
        });
    }

    // ── Stand vom Server ─────────────────────────────────────────────
    let gezeigt = '';   // Zustand der eigenen Einladung, wie er gerade auf der Seite steht
    const kurz = (e) => e ? e.zustand + (e.tage || '') : '';
    // tagLage: 'frueh' = neuer Tag, aber noch keine 6 Stunden seit der Annahme; 'offen' = heute liess sich nicht zaehlen
    function standZeichnen(s, grund, tagLage) {
        gezeigt = kurz(s.eingeladen);
        $('frGutMeldung').textContent = '';
        $('frAnmelden').hidden = true;
        $('frLinkBlock').hidden = false;
        linkSetzen(s.code);
        const max = s.praemien_max || FELDER;
        const n = Math.min(max, s.praemien_30 || 0);
        const zahl = (f) => (s.freunde || []).filter(f).length;
        const wartet = zahl((f) => f.zustand === 'wartet');
        karteZeichnen(Math.min(FELDER, n), wartet, zahl((f) => f.praemie));
        gutZeichnen(s);

        const voll = n >= max;
        const st = $('frStand');
        st.textContent = voll
            ? L('Deine Karte ist voll. Wer jetzt noch über deinen Link kommt, bekommt die 7 Tage trotzdem. Für dich zählt es wieder, sobald der älteste Stempel 30 Tage alt ist.', 'Your card is full. Anyone who still joins with your link gets their 7 days. It counts for you again once the oldest stamp is 30 days old.')
            : wartet ? (wartet === 1 ? L('Eine Person hat angefangen und ist noch nicht fertig.', 'One person has started and is not done yet.')
                : L(wartet + ' Personen haben angefangen und sind noch nicht fertig.', wartet + ' people have started and are not done yet.')) : '';
        st.hidden = !st.textContent;

        const e = s.eingeladen;
        $('frCode').hidden = !!e;
        if (e && e.zustand === 'wartet') {
            const beide = e.tage >= 2;
            gast({
                titel: beide ? L('Beide Tage geschafft', 'Both days done') : L('Der erste Tag ist geschafft', 'The first day is done'),
                text: beide ? L('Deine 7 Tage Pass werden gerade gutgeschrieben. Schau später noch einmal rein.', 'Your 7 days of Pass are being added. Check back later.')
                    : tagLage === 'offen' ? L('Öffne MyWorkLog an einem zweiten Tag mit demselben Konto. Dann bekommt ihr beide 7 Tage den Ausbildungs-Pass.', 'Open MyWorkLog on a second day with the same account. Then you both get 7 days of the Training Pass.')
                    : tagLage === 'frueh' ? L('Schau heute später noch einmal rein, mit demselben Konto. Dann bekommt ihr beide 7 Tage den Ausbildungs-Pass.', 'Come back later today with the same account. Then you both get 7 days of the Training Pass.')
                    : L('Schau morgen wieder rein, mit demselben Konto. Dann bekommt ihr beide 7 Tage den Ausbildungs-Pass.', 'Come back tomorrow with the same account. Then you both get 7 days of the Training Pass.'),
                klein: !beide && e.frist ? L('Der zweite Tag zählt bis ' + datum(e.frist, true) + '.', 'The second day counts until ' + datum(e.frist, true) + '.') : '',
                knoepfe: [{ t: L('Zum Berichtsheft', 'Open the report book'), href: HEFT }],
                felder: Math.min(2, e.tage || 1), werber: true,
            });
        } else gastWeg();
        // Die abgelaufene Einladung nur nennen, solange noch nichts auf der eigenen Karte steht
        hinweis(grund ? absage(grund)
            : e && e.zustand === 'abgelaufen' && !n && !wartet ? L('Deine Einladung ist abgelaufen, der zweite Tag kam nicht innerhalb von 14 Tagen. Einladen kannst du trotzdem.', 'Your invite has expired because the second day did not happen within 14 days. You can still invite others.') : '');
    }

    let laeuft = null;
    function laden() {
        if (!laeuft) laeuft = ladenEinmal().finally(() => { laeuft = null; });
        return laeuft;
    }
    // Hat sich seit dem Start des laufenden Durchgangs etwas geaendert (Code eingegeben, Tage gestartet),
    // kennt der es nicht: erst ausreden lassen, dann noch einmal fragen
    async function neuLaden() {
        if (laeuft) await laeuft.catch(() => {});
        return laden();
    }
    async function ladenEinmal() {
        const f = freund();
        const code = f ? f.gemerkterCode() || '' : '';
        if (!f) return stoerung('server');
        if (!angemeldet()) return alsGast(code);
        $('frSeite').setAttribute('aria-busy', 'true');
        try {
            let grund = '', antwort = null, tagLage = '';   // antwort = letzte Auskunft ueber die eigene Einladung
            if (code) {
                const r = await f.annehmen(code).catch(() => ({ ok: false, grund: 'netz' }));
                if (r.ok) antwort = r;   // Code vergessen und Messpunkte zaehlen macht mwl-pass.js
                else if (r.grund === 'anmelden') return alsGast(code);
                else if (r.grund === 'mail' || r.grund === 'netz') return stoerung(r.grund, code);
                else grund = r.grund || 'server';
            }
            let s = await f.stand().catch(() => ({ ok: false, grund: 'netz' }));
            // Am zweiten Tag gleich zaehlen, statt „Schau morgen wieder rein“ zu zeigen und 2 s spaeter umzuspringen
            if (s.ok && !antwort && s.eingeladen && s.eingeladen.zustand === 'wartet') {
                antwort = await f.tag().catch(() => null);
                if (!antwort || !antwort.ok) tagLage = 'offen';
                if (antwort && antwort.ok && kurz(antwort) !== kurz(s.eingeladen)) s = await f.stand().catch(() => ({ ok: false, grund: 'netz' }));
            }
            if (!s.ok) return s.grund === 'anmelden' ? alsGast('') : stoerung(s.grund, code);
            // Am zweiten Tag tippt man oft wieder auf denselben Link. Der Server sagt dann „schon“ (oder „alt“),
            // die Einladung laeuft aber: der Stand ist die richtige Antwort, keine Absage.
            if (s.eingeladen && s.eingeladen.zustand === 'wartet') grund = '';
            // gezaehlt false = ein neuer Tag ist da, die 6 Stunden seit der Annahme aber noch nicht um
            if (antwort && antwort.ok && antwort.gezaehlt === false) tagLage = 'frueh';
            standZeichnen(s, grund, tagLage);
        } finally { $('frSeite').removeAttribute('aria-busy'); }
    }

    // ── Start ────────────────────────────────────────────────────────
    // Der EINE Supabase-Client dieser Seite (wie /kaufen/): frischt ein abgelaufenes Zugangstoken auf.
    let client = null;
    function sbClient() {
        if (!client) client = new Promise((fertig) => {
            // Laedt die Bibliothek nicht, ruft loadSupabase nie zurueck; ohne das hier haette „Noch einmal versuchen“ keine Wirkung
            let zuSpaet = false;
            setTimeout(() => { if (!window.supabase) { zuSpaet = true; client = null; fertig(null); } }, 8000);
            if (typeof loadSupabase !== 'function' || typeof SUPABASE_CONFIG === 'undefined') return fertig(null);
            loadSupabase(() => {
                if (zuSpaet) return;
                try { fertig(window.supabase ? window.supabase.createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.ANON_KEY) : null); }
                catch (e) { fertig(null); }
            });
        });
        return client;
    }

    const SPEICHER = () => L('Dein Browser speichert auf dieser Seite nichts. Öffne den Link in einem normalen Fenster, sonst geht die Einladung verloren.', 'Your browser does not store anything on this page. Open the link in a normal window, otherwise the invite is lost.');
    const konto = () => (window.MWLPass && MWLPass.kontoId ? MWLPass.kontoId() : '');
    let kontoBeimLaden = '';
    // In einem anderen Tab ab- oder umgemeldet, oder mit „Zurueck“ aus dem Speicher des Browsers geholt:
    // hier stuenden sonst weiter Link und Karte des alten Kontos
    function kontoPruefen() {
        if (konto() !== kontoBeimLaden) { location.reload(); return true; }
        return false;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const f = freund();
        kontoBeimLaden = konto();
        window.addEventListener('storage', kontoPruefen);
        window.addEventListener('pageshow', (e) => { if (e.persisted && !kontoPruefen()) laden(); });
        if (window.MWLPass) MWLPass.tokenQuelle = async () => {
            if (!angemeldet()) return '';
            const sb = await sbClient();
            if (!sb) return '';
            const { data } = await sb.auth.getSession();
            return (data && data.session && data.session.access_token) || '';
        };

        const roh = new URLSearchParams(location.search).get('c');
        if (roh !== null) {
            const c = codeAus(roh);
            // Ohne ?c= in der Adresse: sonst teilt jemand aus der Adresszeile den fremden Link weiter. Sperrt der
            // Browser den Speicher, ist die Adresse der einzige Ort, an dem der Code noch steht: dann bleibt sie.
            if (!c || (f && f.codeMerken(c))) history.replaceState(null, '', location.pathname);
            else { $('frCode').open = true; $('frCodeFeld').value = c; $('frCodeMeldung').textContent = SPEICHER(); }
            if (!c) { $('frCode').open = true; $('frCodeMeldung').textContent = L('Der Link ist unvollständig. Gib den Code hier von Hand ein.', 'The link is incomplete. Enter the code here by hand.'); }
        }
        $('frAnmeldenA').href = ANMELDEN;
        // Kein Weg zum Kauf in der Play-Store-App (Regel und Grund: ph-init.js, mwlPassWerben)
        $('frPreise').hidden = !(typeof mwlPassWerben === 'function' && mwlPassWerben());
        karteLeer();
        teilenVerdrahten();

        $('frCodeForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const c = codeAus($('frCodeFeld').value);
            if (!c || !freund()) { $('frCodeMeldung').textContent = L('Der Code hat acht Zeichen, zum Beispiel K7QPM2XD.', 'The code has eight characters, for example K7QPM2XD.'); $('frCodeFeld').focus(); return; }
            $('frCodeMeldung').textContent = '';
            if (!freund().codeMerken(c)) { $('frCodeMeldung').textContent = SPEICHER(); return; }
            $('frCodeK').disabled = true;
            await neuLaden();
            $('frCodeK').disabled = false;
            // Hat die Antwort oben etwas geaendert, muss man es auch sehen
            window.scrollTo({ top: 0, behavior: ruhig() ? 'auto' : 'smooth' });
        });

        // Zaehlt mwl-pass.js im Hintergrund den heutigen Tag, aendert sich hier vielleicht etwas
        window.addEventListener('mwl-freund', (e) => {
            const d = e.detail || {};
            if (d.ok && d.was !== 'aktivieren' && d.zustand && d.zustand !== 'keine' && !laeuft && kurz(d) !== gezeigt) laden();
        });
        ev('seite');
        laden();
    });
})();
