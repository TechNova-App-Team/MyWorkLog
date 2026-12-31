// ═══ BH-UI-HELFER ═══
// Entwurfs-Autospeicher, Abteilungs-Vorschlaege, Konfetti,
// Theme-Umschalter, Toasts, Speicher-Anzeige.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// AUTO-SAVE DRAFTS
// ═══════════════════════════════════════

// true, waehrend bh-ki.js Wochen ueber das Formular anlegt: ein eigener Entwurf des Nutzers darf dabei
// weder angeboten noch geloescht werden.
let bhEntwurfSchonen = false;

function saveDraft() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    const draft = {
        year: document.getElementById('reportYear').value,
        week: document.getElementById('reportWeek').value,
        dateFrom: document.getElementById('reportDateFrom').value,
        dateTo: document.getElementById('reportDateTo').value,
        department: document.getElementById('reportDepartment').value,
        activities: document.getElementById('reportActivities').value,
        instruction: document.getElementById('reportInstruction').value,
        school: document.getElementById('reportSchool').value,
        hours: document.getElementById('reportHours').value,
        status: document.getElementById('reportStatus').value,
        papierAm: document.getElementById('reportPapierAm').value,
        mode: currentMode,
        dailyActivities: currentMode === 'daily' ? getDailyActivitiesFromForm() : null,
        dailyHours: currentMode === 'daily' ? getDailyHoursFromForm() : null,
        dailySchool: currentMode === 'daily' ? getDailySchoolFromForm() : null,
        savedAt: Date.now()
    };
    // Ein vorbelegter Feiertag allein ist kein Entwurf, den man wiederherstellen müsste.
    document.querySelectorAll('.daily-textarea').forEach(ta => { if (draft.dailyActivities && bhNurFeiertag(ta)) draft.dailyActivities[ta.dataset.day] = ''; });

    if (draft.activities.length > 10 || draft.department.length > 0) {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(draft));
    }
}

async function restoreDraft() {
    if (editingId || bhEntwurfSchonen) return; // Don't restore draft when editing
    try {
        const draft = JSON.parse(localStorage.getItem(AUTOSAVE_KEY));
        if (!draft) return;
        // Only restore if less than 24 hours old
        if (Date.now() - draft.savedAt > 86400000) { clearDraft(); return; }

        const hasContent = (draft.activities && draft.activities.length > 10) ||
            (draft.dailyActivities && Object.values(draft.dailyActivities).some(t => t && t.length > 5));

        if (hasContent) {
            const wieder = await bhConfirm({
                title: L('Ungespeicherten Entwurf wiederherstellen?', 'Restore unsaved draft?'),
                text: L('Beim letzten Mal ist ein Bericht offen geblieben. Du kannst dort weitermachen oder mit einem leeren Formular starten.',
                    'A report was left open last time. You can continue there or start with a blank form.'),
                danger: false,
                confirmText: L('Wiederherstellen', 'Restore'),
                cancelText: L('Neu anfangen', 'Start fresh')
            });
            if (wieder) {
                document.getElementById('reportYear').value = draft.year || 1;
                document.getElementById('reportWeek').value = draft.week || '';
                document.getElementById('reportDateFrom').value = draft.dateFrom || '';
                document.getElementById('reportDateTo').value = draft.dateTo || '';
                document.getElementById('reportDepartment').value = draft.department || '';
                document.getElementById('reportActivities').value = draft.activities || '';
                document.getElementById('reportInstruction').value = draft.instruction || '';
                document.getElementById('reportSchool').value = draft.school || '';
                document.getElementById('reportHours').value = draft.hours || '';
                document.getElementById('reportStatus').value = draft.status || 'incomplete';
                bhPapierFeld();
                if ('papierAm' in draft) document.getElementById('reportPapierAm').value = draft.papierAm;
                document.getElementById('charCount').textContent = (draft.activities || '').length + ' Zeichen';
                updateQualityMeter(draft.activities || '');

                // Restore mode
                if (draft.mode) {
                    setMode(draft.mode);
                    if (draft.mode === 'daily' && draft.dailyActivities) {
                        setTimeout(() => setDailyFieldsFromData(draft.dailyActivities, draft.dailyHours, draft.dailySchool), 50);
                    }
                }
            }
        }
    } catch (e) { /* ignore */ }
}

function clearDraft() {
    // Laeuft 1,5 s nach der letzten Eingabe und schriebe den eben gespeicherten Text sonst wieder als Entwurf hin.
    // Nicht am geschlossenen Formular festmachen: ein Klick daneben schliesst es auch, und da muss er noch laufen.
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    if (bhEntwurfSchonen) return;
    localStorage.removeItem(AUTOSAVE_KEY);
}

// ═══════════════════════════════════════
// DEPARTMENT SUGGESTIONS
// ═══════════════════════════════════════

function updateDepartmentSuggestions() {
    const departments = [...new Set(reports.map(r => r.department).filter(Boolean))];
    const datalist = document.getElementById('departmentList');
    if (!datalist) return;
    datalist.innerHTML = departments.map(d => `<option value="${escapeHtml(d)}">`).join('');
}

// ═══════════════════════════════════════
// CONFETTI
// ═══════════════════════════════════════

function launchConfetti() {
    const container = document.createElement('div');
    container.className = 'confetti-container';
    document.body.appendChild(container);

    const colors = ['#a855f7', '#ec4899', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#fff'];
    const shapes = ['square', 'circle'];

    for (let i = 0; i < 80; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        const color = colors[Math.floor(Math.random() * colors.length)];
        const shape = shapes[Math.floor(Math.random() * shapes.length)];
        const left = Math.random() * 100;
        const delay = Math.random() * 0.8;
        const rotation = Math.random() * 360;
        const size = 6 + Math.random() * 8;

        piece.style.cssText = `
                    left: ${left}%;
                    top: -10px;
                    width: ${size}px;
                    height: ${shape === 'circle' ? size : size * 1.6}px;
                    background: ${color};
                    border-radius: ${shape === 'circle' ? '50%' : '2px'};
                    animation-delay: ${delay}s;
                    transform: rotate(${rotation}deg);
                `;
        container.appendChild(piece);
    }

    setTimeout(() => container.remove(), 3500);
}

// ═══════════════════════════════════════
// THEME TOGGLE
// ═══════════════════════════════════════

function toggleTheme() {
    const html = document.documentElement;
    const current = html.getAttribute('data-theme');
    const next = current === 'light' ? '' : 'light';

    if (next) {
        html.setAttribute('data-theme', 'light');
        localStorage.setItem(THEME_KEY, 'light');
        document.getElementById('themeToggle').innerHTML = '<svg class="icon"><use href="#i-sun"/></svg>';
    } else {
        html.removeAttribute('data-theme');
        localStorage.setItem(THEME_KEY, 'dark');
        document.getElementById('themeToggle').innerHTML = '<svg class="icon"><use href="#i-moon"/></svg>';
    }
}

function restoreTheme() {
    // Den Modus selbst setzt bh-gestaltung.js schon im <head>.
    if (document.documentElement.getAttribute('data-theme') === 'light') {
        document.getElementById('themeToggle').innerHTML = '<svg class="icon"><use href="#i-sun"/></svg>';
    }
}

// ═══════════════════════════════════════
// TOAST NOTIFICATIONS
// ═══════════════════════════════════════

function showToast(message, type = 'info', action = null) {
    // Remove existing toasts
    document.querySelectorAll('.toast').forEach(t => t.remove());

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    if (action && typeof action.onClick === 'function') {
        toast.style.display = 'flex';
        toast.style.alignItems = 'center';
        toast.style.gap = '12px';
        const span = document.createElement('span');
        span.textContent = message;
        toast.appendChild(span);

        const btn = document.createElement('button');
        btn.textContent = action.label || L('Rückgängig', 'Undo');
        btn.style.cssText = 'background:rgba(255,255,255,0.2); border:1px solid rgba(255,255,255,0.3); border-radius:4px; padding:2px 8px; color:inherit; font-size:0.8rem; font-weight:600; cursor:pointer; margin-left:auto;';
        btn.onclick = (e) => {
            e.stopPropagation();
            toast.remove();
            action.onClick();
        };
        toast.appendChild(btn);
    } else {
        toast.textContent = message;
    }
    document.body.appendChild(toast);

    const duration = action ? 5000 : 3000;
    setTimeout(() => {
        if (!document.body.contains(toast)) return;
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ═══════════════════════════════════════
// AUTO-SAVE INDICATOR
// ═══════════════════════════════════════

function showAutoSave() {
    const indicator = document.getElementById('autosaveIndicator');
    if (!indicator) return;
    indicator.classList.add('visible');
    setTimeout(() => indicator.classList.remove('visible'), 2500);
}

// For backwards compatibility
function showNotification(message, type) {
    showToast(message, type);
}

// ═══════════════════════════════════════
// BESTAETIGUNGS-DIALOG
// ═══════════════════════════════════════
//
// Der Dialog selbst steht in /Assets/js/mwl-dialog.js (window.mwlConfirm) —
// er wird auch vom Schatten-Berichtsheft benutzt.
// Hier bleiben nur die zwei Namen, unter denen ihn diese Seite kennt.
//
// 🔴 Der Torwaechter in bh-start.js prueft auf ".modal.active"; der Dialog aus
// mwl-dialog.js traegt diese Klasse NICHT — er faengt Escape und Enter dafuer
// selbst in der Capture-Phase ab, und die Buchstaben-Kuerzel (N/E/T) steigen
// aus, weil der Fokus im Dialog auf einem Knopf liegt. Beides steht als
// Pruefung in tools/mwl-dialog.test.mjs; wer hier etwas aendert, laesst den
// Test laufen, statt es im Browser zu probieren.
function bhConfirm(opts) { return mwlConfirm(opts); }

function bhAlert(title, text) { return mwlAlert(title, text); }
