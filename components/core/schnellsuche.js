// ═══ CORE: SCHNELLSUCHE ═══

    // ===== COMMAND PALETTE (Ctrl+K / ⌘K) =====
    // Dieselben Symbole wie in der Navigation
    const suchBild = (id) => (window.mwlOrdner ? mwlOrdner.icon(id, 17) : '');
    const CMD_PALETTE_ITEMS = [
        // Navigation
        { id: 'dashboard',    label: 'Dashboard',         icon: suchBild('dashboard'), group: 'Navigation', action: () => switchTab('dashboard') },
        { id: 'performance',  label: 'Bilanz',            icon: suchBild('performance'), group: 'Navigation', action: () => switchTab('performance') },
        { id: 'history',      label: 'Verlauf',           icon: suchBild('history'), group: 'Navigation', action: () => switchTab('history') },
        { id: 'yearview',     label: 'Jahresansicht',     icon: suchBild('yearview'), group: 'Navigation', action: () => switchTab('yearview') },
        { id: 'monthcompare', label: 'Monatsansicht',     icon: suchBild('monthcompare'), group: 'Navigation', action: () => switchTab('monthcompare') },
        { id: 'weekview',     label: 'Wochenansicht',     icon: suchBild('weekview'), group: 'Navigation', action: () => switchTab('weekview') },
        { id: 'urlaubsplaner', label: 'Urlaubsplaner',    icon: suchBild('urlaubsplaner'), group: 'Navigation', action: () => switchTab('urlaubsplaner') },
        { id: 'school',       label: 'Berufsschule',      icon: suchBild('school'), group: 'Navigation', action: () => switchTab('school') },
        { id: 'ihk',          label: 'IHK',               icon: suchBild('ihk'), group: 'Navigation', action: () => switchTab('ihk') },
        { id: 'goals',        label: 'Ziele',             icon: suchBild('goals'), group: 'Navigation', action: () => switchTab('goals') },
        // Tools
        { id: 'settings',     label: 'Einstellungen',     icon: suchBild('settings'), group: 'Tools',      action: () => openSettings() },
        { id: 'alerts',       label: 'Alerts',            icon: suchBild('alerts'), group: 'Tools',      action: () => toggleAlertsPanel() },
        { id: 'backup',       label: 'Backup / Export',   icon: suchBild('backup'), group: 'Tools',      action: () => showExportMenu() },
        { id: 'import',       label: 'Import',            icon: suchBild('import'), group: 'Tools',      action: () => showBackupMenu() },
        { id: 'onboarding',   label: 'Anleitung / Tour',  icon: suchBild('tour'), group: 'Tools',      action: () => startOnboardingTour() },
        // Einstieg in die NFC-Einrichtung, seit die Befehlsleiste mit dem
        // alten Dashboard wegfiel (44615da3), neben dem Eintrag im Fach „Mehr“.
        { id: 'nfc',          label: 'NFC-Chip einrichten', icon: suchBild('nfc'), group: 'Tools',      action: () => openNFCModal() },
        // Extern
        { id: 'berichtsheft', label: 'Berichtsheft',      icon: suchBild('berichtsheft'), group: 'Extern',     action: () => { window.location.href = './berichtsheft/'; } },
        { id: 'ihk-berichtsheft', label: 'IHK-Berichtsheft übernehmen', icon: suchBild('berichtsheft'), group: 'Extern', action: () => { window.location.href = './ihk-berichtsheft/'; } },
        // Die Betriebs-Anbindung lebt im Berichtsheft; von der App aus gab es
        // bis v7.4.7 keinen Weg dorthin, „Ausbilder" fand in der Suche nichts.
        // ?betrieb=1 klappt die Karte auf (bh-start.js), auch wenn sie
        // weggeklickt war.
        { id: 'ausbilder-betrieb', label: 'Ausbilder / Betrieb verbinden', icon: suchBild('ausbilder'), group: 'Extern', action: () => { window.location.href = './berichtsheft/?betrieb=1'; } },
        { id: 'schatten-berichtsheft', label: 'Schatten-Berichtsheft', icon: suchBild('schatten'), group: 'Extern', action: () => { window.location.href = './schatten-berichtsheft/'; } },
        { id: 'support',      label: 'Support',           icon: suchBild('support'), group: 'Extern',     action: () => { window.location.href = './support/'; } },
        { id: 'aufgaben',     label: 'Aufgaben Manager', icon: suchBild('aufgaben'), group: 'Extern',     action: () => { window.location.href = './aufgaben/'; } },
        { id: 'it-hub',       label: 'IT Professional Hub', icon: suchBild('it-hub'), group: 'Extern',     action: () => { window.location.href = './it-landing/'; } },
        ...((typeof mwlPassWerben === 'function' && !mwlPassWerben()) ? [] : [{ id: 'ausbildungs-pass', label: 'Ausbildungs-Pass', icon: suchBild('pass'), group: 'Extern', action: () => { if (typeof mwlEvent === 'function') mwlEvent('pass_werbung', { ort: 'suche' }, { transport: 'sendBeacon' }); window.location.href = (document.documentElement.lang === 'en' ? '/en' : '') + '/preise/#pass'; } }]),
        { id: 'freunde',      label: 'Freunde einladen',  icon: suchBild('freunde'), group: 'Extern',     action: () => { window.location.href = './freunde/'; } },
        { id: 'rechte-checker', label: 'Rechte-Checker',  icon: suchBild('rechte-checker'), group: 'Extern',     action: () => { window.location.href = './rechte-checker/'; } },
        { id: 'archflow',     label: 'Graphify',           icon: suchBild('graphify'), group: 'Extern',     action: () => window.open(mwlOrdner.adresse('graphify'), '_blank') },
        { id: 'repo',         label: 'Repo-Analyse',      icon: suchBild('repo'), group: 'Extern',     action: () => window.open(mwlOrdner.adresse('repo'), '_blank') },
        { id: 'analytics',    label: 'Analytics',         icon: suchBild('analytics'), group: 'Extern',     action: () => window.open('./analytics/', '_blank') },
        { id: 'impressum',    label: 'Impressum',         icon: suchBild('impressum'), group: 'Extern',     action: () => window.open('./Impressum/', '_blank') },
        { id: 'dsgvo',        label: 'DSGVO',             icon: suchBild('dsgvo'), group: 'Extern',     action: () => window.open('./DSGVO/', '_blank') },
        { id: 'about',        label: 'Was ist MyWorkLog?', icon: suchBild('about'), group: 'Extern',     action: () => window.open('./about/', '_blank') },
    ];

    let cmdSelectedIdx = 0;
    let cmdFilteredItems = [...CMD_PALETTE_ITEMS];
    function renderCmdResults(query) {
        const container = document.getElementById('cmdPaletteResults');
        const q = query.toLowerCase().trim();

        cmdFilteredItems = q
            ? CMD_PALETTE_ITEMS.filter(item =>
                item.label.toLowerCase().includes(q) ||
                (window.mwlEn && mwlEn(item.label).toLowerCase().includes(q)) ||
                item.group.toLowerCase().includes(q) ||
                item.id.toLowerCase().includes(q))
            : [...CMD_PALETTE_ITEMS];

        if (cmdSelectedIdx >= cmdFilteredItems.length) cmdSelectedIdx = Math.max(0, cmdFilteredItems.length - 1);

        if (!cmdFilteredItems.length) {
            container.innerHTML = '<div class="cmd-palette-empty">Keine Treffer gefunden</div>';
            return;
        }

        let html = '';
        let lastGroup = '';
        cmdFilteredItems.forEach((item, i) => {
            if (item.group !== lastGroup) {
                html += `<div class="cmd-palette-group-label">${item.group}</div>`;
                lastGroup = item.group;
            }
            html += `<div class="cmd-palette-item${i === cmdSelectedIdx ? ' selected' : ''}" data-idx="${i}" onmouseenter="cmdHover(${i})" onclick="cmdSelect(${i})">
                <div class="cpi-icon">${mwlIconFromEmoji(item.icon, 16)}</div>
                <span>${item.label}</span>
            </div>`;
        });
        container.innerHTML = html;

        // Scroll selected item into view
        const sel = container.querySelector('.cmd-palette-item.selected');
        if (sel) sel.scrollIntoView({ block: 'nearest' });
    }

    function cmdHover(idx) {
        cmdSelectedIdx = idx;
        const items = document.querySelectorAll('.cmd-palette-item');
        items.forEach((el, i) => el.classList.toggle('selected', i === idx));
    }

    function cmdSelect(idx) {
        const item = cmdFilteredItems[idx];
        if (item && item.action) {
            closeCmdPalette();
            item.action();
        }
    }

    // Input handler — attach directly (DOM elements already exist above this script)
    (function initCmdPaletteHandlers() {
        const input = document.getElementById('cmdPaletteInput');
        if (input) {
            input.addEventListener('input', () => renderCmdResults(input.value));
            input.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    cmdSelectedIdx = Math.min(cmdSelectedIdx + 1, cmdFilteredItems.length - 1);
                    renderCmdResults(input.value);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    cmdSelectedIdx = Math.max(cmdSelectedIdx - 1, 0);
                    renderCmdResults(input.value);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    cmdSelect(cmdSelectedIdx);
                } else if (e.key === 'Escape') {
                    closeCmdPalette();
                }
            });
        }

        // Click overlay to close
        const overlay = document.getElementById('cmdPalette');
        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) closeCmdPalette();
            });
        }
    })();

    // Global Ctrl+K / ⌘K shortcut
    document.addEventListener('keydown', (e) => {
        // Master-Schalter (shortcuts.js) — Default AUS. Palette bleibt per
        // Knopf im Kopf bzw. im Fach „Mehr“ erreichbar, kein Lockout.
        if (typeof shortcutsEnabled !== 'function' || !shortcutsEnabled()) return;
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
            e.preventDefault();
            const overlay = document.getElementById('cmdPalette');
            if (overlay.classList.contains('open')) {
                closeCmdPalette();
            } else {
                openCmdPalette();
            }
        }
    });
