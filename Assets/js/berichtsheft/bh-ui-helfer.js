// ═══ BH-UI-HELFER ═══
// Entwurfs-Autospeicher, Abteilungs-Vorschlaege, Konfetti,
// Theme-Umschalter, Toasts, Speicher-Anzeige.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// ENTWUERFE
// ═══════════════════════════════════════
// Regel: Text, der nicht im Heft steht, geht nur durch „Speichern“ oder „Verwerfen“ weg, egal wie das Formular zugeht.
// Bis v10.9.4 loeschte closeReportModal() den Entwurf. Seit „Zurueck“ das Formular schliesst (bh-zurueck.js, v10.8.0),
// war damit nach einer Wischgeste alles weg. Im Tagesmodus und beim Bearbeiten einer Woche gab es gar keinen Entwurf.
//
// Im Speicher: [{ sid, editId, basis, savedAt, w }]. Ein Platz je Formular, damit zwei angefangene Wochen sich nicht
// ueberschreiben. w = Feldwerte, editId = die gespeicherte Woche dahinter, basis = ihr updatedAt beim Oeffnen.

// true, waehrend bh-ki.js Wochen ueber das Formular anlegt: dabei entsteht kein Entwurf, und keiner wird geloescht.
let bhEntwurfSchonen = false;
// Das offene Formular. null = keins offen. stand = Feldwerte beim Oeffnen einer gespeicherten Woche.
let bhPlatz = null;

function bhEntwuerfe() {
    let liste = null;
    try { liste = JSON.parse(localStorage.getItem(AUTOSAVE_KEY)); } catch (e) { /* unlesbar: wie leer */ }
    if (Array.isArray(liste)) return liste.filter(e => e && e.sid && e.w);
    // Bis v10.9.4 lagen die Felder direkt im Objekt, angeboten wurden sie einen Tag lang.
    return liste && !(Date.now() - liste.savedAt > 86400000) ? [{ sid: 'alt', editId: null, savedAt: liste.savedAt, w: liste }] : [];
}
function bhEntwuerfeSchreiben(liste) {
    if (liste.length) localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(liste));
    else localStorage.removeItem(AUTOSAVE_KEY);
}

// Vor jedem Oeffnen: was noch offen steht, erst sichern. Die Tagesfelder der vorigen Woche muessen weg,
// bhFormatWaehlen() holte sie sonst in die neue.
function bhPlatzRaeumen() {
    try { saveDraft(); } catch (e) { /* voll oder gesperrt: gemeldet hat es closeReportModal() */ }
    bhPlatz = null;
    document.getElementById('dailyFieldsContainer').replaceChildren();
    bhEntwurfHinweis(null);
}
// Aufruf, wenn das Formular fertig befuellt ist. montag: die Woche, mit der eine neue beginnt.
function bhPlatzOeffnen(bericht, montag, vorlage) {
    bhPlatz = {
        sid: bericht ? 'w' + bericht.id : 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        editId: bericht ? bericht.id : null,
        basis: bericht ? bericht.updatedAt : undefined,
        stand: bericht ? JSON.stringify(bhFormularWerte()) : '',
        montag, vorlage, selbst: false
    };
}

function bhFormularWerte() {
    const wert = (id) => document.getElementById(id).value;
    // Die Tage auch im Wochentext mitnehmen: wer umschaltet, hat sie noch im Formular.
    const tage = !!document.getElementById('daily_0');
    return {
        year: wert('reportYear'),
        week: wert('reportWeek'),
        dateFrom: wert('reportDateFrom'),
        dateTo: wert('reportDateTo'),
        department: wert('reportDepartment'),
        activities: wert('reportActivities'),
        instruction: wert('reportInstruction'),
        school: wert('reportSchool'),
        hours: wert('reportHours'),
        status: wert('reportStatus'),
        papierAm: wert('reportStatus') === 'signed' ? wert('reportPapierAm') : '',
        mode: currentMode,
        dailyActivities: tage ? getDailyActivitiesFromForm() : null,
        dailyHours: tage ? getDailyHoursFromForm() : null,
        dailySchool: tage ? getDailySchoolFromForm() : null
    };
}

function bhEntwurfSpaeter(e) {
    // isTrusted: getippt, nicht vom Assistenten eingetragen
    if (bhPlatz && e && e.isTrusted) bhPlatz.selbst = true;
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(saveDraft, 1500);
}

// → true, wenn der Text jetzt als Entwurf liegt. Wirft, wenn der Speicher voll oder gesperrt ist.
function saveDraft() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    const p = bhPlatz;
    if (!p || bhEntwurfSchonen) return false;
    const w = bhFormularWerte(), alle = bhEntwuerfe(), da = alle.find(e => e.sid === p.sid);
    const behalten = p.editId ? JSON.stringify(w) !== p.stand : bhFormularHatText() && (!p.vorlage || p.selbst);
    if (behalten ? da && JSON.stringify(da.w) === JSON.stringify(w) : !da) return behalten;
    const neu = alle.filter(e => e !== da);
    if (behalten) neu.push({ sid: p.sid, editId: p.editId, basis: p.basis, savedAt: Date.now(), w });
    bhEntwuerfeSchreiben(neu);
    return behalten;
}

// Holt ins eben geoeffnete Formular zurueck, was dort offen blieb (ziel wie bei openNewReportModal). Ohne Frage:
// ein „Wiederherstellen?“ laesst sich selbst wegwischen, und dann waere der Text doch weg.
function restoreDraft(ziel = {}) {
    if (bhEntwurfSchonen || !bhPlatz) return;
    const e = bhEntwuerfe().sort((a, b) => b.savedAt - a.savedAt).find(x => ziel.sid ? x.sid === ziel.sid
        : bhPlatz.editId ? x.editId === bhPlatz.editId
        : !x.editId && (!ziel.montag || x.w.dateFrom === bhPlatz.montag));
    if (!e) return;
    const geaendert = bhPlatz.editId && e.basis !== bhPlatz.basis;
    bhPlatz.sid = e.sid;
    bhEntwurfEinsetzen(e.w);
    bhEntwurfHinweis(e, geaendert);
    document.querySelectorAll('.toast').forEach(x => x.remove());   // „Dein Text bleibt als Entwurf da“ verdeckt das X
}

function bhEntwurfEinsetzen(w) {
    const setze = (id, wert) => { document.getElementById(id).value = wert == null ? '' : wert; };
    setze('reportYear', w.year || 1);
    setze('reportWeek', w.week);
    setze('reportDateFrom', w.dateFrom);
    setze('reportDateTo', w.dateTo);
    setze('reportDepartment', w.department);
    setze('reportActivities', w.activities);
    setze('reportInstruction', w.instruction);
    setze('reportSchool', w.school);
    setze('reportStatus', w.status || 'incomplete');
    bhPapierFeld();
    if (w.status === 'signed' && 'papierAm' in w) setze('reportPapierAm', w.papierAm);
    setMode(w.mode || currentMode);
    if (w.dailyActivities) {
        if (currentMode !== 'daily') renderDailyFields();
        setDailyFieldsFromData(w.dailyActivities, w.dailyHours, w.dailySchool, true);
    }
    setze('reportHours', w.hours);
    const text = w.activities || '';
    document.getElementById('charCount').textContent = text.length + L(' Zeichen', ' characters');
    updateQualityMeter(text);
}

function bhEntwurfZeit(ms) {
    const d = new Date(ms), ort = window.mwlLocale ? window.mwlLocale() : L('de-DE', 'en-GB');
    const uhr = d.toLocaleTimeString(ort, { hour: '2-digit', minute: '2-digit' });
    const tag = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
    const her = Math.round((tag(new Date()) - tag(d)) / 86400000);
    if (her === 0) return L(`heute, ${uhr}`, `today, ${uhr}`);
    if (her === 1) return L(`gestern, ${uhr}`, `yesterday, ${uhr}`);
    const datum = d.toLocaleDateString(ort, { day: '2-digit', month: '2-digit' });
    return datum + ', ' + uhr;
}

// Zeile direkt ueber dem Text: sagt, dass er noch nicht im Heft steht, und ist der Weg, ihn loszuwerden.
function bhEntwurfHinweis(e, geaendert) {
    const alt = document.getElementById('rmEntwurf'), text = document.getElementById('weeklyFieldGroup');
    if (alt) alt.remove();
    if (!e || !text) return;
    const el = document.createElement('div'), p = document.createElement('p'), k = document.createElement('button');
    el.id = 'rmEntwurf';
    el.className = 'rm-assist rm-entwurf';
    el.setAttribute('role', 'status');
    const zeit = bhEntwurfZeit(e.savedAt);
    p.textContent = L(`Noch nicht gespeichert, Stand ${zeit}.`, `Not saved yet, last change ${zeit}.`)
        + (geaendert ? ' ' + L('Die Woche im Heft wurde danach noch geändert.', 'The saved week was changed after that.') : '');
    k.type = 'button';
    k.className = 'rm-entwurf-weg';
    k.textContent = bhPlatz.editId ? L('Änderungen verwerfen', 'Discard changes') : L('Verwerfen', 'Discard');
    k.onclick = bhEntwurfNeuAnfangen;
    el.append(p, k);
    text.before(el);
}
// Nach dem Oeffnen oben anfangen: die Ebene merkt sich ihre Stelle vom letzten Mal. Ein zurueckgeholter Text soll
// zu sehen sein, am Handy liegt er unter Woche und Datum.
function bhFormularAnfang() {
    const ebene = document.getElementById('reportModal'), zeile = document.getElementById('rmEntwurf');
    ebene.scrollTop = 0;
    if (!zeile) return;
    const oben = zeile.closest('.rm-abschnitt').getBoundingClientRect().top - ebene.getBoundingClientRect().top;
    if (oben > ebene.clientHeight / 2) ebene.scrollTop = oben - ebene.querySelector('.rm-kopf').offsetHeight;
}
function bhEntwurfNeuAnfangen() {
    const p = bhPlatz;
    if (!p) return;
    try { saveDraft(); } catch (e) { /* dann liegt eben der vorige Stand fuer „Rückgängig“ */ }
    bhPlatz = null;
    bhEntwurfVerwerfen(p.sid);
    if (p.editId) editReport(p.editId);
    else openNewReportModal({ montag: p.montag });
}

// Nach dem Speichern. platz: das Formular, aus dem gespeichert wurde.
function clearDraft(platz = bhPlatz) {
    // Laeuft 1,5 s nach der letzten Eingabe und schriebe den eben gespeicherten Text sonst wieder als Entwurf hin.
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    if (platz === bhPlatz) bhPlatz = null;
    if (bhEntwurfSchonen || !platz) return;
    const alle = bhEntwuerfe(), rest = alle.filter(e => e.sid !== platz.sid);
    if (rest.length === alle.length) return;
    try { bhEntwuerfeSchreiben(rest); } catch (e) { /* der Bericht ist sicher, der Entwurf bleibt nur stehen */ }
}

// Der juengste Entwurf fuer die Buehne. Ohne den, der gerade im Formular steht, und ohne abgezeichnete Wochen:
// dort liesse er sich nicht einsetzen.
function bhEntwurfOffen() {
    return bhEntwuerfe().sort((a, b) => b.savedAt - a.savedAt).find(e =>
        !(bhPlatz && bhPlatz.sid === e.sid) && !(e.editId && bhIsLocked(reports.find(r => r.id === e.editId)))) || null;
}
function bhEntwurfOeffnen(sid) {
    const e = bhEntwuerfe().find(x => x.sid === sid);
    if (!e) return;
    // Die Woche dahinter kann inzwischen geloescht sein: dann wird der Text eine neue.
    if (e.editId && reports.some(r => r.id === e.editId)) editReport(e.editId);
    else openNewReportModal({ sid });
}
function bhEntwurfVerwerfen(sid) {
    const weg = bhEntwuerfe().find(e => e.sid === sid);
    if (!weg) return;
    bhEntwuerfeSchreiben(bhEntwuerfe().filter(e => e.sid !== sid));
    renderNow();
    showToast(L('Entwurf verworfen', 'Draft discarded'), 'info', {
        label: L('Rückgängig', 'Undo'),
        onClick: () => {
            bhEntwuerfeSchreiben([...bhEntwuerfe().filter(e => e.sid !== sid), weg]);
            if (bhPlatz) bhEntwurfOeffnen(sid); else renderNow();
        }
    });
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
