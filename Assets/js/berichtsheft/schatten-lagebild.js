// ═══ SCHATTEN-LAGEBILD MODULE ═══
//
// Alles, was NEBEN der Zeitleiste steht: Lagebild (Zahlen, Fristen,
// Sicherung), Schnellerfassung, Auswahl fuer den Export, Sicherheitszentrale
// und der einmalige Sicherheitshinweis nach dem Update.
//
// Laedt NACH schatten-berichtsheft.js und benutzt dessen Globals (entries,
// vaultMeta, vaultJournal, derivedKey, L, escapeHtml …). Diese Datei legt
// keine Funktion an, die es dort schon gibt — „zuletzt geladene gewinnt"
// waere hier eine Falle.

const exportSelection = new Set();

// ─── Schnellerfassung ───────────────────────────────────
// Ein Satz, Enter, fertig. Gedacht fuer den Moment direkt danach, auf der
// Toilette oder in der Pause: wer erst Kategorie, Schweregrad und Zeitbezug
// waehlen muss, schreibt es sonst gar nicht auf. Gespeichert wird als
// „Notiz" mit beiden Zeitstempeln auf JETZT — ergaenzen kann man spaeter.
async function quickCapture(ev) {
    if (ev) ev.preventDefault();
    if (!derivedKey) return;
    const inp = document.getElementById('quickCaptureInput');
    const text = (inp.value || '').trim();
    if (!text) { inp.focus(); return; }

    const now = new Date();
    const iso = now.toISOString();
    const entry = {
        id: crypto.randomUUID(),
        date: isoLocalDate(iso),
        time: isoLocalTime(iso),
        severity: 'note',
        category: 'other',
        text: text,
        witnesses: [],
        attachments: [],
        status: 'open',
        details: {},
        history: [],
        createdAt: iso,
        updatedAt: iso,
    };
    entry.contentHash = await contentFingerprint(entry);

    const beforeEntries = entries.slice();
    const beforeJournal = vaultJournal.slice();
    entries.push(entry);
    await journalRecord('create', entry);
    try {
        await saveVault();
    } catch (e) {
        entries = beforeEntries;
        vaultJournal = beforeJournal;
        showToast(L('Speichern fehlgeschlagen — exportiere zur Sicherheit ein Backup',
                    'Saving failed — export a backup to be safe'), 'error');
        return;
    }
    inp.value = '';
    renderEntries();
    updateStats();
    showToast(L('Notiz verschlüsselt gespeichert — Kategorie und Schweregrad kannst du später ergänzen',
                'Note saved encrypted — you can add category and severity later'), 'success');
}

// ─── Auswahl fuer den Export ────────────────────────────
// Fuer das Gespraech mit der IHK zaehlen oft nur fuenf von vierzig
// Eintraegen. Die Auswahl lebt nur im Arbeitsspeicher und faellt beim
// Sperren weg (wipeUnlockedState) — sie ist ein Arbeitsschritt, kein Inhalt.
function toggleExportPick(input) {
    const card = input.closest('[data-id]');
    if (!card) return;
    const id = card.dataset.id;
    if (input.checked) exportSelection.add(id); else exportSelection.delete(id);
    card.classList.toggle('is-picked', input.checked);
    renderSelectionBar();
}

function clearExportPicks() {
    exportSelection.clear();
    document.querySelectorAll('.entry-card.is-picked').forEach(c => {
        c.classList.remove('is-picked');
        const cb = c.querySelector('.entry-pick input');
        if (cb) cb.checked = false;
    });
    renderSelectionBar();
}

function renderSelectionBar() {
    const bar = document.getElementById('selectionBar');
    if (!bar) return;
    // Ids, die es nicht mehr gibt (geloescht, anderer Tresor), fliegen raus.
    const known = new Set(entries.map(e => e.id));
    [...exportSelection].forEach(id => { if (!known.has(id)) exportSelection.delete(id); });
    const n = exportSelection.size;
    bar.hidden = n === 0;
    const cnt = document.getElementById('selectionCount');
    if (cnt) cnt.textContent = n === 1 ? L('1 Eintrag ausgewählt', '1 entry selected') : L(n + ' Einträge ausgewählt', n + ' entries selected');
}

// ─── Lagebild ───────────────────────────────────────────
function lbNumber(v) {
    const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return isFinite(n) && n > 0 ? n : 0;
}

function lbHours(h) {
    const r = Math.round(h * 10) / 10;
    return r.toLocaleString(mwlLocale(), { maximumFractionDigits: 1 }) + L(' Std', ' h');
}

function lbRelative(iso) {
    const t = Date.parse(iso || '');
    if (!t) return '';
    const days = Math.floor((Date.now() - t) / 86400000);
    if (days <= 0) return L('heute', 'today');
    if (days === 1) return L('gestern', 'yesterday');
    if (days < 60) return L('vor ' + days + ' Tagen', days + ' days ago');
    return L('vor ' + Math.round(days / 30) + ' Monaten', Math.round(days / 30) + ' months ago');
}

// § 15 Abs. 4 AGG: Ansprueche wegen einer Benachteiligung muessen innerhalb
// von zwei Monaten SCHRIFTLICH geltend gemacht werden; die Frist beginnt mit
// der Kenntnis. Monatsende nach § 188 Abs. 3 BGB: fehlt der Tag im Zielmonat,
// endet die Frist am letzten Tag dieses Monats. Wochenend-Verschiebung
// (§ 193 BGB) und abweichende Tarifvertraege rechnen wir NICHT — deshalb
// steht in der Oberflaeche „etwa" und der Hinweis, das pruefen zu lassen.
function aggDeadline(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return null;
    const y = d.getFullYear(), m = d.getMonth() + 2, day = d.getDate();
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, last));
}

function deadlineItems() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return entries
        .filter(e => e.category === 'discrimination')
        .map(e => {
            // Bevorzugt der Tag des Vorfalls: Kenntnis und Vorfall fallen
            // meist zusammen. Fehlt er, der Tag der Niederschrift.
            const base = e.date || isoLocalDate(e.createdAt);
            const end = aggDeadline(base);
            if (!end) return null;
            const days = Math.round((end - today) / 86400000);
            return { e, base, end, days };
        })
        .filter(Boolean)
        // Abgelaufene nur noch einen Monat zeigen — danach ist die Zeile
        // Rauschen, der Eintrag selbst bleibt ja.
        .filter(x => x.days >= -31)
        .sort((a, b) => a.end - b.end)
        .slice(0, 4);
}

function renderLagebild() {
    const box = document.getElementById('lagebildBody');
    if (!box) return;

    const unresolved = entries.filter(e => (e.status || 'open') !== 'resolved').length;
    const openEl = document.getElementById('statOpen');
    if (openEl) {
        openEl.textContent = unresolved;
        openEl.toggleAttribute('data-zero', unresolved === 0);
    }

    const blocks = [];

    // Ueberstunden und ausgefallene Pausen: die zwei Zahlen, nach denen bei
    // einer Beschwerde als Erstes gefragt wird — und die sich aufsummieren.
    const overtime = entries.filter(e => e.category === 'overtime');
    const otHours = overtime.reduce((s, e) => s + lbNumber(e.details && e.details.hours), 0);
    const otNoComp = overtime.filter(e => e.details && e.details.compensationPromised !== 'yes')
        .reduce((s, e) => s + lbNumber(e.details && e.details.hours), 0);
    const breaks = entries.filter(e => e.category === 'breaks');
    const breakMin = breaks.reduce((s, e) => s + lbNumber(e.details && e.details.minutesLost), 0);
    if (otHours > 0 || breakMin > 0) {
        let rows = '';
        if (otHours > 0) {
            rows += '<div class="lb-figure"><span class="lb-figure-val">' + lbHours(otHours) + '</span>' +
                '<span class="lb-figure-lbl">' + L('Überstunden in ', 'overtime in ') + overtime.length + (overtime.length === 1 ? L(' Eintrag', ' entry') : L(' Einträgen', ' entries')) + '</span></div>';
            if (otNoComp > 0 && otNoComp < otHours) {
                rows += '<div class="lb-figure is-sub"><span class="lb-figure-val">' + lbHours(otNoComp) + '</span>' +
                    '<span class="lb-figure-lbl">' + L('davon ohne zugesagten Ausgleich', 'of which without promised compensation') + '</span></div>';
            }
        }
        if (breakMin > 0) {
            rows += '<div class="lb-figure"><span class="lb-figure-val">' + fmtDuration(breakMin) + '</span>' +
                '<span class="lb-figure-lbl">' + L('ausgefallene Pausen', 'breaks lost') + '</span></div>';
        }
        blocks.push('<section class="lb-block"><h3 class="lb-h">' + L('Arbeitszeit', 'Working time') + '</h3>' + rows +
            '<p class="lb-note">' + L('Summe der Stunden, die du bei den Einträgen angegeben hast.', 'Sum of the hours you entered on the entries.') + '</p></section>');
    }

    // Fristen
    const dl = deadlineItems();
    if (dl.length) {
        const fmt = d => d.toLocaleDateString(mwlLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
        const items = dl.map(x => {
            const state = x.days < 0 ? 'is-past' : (x.days <= 14 ? 'is-soon' : '');
            const when = x.days < 0 ? L('abgelaufen am ', 'expired on ') + fmt(x.end)
                : (x.days === 0 ? L('endet heute', 'ends today') : L('endet etwa am ', 'ends around ') + fmt(x.end) + L(' (in ' + x.days + ' Tagen)', ' (in ' + x.days + ' days)'));
            return '<li class="lb-deadline ' + state + '"><span class="lb-deadline-when">' + when + '</span>' +
                '<span class="lb-deadline-what">' + L('Benachteiligung vom ', 'Discrimination on ') + formatDate(x.base) + '</span></li>';
        }).join('');
        blocks.push('<section class="lb-block"><h3 class="lb-h">' + L('Fristen', 'Deadlines') + '</h3>' +
            '<ul class="lb-deadlines" id="deadlineList">' + items + '</ul>' +
            '<p class="lb-note">' + L('Ansprüche nach dem AGG musst du innerhalb von zwei Monaten schriftlich geltend machen (§ 15 Abs. 4 AGG), gerechnet ab dem Tag, an dem du davon erfahren hast. Tarifverträge können anderes regeln. Lass die Frist von der JAV, der Gewerkschaft oder einer Beratungsstelle prüfen.',
                                      'Claims under the German AGG must be made in writing within two months (§ 15(4) AGG), counted from the day you learned of it. Collective agreements may differ. Have the deadline checked by your youth representatives, a union or an advice centre.') + '</p></section>');
    }

    // Sicherung + Chronik + Sperre: der Zustand, den man VOR dem Ernstfall
    // kennen muss. Eine Zeile je Frage, jeweils mit dem Knopf, der sie loest.
    const local = vaultMeta && vaultMeta.lastBackupAt;
    const drive = window.SchattenDrive && window.SchattenDrive.isConfigured() ? window.SchattenDrive.lastBackupAt() : '';
    const lastBackup = [local, drive].filter(Boolean).sort().pop() || '';
    const changedSince = lastBackup && vaultMeta && vaultMeta.updatedAt && Date.parse(vaultMeta.updatedAt) > Date.parse(lastBackup);
    // Ein leerer Tresor hat nichts zu sichern — keine Warnfarbe ohne Anlass.
    const stale = entries.length > 0 && (!lastBackup || (changedSince && Date.now() - Date.parse(lastBackup) > 14 * 86400000));
    const backupTxt = lastBackup
        ? L('Letzte Sicherung ', 'Last backup ') + lbRelative(lastBackup) + (changedSince ? L(', seitdem geändert', ', changed since') : '')
        : L('Noch keine Sicherung', 'No backup yet');
    const head = vaultJournal.length ? vaultJournal[vaultJournal.length - 1].hash || '' : '';
    const prefs = lockPrefs();
    blocks.push('<section class="lb-block lb-safety"><h3 class="lb-h">' + L('Sicherheit', 'Security') + '</h3>' +
        '<div class="lb-row' + (stale ? ' is-warn' : '') + '"><span class="lb-row-txt">' + backupTxt + '</span>' +
            '<button type="button" class="lb-link" onclick="exportBackup()">' + L('Sichern', 'Back up') + '</button></div>' +
        '<div class="lb-row"><span class="lb-row-txt">' +
            (vaultJournal.length
                ? L('Chronik: ', 'Chain: ') + vaultJournal.length + (vaultJournal.length === 1 ? L(' Ereignis', ' event') : L(' Ereignisse', ' events')) +
                  (head ? ' <span class="lb-mono">' + escapeHtml(head.slice(0, 8)) + '</span>' : '')
                : L('Chronik beginnt mit dem nächsten Eintrag', 'Chain starts with the next entry')) + '</span>' +
            '<button type="button" class="lb-link" onclick="openJournalModal()">' + L('Prüfen', 'Verify') + '</button></div>' +
        '<div class="lb-row"><span class="lb-row-txt">' + L('Sperrt nach ', 'Locks after ') + prefs.minutes + L(' Min', ' min') +
            (prefs.onHide ? L(' und beim Verlassen', ' and when you leave') : '') + '</span>' +
            '<button type="button" class="lb-link" onclick="openSecurityCenter()">' + L('Einstellen', 'Settings') + '</button></div>' +
    '</section>');

    box.innerHTML = blocks.join('');
}

// Auf schmalen Bildschirmen steht das Lagebild ueber der Zeitleiste; nur
// Zaehler und Verteilung sind offen, der Rest klappt auf Wunsch auf — sonst
// scrollt man am Handy an drei Bloecken vorbei, bevor der erste Eintrag kommt.
function toggleLagebild(btn) {
    const aside = document.getElementById('lagebild');
    const open = !aside.classList.contains('is-open');
    aside.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
}

// ─── Sicherheitshinweis nach dem Update ─────────────────
function renderSecurityNotice() {
    const el = document.getElementById('securityNotice');
    if (!el) return;
    if (!vaultMeta || vaultMeta.notice !== 'pwhash') { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML =
        '<div class="sec-notice-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg></div>' +
        '<div class="sec-notice-txt">' +
            '<strong>' + L('Dein Tresor ist jetzt besser geschützt.', 'Your vault is now better protected.') + '</strong>' +
            '<p>' + L('Frühere Versionen haben neben dem Tresor einen schwach geschützten Prüfwert deines Passworts gespeichert. Er ist jetzt entfernt, auf diesem Gerät und in einer Cloud-Kopie. Dateinamen und Vorschaubilder deiner Beweismittel sind jetzt ebenfalls verschlüsselt.',
                      'Earlier versions stored a weakly protected check value of your password next to the vault. It has now been removed, on this device and in any cloud copy. File names and preview images of your evidence are now encrypted as well.') + '</p>' +
            '<p>' + L('Backup-Dateien von vor heute enthalten den alten Wert noch. Leg ein neues Backup an und lösch die alten. War dein Passwort kurz oder ein bekanntes Wort, ändere es.',
                      'Backup files from before today still contain the old value. Create a new backup and delete the old ones. If your password was short or a common word, change it.') + '</p>' +
            '<div class="sec-notice-actions">' +
                '<button type="button" class="btn btn-sm btn-cta" onclick="exportBackup()">' + L('Neues Backup', 'New backup') + '</button>' +
                '<button type="button" class="btn btn-sm" onclick="openChangePasswordModal()">' + L('Passwort ändern', 'Change password') + '</button>' +
                '<a class="btn btn-sm" href="' + L('', '/en') + '/schatten-berichtsheft/sicherheit/#aenderungen" target="_blank" rel="noopener" data-hold-lock>' + L('Was geändert wurde', 'What changed') + '</a>' +
                '<button type="button" class="btn btn-sm sec-notice-close" onclick="dismissSecurityNotice()">' + L('Verstanden', 'Got it') + '</button>' +
            '</div>' +
        '</div>';
}

async function dismissSecurityNotice() {
    if (vaultMeta) {
        delete vaultMeta.notice;
        try { await vsPutMeta(vaultMeta); } catch (e) { /* zeigt sich dann beim naechsten Entsperren erneut */ }
    }
    renderSecurityNotice();
}

// ─── Sicherheitszentrale ────────────────────────────────
function openSecurityCenter() {
    const menu = document.getElementById('vaultMenu');
    if (menu) menu.classList.remove('open');
    renderSecurityCenter();
    openModal('securityModal');
}

function renderSecurityCenter() {
    const p = lockPrefs();
    document.querySelectorAll('[data-lock-min]').forEach(b => {
        const on = Number(b.dataset.lockMin) === p.minutes;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
    });
    const hide = document.getElementById('prefLockOnHide');
    if (hide) hide.checked = p.onHide;
    const title = document.getElementById('prefNeutralTitle');
    if (title) title.checked = p.neutralTitle;

    const flows = document.getElementById('secFlows');
    if (!flows) return;
    const cloudOn = typeof isVaultCloudSyncOn === 'function' && isVaultCloudSyncOn();
    const kiOn = typeof kiStatus !== 'undefined' && kiStatus === 'an';
    const D = window.SchattenDrive;
    const driveOn = !!(D && D.isConfigured());
    const driveAt = driveOn ? D.lastBackupAt() : '';
    const row = (on, name, txt) =>
        '<li class="sec-flow' + (on ? ' is-on' : '') + '"><span class="sec-flow-state">' + (on ? L('An', 'On') : L('Aus', 'Off')) + '</span>' +
        '<span class="sec-flow-name">' + name + '</span><span class="sec-flow-txt">' + txt + '</span></li>';
    flows.innerHTML =
        '<li class="sec-flow is-on is-fixed"><span class="sec-flow-state">' + L('Immer', 'Always') + '</span>' +
            '<span class="sec-flow-name">' + L('Dieses Gerät', 'This device') + '</span>' +
            '<span class="sec-flow-txt">' + L('Einträge, Dateien und Chronik liegen verschlüsselt im Speicher dieses Browsers.', 'Entries, files and chain are stored encrypted in this browser.') + '</span></li>' +
        row(cloudOn, L('Cloud-Freigabe', 'Cloud sharing'), cloudOn
            ? L('Der verschlüsselte Tresor liegt zusätzlich bei Supabase (EU). Ohne dein Passwort ist er dort nicht lesbar. Anhänge bleiben auf dem Gerät.', 'The encrypted vault is also stored at Supabase (EU). Without your password it cannot be read there. Attachments stay on the device.')
            : L('Nichts verlässt dieses Gerät über die Cloud.', 'Nothing leaves this device through the cloud.')) +
        row(kiOn, L('KI-Assistent', 'AI assistant'), kiOn ? kiFlussText() : L('Kein Assistent ist verbunden.', 'No assistant is connected.')) +
        row(driveOn, 'Google Drive', driveOn
            ? L('Verschlüsselte Sicherungen in deinem Drive', 'Encrypted backups in your Drive') + (driveAt ? L(', zuletzt ', ', last ') + lbRelative(driveAt) : '') + '.'
            : L('Keine Sicherung in Google Drive.', 'No backup in Google Drive.'));
}

// Was der Assistent darf, in einem Satz — mit erweiterten Rechten steht hier
// auch, dass eine lesbare Kopie den Tresor verlaesst (nur fuer den KI-Server).
function kiFlussText() {
    const r = typeof kiRechteAktiv === 'function' && kiRechteAktiv() ? kiRechte : null;
    if (!r) return L('Ein KI-Assistent kann dir Einträge einwerfen. Lesen, ändern oder löschen kann er nicht.', 'An AI assistant can drop entries into your vault. It cannot read, change or delete anything.');
    const darf = [r.lesen && L('lesen', 'read'), r.aendern && L('ändern', 'change'), r.loeschen && L('löschen', 'delete')].filter(Boolean).join(L(', ', ', '));
    return L('Dein Assistent darf bis ', 'Your assistant may ') + (L('', darf + ' until ')) + kiZeit(r.bis) + L(' ' + darf + '.', '.') +
        (r.lesen ? L(' Dafür liegt eine verschlüsselte Lesekopie auf dem Server, die nur der KI-Server von MyWorkLog öffnen kann. Anhänge sind nie dabei.',
                     ' For this an encrypted reading copy is stored on the server that only MyWorkLog\'s AI server can open. Attachments are never included.') : '');
}

function setLockMinutes(btn) {
    saveLockPrefs({ minutes: Number(btn.dataset.lockMin) });
    renderSecurityCenter();
    renderLagebild();
}

function setLockPref(key, value) {
    const patch = {};
    patch[key] = !!value;
    saveLockPrefs(patch);
    renderSecurityCenter();
    renderLagebild();
}

// Neutraler Titel gilt schon auf dem Sperrbildschirm — er soll ja gerade
// dann nichts verraten, wenn der Tab offen herumsteht.
applyNeutralTitle();
