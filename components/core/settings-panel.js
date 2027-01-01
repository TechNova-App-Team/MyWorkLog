// ═══ CORE: SETTINGS-PANEL ═══
    // ============================================
    // SHORTCUT MANAGEMENT FUNCTIONS
    // ============================================
    
    function renderShortcutsPanel() {
        if (!shortcutManager) return;
        
        const container = document.getElementById('shortcutsContainer');
        const shortcuts = shortcutManager.shortcuts;
        
        // Gruppiere nach Kategorien
        const categories = {};
        for (const [id, sc] of Object.entries(shortcuts)) {
            const cat = sc.category || 'Sonstiges';
            if (!categories[cat]) categories[cat] = [];
            categories[cat].push({ id, shortcut: sc });
        }
        
        // Je Kategorie eine Liste im Stil der Einstellungen (.st-list/.st-row aus
        // settings.css). Der interne Funktionsname (shortcut.action) stand frueher als
        // Beschreibung da — fuer Nutzer ohne Aussage, deshalb nur noch, ob das Kuerzel
        // auch beim Tippen in Feldern greift.
        const en = document.documentElement.lang === 'en';
        const sicher = s => (typeof esc === 'function') ? esc(String(s)) : String(s);
        let html = '';
        for (const [category, items] of Object.entries(categories).sort()) {
            html += `<h5 class="st-unter">${sicher(category)}</h5><div class="st-list">`;
            for (const { id, shortcut } of items) {
                const displayKeys = shortcutManager.getShortcutDisplay(shortcut.keys);
                const name = sicher(shortcut.name);
                html += `
                    <div class="st-row" data-shortcut-id="${id}">
                        <span class="st-row-text">
                            <span class="st-row-label">${name}</span>
                            <span class="st-row-desc">${shortcut.allowInInput ? (en ? 'Also works while typing in a field' : 'Greift auch beim Tippen in einem Feld') : ''}</span>
                        </span>
                        <button type="button" class="st-kbd" onclick="editShortcut('${id}', event)" aria-label="${(en ? 'Change shortcut: ' : 'Kürzel ändern: ') + name}">${displayKeys}</button>
                    </div>`;
            }
            html += `</div>`;
        }
        
        container.innerHTML = html;
        
        // Prüfe auf Konflikte
        const conflicts = shortcutManager.checkConflicts();
        const warningEl = document.getElementById('shortcutConflictWarning');
        if (conflicts.length > 0) {
            warningEl.style.display = 'block';
            const conflictDesc = conflicts.map(c => {
                const sc1 = shortcuts[c.shortcuts[0]];
                const sc2 = shortcuts[c.shortcuts[1]];
                return `"${sc1.name}" und "${sc2.name}"`;
            }).join(', ');
            document.getElementById('conflictMessage').textContent = (document.documentElement.lang === 'en' ? 'Conflict between: ' : 'Betroffen: ') + conflictDesc;
        } else {
            warningEl.style.display = 'none';
        }
    }
    
    function editShortcut(id, event) {
        event.stopPropagation();
        
        if (!shortcutManager) return;
        const shortcut = shortcutManager.shortcuts[id];
        if (!shortcut) return;
        
        // Modal für Shortcut-Bearbeitung
        const modal = document.createElement('div');
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0,0,0,0.5);
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 10000;
        `;
        
        const box = document.createElement('div');
        box.style.cssText = `
            background: var(--bg-glass);
            backdrop-filter: blur(24px);
            border: 1px solid var(--border);
            border-radius: 20px;
            padding: 2rem;
            max-width: 400px;
            width: 90%;
        `;
        
        const currentDisplay = shortcutManager.getShortcutDisplay(shortcut.keys);
        
        box.innerHTML = `
            <h3 style="color:var(--primary); margin:0 0 1rem 0;">${shortcut.name}</h3>
            <p style="color:var(--text-muted); margin:0 0 1.5rem 0; font-size:0.9rem;">Aktuelle Tastenkombination: <strong>${currentDisplay}</strong></p>
            
            <div style="background:rgba(var(--primary-rgb),0.1); border:1px solid rgba(var(--primary-rgb),0.3); border-radius:12px; padding:1.5rem; margin-bottom:1.5rem; text-align:center; min-height:80px; display:flex; flex-direction:column; justify-content:center; align-items:center;">
                <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:8px;">Drücke die gewünschte Tastenkombination:</div>
                <div id="recordedKeys" style="color:var(--primary); font-size:1.3rem; font-weight:600; font-family:var(--font-mono); min-height:30px;">...</div>
            </div>
            <div style="display:flex; gap:8px; align-items:center; margin-bottom:12px;">
                <label style="display:flex; align-items:center; gap:8px; font-size:0.9rem; color:var(--text-main);">
                    <input type="checkbox" id="allowInInputCheckbox" style="width:16px; height:16px;" ${shortcut.allowInInput ? 'checked' : ''} />
                    Shortcut in Eingabefeldern erlauben
                </label>
            </div>
            
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                <button onclick="this.parentElement.parentElement.parentElement.remove()" style="background:rgba(255,255,255,0.05); border:1px solid var(--border); color:var(--text-main); padding:10px; border-radius:8px; cursor:pointer; font-weight:500;">Abbrechen</button>
                <button onclick="saveEditedShortcut('${id}')" style="background:var(--primary); border:none; color:#fff; padding:10px; border-radius:8px; cursor:pointer; font-weight:500;">Speichern</button>
            </div>
        `;
        
        modal.appendChild(box);
        document.body.appendChild(modal);
        
        // Shortcut Recorder
        let recordedKeys = [];
        window.currentShortcutId = id;
        window.recordedKeys = recordedKeys;
        
        const keydownHandler = (e) => {
            e.preventDefault();
            recordedKeys.length = 0; // clear existing array to keep reference
            
            if (e.ctrlKey) recordedKeys.push('ctrl');
            if (e.altKey) recordedKeys.push('alt');
            if (e.shiftKey) recordedKeys.push('shift');
            
            const specialKeys = {
                ' ': 'space', 'Delete': 'delete', 'Enter': 'enter', 'Escape': 'escape', 'Tab': 'tab'
            };
            const lastKey = specialKeys[e.key] || e.key.toLowerCase();
            if (lastKey !== 'ctrl' && lastKey !== 'alt' && lastKey !== 'shift') {
                recordedKeys.push(lastKey);
            }
            
            if (recordedKeys.length > 0) {
                const display = shortcutManager.getShortcutDisplay(recordedKeys);
                document.getElementById('recordedKeys').textContent = display;
            }
        };
        
        document.addEventListener('keydown', keydownHandler);
        window.currentKeydownHandler = keydownHandler;
        
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                document.removeEventListener('keydown', keydownHandler);
                modal.remove();
            }
        });
    }
    
    function saveEditedShortcut(id) {
        let recordedKeys = window.recordedKeys;
        if (!recordedKeys || recordedKeys.length === 0) {
            // Wenn keine neue Kombination eingegeben wurde, behalte die bestehende
            if (shortcutManager && shortcutManager.shortcuts[id] && Array.isArray(shortcutManager.shortcuts[id].keys)) {
                recordedKeys = shortcutManager.shortcuts[id].keys;
            } else {
                showCustomMessage('Keine Tastenkombination', 'Drücke die gewünschte Kombination, bevor du speicherst.', 'error');
                return;
            }
        }
        
        // Entferne Keydown Listener
        if (window.currentKeydownHandler) {
            document.removeEventListener('keydown', window.currentKeydownHandler);
        }
        
        // Speichere den neuen Shortcut
        const result = shortcutManager.updateShortcut(id, recordedKeys);

        // Speichere auch die "allowInInput" Einstellung aus dem Modal
        try {
            const chk = document.getElementById('allowInInputCheckbox');
            if (chk && shortcutManager && shortcutManager.shortcuts[id]) {
                shortcutManager.shortcuts[id].allowInInput = !!chk.checked;
                shortcutManager.saveShortcuts();
            }
        } catch (e) { console.warn('Fehler beim Speichern von allowInInput', e); }
        
        if (result.conflicts && result.conflicts.length > 0) {
            showCustomMessage('Kombination ist doppelt', 'Diese Tastenkombination ist bereits belegt. Sie löst jetzt zwei Aktionen aus.', 'error');
        }
        
        // Schließe Modal
        const modal = document.querySelector('[style*="position: fixed"][style*="top: 0"]');
        if (modal) modal.remove();
        
        // Aktualisiere Panel
        renderShortcutsPanel();
    }
    
    function saveAllShortcuts() {
        if (shortcutManager) {
            shortcutManager.saveShortcuts();
            showCustomMessage('✅ Erfolg', 'Alle Shortcuts wurden gespeichert.', 'success');
        }
    }
    
    function resetShortcutsToDefaults() {
        showCustomConfirm('Shortcuts zurücksetzen?',
            'Alle eigenen Tastenkombinationen gehen dabei verloren und die Standardbelegung gilt wieder.',
            () => {
                if (shortcutManager) {
                    shortcutManager.resetToDefaults();
                    renderShortcutsPanel();
                    showCustomMessage('✅ Erfolg', 'Shortcuts wurden zurückgesetzt.', 'success');
                }
            }, null, { danger: true, confirmText: 'Zurücksetzen' });
    }
    
    // ============================================
    
    
    // Seiten der Einstellungen. Die Namen sind Schnittstelle: api-cloud-sync.js und
    // ki-assistent.js wickeln window.switchSettingsTab ein und reagieren auf 'cloud',
    // das Dashboard ruft 'work'. Einen Namen umbenennen heisst, diese mitzuziehen.
    function switchSettingsTab(tabName) {
        // Fuer die Einrichtungs-Karte: erst wer die Seite gesehen hat, hat
        // seine Zeiten eingerichtet (saveSettings setzt daraus den Merker).
        if (tabName === 'work') window._mwlArbeitszeitGesehen = true;
        document.querySelectorAll('.settings-tab-content').forEach(el => el.style.display = 'none');
        const contentEl = document.getElementById('settings-tab-' + tabName);
        if (contentEl) contentEl.style.display = 'block';

        document.querySelectorAll('.settings-tab').forEach(el => {
            const an = el.dataset.tab === tabName;
            el.classList.toggle('active', an);
            if (an) el.setAttribute('aria-current', 'page');
            else el.removeAttribute('aria-current');
        });

        // Am Handy ist die Leiste eine eigene Ansicht: eine Seite zu oeffnen heisst,
        // die Liste zu verlassen. Neue Seite beginnt oben.
        const shell = document.getElementById('stShell');
        if (shell) shell.dataset.view = 'page';
        const body = document.querySelector('#settingsModal .settings-body');
        if (body) body.scrollTop = 0;

        if (tabName === 'shortcuts') {
            renderShortcutsPanel();
        }
        if (tabName === 'custom') {
            renderCustomTypesManager();
            if (typeof renderCustomFieldsManager === 'function') renderCustomFieldsManager();
        }
    }

    // Handy: zurueck zur Liste der Bereiche (Knopf .st-back). Am Desktop ist die
    // Leiste immer sichtbar, der Knopf per CSS ausgeblendet.
    function stZurListe() {
        const shell = document.getElementById('stShell');
        if (shell) shell.dataset.view = 'list';
        const aktiv = document.querySelector('.st-nav-item.active');
        if (aktiv) aktiv.focus({ preventScroll: true });
    }

    function stAlsListe() {
        return window.matchMedia('(max-width: 760px)').matches;
    }

    // Suche in der Leiste: Beschriftung (auch die uebersetzte) plus data-such.
    // Alle Woerter muessen vorkommen, Reihenfolge egal.
    function stSuchen(eingabe) {
        const woerter = String(eingabe || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
        let treffer = 0;
        document.querySelectorAll('.st-nav-group').forEach(gruppe => {
            let sichtbar = 0;
            gruppe.querySelectorAll('.st-nav-item').forEach(item => {
                const text = (item.textContent + ' ' + (item.dataset.such || '')).toLowerCase();
                const passt = woerter.every(w => text.includes(w));
                item.hidden = !passt;
                if (passt) sichtbar++;
            });
            gruppe.hidden = sichtbar === 0;
            treffer += sichtbar;
        });
        const leer = document.getElementById('stSucheLeer');
        if (leer) leer.hidden = treffer > 0;
    }

    // Enter oeffnet den ersten Treffer, Escape leert die Suche (und schliesst
    // damit nicht gleich den ganzen Dialog).
    function stSucheTaste(e) {
        if (e.key === 'Enter') {
            const erster = document.querySelector('.st-nav-item:not([hidden])');
            if (erster) { e.preventDefault(); erster.click(); }
        } else if (e.key === 'Escape' && e.target.value) {
            e.preventDefault();
            e.stopPropagation();
            e.target.value = '';
            stSuchen('');
        }
    }
    
    // Lightbox Modal für Grafiken (optimiert für Performance)
    // ===== Account / LocalStorage Löschung (Danger Zone) =====
    function clearAppLocalData() {
        // Vollständiges Leeren des LocalStorage (alle keys)
        try {
            localStorage.clear();
        } catch (e) {
            console.error('localStorage.clear() failed', e);
            // Fallback: iterative removal
            Object.keys(localStorage).forEach(k => localStorage.removeItem(k));
        }
    }

    // Zwei Stufen mit Absicht: die erste Frage kann man wegklicken, die zweite
    // verlangt ein getipptes Wort. Beides bleibt beim Umbau auf den eigenen
    // Dialog erhalten — die Sicherung liegt in der Tipp-Bestaetigung, nicht in
    // der Sperrigkeit des Systemfensters.
    async function confirmAndClearLocalData() {
        const ok = await appConfirm('Alle lokalen Daten löschen?',
            'Zeiteinträge, Einstellungen und Sicherungen auf diesem Gerät werden entfernt. Das lässt sich nicht rückgängig machen.',
            { danger: true, confirmText: 'Weiter' });
        if (!ok) return;

        const txt = await showCustomPrompt('Löschen bestätigen',
            'Tippe LÖSCHEN in Großbuchstaben, um fortzufahren.', '',
            { placeholder: 'LÖSCHEN', confirmText: 'Endgültig löschen' });
        if (txt !== 'LÖSCHEN') {
            showCustomMessage('Abgebrochen', 'Löschvorgang wurde abgebrochen. Die Eingabe stimmte nicht überein.', 'info');
            return;
        }

        // perform deletion
        try {
            clearAppLocalData();
            showCustomMessage('✅ Lokal gelöscht', 'Alle lokalen App-Daten wurden entfernt. Die Seite wird neu geladen.', 'success');
            setTimeout(() => location.reload(), 800);
        } catch (e) {
            console.error('clear local data error', e);
            showCustomMessage('❌ Fehler', 'Beim Löschen der lokalen Daten ist ein Fehler aufgetreten.', 'error');
        }
    }
    
    // Konto endgueltig loeschen (Google-Play-Pflicht). Lokale Daten bleiben —
    // wer auch die loswerden will, hat den Knopf darueber.
    async function confirmAndDeleteAccount() {
        const cs = window.cloudSync;
        if (!cs || !cs.user) {
            showCustomMessage(recL('Kein Konto angemeldet', 'No account signed in'),
                recL('Melde dich zuerst über Cloud Sync an. Ohne Anmeldung gibt es hier kein Konto, das gelöscht werden könnte. Deine Daten liegen dann nur auf diesem Gerät.',
                     'Sign in via Cloud Sync first. Without signing in there is no account to delete. Your data only lives on this device.'), 'info');
            return;
        }
        const ok = await appConfirm(recL('Konto endgültig löschen?', 'Delete account permanently?'),
            recL('Gelöscht werden: deine Anmeldung (' + cs.user.email + '), die verschlüsselte Cloud-Kopie und deine Berichtsheft-Berichte samt Freigaben. Die Daten auf diesem Gerät bleiben erhalten. Das lässt sich nicht rückgängig machen.',
                 'This deletes your login (' + cs.user.email + '), the encrypted cloud copy and your report book entries including approvals. The data on this device stays. This cannot be undone.'),
            { danger: true, confirmText: recL('Weiter', 'Continue') });
        if (!ok) return;
        const wort = recL('LÖSCHEN', 'DELETE');
        const txt = await showCustomPrompt(recL('Löschen bestätigen', 'Confirm deletion'),
            recL('Tippe LÖSCHEN in Großbuchstaben, um dein Konto zu löschen.', 'Type DELETE in capital letters to delete your account.'), '',
            { placeholder: wort, confirmText: recL('Konto löschen', 'Delete account') });
        if (txt !== wort) {
            showCustomMessage(recL('Abgebrochen', 'Cancelled'), recL('Die Eingabe stimmte nicht überein. Dein Konto bleibt bestehen.', 'The input did not match. Your account stays.'), 'info');
            return;
        }
        let r;
        try { r = await cs.kontoLoeschen(); } catch (e) { r = { ok: false, grund: 'fehler' }; }
        if (r.ok) {
            showCustomMessage(recL('Konto gelöscht', 'Account deleted'),
                recL('Dein Konto und deine Cloud-Daten sind gelöscht. Auf diesem Gerät kannst du ohne Konto weiterarbeiten.',
                     'Your account and cloud data have been deleted. You can keep working on this device without an account.'), 'success');
        } else if (r.grund === 'ausbilder') {
            showCustomMessage(recL('Bitte per Mail', 'Please email us'),
                recL('Du hast als Ausbilder Berichte freigegeben oder einen Betrieb mit weiteren Mitgliedern angelegt. Diese Nachweise gehören auch den Azubis, deshalb löschen wir dieses Konto auf Anfrage an info@myworklog.de.',
                     'As a trainer you have approved reports or created a company with other members. Those records also belong to the apprentices, so we delete this account on request to info@myworklog.de.'), 'warning');
        } else {
            showCustomMessage(recL('Nicht gelöscht', 'Not deleted'),
                recL('Das Konto konnte gerade nicht gelöscht werden. Prüf die Verbindung und versuch es noch einmal.',
                     'The account could not be deleted right now. Check your connection and try again.'), 'error');
        }
    }

    /* ===== Backups helper functions (for debugging & restore) ===== */

    // Lokaler i18n-Helfer: Die Backup-Liste wird komplett per JS gebaut und von der
    // statischen /en/-Pipeline nicht erfasst. Bewusst lokal definiert statt aus einer
    // anderen Komponente geliehen (Ladereihenfolge), vgl. p2pL() in p2p-sync.js.
    function recL(de, en) {
        try { return document.documentElement.lang === 'en' ? en : de; } catch (e) { return de; }
    }

    // Im Ernstfall zählt das Alter eines Backups, nicht sein Kalenderdatum.
    function recRelativeAge(ts) {
        if (!ts) return '—';
        var diff = Date.now() - ts;
        if (diff < 0) diff = 0;
        var m = Math.floor(diff / 60000);
        if (m < 1) return recL('gerade eben', 'just now');
        if (m < 60) return recL('vor ' + m + ' Min', m + ' min ago');
        var h = Math.floor(m / 60);
        if (h < 24) return recL('vor ' + h + ' Std', h + 'h ago');
        var d = Math.floor(h / 24);
        return recL('vor ' + d + ' Tag' + (d === 1 ? '' : 'en'), d + 'd ago');
    }

    function renderBackupsList(selectedTs) {
        const list = document.getElementById('recoveryBackupsList');
        const preview = document.getElementById('recoveryPreview');
        if (!list || !preview) return;
        const backups = JSON.parse(localStorage.getItem('tg_pro_data_backups') || '[]').reverse();
        const current = data.entries || [];
        document.getElementById('recoveryBackupCount').textContent = backups.length;
        document.querySelectorAll('.recovery-tools button:not(:first-child)').forEach(btn => {
            btn.disabled = !backups.length;
        });
        preview.hidden = !backups.length;
        list.onchange = null;
        list.scrollTop = 0;
        if (!backups.length) {
            preview.replaceChildren();
            list.innerHTML = `<div class="recovery-empty">${mwlIcon('database', 30)}
                <strong>${recL('Noch keine Backups', 'No backups yet')}</strong>
                ${recL('Beim Speichern erstellt MyWorkLog automatisch ein Backup.', 'MyWorkLog creates a backup when you save.')}</div>`;
            return;
        }

        const date = new Intl.DateTimeFormat(mwlLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
        const time = new Intl.DateTimeFormat(mwlLocale(), { timeStyle: 'medium' });
        const selected = Math.max(0, backups.findIndex(b => b.ts === selectedTs));
        list.innerHTML = backups.map((b, i) => {
            const ts = Number(b.ts);
            const count = b.data?.entries?.length;
            const delta = Number.isInteger(count) ? count - current.length : 0;
            return `<label class="recovery-row">
                <input type="radio" name="recoverySnapshot" value="${i}" ${i === selected ? 'checked' : ''}>
                <span><strong>${time.format(ts)}</strong>
                    ${i === 0 ? '<small>' + recL('Neuestes', 'Latest') + '</small>' : ''}
                    <span class="recovery-date">${date.format(ts)}</span>
                </span>
                <span class="recovery-age">${recRelativeAge(ts)}
                    ${delta ? '<b>' + (delta > 0 ? '+' : '') + delta + ' ' + recL('Eintr.', 'entries') + '</b>' : ''}
                </span>
            </label>`;
        }).join('');

        function showPreview(index) {
            const backup = backups[index];
            const ts = Number(backup.ts);
            const entries = backup.data?.entries;
            // Wie mergeBackup nach ID vergleichen. Gleiche Anzahl bedeutet nicht gleicher Inhalt.
            const ids = new Set(current.map(entry => entry.id));
            const before = ids.size;
            if (Array.isArray(entries)) entries.forEach(entry => ids.add(entry.id));
            const missing = ids.size - before;
            const stamp = date.format(ts) + ', ' + time.format(ts);
            const restore = recL('Wiederherstellen', 'Restore');
            preview.innerHTML = `
                <div class="recovery-compare" aria-live="polite">
                    <div class="recovery-stamp">${mwlIcon('clock', 17)}${stamp}</div>
                    <div class="recovery-counts">
                        <span><strong>${Array.isArray(entries) ? entries.length : '—'}</strong>${recL('Einträge im Backup', 'Backup entries')}</span>
                        <span><strong>${current.length}</strong>${recL('Einträge aktuell', 'Current entries')}</span>
                    </div>
                </div>
                <button type="button" class="recovery-action recovery-restore">
                    ${mwlIcon('history', 20)}<span><strong>${restore}</strong>
                    ${recL('Ersetzt den aktuellen Datenstand.', 'Replaces your current data.')}</span>
                </button>
                <button type="button" class="recovery-action recovery-merge" ${missing ? '' : 'disabled'}>
                    ${mwlIcon('plus', 20)}<span><strong>${recL('Ergänzen', 'Merge')}</strong>
                    ${missing ? recL('Nur fehlende Einträge hinzufügen (' + missing + ')', 'Add missing entries only (' + missing + ')')
                        : recL('Keine fehlenden Einträge', 'No missing entries')}</span>
                </button>
                <button type="button" class="recovery-download">${mwlIcon('download', 16)}
                    ${recL('Als JSON herunterladen', 'Download as JSON')}</button>`;
            preview.querySelector('.recovery-restore').onclick = () => showCustomConfirm(
                recL('Backup wiederherstellen?', 'Restore backup?'),
                recL('Deine aktuellen Daten werden durch den Stand vom ' + stamp + ' ersetzt.',
                     'Your current data will be replaced with the backup from ' + stamp + '.'),
                () => restoreBackup(ts), () => preview.querySelector('.recovery-restore').focus(),
                { confirmText: restore, cancelText: recL('Abbrechen', 'Cancel') }
            );
            preview.querySelector('.recovery-merge').onclick = () => mergeBackup(ts);
            preview.querySelector('.recovery-download').onclick = () => downloadBackup(ts);
        }

        list.onchange = event => showPreview(Number(event.target.value));
        showPreview(selected);
        if (selected) list.querySelector(':checked').scrollIntoView({ block: 'nearest' });
    }

    function restoreBackup(ts) {
        const backups = JSON.parse(localStorage.getItem('tg_pro_data_backups') || '[]');
        const b = backups.find(x => x.ts === ts);
        if(!b) return showCustomMessage('❌ Fehler', 'Backup nicht gefunden.', 'error');
        localStorage.setItem('tg_pro_data', JSON.stringify(b.data));
        if (typeof mwlEvent === 'function') mwlEvent('backup', { aktion: 'lokal_wiederhergestellt' });
        showCustomMessage('✅ Wiederhergestellt', 'Backup wurde auf diese Sitzung angewendet. Die Seite wird neu geladen.', 'success');
        setTimeout(() => location.reload(), 800);
    }

    function mergeBackup(ts) {
        const backups = JSON.parse(localStorage.getItem('tg_pro_data_backups') || '[]');
        const b = backups.find(x => x.ts === ts);
        if(!b) return showCustomMessage('❌ Fehler', 'Backup nicht gefunden.', 'error');

        const incoming = b.data.entries || [];
        let added = 0;
        incoming.forEach(entry => {
            const i = data.entries.findIndex(e => e.id === entry.id);
            if(i < 0 && !autoFeiertagGeloescht(entry)) {
                data.entries.push(entry);
                added++;
            } else if(i >= 0 && istAutoFeiertag(data.entries[i]) && !istAutoFeiertag(entry)) {
                data.entries[i] = entry;   // im Backup schon bearbeitet, hier nur der automatische
                added++;
            }
        });
        if(added > 0) {
            data.entries.sort((a,b) => new Date(b.date) - new Date(a.date));
            save();
            renderLists();
            renderBackupsList(ts);
            document.querySelector('#recoveryBackupsList :checked')?.focus();
            if (typeof mwlEvent === 'function') mwlEvent('backup', { aktion: 'lokal_zusammengefuehrt' });
            showCustomMessage('✅ Merge abgeschlossen', `${added} Einträge hinzugefügt.`, 'success');
        } else {
            showCustomMessage('ℹ️ Kein Merge nötig', 'Alle Einträge waren bereits vorhanden.', 'info');
        }
    }

    function openRecoveryModal() {
        const modal = document.getElementById('recoveryModal');
        if(!modal) return;
        modal._opener = document.activeElement;
        modal.classList.add('active');
        renderBackupsList();
        initRecoveryDragDrop();
        modal.querySelector('.recovery-body').scrollTop = 0;
        modal.querySelector('.recovery-close-btn').focus();
        modal.onkeydown = event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                closeRecoveryModal();
            }
            if (event.key !== 'Tab') return;
            const controls = [...modal.querySelectorAll('button:enabled, input:checked')].filter(el => el.offsetWidth);
            const first = controls[0], last = controls[controls.length - 1];
            if (event.target === (event.shiftKey ? first : last)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        };
    }

    function closeRecoveryModal() {
        const modal = document.getElementById('recoveryModal');
        if(!modal) return;
        modal.classList.remove('active');
        resetRecoveryImport();
        modal._opener?.focus();
    }

    // Drag & Drop for Recovery import zone
    function initRecoveryDragDrop() {
        const zone = document.getElementById('recoveryDropZone');
        if (!zone || zone._dragInited) return;
        zone._dragInited = true;
        ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => {
            e.preventDefault(); e.stopPropagation();
            zone.classList.add('drag-over');
        }));
        ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => {
            e.preventDefault(); e.stopPropagation();
            zone.classList.remove('drag-over');
        }));
        zone.addEventListener('drop', e => {
            const file = e.dataTransfer.files && e.dataTransfer.files[0];
            if (file && file.name.toLowerCase().endsWith('.json')) {
                // Reuse existing import handler
                const fakeEvent = { target: { files: [file] } };
                handleRecoveryImport(fakeEvent);
            } else {
                resetRecoveryImport();
                showCustomMessage(recL('Dateiformat', 'File type'), recL('Bitte eine JSON-Datei auswählen.', 'Choose a JSON file.'), 'error');
            }
        });
    }

    let recoveryReader = null;
    function resetRecoveryImport() {
        recoveryReader?.abort();
        recoveryReader = null;
        window.pendingRecoveryImport = null;
        document.getElementById('recoveryImportFile').value = '';
        document.getElementById('recoveryImportActions').style.display = 'none';
    }

    function handleRecoveryImport(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        const actions = document.getElementById('recoveryImportActions');
        const info = document.getElementById('recoveryImportInfo');
        // Bei schneller Neuauswahl darf der vorige Lesevorgang die Vorschau nicht ersetzen.
        resetRecoveryImport();
        const reader = recoveryReader = new FileReader();
        reader.onerror = () => showCustomMessage(recL('Lesefehler', 'Read error'),
            recL('Die Datei konnte nicht gelesen werden.', 'Could not read the file.'), 'error');
        reader.onload = () => {
            try {
                const parsed = JSON.parse(reader.result);
                const full = parsed?._backupVersion === 2 && parsed._localStorage;
                if (full && (typeof full !== 'object' || Array.isArray(full) || !Object.keys(full).length)) throw new Error();
                const state = full ? JSON.parse(full.tg_pro_data || '{}') : parsed;
                if ((!full || full.tg_pro_data) && !Array.isArray(state?.entries)) throw new Error();
                if (!full && !state.settings) throw new Error();
                const count = state.entries?.length || 0;
                const unit = count === 1 ? recL('Eintrag', 'entry') : recL('Einträge', 'entries');
                info.textContent = file.name + ' · ' + (full ? 'V2' : 'Legacy') + ' · ' + count + ' ' + unit;
                window.pendingRecoveryImport = parsed;
                actions.style.display = 'flex';
                actions.scrollIntoView({ block: 'nearest' });
            } catch {
                showCustomMessage(recL('Ungültiges Backup', 'Invalid backup'),
                    recL('Wähle ein einzelnes JSON-Backup im V2- oder Legacy-Format.',
                         'Choose a single V2 or legacy JSON backup.'), 'error');
            }
        };
        reader.readAsText(file);
    }

    function finalizeRecoveryImport() {
        if(!window.pendingRecoveryImport) return showCustomMessage('ℹ️ Kein Import', 'Bitte zuerst eine Datei auswählen (Import Backup).', 'info');
        try {
            restoreFullBackup(window.pendingRecoveryImport);
            showCustomMessage('✅ Import angewendet', 'Backup wiederhergestellt. Die Seite lädt neu.', 'success');
            setTimeout(() => location.reload(), 800);
        } catch (e) {
            console.error('Finalize import failed', e);
            showCustomMessage('❌ Fehler', 'Import fehlgeschlagen: ' + e.message, 'error');
        }
    }

    function downloadBackup(ts) {
        const backups = JSON.parse(localStorage.getItem('tg_pro_data_backups') || '[]');
        const b = backups.find(x => x.ts === ts);
        if(!b) return showCustomMessage('❌ Fehler', 'Backup nicht gefunden.', 'error');
        const blob = new Blob([JSON.stringify(b.data, null, 2)], {type: 'application/json'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `tg_pro_data_backup_${ts}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    }

    function downloadAllBackups() {
        const backups = JSON.parse(localStorage.getItem('tg_pro_data_backups') || '[]');
        if(backups.length === 0) return showCustomMessage('ℹ️ Keine Backups', 'Es wurden noch keine Backups erstellt.', 'info');
        const blob = new Blob([JSON.stringify(backups, null, 2)], {type: 'application/json'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `tg_pro_data_backups_${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    }

    function clearOldBackups() {
        showCustomConfirm(
            'Alle Backups löschen?',
            'Die gespeicherten Stände werden endgültig entfernt. Deine aktuellen Einträge bleiben unberührt.',
            function () {
                localStorage.removeItem('tg_pro_data_backups');
                renderBackupsList();
                document.getElementById('recoveryDropZone').focus();
                showCustomMessage('🧹 Gelöscht', 'Alle Backups wurden entfernt.', 'success');
            },
            () => document.querySelector('.recovery-tools .danger').focus()
        );
    }

    // Load data from tg_pro_data in localStorage and apply to current session
    function loadLocalData() {
        const raw = localStorage.getItem('tg_pro_data');
        if(!raw) return showCustomMessage('ℹ️ Keine Daten', 'Kein `tg_pro_data` im localStorage gefunden.', 'info');

        showCustomConfirm(
            'Gespeicherte Daten neu laden?',
            'Die aktuelle Sitzung wird durch den gespeicherten Stand ersetzt. Nicht gespeicherte Änderungen gehen dabei verloren.',
            function () {
                applyLocalData(raw);
                renderBackupsList();
                document.querySelector('.recovery-tools button').focus();
            },
            () => document.querySelector('.recovery-tools button').focus()
        );
    }

    function applyLocalData(raw) {
        try {
            const parsed = JSON.parse(raw);
            if(!parsed || typeof parsed !== 'object') throw new Error('Ungültiges Format');

            // Apply defaults similar to startup rehydration
            applyDataDefaults(parsed);

            // Replace runtime data
            data = parsed;
            // Recompute any derived values
            data.entries = data.entries || [];
            data.trash = data.trash || [];
            data.settings = data.settings || {};

            // Ensure order and indices
            data.entries.sort((a,b) => new Date(b.date) - new Date(a.date));

            // Refresh UI
            updateUI();
            renderLists();
            if (window.mwlOrdner) mwlOrdner.stand();
            try { if (typeof renderPerformanceView === 'function') renderPerformanceView(calculatePerformanceData(), calculateDeepPerformanceData()); } catch(e) {}
            try { if (document.getElementById('view-history').classList.contains('active') && typeof renderHistoryView === 'function') renderHistoryView(); } catch(e) {}
            try { if (document.getElementById('view-goals').classList.contains('active')) renderGoalsView(); } catch(e) {}

            showCustomMessage('✅ Geladen', 'Daten aus localStorage wurden geladen und angezeigt.', 'success');
        } catch (e) {
            console.error('Load local data failed', e);
            showCustomMessage('❌ Fehler', 'Fehler beim Laden der Daten. Siehe Konsole.', 'error');
        }
    }

    function applyDataDefaults(d) {
        if(!d.settings) d.settings = {};
        if(!Array.isArray(d.settings.hours)) d.settings.hours = [0,8.75,8.75,8.75,8.75,4.5,0];
        if(!d.settings.break) d.settings.break = {thresh:6, min:[0, 15, 30, 30, 30, 30, 0]};
        if(!Array.isArray(d.trash)) d.trash = [];
        if (typeof d.settings.trashAutoEmptyDays === 'undefined') d.settings.trashAutoEmptyDays = 30;
        if(!Array.isArray(d.settings.break.min)) {
            const oldBreakMin = d.settings.break.min || 30;
            d.settings.break.min = [0, oldBreakMin, oldBreakMin, oldBreakMin, oldBreakMin, 15, 0];
        }
        if(!d.settings.vacation) d.settings.vacation = {total:30, used:0, usedManual:0, mode:'days'};
        if(typeof d.settings.vacation.mode === 'undefined') d.settings.vacation.mode = 'days';
        if(!Array.isArray(d.settings.projects)) d.settings.projects = [];
        if(!d.settings.ihk) d.settings.ihk = {start: '', end: '', exam_zwischen: '', note_zwischen: '', note_abschluss: ''};
        scNormalizeSchool(d.settings);   // Berufsschule je Lehrjahr, Altbestand heben (school.js)
        if(!d.settings.goals) d.settings.goals = [];
        if (typeof d.settings.shortcutsEnabled === 'undefined') d.settings.shortcutsEnabled = false;
        if(!Array.isArray(d.entries)) d.entries = [];
        if(!Array.isArray(d.customEntryTypes)) d.customEntryTypes = [];
        if(!Array.isArray(d.customFields)) d.customFields = [];
    }
