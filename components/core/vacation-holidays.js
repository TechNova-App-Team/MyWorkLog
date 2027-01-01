// ═══ CORE: VACATION-HOLIDAYS ═══
    // --- VACATION & FEIERTAGS MANAGEMENT ---

    // ─── JAHRESWECHSEL-LOGIK ────────────────────────────────────────────────

    function checkAndPerformYearRollover() {
        const now = new Date();
        const currentYear = now.getFullYear();
        const vac = data.settings.vacation;

        // Beim ersten Start: Jahr merken, kein Rollover
        if (!vac.lastRolloverYear) {
            vac.lastRolloverYear = currentYear;
            return;
        }

        const lastProcessed = parseInt(vac.lastRolloverYear);
        if (currentYear <= lastProcessed) return; // Noch kein Jahreswechsel

        // Alle vergangenen Jahre verarbeiten (falls App mehrere Jahre nicht geöffnet)
        for (let yr = lastProcessed; yr < currentYear; yr++) {
            _processVacationYearRollover(yr);
        }
        vac.lastRolloverYear = currentYear;
        save();
    }

    function _processVacationYearRollover(fromYear) {
        const vac = data.settings.vacation;
        const mode = getVacationMode();

        // Verbrauchte Urlaubstage/-stunden des Jahres aus Einträgen
        const yearEntries = data.entries.filter(e =>
            e.type === 'vacation' && e.date && e.date.startsWith(fromYear + '-')
        );
        let usedFromEntries = 0;
        if (mode === 'hours') {
            usedFromEntries = yearEntries.reduce((s, e) => s + (parseFloat(e.expected) || 0), 0);
        } else {
            usedFromEntries = yearEntries.length;
        }
        usedFromEntries = Math.round(usedFromEntries * 100) / 100;

        const usedManual  = parseFloat(vac.usedManual  || 0) || 0;
        const totalUsed   = Math.round((usedFromEntries + usedManual) * 100) / 100;
        const totalBudget = (parseFloat(vac.total || 0)) + (parseFloat(vac.carriedOver || 0));
        const remaining   = Math.max(0, Math.round((totalBudget - totalUsed) * 100) / 100);

        // Übertragslimit anwenden (null = unbegrenzt)
        const maxCap = (vac.carryOverMax !== null && vac.carryOverMax !== undefined && !isNaN(parseFloat(vac.carryOverMax)))
            ? parseFloat(vac.carryOverMax) : Infinity;
        const newCarriedOver = Math.round(Math.min(remaining, maxCap) * 10) / 10;

        // Jahr-Snapshot speichern
        if (!vac.yearHistory) vac.yearHistory = {};
        vac.yearHistory[fromYear] = {
            total: parseFloat(vac.total || 0),
            carriedIn: parseFloat(vac.carriedOver || 0),
            usedManual,
            usedFromEntries,
            totalUsed,
            remaining,
            carriedOut: newCarriedOver,
            capped: (maxCap < Infinity && remaining > maxCap),
            mode
        };

        // Urlaubs-State für neues Jahr aktualisieren
        vac.carriedOver  = newCarriedOver;
        vac.usedManual   = 0; // Manuelle Korrekturen gelten nur fürs jeweilige Jahr

        // Benachrichtigung
        const en = document.documentElement.lang === 'en';
        const u = mode === 'hours' ? ' h' : (en ? ' days' : ' Tage');
        const cappedNote = vac.yearHistory[fromYear].capped
            ? (en ? ` (capped at ${maxCap}${u})` : ` (auf ${maxCap}${u} begrenzt)`)
            : '';
        setTimeout(() => {
            try {
                showCustomMessage(
                    en ? `Vacation carried over to ${fromYear + 1}` : `Urlaub nach ${fromYear + 1} übernommen`,
                    en ? `${newCarriedOver}${u} left from ${fromYear}${cappedNote}. Check your allowance for ${fromYear + 1} in the settings.`
                       : `${newCarriedOver}${u} Rest aus ${fromYear}${cappedNote}. Prüf deinen Anspruch für ${fromYear + 1} in den Einstellungen.`,
                    'info'
                );
            } catch(e) {}
        }, 1500);
    }

    function renderVacationYearHistory() {
        const el = document.getElementById('vacYearHistoryTable');
        if (!el) return;
        const vac = data.settings.vacation;
        const hist = vac.yearHistory || {};
        const years = Object.keys(hist).sort((a, b) => b - a);

        if (!years.length) {
            el.innerHTML = '<p style="font-size:.76rem;color:var(--text-muted);padding:.5rem 0">Noch keine abgeschlossenen Jahre vorhanden.</p>';
            return;
        }

        const u = getVacationMode() === 'hours' ? 'h' : ' T.';
        const rows = years.map(yr => {
            const h = hist[yr];
            const modeU = h.mode === 'hours' ? 'h' : ' T.';
            const budget = h.total + h.carriedIn;
            const pct = budget > 0 ? Math.round((h.totalUsed / budget) * 100) : 0;
            const cappedIcon = h.capped ? ' <span title="Übertragslimit angewendet" style="color:#f59e0b;">⚠</span>' : '';
            return `<tr class="vac-hist-row">
                <td class="vac-hist-yr">${yr}</td>
                <td>${h.total}${modeU}${h.carriedIn > 0 ? `<span class="vac-hist-co">+${h.carriedIn}${modeU}</span>` : ''}</td>
                <td><span style="color:${pct > 90 ? 'var(--danger)' : pct > 70 ? '#f59e0b' : 'var(--success)'}">${h.totalUsed}${modeU}</span></td>
                <td>${h.remaining}${modeU}</td>
                <td><strong style="color:var(--primary)">${h.carriedOut}${modeU}</strong>${cappedIcon}</td>
            </tr>`;
        }).join('');

        el.innerHTML = `
            <table class="vac-hist-table">
                <thead><tr>
                    <th>Jahr</th><th>Anspruch</th><th>Verbraucht</th><th>Rest</th><th>Übertragen</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
    }

    // Referenz: wie viele Sollstunden entsprechen "1 Urlaubstag"?
    // Wochenschnitt aller Werktage (Mo-Fr) mit hours > 0
    function getVacationRefHours() {
        const wd = [1,2,3,4,5].map(i => (data.settings.hours && data.settings.hours[i]) || 0).filter(h => h > 0);
        return wd.length ? (wd.reduce((a,b) => a+b, 0) / wd.length) : 8;
    }

    function getVacationMode() {
        return (data.settings.vacation && data.settings.vacation.mode === 'hours') ? 'hours' : 'days';
    }

    function calculateProRataVacation(totalAnnual) {
        // totalAnnual: bei mode=days Tage, bei mode=hours Stunden
        if (typeof totalAnnual !== 'number' || isNaN(totalAnnual)) totalAnnual = parseFloat(data.settings.vacation.total) || 30;
        const startStr = data.settings.ihk.start;
        const now = new Date();

        if (!startStr) {
            return totalAnnual;
        }

        const startDate = new Date(startStr);
        const startYear = startDate.getFullYear();
        const currentYear = now.getFullYear();

        if (currentYear > startYear) {
            return totalAnnual;
        }

        const entryMonth = startDate.getMonth();
        const remainingMonths = 12 - entryMonth;

        const proRata = (totalAnnual / 12) * remainingMonths;
        // Tage: auf vollen Tag aufrunden. Stunden: auf 0.25h aufrunden.
        if (getVacationMode() === 'hours') {
            return Math.ceil(proRata * 4) / 4;
        }
        return Math.ceil(proRata);
    }

    // UI-Refresh fürs Settings-Modal: Labels, Hint, Pro-Rata (nur Display, kein Auto-Flip)
    function refreshVacationModeUI() {
        const modeHoursRadio = document.getElementById('vacModeHours');
        const mode = (modeHoursRadio && modeHoursRadio.checked) ? 'hours' : 'days';
        const refH = getVacationRefHours();

        const totalLabel = document.getElementById('vacTotalLabel');
        const usedManualLabel = document.getElementById('vacUsedManualLabel');
        const hint = document.getElementById('vacModeHoursHint');
        const refDisplay = document.getElementById('vacRefHoursDisplay');
        const proRataEl = document.getElementById('vacationProRata');

        if (mode === 'hours') {
            if (totalLabel) totalLabel.textContent = 'Jahresanspruch (Stunden)';
            if (usedManualLabel) usedManualLabel.textContent = 'Bereits genommen (Stunden)';
            if (hint) hint.style.display = 'block';
            if (refDisplay) refDisplay.textContent = (Math.round(refH * 100) / 100) + 'h';
        } else {
            if (totalLabel) totalLabel.textContent = 'Jahresanspruch (Tage)';
            if (usedManualLabel) usedManualLabel.textContent = 'Bereits genommen (Tage)';
            if (hint) hint.style.display = 'none';
        }

        // Pro-Rata anhand des aktuell eingegebenen Total-Werts
        const totalEl = document.getElementById('confVacationTotal');
        const totalVal = totalEl ? parseFloat(totalEl.value) : NaN;
        if (proRataEl) {
            const prevMode = data.settings.vacation.mode;
            data.settings.vacation.mode = mode;
            const pr = calculateProRataVacation(isNaN(totalVal) ? undefined : totalVal);
            data.settings.vacation.mode = prevMode;
            proRataEl.textContent = (mode === 'hours') ? (pr + 'h') : (pr + ' Tage');
        }
    }

    // Auf Radio-Wechsel: Total-Input auf den passenden Default umschalten + Refresh
    function onVacationModeChange() {
        const modeHoursRadio = document.getElementById('vacModeHours');
        const newMode = (modeHoursRadio && modeHoursRadio.checked) ? 'hours' : 'days';
        const totalEl = document.getElementById('confVacationTotal');
        const usedEl = document.getElementById('confVacationUsedManual');
        const refH = getVacationRefHours();

        if (totalEl) {
            const cur = parseFloat(totalEl.value);
            // Sinnvolle Vorschlags-Konvertierung
            if (newMode === 'hours' && (isNaN(cur) || cur <= 60)) {
                // Tage → Stunden: cur Tage × refH
                totalEl.value = Math.round((isNaN(cur) ? 30 : cur) * refH * 100) / 100;
            } else if (newMode === 'days' && (isNaN(cur) || cur > 60)) {
                // Stunden → Tage: cur / refH, gerundet
                totalEl.value = Math.round((isNaN(cur) ? 30 * refH : cur) / refH);
            }
        }
        if (usedEl) {
            const cur = parseFloat(usedEl.value);
            if (!isNaN(cur) && cur > 0) {
                if (newMode === 'hours' && cur <= 60) usedEl.value = Math.round(cur * refH * 100) / 100;
                else if (newMode === 'days' && cur > 60) usedEl.value = Math.round((cur / refH) * 100) / 100;
            }
        }
        refreshVacationModeUI();
    }

    function recalculateVacationUsed() {
        // Nur Einträge des aktuellen Kalenderjahres — Urlaubs-Anspruch ist jährlich
        const currentYear = new Date().getFullYear();
        const vacationEntries = data.entries.filter(e =>
            e.type === 'vacation' &&
            e.expected > 0 &&
            e.date && e.date.startsWith(currentYear + '-')
        );
        const manual = parseFloat(data.settings.vacation.usedManual || 0) || 0;
        if (getVacationMode() === 'hours') {
            const autoUsedHours = vacationEntries.reduce((sum, e) => sum + (parseFloat(e.expected) || 0), 0);
            data.settings.vacation.used = Math.round((autoUsedHours + manual) * 100) / 100;
        } else {
            data.settings.vacation.used = vacationEntries.length + manual;
        }
    }

    // ─── VACATION PICKER (Multi-Range + Day-Picker) ─────────────────
    let _vacPickerState = null;

    function _vpInjectStyles() {
        if (document.getElementById('vacPickerStyles')) return;
        const style = document.createElement('style');
        style.id = 'vacPickerStyles';
        style.textContent = `
            .vp-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.72); backdrop-filter:blur(14px) saturate(1.2); z-index:10002; display:flex; align-items:center; justify-content:center; padding:16px; opacity:0; transition:opacity .22s cubic-bezier(.16,1,.3,1); }
            .vp-overlay.active { opacity:1; }
            .vp-modal { background:linear-gradient(165deg, rgba(22,22,30,0.98), rgba(12,12,18,0.99)); border:1px solid rgba(255,255,255,0.08); border-radius:18px; width:100%; max-width:560px; max-height:90vh; display:flex; flex-direction:column; box-shadow:0 24px 80px -12px rgba(0,0,0,0.7); transform:scale(.96) translateY(8px); transition:transform .28s cubic-bezier(.16,1,.3,1); }
            .vp-overlay.active .vp-modal { transform:scale(1) translateY(0); }
            .vp-head { padding:18px 20px 12px; border-bottom:1px solid rgba(255,255,255,0.05); display:flex; align-items:center; gap:10px; }
            .vp-head-icon { width:32px; height:32px; border-radius:10px; background:rgba(var(--primary-rgb),0.14); display:flex; align-items:center; justify-content:center; color:var(--primary); flex-shrink:0; }
            .vp-head-title { font-size:1.02rem; font-weight:700; color:var(--text-main); margin:0; }
            .vp-head-sub { font-size:0.74rem; color:var(--text-muted); margin-top:2px; }
            .vp-close { margin-left:auto; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.08); color:var(--text-muted); width:32px; height:32px; border-radius:8px; cursor:pointer; font-size:1.1rem; line-height:1; display:flex; align-items:center; justify-content:center; transition:all .15s; }
            .vp-close:hover { background:rgba(255,255,255,0.1); color:var(--text-main); }
            .vp-tabs { display:flex; gap:4px; padding:12px 20px 0; }
            .vp-tab { flex:1; padding:9px 12px; background:transparent; border:1px solid rgba(255,255,255,0.06); color:var(--text-muted); border-radius:10px; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all .15s; font-family:var(--font-main); }
            .vp-tab:hover { background:rgba(255,255,255,0.04); color:var(--text-main); }
            .vp-tab.active { background:rgba(var(--primary-rgb),0.14); border-color:rgba(var(--primary-rgb),0.3); color:var(--primary); }
            .vp-body { padding:16px 20px; overflow-y:auto; flex:1; }
            .vp-pane { display:none; }
            .vp-pane.active { display:block; }
            .vp-range-row { display:flex; gap:8px; align-items:center; margin-bottom:8px; }
            .vp-range-row input[type=date] { flex:1; min-width:0; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); color:var(--text-main); padding:9px 11px; border-radius:8px; font-size:0.82rem; font-family:var(--font-main); }
            .vp-range-row input[type=date]:focus { outline:none; border-color:var(--primary); box-shadow:0 0 0 3px rgba(var(--primary-rgb),0.2); }
            .vp-range-sep { color:var(--text-muted); font-size:0.78rem; padding:0 2px; }
            .vp-range-del { background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.18); color:#ef4444; width:32px; height:36px; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:all .15s; flex-shrink:0; }
            .vp-range-del:hover { background:rgba(239,68,68,0.18); }
            .vp-range-add { width:100%; padding:9px 12px; background:rgba(255,255,255,0.03); border:1px dashed rgba(255,255,255,0.12); color:var(--text-muted); border-radius:10px; font-size:0.78rem; font-weight:500; cursor:pointer; transition:all .15s; font-family:var(--font-main); margin-top:4px; }
            .vp-range-add:hover { background:rgba(var(--primary-rgb),0.06); border-color:rgba(var(--primary-rgb),0.25); color:var(--primary); }
            .vp-cal-nav { display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; }
            .vp-cal-nav button { background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.08); color:var(--text-main); width:30px; height:30px; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:all .15s; }
            .vp-cal-nav button:hover { background:rgba(var(--primary-rgb),0.12); }
            .vp-cal-label { font-size:0.88rem; font-weight:600; color:var(--text-main); }
            .vp-cal-grid { display:grid; grid-template-columns:repeat(7, 1fr); gap:4px; }
            .vp-cal-dow { font-size:0.65rem; color:var(--text-muted); text-align:center; font-weight:600; padding:4px 0; text-transform:uppercase; letter-spacing:0.06em; }
            .vp-cal-cell { aspect-ratio:1; display:flex; align-items:center; justify-content:center; font-size:0.78rem; color:var(--text-main); background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.04); border-radius:8px; cursor:pointer; transition:all .12s; user-select:none; position:relative; }
            .vp-cal-cell:hover { background:rgba(var(--primary-rgb),0.1); border-color:rgba(var(--primary-rgb),0.25); }
            .vp-cal-cell.other { color:rgba(255,255,255,0.15); cursor:default; background:transparent; border-color:transparent; }
            .vp-cal-cell.other:hover { background:transparent; border-color:transparent; }
            .vp-cal-cell.weekend { color:var(--text-muted); opacity:0.55; }
            .vp-cal-cell.holiday { color:#f59e0b; }
            .vp-cal-cell.holiday::after { content:''; position:absolute; bottom:3px; left:50%; transform:translateX(-50%); width:4px; height:4px; border-radius:50%; background:#f59e0b; }
            .vp-cal-cell.today { box-shadow:inset 0 0 0 1.5px var(--primary); }
            .vp-cal-cell.selected { background:var(--primary) !important; border-color:var(--primary) !important; color:#fff !important; font-weight:700; }
            .vp-cal-cell.selected.holiday::after { background:#fff; }
            .vp-opts { margin-top:14px; padding:12px; background:rgba(255,255,255,0.025); border:1px solid rgba(255,255,255,0.05); border-radius:12px; display:flex; flex-direction:column; gap:8px; }
            .vp-opt { display:flex; align-items:center; gap:10px; cursor:pointer; font-size:0.8rem; color:var(--text-main); }
            .vp-opt input[type=checkbox] { display:none; }
            .vp-opt-mark { width:18px; height:18px; border-radius:5px; border:1.5px solid rgba(255,255,255,0.18); background:rgba(255,255,255,0.03); flex-shrink:0; display:flex; align-items:center; justify-content:center; transition:all .15s; }
            .vp-opt input:checked ~ .vp-opt-mark { background:var(--primary); border-color:var(--primary); }
            .vp-opt input:checked ~ .vp-opt-mark::after { content:'✔'; color:#fff; font-size:0.65rem; font-weight:800; }
            .vp-opt-sub { color:var(--text-muted); font-size:0.72rem; }
            .vp-foot { padding:14px 20px 18px; border-top:1px solid rgba(255,255,255,0.05); display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
            .vp-count { font-size:0.86rem; color:var(--text-main); flex:1; min-width:140px; }
            .vp-count strong { color:var(--primary); font-size:1.1rem; font-weight:800; }
            .vp-count-sub { font-size:0.7rem; color:var(--text-muted); margin-top:1px; }
            .vp-btn { padding:9px 16px; border-radius:9px; font-size:0.82rem; font-weight:600; font-family:var(--font-main); cursor:pointer; transition:all .15s; border:none; }
            .vp-btn-primary { background:var(--primary); color:#fff; box-shadow:0 4px 16px rgba(var(--primary-rgb),0.3); }
            .vp-btn-primary:hover { filter:brightness(1.1); transform:translateY(-1px); }
            .vp-btn-primary:disabled { opacity:0.4; cursor:not-allowed; transform:none; filter:none; box-shadow:none; }
            .vp-btn-ghost { background:rgba(255,255,255,0.05); color:var(--text-muted); border:1px solid rgba(255,255,255,0.08); }
            .vp-btn-ghost:hover { background:rgba(255,255,255,0.09); color:var(--text-main); }
            [data-theme="light"] .vp-modal { background:linear-gradient(165deg, rgba(255,255,255,0.99), rgba(248,249,251,0.99)); border-color:rgba(0,0,0,0.08); }
            [data-theme="light"] .vp-cal-cell { background:rgba(0,0,0,0.025); border-color:rgba(0,0,0,0.04); }
            [data-theme="light"] .vp-range-row input[type=date] { background:rgba(0,0,0,0.025); border-color:rgba(0,0,0,0.08); }
            @media (max-width: 480px) {
                .vp-modal { max-height:94vh; border-radius:14px; }
                .vp-body { padding:14px; }
                .vp-cal-cell { font-size:0.72rem; }
                .vp-foot { padding:12px 14px 16px; }
                .vp-tabs { padding:10px 14px 0; }
                .vp-head { padding:14px 14px 10px; }
            }
        `;
        document.head.appendChild(style);
    }

    // Gebucht wird beim Hauptjob: Eintraege eines Nebenjobs bleiben stehen, und der automatische
    // Feiertag weicht beim Speichern von selbst.
    function _vpBelegt(e) { return schulJob(e) === 'primary' && !istAutoFeiertag(e); }

    function _vpFeiertage(jahr) {
        // teils: gilt am Ort vielleicht nicht, dann waere der Tag Urlaub und kein Feiertag.
        return new Map(getGermanHolidays(jahr).filter(h => !h.teils).map(h => [h.date, h.name]));
    }

    function _vpCollectDates() {
        const s = _vacPickerState;
        if (!s) return { dates: [], feiertage: new Map() };
        const kalender = new Map();
        const feiertage = new Map();
        const belegt = new Set(data.entries.filter(_vpBelegt).map(e => e.date));
        const out = new Set();

        const pushIfOk = (iso) => {
            const d = new Date(iso + 'T00:00:00');
            const dow = d.getDay();
            const isWE = (dow === 0 || dow === 6);
            if (s.skipWeekends && isWE) return;
            if (s.feiertageBuchen) {
                const jahr = d.getFullYear();
                if (!kalender.has(jahr)) kalender.set(jahr, _vpFeiertage(jahr));
                const name = kalender.get(jahr).get(iso);
                if (name) {
                    if (!belegt.has(iso)) feiertage.set(iso, name);
                    return;
                }
            }
            out.add(iso);
        };

        if (s.mode === 'range') {
            s.ranges.forEach(r => {
                if (!r.start || !r.end) return;
                const sd = new Date(r.start + 'T00:00:00');
                const ed = new Date(r.end + 'T00:00:00');
                if (sd > ed) return;
                const cur = new Date(sd);
                while (cur <= ed) {
                    pushIfOk(toLocalISODate(cur));
                    cur.setDate(cur.getDate() + 1);
                }
            });
        } else {
            s.days.forEach(iso => pushIfOk(iso));
        }
        return { dates: [...out].sort(), feiertage };
    }

    function _vpRenderRanges() {
        const wrap = document.getElementById('vpRangeList');
        if (!wrap) return;
        const s = _vacPickerState;
        wrap.innerHTML = s.ranges.map((r, i) => `
            <div class="vp-range-row">
                <input type="date" data-vp-range="${i}" data-vp-field="start" value="${r.start || ''}">
                <span class="vp-range-sep">→</span>
                <input type="date" data-vp-range="${i}" data-vp-field="end" value="${r.end || ''}">
                ${s.ranges.length > 1 ? `<button class="vp-range-del" data-vp-del="${i}" title="Bereich entfernen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>` : ''}
            </div>
        `).join('');
        wrap.querySelectorAll('input[type=date]').forEach(inp => {
            inp.addEventListener('change', (e) => {
                const idx = parseInt(e.target.dataset.vpRange);
                const field = e.target.dataset.vpField;
                _vacPickerState.ranges[idx][field] = e.target.value;
                _vpUpdateCount();
            });
        });
        wrap.querySelectorAll('[data-vp-del]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(e.currentTarget.dataset.vpDel);
                _vacPickerState.ranges.splice(idx, 1);
                _vpRenderRanges();
                _vpUpdateCount();
            });
        });
    }

    function _vpRenderCalendar() {
        const grid = document.getElementById('vpCalGrid');
        const label = document.getElementById('vpCalLabel');
        if (!grid || !label) return;
        const s = _vacPickerState;
        const y = s.viewYear, m = s.viewMonth;
        const monthNames = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
        label.textContent = monthNames[m] + ' ' + y;

        const first = new Date(y, m, 1);
        const startDow = (first.getDay() + 6) % 7; // Mo=0..So=6
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const prevMonthDays = new Date(y, m, 0).getDate();
        const todayISO = toLocalISODate(new Date());
        const holidays = _vpFeiertage(y);

        const cells = [];
        ['Mo','Di','Mi','Do','Fr','Sa','So'].forEach(d => cells.push(`<div class="vp-cal-dow">${d}</div>`));

        for (let i = 0; i < startDow; i++) {
            const d = prevMonthDays - startDow + 1 + i;
            cells.push(`<div class="vp-cal-cell other">${d}</div>`);
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const date = new Date(y, m, d);
            const iso = toLocalISODate(date);
            const dow = date.getDay();
            const isWE = (dow === 0 || dow === 6);
            const isHoliday = holidays.has(iso);
            const isToday = (iso === todayISO);
            const isSel = s.days.has(iso);
            const cls = ['vp-cal-cell'];
            if (isWE) cls.push('weekend');
            if (isHoliday) cls.push('holiday');
            if (isToday) cls.push('today');
            if (isSel) cls.push('selected');
            cells.push(`<div class="${cls.join(' ')}" data-vp-iso="${iso}">${d}</div>`);
        }
        const trail = (7 - ((startDow + daysInMonth) % 7)) % 7;
        for (let i = 1; i <= trail; i++) {
            cells.push(`<div class="vp-cal-cell other">${i}</div>`);
        }
        grid.innerHTML = cells.join('');

        grid.querySelectorAll('[data-vp-iso]').forEach(cell => {
            cell.addEventListener('click', (e) => {
                const iso = e.currentTarget.dataset.vpIso;
                if (_vacPickerState.days.has(iso)) _vacPickerState.days.delete(iso);
                else _vacPickerState.days.add(iso);
                e.currentTarget.classList.toggle('selected');
                _vpUpdateCount();
            });
        });
    }

    function _vpAnzahl(tage, feiertage) {
        const en = document.documentElement.lang === 'en';
        const urlaub = en ? (tage === 1 ? 'vacation day' : 'vacation days') : (tage === 1 ? 'Urlaubstag' : 'Urlaubstage');
        const frei = en ? (feiertage === 1 ? 'public holiday' : 'public holidays') : (feiertage === 1 ? 'Feiertag' : 'Feiertage');
        return [tage || !feiertage ? tage + ' ' + urlaub : '', feiertage ? feiertage + ' ' + frei : ''].filter(Boolean).join(' + ');
    }

    function _vpUpdateCount() {
        const { dates, feiertage } = _vpCollectDates();
        const countEl = document.getElementById('vpCount');
        const btn = document.getElementById('vpCommit');
        if (countEl) {
            const refH = getVacationRefHours();
            // Stunden-Summe: tagesweise Sollstunden, Fallback Wochenschnitt
            let totalHours = 0;
            dates.forEach(iso => {
                const dow = new Date(iso + 'T00:00:00').getDay();
                let h = (data.settings.hours && data.settings.hours[dow]) || 0;
                if (h <= 0) h = refH;
                totalHours += h;
            });
            const mode = getVacationMode();
            const alle = dates.concat([...feiertage.keys()]).sort();
            const en = document.documentElement.lang === 'en';
            const rangeStr = alle.length ? alle[0] + ' – ' + alle[alle.length-1] : (en ? 'No days to book' : 'Keine Tage zu buchen');
            const stunden = mode === 'hours' && dates.length ? (Math.round(totalHours * 10) / 10) + (en ? ' h vacation · ' : ' h Urlaub · ') : '';
            countEl.innerHTML = `<strong>${_vpAnzahl(dates.length, feiertage.size)}</strong><div class="vp-count-sub">${stunden}${rangeStr}</div>`;
        }
        if (btn) btn.disabled = dates.length + feiertage.size === 0;
    }

    function _vpSwitchMode(mode) {
        _vacPickerState.mode = mode;
        document.querySelectorAll('.vp-tab').forEach(t => t.classList.toggle('active', t.dataset.vpMode === mode));
        document.querySelectorAll('.vp-pane').forEach(p => p.classList.toggle('active', p.dataset.vpMode === mode));
        _vpUpdateCount();
    }

    function openVacationPicker(typeArg) {
        _vpInjectStyles();
        const today = new Date();
        const seedDate = (function(){
            const el = document.getElementById('inpDate');
            return (el && el.value) ? el.value : toLocalISODate(today);
        })();

        _vacPickerState = {
            mode: 'range',
            ranges: [{ start: seedDate, end: '' }],
            days: new Set(),
            skipWeekends: true,
            feiertageBuchen: true,
            type: typeArg || 'vacation',
            viewYear: today.getFullYear(),
            viewMonth: today.getMonth()
        };

        const overlay = document.createElement('div');
        overlay.className = 'vp-overlay';
        overlay.id = 'vpOverlay';
        overlay.innerHTML = `
            <div class="vp-modal" role="dialog" aria-labelledby="vpTitle">
                <div class="vp-head">
                    <div class="vp-head-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                    </div>
                    <div>
                        <h3 class="vp-head-title" id="vpTitle">Urlaub planen</h3>
                        <div class="vp-head-sub">Mehrere Zeiträume oder einzelne Tage auf einmal buchen</div>
                    </div>
                    <button class="vp-close" id="vpClose" aria-label="Schließen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
                </div>
                <div class="vp-tabs">
                    <button class="vp-tab active" data-vp-mode="range">Zeitraum</button>
                    <button class="vp-tab" data-vp-mode="days">Einzelne Tage</button>
                </div>
                <div class="vp-body">
                    <div class="vp-pane active" data-vp-mode="range">
                        <div id="vpRangeList"></div>
                        <button class="vp-range-add" id="vpAddRange">+ Weiteren Zeitraum hinzufügen</button>
                    </div>
                    <div class="vp-pane" data-vp-mode="days">
                        <div class="vp-cal-nav">
                            <button id="vpPrevMonth" aria-label="Vorheriger Monat">‹</button>
                            <div class="vp-cal-label" id="vpCalLabel"></div>
                            <button id="vpNextMonth" aria-label="Nächster Monat">›</button>
                        </div>
                        <div class="vp-cal-grid" id="vpCalGrid"></div>
                    </div>
                    <div class="vp-opts">
                        <label class="vp-opt">
                            <input type="checkbox" id="vpSkipWE" checked>
                            <span class="vp-opt-mark"></span>
                            <span>Wochenenden überspringen <span class="vp-opt-sub">(Sa &amp; So nie als Urlaub buchen)</span></span>
                        </label>
                        <label class="vp-opt">
                            <input type="checkbox" id="vpFeiertage" checked>
                            <span class="vp-opt-mark"></span>
                            <span>${document.documentElement.lang === 'en' ? 'Record public holidays separately' : 'Feiertage separat eintragen'} <span class="vp-opt-sub">${document.documentElement.lang === 'en' ? '(no vacation deducted)' : '(ohne Urlaubsabzug)'}</span></span>
                        </label>
                    </div>
                </div>
                <div class="vp-foot">
                    <div class="vp-count" id="vpCount"><strong>0</strong> Tage werden gebucht<div class="vp-count-sub">Noch nichts ausgewählt</div></div>
                    <button class="vp-btn vp-btn-ghost" id="vpCancel">Abbrechen</button>
                    <button class="vp-btn vp-btn-primary" id="vpCommit" disabled>${document.documentElement.lang === 'en' ? 'Book days' : 'Tage buchen'}</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('active'));

        const close = () => {
            overlay.classList.remove('active');
            setTimeout(() => overlay.remove(), 220);
        };

        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        document.getElementById('vpClose').addEventListener('click', close);
        document.getElementById('vpCancel').addEventListener('click', close);

        document.querySelectorAll('.vp-tab').forEach(t => {
            t.addEventListener('click', () => _vpSwitchMode(t.dataset.vpMode));
        });

        document.getElementById('vpAddRange').addEventListener('click', () => {
            _vacPickerState.ranges.push({ start: '', end: '' });
            _vpRenderRanges();
        });

        document.getElementById('vpPrevMonth').addEventListener('click', () => {
            const s = _vacPickerState;
            s.viewMonth--;
            if (s.viewMonth < 0) { s.viewMonth = 11; s.viewYear--; }
            _vpRenderCalendar();
        });
        document.getElementById('vpNextMonth').addEventListener('click', () => {
            const s = _vacPickerState;
            s.viewMonth++;
            if (s.viewMonth > 11) { s.viewMonth = 0; s.viewYear++; }
            _vpRenderCalendar();
        });

        document.getElementById('vpSkipWE').addEventListener('change', (e) => {
            _vacPickerState.skipWeekends = e.target.checked;
            _vpUpdateCount();
        });
        document.getElementById('vpFeiertage').addEventListener('change', (e) => {
            _vacPickerState.feiertageBuchen = e.target.checked;
            _vpUpdateCount();
        });

        document.getElementById('vpCommit').addEventListener('click', () => {
            _vpCommit(close);
        });

        _vpRenderRanges();
        _vpRenderCalendar();
        _vpUpdateCount();
    }

    function _vpCommit(closeFn) {
        const { dates, feiertage } = _vpCollectDates();
        if (dates.length + feiertage.size === 0) return;
        const s = _vacPickerState;
        const dateSet = new Set(dates);

        // Konflikte mit bestehenden Einträgen (anderer Typ)
        const conflicts = data.entries.filter(e => dateSet.has(e.date) && e.type !== s.type && _vpBelegt(e));

        const doCommit = () => {
            data.entries = data.entries.filter(e => !(dateSet.has(e.date) && _vpBelegt(e)));

            const avgWorkHours = getVacationRefHours();

            const infoForType = (t) => (t === 'vacation' ? 'Urlaubstag' : (t === 'sick' ? 'Krankmeldung' : (t === 'holiday' ? 'Feiertag' : t)));
            // Während der Rückfrage können weitere Einträge hinzugekommen sein.
            const belegt = new Set(data.entries.filter(_vpBelegt).map(e => e.date));
            for (const iso of feiertage.keys()) if (belegt.has(iso)) feiertage.delete(iso);
            dates.concat([...feiertage.keys()]).forEach(iso => {
                const d = new Date(iso + 'T00:00:00');
                const dow = d.getDay();
                const name = feiertage.get(iso);
                const type = name ? 'holiday' : s.type;
                let expected = typeof getJobHours === 'function' ? getJobHours('primary', dow) : (data.settings.hours[dow] || 0);
                if (!name && expected <= 0) expected = avgWorkHours;
                data.entries.push({
                    id: Date.now() + Math.random(),
                    date: iso,
                    type,
                    worked: expected,
                    expected: expected,
                    diff: 0,
                    info: name ? 'Feiertag | ' + name : infoForType(type),
                    isPeriod: false,
                    breakMins: 0,
                    shiftStart: '',
                    shiftEnd: '',
                    start: '',
                    end: '',
                    shiftWarning: false,
                    timestamp: Date.now()
                });
            });

            data.entries.sort((a, b) => new Date(b.date) - new Date(a.date));
            recalculateVacationUsed();
            save();
            try { updateUI(); } catch (e) {}
            try { renderLists && renderLists(); } catch (e) {}
            if (typeof closeFn === 'function') closeFn();
            showCustomMessage(document.documentElement.lang === 'en' ? 'Days booked' : 'Tage gebucht', _vpAnzahl(dates.length, feiertage.size), 'success');
        };

        if (conflicts.length > 0) {
            showCustomConfirm(
                '⚠️ Einträge überschreiben?',
                `${conflicts.length} der gewählten Tage haben bereits andere Einträge (z.B. Arbeit / Schule). Sollen sie überschrieben werden?`,
                doCommit,
                null
            );
        } else {
            doCommit();
        }
    }

    // Die Rechnung steht in Assets/js/feiertage.js, das Berichtsheft benutzt dieselbe.
    function getGermanHolidays(year) {
        return mwlFeiertage(year, (data.settings && data.settings.bundesland) || '');
    }

    // ─── GESETZLICHE FEIERTAGE VON SELBST EINTRAGEN ─────────────────
    // Ein gewoehnlicher Feiertagseintrag (Ist = Soll, Saldo 0) mit autoFeiertag: true. Gespeichert und
    // nicht nur angezeigt, weil rund 45 Dateien data.entries selbst lesen (Verlauf, PDF, Berichtsheft …).
    // Er weicht jedem eigenen Eintrag desselben Tages und Jobs. Keine Soll-Rechnung darf ihn mitzaehlen,
    // sonst haengt der Saldo eines gearbeiteten Feiertags daran, was zuerst da war (6 h: −2 oder +6).
    // Wer ihn bearbeitet, macht ihn zum eigenen Eintrag: autoFeiertag auf false setzen, nicht loeschen,
    // denn P2P mischt per Object.assign und laesst fehlende Felder stehen.
    //
    // settings.feiertage = { aus, stand, gesetzt }. gesetzt: 'Datum|Job' je eingetragenem Platzhalter.
    // Steht ein Tag dort und ist trotzdem leer, hat ihn der Nutzer geloescht, und er bleibt leer.
    // Die Liste wird nie gekuerzt (rund zehn Tage im Jahr): ein anderes Geraet kann den Platzhalter noch
    // nach Monaten mitbringen. Geaenderte Sollstunden schreiben ihn nicht um, wie jeden alten Tag.
    const FEIERTAG_TAGE = 28;
    let feiertagLauf = '';   // Kalendertag des letzten Abgleichs

    function sichererFeiertag(datum) {
        const f = mwlFeiertagAm(datum, (data.settings && data.settings.bundesland) || '');
        return f && f.sicher ? f.name : '';
    }

    // Auf jedem Geraet dieselbe id, damit der Abgleich zwischen Geraeten keinen zweiten anlegt. Eine
    // Zahl, weil der Verlauf sie in onclick schreibt; zwei Tage zurueck, damit sie nie vor Date.now()
    // liegt (ki-assistent.js vergibt „hoechste id + 1“).
    function autoFeiertagId(datum, jobId) {
        let h = 2166136261;
        for (let i = 0; i < jobId.length; i++) h = Math.imul(h ^ jobId.charCodeAt(i), 16777619) >>> 0;
        const [j, m, t] = datum.split('-').map(Number);
        return Date.UTC(j, m - 1, t - 2) + h % 864e5;
    }

    // Idempotent: laeuft beim Start, vor jedem Speichern und an einem neuen Tag.
    // true = an den Eintraegen hat sich etwas geaendert.
    function feiertageAbgleichen() {
        const s = data.settings;
        if (!s || !Array.isArray(data.entries)) return false;
        const jetzt = new Date();
        const vor = n => toLocalISODate(new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - n));
        const bis = feiertagLauf = vor(0), merk = s.feiertage || {};
        const stand = /^\d{4}-\d{2}-\d{2}$/.test(merk.stand || '') ? merk.stand : bis;
        const ab = [vor(FEIERTAG_TAGE), stand].sort()[0];

        const eigene = new Set(), beginn = {};
        data.entries.forEach(e => {
            if (!e || !e.date || e.type === 'korrektur' || istAutoFeiertag(e)) return;
            const job = schulJob(e);
            eigene.add(e.date + '|' + job);
            if (!beginn[job] || e.date < beginn[job]) beginn[job] = e.date;
        });
        const leer = !Object.keys(beginn).length;

        const tage = new Map();
        if (!merk.aus) for (let j = +ab.slice(0, 4); j <= +bis.slice(0, 4); j++) {
            getGermanHolidays(j).forEach(f => { if (!f.teils && f.date >= ab && f.date <= bis) tage.set(f.date, f.name); });
        }

        // Ohne einen einzigen eigenen Eintrag (alles geloescht) ist auch das Geloeschte vergessen.
        const gesetzt = new Set(!leer && Array.isArray(merk.gesetzt) ? merk.gesetzt : []), da = new Set();
        let geaendert = false;
        const bleiben = data.entries.filter(e => {
            if (!istAutoFeiertag(e)) return true;
            const job = schulJob(e), k = e.date + '|' + job;
            if (da.has(k)) return false;
            if (eigene.has(k) || !beginn[job] || e.date <= beginn[job] || (e.date >= ab && e.date <= bis && !tage.has(e.date))) {
                gesetzt.delete(k);
                return false;
            }
            da.add(k); gesetzt.add(k);
            return true;
        });
        if (bleiben.length !== data.entries.length) { data.entries = bleiben; geaendert = true; }

        const neu = [];
        getJobs().forEach(job => tage.forEach((name, datum) => {
            const k = datum + '|' + job.id, soll = getJobHours(job.id, new Date(datum + 'T00:00:00').getDay());
            if (!beginn[job.id] || datum <= beginn[job.id] || !(soll > 0) || eigene.has(k) || gesetzt.has(k)) return;
            const id = autoFeiertagId(datum, job.id);
            if (data.entries.some(e => e.id === id)) return;
            gesetzt.add(k);
            // timestamp 0: jede echte Bearbeitung auf einem anderen Geraet ist neuer.
            neu.push({
                id, date: datum, type: 'holiday', worked: soll, expected: soll, diff: 0, info: 'Feiertag | ' + name,
                isPeriod: false, jobId: job.id, breakMins: 0, shiftStart: '', shiftEnd: '', start: '', end: '',
                shiftWarning: false, timestamp: 0, autoFeiertag: true
            });
        }));
        if (neu.length) {
            data.entries.push(...neu);
            data.entries.sort((a, b) => new Date(b.date) - new Date(a.date));
            geaendert = true;
        }
        if (!leer || s.feiertage) {
            s.feiertage = Object.assign({}, merk, { stand: bis, gesetzt: [...gesetzt].sort() });
        }
        return geaendert;
    }

    // Bringt ein anderes Geraet oder ein altes Backup einen Platzhalter mit, den der Nutzer hier
    // geloescht hat?
    function autoFeiertagGeloescht(e) {
        const g = data.settings && data.settings.feiertage && data.settings.feiertage.gesetzt;
        return istAutoFeiertag(e) && Array.isArray(g) && g.includes(e.date + '|' + schulJob(e))
            && !data.entries.some(x => istAutoFeiertag(x) && x.date === e.date && schulJob(x) === schulJob(e));
    }

    // Die App blieb ueber Nacht offen. Erst den gespeicherten Stand holen: ein anderer Tab kann
    // inzwischen gebucht haben, und save() schreibt immer alles.
    function feiertageNeuerTag() {
        if (document.hidden || !feiertagLauf || feiertagLauf === toLocalISODate(new Date())) return;
        const p = JSON.parse(localStorage.getItem('tg_pro_data') || 'null');
        if (!p || !Array.isArray(p.entries)) return;
        Object.assign(data, p, { settings: Object.assign({}, data.settings, p.settings) });
        if (feiertageAbgleichen()) save(); else updateUI();
    }

    // Arbeit an einem gesetzlichen Feiertag zaehlt erst einmal wie an jedem Tag gegen das Soll. In den
    // meisten Betrieben ist der Feiertag aber bezahlt und die Arbeit kommt obendrauf: das weiss nur
    // der Nutzer.
    function frageFeiertagsarbeit(entry) {
        const name = sichererFeiertag(entry.date), soll = parseFloat(entry.expected) || 0;
        // Nur fuer die Arbeit, die das volle Tagessoll traegt: nicht fuer den Schultag selbst und nicht
        // fuer den Rest nach einem kurzen.
        if (!name || !(soll > 0) || !entryCarriesDaySoll(entry) || schulTagesRest(entry.date, schulJob(entry)) !== null) return false;
        const en = document.documentElement.lang === 'en', titel = en && window.mwlEn ? window.mwlEn(name) : name;
        showCustomConfirm(
            en ? 'Work on a public holiday' : 'Arbeit am Feiertag',
            en ? `${titel}: if the holiday is paid as well, your ${schulDauer(entry.worked)} count as extra. If it was a regular shift, they count against your target of ${schulDauer(soll)}.`
               : `${titel}: Wird dir der Feiertag zusätzlich angerechnet, zählen deine ${schulDauer(entry.worked)} als Plus. War es ein normaler Arbeitstag, zählen sie gegen dein Soll von ${schulDauer(soll)}.`,
            () => {
                const jetzt = Date.now();
                data.entries.push({
                    id: jetzt, date: entry.date, type: 'holiday', worked: soll, expected: soll, diff: 0, info: 'Feiertag | ' + name,
                    isPeriod: false, jobId: schulJob(entry), breakMins: 0, shiftStart: '', shiftEnd: '', start: '', end: '',
                    shiftWarning: false, timestamp: jetzt
                });
                schultagAbgleichen(entry.date, schulJob(entry));
                data.entries.sort((a, b) => new Date(b.date) - new Date(a.date));
                save();
                if (document.getElementById('view-history').classList.contains('active') && typeof renderHistoryView === 'function') renderHistoryView();
            },
            () => { /* zaehlt gegen das Soll */ },
            { confirmText: en ? 'Count as extra' : 'Als Plus zählen', cancelText: en ? 'Regular day' : 'Normaler Tag' }
        );
        return true;
    }
