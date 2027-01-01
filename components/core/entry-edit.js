// ═══ CORE: ENTRY-EDIT ═══

    // --- ADVANCED EDIT ENTRY MODAL FUNCTIONS ---
    let editingEntryId = null;
    let editManualHoursOverride = false;
    let editSollGeladen = '';   // Stand des Soll-Felds beim Oeffnen: unveraendert = nicht von Hand gesetzt

    function openEditModal(id) {
        const entry = data.entries.find(x => x.id === id);
        if (!entry) return;

        editingEntryId = id;
        editManualHoursOverride = false;

        // Basic fields
        document.getElementById('editInpDate').value = entry.date;
        edFillTypes(entry.type);
        document.getElementById('editInpType').value = entry.type;
        document.getElementById('editInpHours').value = entry.worked || '';
        document.getElementById('editInpProject').value = entry.project || '';
        document.getElementById('editInpNotes').value = entry.info || '';

        // Time fields
        // Zuverlässigste Quelle für Start/Ende: Info-String ("HH:MM - HH:MM")
        // wurde immer korrekt gesetzt, bevor der shiftEnd-Bug die gespeicherten Felder korrumpierte.
        let displayStart = entry.shiftStart || entry.start || '';
        let displayEnd = entry.endIsRaw ? (entry.end || entry.shiftEnd || '') : '';

        if (!displayEnd) {
            const timeMatch = (entry.info || '').match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
            if (timeMatch) {
                displayStart = displayStart || timeMatch[1];
                displayEnd = timeMatch[2];
            } else if (entry.shiftEnd) {
                // Letzter Fallback: breakMins abziehen
                if (entry.breakMins > 0) {
                    const [h, m] = entry.shiftEnd.split(':').map(Number);
                    const totalMins = h * 60 + m - entry.breakMins;
                    displayEnd = `${String(Math.floor(totalMins / 60)).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`;
                } else {
                    displayEnd = entry.shiftEnd;
                }
            }
        }

        document.getElementById('editInpStart').value = displayStart;
        document.getElementById('editInpEnd').value = displayEnd;
        document.getElementById('editInpBreak').value = entry.breakMins || '';

        // Job-Auswahl (nur bei mehreren Jobs sichtbar)
        try {
            const editJobRow = document.getElementById('editJobRow');
            const editJobSel = document.getElementById('editInpJob');
            if (editJobSel && typeof getJobs === 'function') {
                const jobs = getJobs();
                editJobSel.innerHTML = jobs.map(function(j){ return '<option value="'+j.id+'">'+(typeof esc==='function'?esc(j.name):j.name)+'</option>'; }).join('');
                editJobSel.value = (typeof getEntryJobId === 'function') ? getEntryJobId(entry) : (entry.jobId || 'primary');
                if (editJobRow) editJobRow.style.display = (jobs.length > 1) ? '' : 'none';
            }
        } catch(e) {}

        // Advanced fields
        // Beim kurzen Schultag steht im Eintrag nur die Schulzeit als Soll; das Feld heisst
        // „Sollstunden fuer den Tag“ und zeigt den Tag.
        // Eine 0 steht nur da, wenn sie jemand von Hand gesetzt hat; leer heisst „rechnet die App“.
        editSollGeladen = String((istKurzerSchultag(entry) ? entry.schoolSoll : entry.expected) || (entry.ohneSoll ? '0' : ''));
        document.getElementById('editInpExpected').value = editSollGeladen;
        edSchuleLaden(entry);
        document.getElementById('editInpDiff').value = entry.diff !== undefined ? (entry.diff >= 0 ? '+' : '') + entry.diff.toFixed(2) + 'h' : '';
        const moodSelect = document.getElementById('editInpMood');
        if (moodSelect) moodSelect.value = entry.mood || '';

        edDateTitle();
        populateProjectOptions();
        editTypeChanged();
        recalcEditWorked();
        // Gespeicherte Stunden zeigen, nicht die aus den Zeiten nachgerechneten: weichen
        // sie ab, hat jemand sie von Hand gesetzt — dann gilt das auch hier weiter.
        const nachgerechnet = parseFloat(document.getElementById('editInpHours').value);
        if (entry.worked !== undefined && entry.worked !== null && !isNaN(nachgerechnet) && Math.abs(nachgerechnet - entry.worked) > 0.009) {
            document.getElementById('editInpHours').value = entry.worked;
            editManualHoursOverride = true;
        }
        edSummary();
        if (typeof renderEditCustomFields === 'function') renderEditCustomFields(entry);

        const modal = document.getElementById('editEntryModal');
        modal.classList.add('active');
        const body = modal.querySelector('.ed__body');
        if (body) body.scrollTop = 0;
        const more = modal.querySelector('.ed__more');
        if (more) more.open = !!entry.mood;   // Soll ist immer befuellt, taugt nicht als Signal
    }

    // ── Darstellung des neuen Dialogs (10.10.2026) ──────────────────────────
    // Typen, die ihre Stunden selbst rechnen (saveEditEntry): dort gibt es weder
    // Zeiten noch Stundenfeld, nur einen Satz, was der Tag zaehlt.
    const ED_FIXED_TYPES = ['school', 'vacation', 'gleittag', 'sick', 'holiday'];
    const ED_DE = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

    function edEN() { return document.documentElement.lang === 'en'; }
    function edH(v) {
        if (v === null || v === undefined || isNaN(v)) return '—';
        return v.toLocaleString(mwlLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' h';
    }

    // Bis v8.3.1 kannte das Feld nur die sechs festen Typen. Ein Eintrag mit eigenem
    // Typ fand seinen Wert nicht, .value wurde '' — und Speichern schrieb type: ''.
    function edFillTypes(current) {
        const sel = document.getElementById('editInpType');
        if (!sel) return;
        let types = [];
        try { types = getAllEntryTypes().filter(t => t.id !== 'korrektur' || t.id === current); } catch (e) { types = []; }
        if (types.length) {
            sel.innerHTML = '';
            types.forEach(t => {
                const o = document.createElement('option');
                o.value = t.id;
                o.textContent = (typeof ctCleanLabel === 'function') ? ctCleanLabel(t.label, t.id) : (t.label || t.id);
                sel.appendChild(o);
            });
        }
        if (current && ![...sel.options].some(o => o.value === current)) {
            const o = document.createElement('option');
            o.value = current; o.textContent = current;
            sel.appendChild(o);
        }
        edRenderTypes();
    }

    function edRenderTypes() {
        const box = document.getElementById('edTypes');
        const sel = document.getElementById('editInpType');
        if (!box || !sel) return;
        box.innerHTML = '';
        [...sel.options].forEach(o => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ed__type';
            b.setAttribute('role', 'radio');
            b.dataset.value = o.value;
            let icon = '';
            try { icon = getTypeIconHTML(o.value, 16); } catch (e) { icon = ''; }
            try { const rgb = getTypeRgb(o.value); if (rgb) b.style.setProperty('--type-rgb', rgb); } catch (e) { /* ohne Typfarbe */ }
            b.innerHTML = '<span class="ed__type-i" aria-hidden="true">' + icon + '</span>';
            const l = document.createElement('span');
            l.textContent = o.textContent;
            b.appendChild(l);
            b.addEventListener('click', () => edPickType(o.value, false));
            b.addEventListener('keydown', edTypeKey);
            box.appendChild(b);
        });
        edSyncTypes();
    }

    function edSyncTypes() {
        const sel = document.getElementById('editInpType');
        document.querySelectorAll('#edTypes .ed__type').forEach(b => {
            const on = b.dataset.value === sel.value;
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
        });
    }

    function edPickType(v, focus) {
        const sel = document.getElementById('editInpType');
        if (sel.value === v) return;
        sel.value = v;
        sel.dispatchEvent(new Event('change'));
        edSyncTypes();
        if (focus) { const b = document.querySelector('#edTypes .ed__type[aria-checked="true"]'); if (b) b.focus(); }
    }

    // Radiogruppe: Pfeile wandern UND waehlen (WAI-ARIA), Tab verlaesst die Gruppe.
    function edTypeKey(e) {
        const all = [...document.querySelectorAll('#edTypes .ed__type')];
        const i = all.indexOf(e.currentTarget);
        let n = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % all.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + all.length) % all.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = all.length - 1;
        if (n < 0) return;
        e.preventDefault();
        edPickType(all[n].dataset.value, true);
    }

    function edDateTitle() {
        const v = document.getElementById('editInpDate').value;
        const t = document.getElementById('editModalSubtitle');
        if (!t) return;
        if (!v) { t.textContent = edEN() ? 'Pick a date' : 'Datum wählen'; return; }
        const [y, m, d] = v.split('-').map(Number);
        t.textContent = new Date(y, m - 1, d).toLocaleDateString(mwlLocale(), ED_DE);
    }

    function edPickDate() {
        const inp = document.getElementById('editInpDate');
        try { if (typeof inp.showPicker === 'function') { inp.showPicker(); return; } } catch (e) { /* ohne Nutzergeste o. ae. */ }
        inp.focus();
    }

    function edDateChanged() {
        edDateTitle();
        // Das Soll gehoert zum Tag, nicht zum Eintrag: auf ein anderes Datum verschoben gilt
        // dessen Soll — ausser jemand hat es hier von Hand gesetzt.
        const soll = document.getElementById('editInpExpected');
        if (soll.value === editSollGeladen) { soll.value = ''; editSollGeladen = ''; }
        edSchuleText();
        recalcEditWorked();
        edSummary();
    }

    function edSollFor() {
        const manual = parseFloat(document.getElementById('editInpExpected').value);
        if (!isNaN(manual)) return manual;
        const dateVal = document.getElementById('editInpDate').value;
        if (!dateVal) return null;
        const job = document.getElementById('editInpJob');
        return arbeitsSoll(dateVal, (job && job.value) || 'primary', editingEntryId);
    }

    function edSummary() {
        const sollEl = document.getElementById('edSoll');
        const saldoEl = document.getElementById('edSaldo');
        if (!sollEl || !saldoEl) return;
        const soll = edSollFor();
        const ist = parseFloat(document.getElementById('editInpHours').value);
        sollEl.textContent = edH(soll);
        saldoEl.classList.remove('is-pos', 'is-neg');
        if (soll === null || isNaN(ist)) { saldoEl.textContent = '—'; }
        else {
            const diff = Math.round((ist - soll) * 100) / 100;
            saldoEl.textContent = (diff > 0 ? '+' : diff < 0 ? '−' : '±') + edH(Math.abs(diff));
            if (diff > 0) saldoEl.classList.add('is-pos');
            if (diff < 0) saldoEl.classList.add('is-neg');
        }
        const ov = document.getElementById('edOverride');
        if (ov) ov.hidden = !editManualHoursOverride;
    }

    // Schichtband: Anwesenheit von Beginn bis Ende auf einer Tagesleiste. Die Pause
    // wird bewusst NICHT eingezeichnet — die App weiss nicht, wann sie war.
    function edBand(startMins, endMins) {
        const ticksEl = document.getElementById('edTicks');
        const shift = document.getElementById('edShift');
        const band = document.getElementById('edBand');
        if (!ticksEl || !shift || !band) return;
        const has = startMins !== null && endMins !== null;
        let lo = 6, hi = 20;
        if (has) {
            lo = Math.min(lo, Math.floor(startMins / 60) - 1);
            hi = Math.max(hi, Math.ceil(endMins / 60) + 1);
            lo = Math.max(0, lo);
        }
        const span = hi - lo;
        const step = span > 18 ? 4 : span > 12 ? 2 : 1;
        let html = '';
        for (let h = Math.ceil(lo / step) * step; h <= hi; h += step) {
            const pct = ((h - lo) / span) * 100;
            html += '<span style="left:' + pct.toFixed(2) + '%">' + String(h % 24).padStart(2, '0') + '</span>';
        }
        ticksEl.innerHTML = html;
        band.classList.toggle('is-empty', !has);
        if (has) {
            const l = ((startMins / 60 - lo) / span) * 100;
            const r = 100 - ((endMins / 60 - lo) / span) * 100;
            shift.style.clipPath = 'inset(0 ' + Math.max(0, r).toFixed(2) + '% 0 ' + Math.max(0, l).toFixed(2) + '% round 7px)';
        } else {
            shift.style.clipPath = 'inset(0 50% 0 50% round 7px)';
        }
    }

    function edHoursFromTimes() {
        editManualHoursOverride = false;
        recalcEditWorked();
        edSummary();
        const h = document.getElementById('editInpHours');
        if (h) h.focus();
    }

    // ── Schultag: ganzer Tag oder Schule und Betrieb (Regeln: school-rules.js) ──
    function edSchuleKurz() {
        const r = document.querySelector('input[name="edSchoolMode"]:checked');
        return document.getElementById('editInpType').value === 'school' && !!r && r.value === 'kurz';
    }
    function edSchuleModus(modus) {
        const r = document.querySelector('input[name="edSchoolMode"][value="' + modus + '"]');
        if (r) r.checked = true;
        edSchuleZeigen();
        if (modus === 'kurz') {
            const leer = ['edSchoolStart', 'edSchoolEnd'].map(id => document.getElementById(id)).find(el => el && !el.value);
            if (leer) leer.focus();
        }
    }
    function edSchuleLaden(entry) {
        const kurz = istKurzerSchultag(entry), vorlage = kurz ? entry : letzterKurzerSchultag();
        document.getElementById('edSchoolStart').value = (entry.type === 'school' && entry.start) || (vorlage && vorlage.start) || '';
        document.getElementById('edSchoolEnd').value = (entry.type === 'school' && entry.end) || '';
        document.getElementById('edSchoolWeg').value = (vorlage && vorlage.schoolWeg) || '';
        document.querySelector('input[name="edSchoolMode"][value="' + (kurz ? 'kurz' : 'ganz') + '"]').checked = true;
    }
    function edSchuleZeigen() {
        const schule = document.getElementById('editInpType').value === 'school';
        document.getElementById('edSchoolSection').hidden = !schule;
        document.getElementById('edSchoolTimes').hidden = !edSchuleKurz();
        edSchuleText();
    }
    // Tagessoll fuer den Schultag: das Feld, sonst die Einstellungen. Nie der Rest oder 0 —
    // die Schule selbst ist ja der Eintrag, der den Tag traegt.
    function edSchuleSoll() {
        const manual = parseFloat(document.getElementById('editInpExpected').value);
        if (manual > 0) return manual;
        const v = document.getElementById('editInpDate').value;
        return v ? (parseFloat(editJobHoursDefault(new Date(v + 'T00:00:00').getDay())) || 0) : 0;
    }
    function edSchuleText() {
        if (!edSchuleKurz()) return;
        const info = document.getElementById('editInfoText'), soll = edSchuleSoll();
        const von = document.getElementById('edSchoolStart').value, bis = document.getElementById('edSchoolEnd').value;
        const h = schulZeit(von, bis, document.getElementById('edSchoolWeg').value);
        if (!(soll > 0)) info.textContent = schulL('Für diesen Wochentag sind keine Sollstunden eingestellt.', 'No target hours are set for this weekday.');
        else if (h === null) info.textContent = von && bis ? schulL('Das Unterrichtsende liegt vor dem Beginn.', 'Lessons end before they start.')
            : schulL('Trag ein, wann Unterricht war. Pausen und der Weg in den Betrieb zählen mit.', 'Enter when you had lessons. Breaks and the trip to the company count.');
        else if (h >= soll) info.textContent = schulL('Die Schule füllt deine ' + schulDauer(soll) + ' schon aus.', 'School already covers your ' + schulDauer(soll) + '.');
        else info.textContent = schulL('Schule zählt ' + schulDauer(h) + '. Für den Betrieb bleiben ' + schulDauer(soll - h) + ' Soll, die Zeit dort ist ein eigener Eintrag vom Typ Arbeit.',
            'School counts ' + schulDauer(h) + '. That leaves a target of ' + schulDauer(soll - h) + ' for the company, entered separately as work.');
    }

    function populateProjectOptions() {
        const datalist = document.getElementById('editProjectList');
        datalist.innerHTML = '';
        if (data.settings.projects && data.settings.projects.length > 0) {
            data.settings.projects.forEach(project => {
                const option = document.createElement('option');
                option.value = project;
                datalist.appendChild(option);
            });
        }
    }

    function editTypeChanged() {
        const type = document.getElementById('editInpType').value;
        const timeSection = document.getElementById('editTimeSection');
        const fixed = ED_FIXED_TYPES.includes(type);

        // Zeiten und Stunden nur fuer Typen, deren Stunden saveEditEntry() aus dem
        // Feld uebernimmt (Arbeit und eigene Typen). Vorher hing das an type === 'work':
        // eigene Typen hatten ein Stundenfeld, aber keine Zeiten.
        timeSection.style.display = fixed ? 'none' : '';

        // Saetze spiegeln, was saveEditEntry() fuer den Typ wirklich rechnet.
        const typeLabels = {
            'school': ['Ein Berufsschultag zählt mit den Sollstunden des Tages. Der Saldo bleibt gleich.', 'A vocational school day counts with the target hours of the day. Your balance stays the same.'],
            'vacation': ['Ein Urlaubstag zählt mit den Sollstunden des Tages. Der Saldo bleibt gleich.', 'A vacation day counts with the target hours of the day. Your balance stays the same.'],
            'gleittag': ['Ein Gleittag zieht die Sollstunden des Tages vom Saldo ab.', 'A flex day takes the target hours of the day off your balance.'],
            'sick': ['Ein Krankheitstag zählt mit den Sollstunden des Tages. Der Saldo bleibt gleich.', 'A sick day counts with the target hours of the day. Your balance stays the same.'],
            'holiday': ['Ein Feiertag zählt mit den Sollstunden des Tages. Der Saldo bleibt gleich.', 'A public holiday counts with the target hours of the day. Your balance stays the same.']
        };
        const note = document.getElementById('editFooterInfo');
        const infoText = document.getElementById('editInfoText');
        if (fixed && typeLabels[type]) {
            infoText.textContent = typeLabels[type][edEN() ? 1 : 0];
            note.hidden = false;
        } else {
            infoText.textContent = '';
            note.hidden = true;
        }
        edSchuleZeigen();
        edSyncTypes();
    }

    function recalcEditWorked() {
        const startVal = document.getElementById('editInpStart').value;
        const endVal = document.getElementById('editInpEnd').value;
        const breakVal = parseInt(document.getElementById('editInpBreak').value) || 0;

        const grossEl = document.getElementById('editCalcGross');
        const breakEl = document.getElementById('editCalcBreak');
        const netEl = document.getElementById('editCalcNet');

        if (!startVal || !endVal) {
            grossEl.textContent = '—';
            breakEl.textContent = breakVal ? breakVal + ' min' : '—';
            netEl.textContent = '—';
            edBand(null, null);
            edSummary();
            return;
        }

        const [h1, m1] = startVal.split(':').map(Number);
        const [h2, m2] = endVal.split(':').map(Number);

        let startMins = h1 * 60 + m1;
        let endMins = h2 * 60 + m2;

        // Handle overnight shifts
        if (endMins < startMins) endMins += 24 * 60;

        const grossMins = endMins - startMins;
        const netMins = grossMins - breakVal;

        const grossHours = grossMins / 60;
        const netHours = netMins / 60;

        // Band und Rechenzeile folgen den Zeiten immer — auch wenn die Stunden von
        // Hand ueberschrieben sind; nur das Stundenfeld bleibt dann unangetastet.
        edBand(startMins, endMins);
        grossEl.textContent = edH(grossHours);
        breakEl.textContent = breakVal + ' min';
        netEl.textContent = edH(netHours);
        if (editManualHoursOverride) { edSummary(); return; }

        // Auto-fill hours field
        if (netHours >= 0) {
            document.getElementById('editInpHours').value = netHours.toFixed(2);
        }

        // Update diff preview
        const dateVal = document.getElementById('editInpDate').value;
        if (dateVal) {
            const dayIndex = new Date(dateVal).getDay();
            const expected = parseFloat(document.getElementById('editInpExpected').value) || editJobHoursDefault(dayIndex) || 0;
            const diff = netHours - expected;
            document.getElementById('editInpDiff').value = (diff >= 0 ? '+' : '') + diff.toFixed(2) + 'h';
        }
        edSummary();
    }

    // Soll-Default für den im Edit-Modal gewählten Job (fällt auf Legacy zurück)
    function editJobHoursDefault(dayIndex) {
        const sel = document.getElementById('editInpJob');
        const jid = sel && sel.value ? sel.value : 'primary';
        if (typeof getJobHours === 'function') return getJobHours(jid, dayIndex);
        return (data.settings.hours && data.settings.hours[dayIndex]) || 0;
    }

    function editHoursManualChanged() {
        const val = document.getElementById('editInpHours').value;
        if (val && val.trim() !== '') {
            editManualHoursOverride = true;
            // Update diff preview
            const dateVal = document.getElementById('editInpDate').value;
            if (dateVal) {
                const dayIndex = new Date(dateVal).getDay();
                const expected = parseFloat(document.getElementById('editInpExpected').value) || editJobHoursDefault(dayIndex) || 0;
                const diff = parseFloat(val) - expected;
                document.getElementById('editInpDiff').value = (diff >= 0 ? '+' : '') + diff.toFixed(2) + 'h';
            }
        }
    }

    function closeEditModal() {
        document.getElementById('editEntryModal').classList.remove('active');
        editingEntryId = null;
        editManualHoursOverride = false;
    }

    function saveEditEntry() {
        if (!editingEntryId) return;

        const entry = data.entries.find(x => x.id === editingEntryId);
        if (!entry) return;

        const newDate = document.getElementById('editInpDate').value;
        const newType = document.getElementById('editInpType').value;
        const newWorked = parseFloat(document.getElementById('editInpHours').value);
        const newProject = document.getElementById('editInpProject').value.trim();
        const newInfo = document.getElementById('editInpNotes').value.trim();

        // Time fields
        const newStart = document.getElementById('editInpStart').value;
        const newEnd = document.getElementById('editInpEnd').value;
        const newBreak = parseInt(document.getElementById('editInpBreak').value) || 0;

        // Advanced fields
        const newExpected = parseFloat(document.getElementById('editInpExpected').value);
        const newMood = document.getElementById('editInpMood')?.value || '';

        if (!newDate) {
            showCustomMessage(edEN() ? 'Date missing' : 'Datum fehlt', edEN() ? 'Pick the day this entry belongs to.' : 'Wähle den Tag, zu dem der Eintrag gehört.', 'error');
            return;
        }

        const warKurz = istKurzerSchultag(entry);
        const alt = { datum: entry.date, job: schulJob(entry), ganzerTag: zaehltGanzenTag(entry), soll: parseFloat(warKurz ? entry.schoolSoll : entry.expected) || 0 };
        let schulWerte = null;
        if (newType === 'school' && edSchuleKurz()) {
            schulWerte = kurzerSchultagWerte(document.getElementById('edSchoolStart').value, document.getElementById('edSchoolEnd').value, document.getElementById('edSchoolWeg').value, edSchuleSoll());
            if (!schulWerte) {
                edSchuleText();
                showCustomMessage(schulL('Unterricht prüfen', 'Check the lesson times'), document.getElementById('editInfoText').textContent, 'error');
                return;
            }
        }

        // Update entry
        entry.date = newDate;
        entry.type = newType;
        entry.project = newProject || undefined;
        entry.info = newInfo || undefined;
        entry.mood = newMood || undefined;
        if (typeof collectEditCustomFieldValues === 'function') {
            entry.customFieldValues = collectEditCustomFieldValues();
        }

        // Time data
        if (newStart) entry.shiftStart = entry.start = newStart;
        if (newEnd) { entry.shiftEnd = entry.end = newEnd; entry.endIsRaw = true; }
        entry.breakMins = newBreak;

        // Job (falls Auswahl vorhanden)
        const editJobSelSave = document.getElementById('editInpJob');
        if (editJobSelSave && editJobSelSave.value && typeof getJobs === 'function' && getJobs().some(function(j){ return j.id === editJobSelSave.value; })) {
            entry.jobId = editJobSelSave.value;
        }
        const entryJobId = (typeof getEntryJobId === 'function') ? getEntryJobId(entry) : (entry.jobId || 'primary');

        // Calculate expected if not manually set
        const dayIndex = new Date(newDate).getDay();
        const jobDaySoll = (typeof getJobHours === 'function') ? getJobHours(entryJobId, dayIndex) : (data.settings.hours[dayIndex] || 0);
        if (newType === 'school' || (newType === 'holiday' && isNaN(newExpected))) {
            entry.expected = newExpected > 0 ? newExpected : jobDaySoll;
        } else if (!isNaN(newExpected)) {
            // Manuell gesetzt → exakt übernehmen
            entry.expected = newExpected;
        } else {
            // Auto: Split-Shift/Wiederanmeldung — trägt ein anderer Eintrag am selben Tag & JOB
            // schon das Tagessoll, zählt dieser Eintrag als reine Zusatzzeit (expected 0).
            // Nach einem kurzen Schultag gilt der Rest vom Tagessoll.
            entry.expected = arbeitsSoll(newDate, entryJobId, entry.id);
        }
        const anderswo = isNaN(newExpected) && !entry.expected && sollStehtAnderswo(newDate, entryJobId, entry.id);
        if (anderswo) entry.sollAnderswo = true; else if (entry.sollAnderswo) entry.sollAnderswo = false;
        if (newExpected === 0 && !entry.expected) entry.ohneSoll = true; else if (entry.ohneSoll) entry.ohneSoll = false;

        // Type-specific logic
        if (!schulWerte) { delete entry.schoolSoll; delete entry.schoolWeg; }
        if (newType === 'school') {
            entry.worked = entry.expected;
            entry.diff = 0;
            if (schulWerte) Object.assign(entry, schulWerte);
            // Wieder ganzer Tag: die Unterrichtszeiten gehoeren zum kurzen und wuerden sonst als Schicht gezeigt.
            else if (warKurz) entry.start = entry.end = entry.shiftStart = entry.shiftEnd = '';
            if (schulWerte || warKurz) entry.info = schultagInfo(entry, entry.info);
        } else if (newType === 'vacation' || newType === 'sick' || newType === 'holiday') {
            entry.worked = entry.expected;
            entry.diff = 0;
        } else if (newType === 'gleittag') {
            entry.worked = 0;
            entry.diff = -entry.expected;
        } else {
            // Work type
            if (!isNaN(newWorked)) {
                entry.worked = newWorked;
            }
            entry.diff = entry.worked - entry.expected;
        }

        // Update timestamp for sync
        entry.timestamp = Date.now();
        if (entry.autoFeiertag) entry.autoFeiertag = false;   // bearbeitet = eigener Eintrag (vacation-holidays.js)

        // Soll der Arbeitseintraege nachziehen: am neuen Tag und, wenn der Eintrag umgezogen ist
        // oder keine Schule (kein Feiertag) mehr ist, auch am alten. Von Hand gesetztes Soll bleibt stehen.
        if (zaehltGanzenTag(entry) || isNaN(newExpected)) schultagAbgleichen(newDate, entryJobId);
        if (alt.datum !== newDate || alt.job !== entryJobId) schultagAbgleichen(alt.datum, alt.job, alt.ganzerTag ? alt.soll : 0);
        else if (alt.ganzerTag && !zaehltGanzenTag(entry)) schultagAbgleichen(newDate, entryJobId, isNaN(newExpected) || newType === 'holiday' ? alt.soll : newExpected);

        // Split-Shift-Normalisierung: Tagessoll pro Tag nur einmal zählen
        try { if (typeof dedupeDayExpected === 'function') dedupeDayExpected(); } catch(e) {}

        save();
        closeEditModal();

        // Refresh views
        if (document.getElementById('view-history')?.classList.contains('active') && typeof renderHistoryView === 'function') {
            renderHistoryView();
        }
        try { updateUI(); } catch(e) {}
        try { renderLists(); } catch(e) {}

        showCustomMessage(edEN() ? 'Saved' : 'Gespeichert', edEN() ? 'The entry has been updated.' : 'Der Eintrag ist aktualisiert.', 'success');
    }
