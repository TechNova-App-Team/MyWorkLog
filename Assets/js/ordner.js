// ═══ ORDNER MODULE ═══
// Die Navigation der App und der eigenen Seiten: ein dunkler Ordnerruecken mit Reitern, der Inhalt ist das
// Blatt darin. Der offene Reiter ist mit dem Blatt verwachsen und traegt seine Unterziele selbst:
// PC: Ruecken links, der offene Reiter klappt nach unten auf. Handy: Reiter unten, die Unterziele kommen beim
// Antippen als Lasche hoch und gehen bei der ersten Beruehrung der Seite wieder weg.
// Eine feste Leiste oben auf dem Blatt gab es am 28.12.2026 einen Tag lang: sie nahm jeder Seite 50 px und
// wurde sofort abgelehnt. Ein Markup fuer beides, die Lage macht Assets/css/ordner.css.
//
// Einbinden: CSS im <head>, dieses Skript OHNE defer direkt hinter <body> (in der App mit data-app).
// Es baut das Markup, bevor der Inhalt gezeichnet wird; mit defer kaeme die Leiste erst nach rund
// siebzig anderen Skripten und das Blatt spraenge. Hintergrund: .claude/notes/navigation.md
(function () {
    const D = document, W = D.documentElement, skript = D.currentScript;
    const APP = !!(skript && skript.hasAttribute('data-app'));
    // In einem Rahmen (Vorschau auf einer anderen Seite) waere es eine zweite Navigation.
    if (window.mwlOrdner || W.hasAttribute('data-ohne-ordner') || (!APP && window.top !== window)) return;
    const EN = W.lang === 'en';
    const L = (de, en) => (EN ? en : de);

    // Lucide, 24er-Raster. Woche, Monat und Jahr sind absichtlich drei verschiedene Bilder.
    const BILD = {
        dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
        performance: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
        history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
        weekview: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="M15 4v16"/>',
        monthcompare: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/>',
        yearview: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
        urlaubsplaner: '<path d="M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4"/><path d="M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3"/><path d="M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35"/><path d="M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14"/>',
        goals: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
        aufgaben: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
        berichtsheft: '<path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9.5 8h5"/><path d="M9.5 12H16"/><path d="M9.5 16H14"/>',
        'rechte-checker': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
        pass: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
        freunde: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
        school: '<path d="M21.42 10.92a1 1 0 0 0-.02-1.84L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.57 3.91a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
        ihk: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
        'it-hub': '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
        alerts: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
        tour: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.8 5.41a2 2 0 0 1-1.27 1.27L7.76 16.24l1.8-5.41a2 2 0 0 1 1.27-1.27z"/>',
        import: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
        backup: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
        nfc: '<path d="M6 8.32a7.43 7.43 0 0 1 0 7.36"/><path d="M9.46 6.21a11.76 11.76 0 0 1 0 11.58"/><path d="M12.91 4.1a15.91 15.91 0 0 1 0 15.8"/><path d="M16.37 2a20.16 20.16 0 0 1 0 20"/>',
        settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
        support: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
        graphify: '<circle cx="5.5" cy="6" r="2.5"/><circle cx="18.5" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8 6h8"/><path d="M6.7 8.2 10.8 15.8"/><path d="M17.3 8.2 13.2 15.8"/>',
        repo: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
        analytics: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-4"/><path d="M13 17V8"/><path d="M18 17v-7"/>',
        impressum: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h5"/>',
        dsgvo: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        about: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
        hilfe: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
        suche: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
        // Der Pfeil steckt in einer eigenen Gruppe: beim Hochladen bewegt sich nur er, die Wolke bleibt stehen.
        cloud: '<path d="M20.4 14.5A4 4 0 0 0 18 7h-1.3a8 8 0 1 0-13.7 7.3"/><g class="ord-pfeil"><path d="m8 13 4-4 4 4"/><path d="M12 9v12"/></g>',
        cloudholen: '<path d="M20.4 14.5A4 4 0 0 0 18 7h-1.3a8 8 0 1 0-13.7 7.3"/><path d="m8 17 4 4 4-4"/><path d="M12 9v12"/>',
        profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        mehr: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
        schatten: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><path d="M12 15v3"/>',
        ausbilder: '<path d="M18 21a8 8 0 0 0-16 0"/><circle cx="10" cy="8" r="5"/><path d="m16 11 2 2 4-4"/>'
    };
    const icon = (id, gr = 18, strich = 1.75) =>
        `<svg width="${gr}" height="${gr}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strich}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BILD[id] || BILD.about}</svg>`;

    // name, kurz, dazu entweder ansicht (Ansicht der App), url (eigene Seite) oder tu (Dialog der App).
    const ZIELE = {
        dashboard: { name: 'Dashboard', ansicht: 1 },
        performance: { name: L('Bilanz', 'Summary'), ansicht: 1 },
        history: { name: L('Verlauf', 'History'), ansicht: 1 },
        weekview: { name: L('Wochenansicht', 'Week view'), kurz: L('Woche', 'Week'), ansicht: 1 },
        monthcompare: { name: L('Monatsansicht', 'Month view'), kurz: L('Monat', 'Month'), ansicht: 1 },
        yearview: { name: L('Jahresansicht', 'Year view'), kurz: L('Jahr', 'Year'), ansicht: 1 },
        urlaubsplaner: { name: L('Urlaubsplaner', 'Vacation planner'), kurz: L('Urlaub', 'Vacation'), ansicht: 1 },
        goals: { name: L('Ziele', 'Goals'), ansicht: 1 },
        school: { name: L('Berufsschule', 'Vocational school'), kurz: L('Berufsschule', 'School'), ansicht: 1 },
        ihk: { name: 'IHK', ansicht: 1 },
        berichtsheft: { name: L('Berichtsheft', 'Report book'), url: '/berichtsheft/' },
        'rechte-checker': { name: L('Rechte-Checker', 'Rights checker'), kurz: L('Rechte', 'Rights'), url: '/rechte-checker/' },
        aufgaben: { name: L('Aufgaben', 'Tasks'), url: '/aufgaben/' },
        pass: { name: L('Ausbildungs-Pass', 'Apprenticeship Pass'), kurz: 'Pass', url: '/preise/#pass' },
        'it-hub': { name: 'IT Hub', url: '/it-landing/' },
        support: { name: 'Support', url: '/support/' },
        graphify: { name: 'Graphify', url: '/archflow/' },
        repo: { name: L('Repo-Analyse', 'Repo analysis'), url: '/repo-report/', nurDe: 1 },
        analytics: { name: 'Analytics', url: '/analytics/' },
        impressum: { name: L('Impressum', 'Legal notice'), url: '/Impressum/' },
        dsgvo: { name: L('Datenschutz', 'Privacy'), url: '/DSGVO/' },
        about: { name: L('Was ist MyWorkLog?', 'What is MyWorkLog?'), kurz: L('Über die App', 'About the app'), url: '/about/' },
        alerts: { name: 'Alerts', tu: () => toggleAlertsPanel() },
        tour: { name: L('Anleitung', 'Guide'), tu: () => startOnboardingTour() },
        import: { name: 'Import', tu: () => showBackupMenu() },
        backup: { name: 'Backup', tu: () => showExportMenu() },
        hilfe: { name: L('Kurzhilfe', 'Quick help'), tu: () => openQuickHelp('global') },
        nfc: { name: L('NFC-Chip', 'NFC tag'), tu: () => openNFCModal() },
        settings: { name: L('Einstellungen', 'Settings'), tu: () => openSettings() },
        suche: { name: L('Suche', 'Search'), tu: () => openCmdPalette() },
        cloud: { name: L('In die Cloud hochladen', 'Upload to the cloud'), kurz: L('Hochladen', 'Upload'), tu: () => quickCloudSync() },
        cloudholen: { name: L('Aus der Cloud herunterladen', 'Download from the cloud'), kurz: L('Herunterladen', 'Download'), tu: () => quickCloudDownload() },
        profil: { name: L('Profil', 'Profile'), tu: () => toggleProfilePopover() }
    };
    Object.keys(ZIELE).forEach((id) => { ZIELE[id].kurz = ZIELE[id].kurz || ZIELE[id].name; });

    const REITER = [
        { id: 'heft', name: L('Heft', 'Reports'), bild: 'berichtsheft', ziele: ['berichtsheft', 'rechte-checker', 'pass'] },
        { id: 'zeiten', name: L('Zeiten', 'Hours'), bild: 'history', ziele: ['dashboard', 'performance', 'history', 'weekview', 'monthcompare', 'yearview'] },
        { id: 'planen', name: L('Planen', 'Plan'), bild: 'aufgaben', ziele: ['urlaubsplaner', 'goals', 'aufgaben'] },
        { id: 'schule', name: L('Schule', 'School'), bild: 'school', ziele: ['school', 'ihk', 'it-hub'] },
        { id: 'mehr', name: L('Mehr', 'More'), bild: 'mehr', ziele: ['support', 'impressum', 'dsgvo'] }
    ];
    // Seiten ohne eigenen Eintrag, die trotzdem unter einem Reiter liegen
    const LIEGT_IN = { '/freunde/': 'heft', '/agb/': 'mehr', '/widerrufen/': 'mehr' };
    // `handy`: am PC stehen diese Eintraege schon unten im Ruecken.
    const FACH = [
        [L('Werkzeuge', 'Tools'), [['suche', 'handy'], ['alerts', 'handy'], ['settings'], ['cloud', 'handy'], ['cloudholen', 'handy'], ['backup'], ['import'], ['nfc']]],
        [L('Hilfe', 'Help'), [['hilfe'], ['tour'], ['support'], ['about']]],
        [L('Technik', 'Under the hood'), [['graphify'], ['repo'], ['analytics']]],
        [L('Rechtliches', 'Legal'), [['impressum'], ['dsgvo']]]
    ];

    const lies = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const merk = (k, v) => { try { if (v !== undefined) sessionStorage.setItem(k, v); return sessionStorage.getItem(k); } catch (e) { return null; } };
    const einst = () => { try { if (typeof data !== 'undefined' && data && data.settings) return data.settings; } catch (e) { /* vor state-config.js */ } return (lies('tg_pro_data') || {}).settings || null; };

    // ── Eigene Reihenfolge ──
    // Bis v10.4 liess sich die Liste der Seitenleiste umsortieren (data.settings.nav). Wer das getan hat, behaelt
    // seine Reihenfolge innerhalb der Reiter; die alte Standardreihenfolge gilt nicht als eigene Wahl.
    const ALTE_FOLGE = 'dashboard,performance,history,yearview,monthcompare,weekview,urlaubsplaner,goals,aufgaben';
    function eigeneFolge() {
        const s = einst();
        if (!s || !Array.isArray(s.nav)) return null;
        const ids = s.nav.map((n) => n && n.id).filter((id) => ALTE_FOLGE.split(',').includes(id));
        return s.navSortiert || (s.navVersion === 7 && ids.length === 9 && ids.join() !== ALTE_FOLGE) ? ids : null;
    }
    (function () {
        const f = eigeneFolge(); if (!f) return;
        const platz = (id) => { const i = f.indexOf(id); return i < 0 ? 99 : i; };
        REITER.forEach((r) => { if (r.id === 'zeiten' || r.id === 'planen') r.ziele.sort((a, b) => platz(a) - platz(b)); });
    })();

    // ── Wo bin ich ──
    const heim = EN ? '/en/' : '/';
    const pfad = location.pathname.replace(/^\/en\//, '/').replace(/index\.html$/, '');
    const [, wunsch, kennung] = (APP && /^#ordner=([a-z-]+)(?:&(\w+))?$/.exec(location.hash)) || [];
    const reiterVon = (id) => REITER.find((r) => r.ziele.includes(id));
    function seiteId() {
        return Object.keys(ZIELE).find((id) => ZIELE[id].url && pfad.indexOf(ZIELE[id].url.replace(/#.*/, '')) === 0) || '';
    }
    let jetzt = APP ? (wunsch && ZIELE[wunsch] && ZIELE[wunsch].ansicht ? wunsch : 'dashboard') : seiteId();
    let offen = null;
    const letzte = (r) => (r.id === 'heft' ? 'berichtsheft' : (r.ziele.includes(merk('mwl_reiter_' + r.id)) ? merk('mwl_reiter_' + r.id) : r.ziele[0]));

    // ── Markup ──
    // Eigene Seiten sind Links (mittlere Maustaste, Vorschau, Suchmaschinen). Ansichten und Dialoge sind in der
    // App Knoepfe; von einer eigenen Seite aus fuehren sie ueber /#ordner=<id> in die App (ankommen()).
    const adresse = (id) => { const z = ZIELE[id]; return z.url ? (EN && !z.nurDe ? '/en' : '') + z.url : heim + (id === 'dashboard' ? '' : '#ordner=' + id); };
    const auf = (id, klasse, mehr = '') => (APP && !ZIELE[id].url
        ? [`<button type="button" class="${klasse}" data-ziel="${id}"${mehr}>`, '</button>']
        : [`<a class="${klasse}" href="${adresse(id)}" data-ziel="${id}"${mehr}>`, '</a>']);
    const huelle = (id, klasse, innen, mehr) => { const [a, z] = auf(id, klasse, mehr); return a + innen + z; };
    const lappen = (r) => `<span class="ord-lappen">${icon(r.bild, 22)}<span class="ord-name">${r.name}${r.id === 'mehr' ? '' : '<svg class="ord-winkel" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>'}</span>${r.id === 'heft' ? '<span class="ord-stand" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' : ''}${r.id === 'mehr' ? '<b class="ord-punkt" hidden></b>' : ''}</span>`;
    const reiter = (r) => {
        if (r.id === 'mehr') return `<button type="button" class="ord-reiter ord-flach" id="ordMehr" data-reiter="mehr" aria-expanded="false" aria-controls="ordFach">${lappen(r)}</button>`;
        const z = letzte(r);
        return APP && !ZIELE[z].url
            ? `<button type="button" class="ord-reiter" data-reiter="${r.id}">${lappen(r)}</button>`
            : `<a class="ord-reiter" data-reiter="${r.id}" href="${adresse(z)}">${lappen(r)}</a>`;
    };
    const streifen = (r) => `<div class="ord-auf"><div class="ord-streifen" data-zu="${r.id}">${r.ziele.map((id) => huelle(id, 'ord-ziel', `${icon(id)}<span>${id === 'berichtsheft' ? r.name : ZIELE[id].kurz}</span><small data-wert="${id}"></small>`, (id === 'pass' ? ' id="nav-pass" hidden' : '') + (id === 'pass' || ZIELE[id].kurz !== ZIELE[id].name ? ` aria-label="${ZIELE[id].name}"` : ''))).join('')}</div></div>`;
    const zeile = ([id, nur]) => huelle(id, 'ord-zeile' + (nur ? ' ord-nur-' + nur : ''), `${icon(id)}<span>${ZIELE[id].kurz}</span><small data-wert="${id}"></small>`);

    const wurzel = D.createElement('div');
    wurzel.id = 'ordner';
    wurzel.className = 'ohne';
    wurzel.innerHTML = `<nav class="ord-ruecken" aria-label="${L('Hauptnavigation', 'Main navigation')}">
        ${huelle('dashboard', 'ord-marke', '<svg width="26" height="26" viewBox="2 2 60 60" fill="none" aria-hidden="true"><path d="M32 9.5A22.5 22.5 0 1 1 9.5 32" stroke="var(--ord-akzent)" stroke-width="10" stroke-linecap="round"/><circle cx="16.1" cy="16.1" r="6" fill="var(--ord-akzent)"/></svg>', ` aria-label="${L('MyWorkLog, zum Dashboard', 'MyWorkLog, go to dashboard')}"`)}
        ${REITER.map((r) => `<div class="ord-gruppe" data-gruppe="${r.id}">${reiter(r)}${streifen(r)}</div>`).join('')}
        <div class="ord-unten">
            ${APP ? huelle('suche', 'ord-knopf', icon('suche', 19), ` aria-label="${ZIELE.suche.name}" title="${ZIELE.suche.name} (${L('Strg', 'Ctrl')} K)"`) : ''}
            ${huelle('alerts', 'ord-knopf', icon('alerts', 19) + '<b class="ord-zahl" data-meldungen hidden></b>', ' aria-label="Alerts" title="Alerts"')}
            <span class="ord-wolken">${huelle('cloud', 'ord-knopf', icon('cloud', 19) + '<i class="ord-lage"></i>', ` aria-label="${ZIELE.cloud.name}" title="${ZIELE.cloud.name}"`)}${huelle('cloudholen', 'ord-knopf', icon('cloudholen', 19), ` aria-label="${ZIELE.cloudholen.name}" title="${ZIELE.cloudholen.name}"`)}</span>
            ${huelle(APP ? 'profil' : 'settings', 'ord-bild', '<span data-initialen></span>', ` aria-label="${L('Profil', 'Profile')}" title="${L('Profil', 'Profile')}"`)}
        </div></nav>
      <div class="ord-kante" aria-hidden="true"><i></i><i></i></div>
      <div class="ord-schleier"></div>
      <aside class="ord-fach" id="ordFach" tabindex="-1" aria-label="${L('Mehr', 'More')}"><div class="ord-griff"></div>
        ${huelle(APP ? 'profil' : 'settings', 'ord-zeile ord-wer ord-nur-handy', '<span class="ord-bild"><span data-initialen></span></span><span data-name></span>')}
        ${FACH.map(([t, z]) => `<section><h2>${t}</h2><div>${z.map(zeile).join('')}</div></section>`).join('')}</aside>`;
    const $ = (s) => wurzel.querySelector(s), $$ = (s) => [...wurzel.querySelectorAll(s)];
    skript.after(wurzel);
    W.classList.add('mit-ordner');
    W.classList.toggle('ord-app', APP);

    // Ein Reiter fuehrt dorthin, wo man in ihm zuletzt war.
    const wohin = () => $$('a.ord-reiter').forEach((a) => { a.href = adresse(letzte(REITER.find((r) => r.id === a.dataset.reiter))); });

    // ── Aufschlagen ──
    function markieren(id, ohne) {
        jetzt = id;
        const r = reiterVon(id) || REITER.find((x) => x.id === LIEGT_IN[pfad]) || null;
        wurzel.classList.toggle('ohne', !!ohne);
        $$('[data-ziel]').forEach((el) => {
            const an = el.dataset.ziel === id && !el.classList.contains('ord-marke');
            el.classList.toggle('an', an);
            if (an) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
        });
        $$('.ord-reiter').forEach((el) => {
            const an = !!r && el.dataset.reiter === r.id;
            el.classList.toggle('offen', an);
            if (an) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
        });
        $$('.ord-gruppe').forEach((el) => el.classList.toggle('offen', !!r && el.dataset.gruppe === r.id));
        $$('.ord-streifen').forEach((el) => el.classList.toggle('da', !!r && el.dataset.zu === r.id));
        offen = r ? r.id : null;
        if (r && r.id !== 'heft' && r.id !== 'mehr') {
            merk('mwl_reiter_' + r.id, id);
            wohin();
        }
        ansagen();
        if (ohne) requestAnimationFrame(() => wurzel.classList.remove('ohne'));
    }

    // ── Lasche (nur Handy): die Unterziele des offenen Reiters ──
    // Ein Tipp auf einen Reiter geht hin und zeigt sie gleich mit, ein Tipp auf den offenen Reiter klappt sie um.
    let lasche = false;
    function ansagen() {
        $$('.ord-reiter:not(#ordMehr)').forEach((el) => el.setAttribute('aria-expanded', el.dataset.reiter === offen && (lasche || links())));
    }
    function lascheAuf(an) {
        lasche = !!an && !links() && !!offen && offen !== 'mehr';
        if (!lasche && !links() && D.activeElement && D.activeElement.closest('.ord-streifen')) $(`.ord-reiter[data-reiter="${offen}"]`).focus({ preventScroll: true });
        wurzel.classList.toggle('lasche', lasche);
        ansagen();
    }
    const vergiss = (k) => { try { const v = sessionStorage.getItem(k); sessionStorage.removeItem(k); return v; } catch (e) { return null; } };

    // Geblaettert wird in die Richtung, in der der Reiter liegt.
    let blaetternEnde = 0;
    function blaettern(nach) {
        const i = REITER.findIndex((r) => r.id === offen), n = REITER.findIndex((r) => r.id === nach);
        if (i < 0 || i === n) return;
        const weg = (n > i ? 34 : -34) + 'px', s = W.style, pc = links();
        s.setProperty('--ord-ein-x', pc ? '0px' : weg); s.setProperty('--ord-ein-y', pc ? weg : '0px'); s.setProperty('--ord-ein-d', '.38s');
        clearTimeout(blaetternEnde);
        blaetternEnde = setTimeout(() => ['x', 'y', 'd'].forEach((k) => s.removeProperty('--ord-ein-' + k)), 440);
    }
    const links = () => getComputedStyle(W).getPropertyValue('--ord-lage').trim() === 'links';
    const tick = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* PC */ } };

    function geh(id) {
        const z = ZIELE[id];
        if (!z) return;
        if (z.url || !APP) { location.href = adresse(id); return; }
        if (z.ansicht) {
            if (typeof switchTab !== 'function') return;   // die Skripte der App laden noch
            const blatt = D.getElementById('mainContent');
            const steht = typeof viewScriptsReady !== 'function' || viewScriptsReady(id);   // sonst noch einmal laden (war offline)
            if (id === jetzt && blatt && steht) blatt.scrollTo({ top: 0, behavior: 'smooth' }); else switchTab(id);
        } else try { z.tu(); } catch (e) { console.warn('Ordner:', id, e); }
    }

    // ── Fach: am PC eine Schublade hinter dem Ruecken, am Handy ein Blatt von unten ──
    const fach = $('.ord-fach'), schleier = $('.ord-schleier'), mehr = $('#ordMehr');
    let wache = null;
    function fachAuf(an) {
        if (an === fach.classList.contains('offen')) return;
        [fach, schleier, mehr].forEach((el) => el.classList.toggle(el === mehr ? 'auf' : 'offen', an));
        fach.style.transform = '';
        mehr.setAttribute('aria-expanded', an);
        // Am Handy liegt das Fach ueber allem: dahinter darf nichts erreichbar sein.
        const handy = an && !links(), drin = fach.contains(D.activeElement);
        $('.ord-ruecken').inert = handy;
        if (handy) { fach.setAttribute('role', 'dialog'); fach.setAttribute('aria-modal', 'true'); } else { fach.removeAttribute('role'); fach.removeAttribute('aria-modal'); }
        // Zurueck-Taste von Android: sie schloss sonst nicht das Fach, sondern verliess die Seite.
        if (wache) { const w = wache; wache = null; w.destroy(); }
        if (handy && window.CloseWatcher) { wache = new CloseWatcher(); wache.onclose = () => { wache = null; fachAuf(false); }; }
        if (an) fach.focus({ preventScroll: true }); else if (drin) mehr.focus({ preventScroll: true });
    }
    const fachUm = () => { lascheAuf(false); fachAuf(!fach.classList.contains('offen')); };
    schleier.addEventListener('click', () => fachAuf(false));
    fach.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab' || links()) return;
        const alle = [...fach.querySelectorAll('[data-ziel]')].filter((el) => el.offsetParent), i = alle.indexOf(D.activeElement), n = alle.length;
        if (n && (e.shiftKey ? i <= 0 : i === n - 1)) { e.preventDefault(); alle[e.shiftKey ? n - 1 : 0].focus(); }
    });
    D.addEventListener('pointerdown', (e) => { if (!fach.contains(e.target) && !mehr.contains(e.target) && links()) fachAuf(false); if (!$('.ord-ruecken').contains(e.target)) lascheAuf(false); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape') { fachAuf(false); lascheAuf(false); } });
    (function ziehen() {
        let y0 = 0, t0 = 0, dy = 0, zieht = false;
        fach.addEventListener('pointerdown', (e) => {
            if (links() || (!e.target.closest('.ord-griff') && (fach.scrollTop > 0 || e.pointerType === 'mouse'))) return;
            y0 = e.clientY; t0 = e.timeStamp; dy = 0; zieht = true;
        });
        window.addEventListener('pointermove', (e) => {
            if (!zieht) return;
            dy = e.clientY - y0;
            if (dy < -6) { zieht = false; fach.style.transition = fach.style.transform = ''; return; }
            if (dy > 4) { fach.style.transition = 'none'; fach.style.transform = `translateY(${dy}px)`; }
        }, { passive: true });
        const los = (e) => {
            if (!zieht) return;
            zieht = false; fach.style.transition = '';
            if (dy > 90 || (dy > 24 && dy / (e.timeStamp - t0) > .45)) { tick(8); fachAuf(false); } else fach.style.transform = '';
        };
        // Ohne das uebernimmt der Browser die Bewegung als Scrollen, und der Zug bricht ab.
        fach.addEventListener('touchmove', (e) => { if (zieht && e.cancelable && e.touches[0].clientY > y0) e.preventDefault(); }, { passive: false });
        window.addEventListener('pointerup', los);
        window.addEventListener('pointercancel', los);
    })();

    wurzel.addEventListener('click', (e) => {
        const el = e.target.closest('[data-ziel], [data-reiter]');
        if (!el) return;
        if (el === mehr) { tick(8); fachUm(); return; }
        const r = REITER.find((x) => x.id === el.dataset.reiter);
        const neueRegisterkarte = e.metaKey || e.ctrlKey || e.shiftKey;
        tick(r && r.id !== offen ? 20 : 8);
        if (el.id === 'nav-pass' && typeof mwlEvent === 'function') mwlEvent('pass_werbung', { ort: 'seitenleiste' }, { transport: 'sendBeacon' });
        fachAuf(false);
        if (el.closest('.ord-streifen')) lascheAuf(false);
        if (el.tagName === 'A' && !neueRegisterkarte && /^cloud/.test(el.dataset.ziel)) {
            const k = Math.random().toString(36).slice(2);
            merk('mwl_ordner_tu', [el.dataset.ziel, k, Date.now()].join(' '));
            el.href = adresse(el.dataset.ziel) + '&' + k;
        }
        if (r && r.id === offen && !links() && !neueRegisterkarte) { e.preventDefault(); lascheAuf(!lasche); return; }
        if (r) {
            const ziel = r.id === offen && r.id !== 'heft' ? jetzt : letzte(r);
            if (!neueRegisterkarte) blaettern(r.id);
            // Der Reiter ist ein Link, weil zuletzt eine eigene Seite offen war, inzwischen gilt eine Ansicht der App.
            if (el.tagName === 'A' && APP && !ZIELE[ziel].url && !neueRegisterkarte) { e.preventDefault(); geh(ziel); lascheAuf(true); return; }
            if (el.tagName === 'A') { if (!neueRegisterkarte && ziel === jetzt) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); } else if (!neueRegisterkarte && !links()) merk('mwl_lasche', r.id); return; }
            geh(ziel); lascheAuf(true); return;
        }
        if (el.tagName === 'A') return;                    // der Browser folgt dem Link
        const zu = reiterVon(el.dataset.ziel);
        if (zu) blaettern(zu.id);
        geh(el.dataset.ziel);
    });

    // ── Umsortieren (PC, in der App): einen Eintrag im Reiter an eine andere Stelle ziehen ──
    if (APP) ['zeiten', 'planen'].forEach((gruppe) => {
        const s = $(`.ord-streifen[data-zu="${gruppe}"]`);
        let zug = null, vorher = null;
        const reihe = () => [...s.querySelectorAll('.ord-ziel')];
        reihe().forEach((el) => { el.draggable = true; });
        s.addEventListener('dragstart', (e) => { zug = e.target.closest('.ord-ziel'); if (!zug) return; vorher = reihe(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', zug.dataset.ziel); zug.classList.add('zieht'); });
        s.addEventListener('dragover', (e) => {
            if (!zug || !links()) return;
            e.preventDefault();
            const vor = [...s.querySelectorAll('.ord-ziel:not(.zieht)')].find((el) => { const k = el.getBoundingClientRect(); return e.clientY < k.top + k.height / 2; });
            s.insertBefore(zug, vor || null);
        });
        s.addEventListener('drop', (e) => { if (zug) e.preventDefault(); });
        s.addEventListener('dragend', (e) => {
            if (!zug) return;
            zug.classList.remove('zieht'); zug = null;
            if (e.dataTransfer.dropEffect === 'none') { vorher.forEach((el) => s.appendChild(el)); return; }   // abgebrochen
            if (reihe().every((el, i) => el === vorher[i])) return;
            folgeSichern(reihe().map((el) => el.dataset.ziel));
        });
    });
    // Schreibt nur die verschobene Gruppe in den gespeicherten Stand. save() schriebe den ganzen Stand dieses Tabs, und
    // was inzwischen in einem anderen Tab dazukam (Eintraege, die andere Gruppe), waere weg.
    function folgeSichern(folge) {
        if (typeof data === 'undefined' || !data.settings) return;
        const g = lies('tg_pro_data'), quelle = (g && g.settings) || data.settings;
        const alt = Array.isArray(quelle.nav) ? quelle.nav.filter((n) => n && n.id) : [];
        // Beim ersten Mal beide Gruppen: `nav` traegt da noch die Folge der alten Seitenleiste.
        if (!quelle.navSortiert) folge = ['zeiten', 'planen'].flatMap((x) => $$(`.ord-streifen[data-zu="${x}"] .ord-ziel`).map((el) => el.dataset.ziel));
        const neu = folge.map((id) => alt.find((n) => n.id === id) || { id, visible: true });
        // Die Plaetze der Gruppe neu besetzen, alles andere bleibt stehen.
        const nav = alt.map((n) => (folge.includes(n.id) ? neu.shift() : n)).concat(neu).filter(Boolean);
        Object.assign(data.settings, { nav, navSortiert: true });
        if (localStorage.getItem('tg_pro_data') === null) { if (typeof save === 'function') save(); return; }   // noch nie gespeichert
        if (!g || !g.settings) return;
        Object.assign(g.settings, { nav, navSortiert: true });
        try { localStorage.setItem('tg_pro_data', JSON.stringify(g)); } catch (e) { console.warn('Ordner: Reihenfolge nicht gespeichert', e); }
    }

    // ── Zustaende ──
    function wert(id, text) {
        $$(`[data-wert="${id}"]`).forEach((el) => { if (el.textContent !== text) el.textContent = text; });
    }
    // Saldo und Resturlaub rechnet das Dashboard. Der letzte Stand liegt im Speicher, damit die Lasche ihn auch
    // auf den eigenen Seiten und direkt nach dem Laden zeigt.
    function werte(neu) {
        const w = Object.assign(lies('mwl_ordner_werte') || {}, neu);
        if (neu) try { localStorage.setItem('mwl_ordner_werte', JSON.stringify(w)); } catch (e) { /* voll */ }
        ['performance', 'urlaubsplaner'].forEach((id) => wert(id, w[id] || ''));
    }
    function meldungen(n) {
        const text = n > 99 ? '99+' : String(n);
        $$('[data-meldungen]').forEach((el) => { el.textContent = text; el.hidden = !n; });
        $$('.ord-punkt').forEach((el) => { el.hidden = !n; });
        const k = $('.ord-knopf[data-ziel="alerts"]');
        k.setAttribute('aria-label', n ? L(`Alerts, ${n} neu`, `Alerts, ${n} new`) : 'Alerts');
        wert('alerts', n ? text : '');
    }
    // lage: aus (nicht angemeldet), an, laeuft, gut, fehler
    function cloud(lage, kurz, lang) {
        wurzel.dataset.cloud = lage;
        const k = $('.ord-knopf[data-ziel="cloud"]');
        k.title = lang; k.setAttribute('aria-label', lang);
        wert('cloud', kurz);
    }
    function heft() {
        const mo = new Date(); mo.setHours(12, 0, 0, 0); mo.setDate(mo.getDate() - ((mo.getDay() + 6) % 7));
        const von = mo.toLocaleDateString('sv');
        const rang = { incomplete: 1, complete: 2, signed: 3 };
        const alle = lies('berichtsheft_reports');
        const r = (Array.isArray(alle) ? alle : []).filter((x) => x && String(x.dateFrom || '').slice(0, 10) === von).sort((a, b) => (rang[b.status] || 0) - (rang[a.status] || 0))[0];
        let n = 0;
        if (r) n = r.status === 'complete' || r.status === 'signed' || (r.mode !== 'daily' && String(r.activities || '').trim()) ? 5
            : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].filter((t) => String((r.dailyActivities || {})[t] || '').trim()).length;
        $$('.ord-stand i').forEach((el, i) => el.classList.toggle('voll', i < n));
        const k = $('.ord-reiter[data-reiter="heft"]');
        k.title = L(`Berichtsheft, ${n} von 5 Tagen dieser Woche`, `Report book, ${n} of 5 days this week`);
    }
    function initialen(s) {
        const eigene = String((s && s.avatarInitials) || '').trim(), name = String((s && s.name) || '').trim();
        if (eigene) return eigene.slice(0, 2).toUpperCase();
        const t = name.split(/\s+/);
        return (t.length > 1 ? t[0][0] + t[t.length - 1][0] : name.slice(0, 2)).toUpperCase();
    }
    function person() {
        const s = einst(), kuerzel = initialen(s);
        [...$$('[data-initialen]'), ...D.querySelectorAll('#popoverAvatar')].forEach((el) => { if (kuerzel) el.textContent = kuerzel; else el.innerHTML = icon('profil', 17); });
        $$('[data-name]').forEach((el) => { el.textContent = String((s && s.name) || '').trim() || L('Profil', 'Profile'); });
        if (!APP && s && /^#[0-9a-f]{6}$/i.test(s.theme || '')) wurzel.style.setProperty('--ord-akzent', s.theme);
        // Wer ueber eine Suchmaschine auf einer eigenen Seite landet, hat noch keine Alerts und keine Cloud.
        if (!APP) wurzel.classList.toggle('fremd', !s);
    }
    function pass() {
        const el = $('#nav-pass');
        el.hidden = !(jetzt === 'pass' || (typeof mwlPassWerben === 'function' && mwlPassWerben()));
    }
    const netz = () => wurzel.classList.toggle('offline', !navigator.onLine);

    // Eigene Seiten haben ihre eigene Hintergrundfarbe, manche bleiben auch im hellen Modus dunkel. Das Blatt nimmt
    // die Farbe der Seite an, und Ruecken und Schrift richten sich danach, wie hell sie ist.
    function ton() {
        if (APP) return;
        const f = [D.body, W].map((el) => getComputedStyle(el).backgroundColor).find((c) => /^rgb\(/.test(c) || /, ?(0?\.[5-9]\d*|1)\)$/.test(c));
        if (!f) { W.dataset.ordnerTon = W.dataset.theme === 'light' ? 'hell' : 'dunkel'; return; }
        const [r, g, b] = f.match(/[\d.]+/g).map(Number);
        W.style.setProperty('--ord-seite', f);
        W.dataset.ordnerTon = .2126 * r + .7152 * g + .0722 * b < 128 ? 'dunkel' : 'hell';
    }
    if (!APP) new MutationObserver(() => { ton(); setTimeout(ton, 380); }).observe(W, { attributes: true, attributeFilter: ['data-theme', 'class'] });

    function stand() { person(); heft(); netz(); }

    // Bildschirmtastatur offen? visualViewport kennt sie, innerHeight nicht. Die Reiter verschwinden so lange
    // (ordner.css), auch der Schneerand der Weihnachtsansicht liest die Klasse.
    (function tastatur() {
        const vv = window.visualViewport;
        let raf = 0, auf = false;
        if (!vv) return;
        const pruefe = () => {
            raf = 0;
            const an = window.innerHeight - vv.height - vv.offsetTop > 120;
            // Nur beim Wechsel schreiben: jede Aenderung am <html> macht den ganzen Baum schmutzig.
            if (an !== auf) { auf = an; W.classList.toggle('is-keyboard-open', an); }
        };
        const bald = () => { if (!raf) raf = requestAnimationFrame(pruefe); };
        ['resize', 'scroll'].forEach((n) => vv.addEventListener(n, bald, { passive: true }));
    })();

    ton(); stand(); werte(); pass();
    const ungelesen = lies('timetracker_alerts_v2');
    meldungen(Array.isArray(ungelesen) ? ungelesen.filter((a) => a && !a.isRead).length : 0);
    // Angemeldet? Der Anmeldestand von Supabase liegt im Speicher. In der App bestaetigt ihn api-cloud-sync.js.
    const angemeldet = () => { try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token/.test(k)); } catch (e) { return false; } };
    cloud(angemeldet() ? 'an' : 'aus', '', ZIELE.cloud.name);
    markieren(jetzt, true);
    if (vergiss('mwl_lasche') === offen) lascheAuf(true);
    let lage = links();
    window.addEventListener('resize', () => {
        if (links() === lage) return;
        lage = links();
        fachAuf(false); lascheAuf(false);
    });
    window.addEventListener('online', netz);
    window.addEventListener('offline', netz);
    window.addEventListener('pageshow', (e) => { if (e.persisted) { fachAuf(false); lascheAuf(false); wohin(); stand(); } });
    window.addEventListener('storage', (e) => { if (!e.key || e.key === 'berichtsheft_reports') heft(); if (e.key === 'mwl_pass') pass(); if (e.key === 'tg_pro_data' && !APP) person(); });
    D.addEventListener('DOMContentLoaded', () => { ton(); pass(); });
    ['mwl-pass-frei', 'mwl-pass-weg'].forEach((n) => window.addEventListener(n, pass));

    // Bis die App ihre Ansicht zeigen kann, bleibt das Blatt leer: sonst blitzt erst das Dashboard auf.
    if (wunsch && ZIELE[wunsch] && ZIELE[wunsch].ansicht && wunsch !== 'dashboard') {
        W.classList.add('ord-kommt');
        setTimeout(() => W.classList.remove('ord-kommt'), 4000);
    }
    // Aufruf aus init-app.js, sobald die App steht.
    function ankommen() {
        const tu = vergiss('mwl_ordner_tu') || '';
        if (!wunsch) return;
        history.replaceState(null, '', location.pathname + location.search);
        W.classList.remove('ord-kommt');
        const z = ZIELE[wunsch];
        if (!z || z.url) return;
        if (wunsch === 'cloud' || wunsch === 'cloudholen') cloudTun(tu); else if (z.ansicht) { if (wunsch !== 'dashboard') switchTab(wunsch); } else geh(wunsch);
    }

    // Hoch- oder Herunterladen, angetippt auf einer eigenen Seite. Nur wenn der Klick aus unserer Navigation kam:
    // ein fremder Link auf /#ordner=cloud darf keinen alten Stand ueber den in der Cloud schreiben. Deshalb die
    // zufaellige Kennung in Adresse und Sitzung. Sie gilt einmal und 30 Sekunden.
    function cloudTun(tu) {
        const [was, k, wann] = tu.split(' '), bis = Date.now() + 10000;
        const gewollt = was === wunsch && !!k && k === kennung && Date.now() - wann < 30000;
        let verlassen = false;
        window.addEventListener('pagehide', () => { verlassen = true; }, { once: true });
        (function warte() {
            const c = window.cloudSync;
            if (verlassen) return;   // Zurueck aus dem Cache: der Klick von damals gilt nicht mehr
            if (gewollt && Date.now() < bis && c && typeof c.isLoggedIn === 'function' && c.isLoggedIn()) { geh(wunsch); return; }
            if (gewollt && angemeldet() && Date.now() < bis) { setTimeout(warte, 200); return; }
            if (typeof openSettingsCloudTab === 'function') openSettingsCloudTab();
        })();
    }

    window.ordnerMehr = fachUm;   // Tastenkuerzel (shortcuts.js) ruft nur Namen auf window
    window.mwlOrdner = {
        ZIELE, icon, adresse, geh, markieren, stand, heft, werte, meldungen, cloud, ankommen, fach: fachUm,
        // Woran sich andere Teile ausrichten (Anleitung, Aufklappmenues, Schnee)
        ruecken: () => $('.ord-ruecken'),
        links,
        // Was die Navigation an den Fensterraendern abdeckt, in Pixeln.
        rand: () => ({ oben: 0, links: links() ? $('.ord-ruecken').offsetWidth : 0, unten: links() ? 0 : $('.ord-ruecken').offsetHeight }),
        // Das Element, ueber das man zu einer Ansicht kommt: der Eintrag im aufgeklappten Reiter, sonst der Reiter.
        weg(id) { const r = reiterVon(id); return r ? (r.id === offen && (links() || lasche) ? $(`.ord-ziel[data-ziel="${id}"]`) : $(`.ord-reiter[data-reiter="${r.id}"]`)) : null; }
    };
})();
