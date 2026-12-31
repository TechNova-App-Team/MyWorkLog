// ═══ FEIERTAGE MODULE ═══
// Gesetzliche Feiertage je Jahr und Bundesland, ohne Daten und ohne DOM. Eine Rechnung für die App
// (getGermanHolidays in components/core/vacation-holidays.js) und das Berichtsheft (bh-tagesmodus.js).

(function () {
    'use strict';

    const LAENDER = ['BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'];

    function ostersonntag(Y) {
        const a = Y % 19, b = Y % 4, c = Y % 7;
        // Gauss: p = floor((13 + 8k)/25). Stand bis v5.1.0 als (13k+8)/25 —
        // damit ergab sich fuer 2000-2099 M=20 statt der korrekten 24 und
        // Ostern lag in den meisten Jahren 1-3 Wochen daneben (2027: 18.4.
        // statt 28.3.). Betraf Karfreitag, Ostermontag, Christi Himmelfahrt,
        // Pfingstmontag und Fronleichnam.
        const k = Math.floor(Y / 100), p = Math.floor((13 + 8 * k) / 25), q = Math.floor(k / 4);
        const M = (15 - p + k - q) % 30, N = (4 + k - q) % 7;
        const d = (19 * a + M) % 30, e = (2 * b + 4 * c + 6 * d + N) % 7;
        let tag = 22 + d + e, monat = 3;
        if (tag > 31) { monat = 4; tag -= 31; }
        if (tag === 26 && monat === 4) tag = 19;
        if (tag === 25 && monat === 4 && d === 28 && e === 6 && a > 10) tag = 18;
        return new Date(Y, monat - 1, tag);
    }

    // → [{ date: 'JJJJ-MM-TT', name, type: 'holiday', teils? }]. teils: gilt nur in einem Teil der
    // Gemeinden dieses Landes, darf also nirgends ungefragt eingetragen werden.
    function mwlFeiertage(jahr, land) {
        const liste = [];
        const pad = n => String(n).padStart(2, '0');
        const ostern = ostersonntag(jahr);
        const nachOstern = tage => { const d = new Date(ostern); d.setDate(d.getDate() + tage); return d; };
        const dazu = (d, name, teils) => {
            const f = { date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), name, type: 'holiday' };
            if (teils) f.teils = true;
            if (!liste.some(x => x.date === f.date)) liste.push(f);
        };

        dazu(new Date(jahr, 0, 1), 'Neujahr');
        dazu(nachOstern(-2), 'Karfreitag');
        dazu(nachOstern(1), 'Ostermontag');
        dazu(new Date(jahr, 4, 1), 'Tag der Arbeit');
        dazu(nachOstern(39), 'Christi Himmelfahrt');
        dazu(nachOstern(50), 'Pfingstmontag');
        dazu(new Date(jahr, 9, 3), 'Tag der Deutschen Einheit');
        dazu(new Date(jahr, 11, 25), '1. Weihnachtstag');
        dazu(new Date(jahr, 11, 26), '2. Weihnachtstag');
        if (!land) return liste;

        const in_ = (...laender) => laender.includes(land);
        if (in_('BW', 'BY', 'ST')) dazu(new Date(jahr, 0, 6), 'Heilige Drei Könige');
        if (in_('BE', 'MV')) dazu(new Date(jahr, 2, 8), 'Internationaler Frauentag');
        if (in_('BE') && jahr === 2025) dazu(new Date(jahr, 4, 8), '80. Jahrestag der Befreiung');    // einmalig, nur Berlin
        // Sachsen: nur einige sorbische Gemeinden. Thüringen: Eichsfeld und einzelne Orte.
        if (in_('BW', 'BY', 'HE', 'NW', 'RP', 'SL', 'SN', 'TH')) dazu(nachOstern(60), 'Fronleichnam', in_('SN', 'TH'));
        // Bayern: nur Gemeinden mit überwiegend katholischer Bevölkerung.
        if (in_('BY', 'SL')) dazu(new Date(jahr, 7, 15), 'Mariä Himmelfahrt', in_('BY'));
        if (in_('TH')) dazu(new Date(jahr, 8, 20), 'Weltkindertag');
        if (in_('BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH')) dazu(new Date(jahr, 9, 31), 'Reformationstag');
        if (in_('BW', 'BY', 'NW', 'RP', 'SL')) dazu(new Date(jahr, 10, 1), 'Allerheiligen');
        if (in_('SN')) {
            // Mittwoch VOR dem 23. November. Ist der 23. selbst ein Mittwoch (2022, 2033), gilt der 16.;
            // bis v10.7.0 kam dort der 23. heraus.
            const wochentag = new Date(jahr, 10, 23).getDay();
            dazu(new Date(jahr, 10, 23 - (wochentag > 3 ? wochentag - 3 : wochentag + 4)), 'Buß- und Bettag');
        }
        return liste;
    }

    // Ein Tag 'JJJJ-MM-TT' → { name, sicher } oder null. sicher: gilt an diesem Ort auf jeden Fall.
    // Ohne Bundesland kommen die regionalen Feiertage mit sicher: false, damit man sie anbieten kann.
    function mwlFeiertagAm(datum, land) {
        const jahr = Number(String(datum).slice(0, 4));
        if (!jahr) return null;
        const f = mwlFeiertage(jahr, land).find(x => x.date === datum);
        if (f) return { name: f.name, sicher: !f.teils };
        if (land) return null;
        for (const l of LAENDER) {
            const r = mwlFeiertage(jahr, l).find(x => x.date === datum);
            if (r) return { name: r.name, sicher: false };
        }
        return null;
    }

    window.mwlFeiertage = mwlFeiertage;
    window.mwlFeiertagAm = mwlFeiertagAm;
})();
