(() => {
    'use strict';
    const start = Date.parse('2026-12-19T00:00:00+01:00');
    const ende = Date.parse('2027-01-05T00:00:00+01:00');
    if (Date.now() >= ende) return;
    const en = document.documentElement.lang === 'en';
    const L = (de, englisch) => en ? englisch : de;
    const euro = cent => en ? '€' + (cent / 100).toFixed(2) : (cent / 100).toFixed(2).replace('.', ',') + ' €';
    const original = [999, 1499, 1799];
    const ab = L('ab ', 'from ');
    const weg = 'mwl_pass_weihnachten26_weg';
    const element = (art, inhalt) => {
        const el = document.createElement(art);
        el.textContent = inhalt;
        return el;
    };
    const text = (ziel, inhalt) => {
        const el = document.querySelector(ziel);
        if (el) el.textContent = inhalt;
    };
    let aktiv = false;
    let timer;
    function anzeigen() {
        clearTimeout(timer);
        const jetzt = Date.now();
        const aktion = jetzt >= start && jetzt < ende;
        if (jetzt < ende) timer = setTimeout(anzeigen, Math.min(2147483647, (aktion ? ende : start) - jetzt));
        if (aktiv === aktion) return;
        aktiv = aktion;
        window.mwlWeihnachtsPreis = aktiv;
        const betrag = i => aktiv ? Math.round(original[i] * .8) : original[i];
        const titel = L('20 % Weihnachtsrabatt auf den Ausbildungs-Pass', '20% Christmas discount on the Apprenticeship Pass');
        const satz = L('Bis 4. Januar 2027 einmalig ab 7,99 €. Kein Abo.', 'From €7.99 until 4 January 2027. No subscription.');
        text('#passBanner .umf-banner-title', aktiv ? titel : L('Ausbildungs-Pass fürs Berichtsheft', 'Apprenticeship Pass for your record book'));
        text('#passBanner .umf-banner-text', aktiv ? satz : L('Mehrere Wochen auf einmal schreiben, diktieren, Prüfungs-Check und doppelt so viel KI am Tag. Einmal zahlen ab 9,99 €, kein Abo.', 'Write several weeks at once, dictate, run the exam check and get twice as much AI per day. Pay once from €9.99, no subscription.'));
        text('#viPass', L('Ausbildungs-Pass ', 'Apprenticeship Pass ') + ab + euro(betrag(0)));
        text('#pass .pr-preis b', ab + euro(betrag(0)));
        document.querySelector('#pass')?.classList.toggle('pass-reduziert', aktiv);
        text('#pass .pr-tarif-marke', aktiv ? L('20 % Rabatt bis 4. Januar 2027', '20% off through 4 January 2027') : L('fertig', 'ready'));
        const lede = document.getElementById('prLede');
        if (lede) lede.textContent = lede.textContent.replace(euro(aktiv ? 999 : 799), euro(betrag(0)));
        document.querySelectorAll('#prStaffel dd, .kf-option').forEach((zeile, i) => {
            const radio = zeile.querySelector('input');
            const preis = zeile.querySelector(radio ? 'b' : 'span');
            const cent = betrag(i);
            preis.textContent = euro(cent);
            if (aktiv) {
                const alt = element('del', euro(original[i]));
                alt.className = 'pass-alt';
                preis.prepend(alt);
            }
            const monat = Math.ceil(cent / (12 * (i + 2)));
            zeile.querySelector('small').textContent = L('rechnerisch ' + monat + ' Cent im Monat', 'about ' + monat + ' cents a month');
            if (radio) radio.dataset.preis = (cent / 100).toFixed(2).replace('.', ',');
        });
        document.querySelector('.kf-option input:checked')?.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.pass-aktion')?.remove();
        if (!aktiv || !window.mwlPassWerben?.()) return;
        const heft = document.getElementById('berichtsheftTitle')?.closest('header');
        const ziel = document.querySelector('.kf-frage, #prTitel');
        if (!heft && !ziel) return;
        const band = document.createElement('aside');
        band.className = 'pass-aktion';
        const block = document.createElement('div');
        if (heft) {
            block.append(element('strong', L('20 % auf den Ausbildungs-Pass', '20% off the Apprenticeship Pass')),
                L('Bis 4. Januar ab 7,99 € · kein Abo', 'From €7.99 until 4 Jan · no subscription'));
        } else {
            block.append(element('strong', titel), satz);
        }
        band.append(block);
        if (heft) {
            try { if (localStorage.getItem(weg)) return; } catch {}
            const link = element('a', L('Pass ansehen', 'View pass'));
            link.href = (en ? '/en' : '') + '/kaufen/?zurueck=' + encodeURIComponent(location.pathname);
            link.onclick = () => { if (typeof mwlEvent === 'function') mwlEvent('pass_werbung', { ort: 'weihnachten' }, { transport: 'sendBeacon' }); };
            const zu = element('button', '×');
            zu.type = 'button';
            zu.setAttribute('aria-label', L('Hinweis schließen', 'Dismiss offer'));
            zu.onclick = () => {
                band.remove();
                try { localStorage.setItem(weg, '1'); } catch {}
            };
            block.append(link);
            band.append(zu);
            heft.after(band);
            window.addEventListener('mwl-pass-frei', () => band.remove(), { once: true });
        } else ziel.before(band);
    }
    anzeigen();
    window.addEventListener('pageshow', anzeigen);
    document.addEventListener('visibilitychange', anzeigen);
})();
