// ═══ CORE: SCHOOL-RULES ═══

    // Load last sync time on startup
    (() => {
        const lastSync = localStorage.getItem('p2p_lastSync');
        if (lastSync) {
            p2pSync.lastSyncTime = parseInt(lastSync);
            p2pUpdateConnectionUI(false);
        }
    })();
    function addBiweeklyRule() {
        const container = document.getElementById('biweeklyRulesList');
        const el = document.createElement('div');
        el.className = 'bi-rule';
        const todayISO = new Date().toISOString().slice(0,10);
        el.innerHTML = `
            <select class="glass-select bi-weekday">
                <option value="0">So</option>
                <option value="1">Mo</option>
                <option value="2">Di</option>
                <option value="3">Mi</option>
                <option value="4">Do</option>
                <option value="5">Fr</option>
                <option value="6">Sa</option>
            </select>
            <input class="glass-input bi-interval" type="number" min="1" value="2" title="Intervall (Wochen)">
            <input class="glass-input bi-start" type="date" value="${todayISO}">
            <button class="btn btn-ghost" onclick="this.parentElement.remove();"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
        `;
        container.appendChild(el);
    }

    function saveSchoolSettingsToData() {
        if(!data.settings.schoolRules) data.settings.schoolRules = { weeklyDays: [], biweekly: [] };
        const weekly = [];
        for(let i=0;i<7;i++) {
            const cb = document.getElementById('sch_week_'+i);
            if(cb && cb.checked) weekly.push(i);
        }
        const rules = [];
        const container = document.getElementById('biweeklyRulesList');
        if(container) {
            const rows = Array.from(container.querySelectorAll('.bi-rule'));
            rows.forEach(rEl => {
                const weekday = parseInt(rEl.querySelector('.bi-weekday').value);
                const interval = parseInt(rEl.querySelector('.bi-interval').value) || 2;
                const startDate = rEl.querySelector('.bi-start').value || '';
                if(!isNaN(weekday)) rules.push({ weekday, interval, startDate });
            });
        }
        data.settings.schoolRules.weeklyDays = weekly;
        data.settings.schoolRules.biweekly = rules;
    }

    function _showSchoolCheckResult(modifier, icon, text) {
        const el = document.getElementById('schoolCheckResult');
        if (!el) return;
        clearTimeout(el._hideTimer);
        // Force animation restart by toggling display off first
        el.style.display = 'none';
        el.className = `school-inline-result school-inline-result--${modifier}`;
        el.innerHTML = `<span class="school-inline-result__icon">${mwlIconFromEmoji(icon, 15)}</span><span>${text}</span>`;
        // Reflow trigger so browser registers the display:none before showing again
        void el.offsetHeight;
        el.style.display = 'flex';
        el._hideTimer = setTimeout(() => { el.style.display = 'none'; }, 5000);
    }

    function checkDateVocFromInput() {
        const d = document.getElementById('checkVocDate').value;
        if(!d) {
            _showSchoolCheckResult('warn', '⚠️', 'Bitte ein Datum auswählen.');
            return;
        }
        try { saveSchoolSettingsToData(); } catch(e) {}
        const [yr, mo, dy] = d.split('-').map(Number);
        const res = isVocSchoolForDate(new Date(yr, mo - 1, dy));
        if(res.isVocSchool) _showSchoolCheckResult('ok', '✅', `${d} ist ein Berufsschultag.`);
        else _showSchoolCheckResult('no', 'ℹ️', `${d} ist kein Berufsschultag.`);
    }

    function saveSchoolRulesAndNotify() {
        try { saveSchoolSettingsToData(); } catch(e) {}
        save();
        const btn = document.getElementById('schoolSaveBtn');
        if (!btn) return;
        btn.classList.add('school-save-btn--success');
        btn.textContent = '✓ Gespeichert';
        clearTimeout(btn._resetTimer);
        btn._resetTimer = setTimeout(() => {
            btn.classList.remove('school-save-btn--success');
            btn.textContent = 'Speichern';
        }, 2000);
    }

    function isVocSchoolForDate(date) {
        // Ensure rules exist
        const rules = (data.settings.schoolRules && data.settings.schoolRules) || { weeklyDays: [], biweekly: [] };
        // Build ISO from local date parts — toISOString() is UTC and can mismatch getDay() in UTC+ zones
        const dateISO = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
        const dayIndex = date.getDay();

        // 1) Check booked vacations (explicit entries)
        if(data.entries.some(e => e.date === dateISO && e.type === 'vacation')) return { isVocSchool:false, reason:'vacation' };

        // 2) Check public holidays via existing function getGermanHolidays
        // Nur teilweise gueltige (Fronleichnam in Sachsen und Thueringen) zaehlen nicht: fast ueberall ist Schule.
        if(getGermanHolidays(date.getFullYear()).some(h => h.date === dateISO && !h.teils)) return { isVocSchool:false, reason:'public-holiday' };

        // 3) Biweekly / multi-week rules (they take priority over weekly days)
        for(const r of (rules.biweekly||[])) {
            const wd = parseInt(r.weekday);
            if(wd !== dayIndex) continue;
            
            const interval = parseInt(r.interval) || 2;
            if(!r.startDate) continue;
            
            // Parse startDate as local time (not UTC)
            const [year, month, day] = r.startDate.split('-').map(Number);
            const start = new Date(year, month - 1, day);
            // normalize both dates to midnight
            const dateNorm = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            const daysDiff = Math.floor((dateNorm - start) / 86400000);
            
            if(daysDiff < 0) continue; // before start date
            
            const weeks = Math.floor(daysDiff / 7);
            if((weeks % interval) === 0) {
                const expected = data.settings.hours[dayIndex] || 0;
                if(expected > 0) return { isVocSchool:true, reason:'biweekly', matchedRule: r };
            } else {
                // This day matches the weekday but NOT the week pattern
                // So even if it's in weeklyDays, we should skip it
                return { isVocSchool:false, reason:'not-in-biweekly-cycle' };
            }
        }

        // 4) Only check weekly rules if there are no biweekly rules for this weekday
        const hasBiweeklyForDay = rules.biweekly && rules.biweekly.some(r => parseInt(r.weekday) === dayIndex);
        if(!hasBiweeklyForDay && Array.isArray(rules.weeklyDays) && rules.weeklyDays.includes(dayIndex)) {
            // Only consider weekdays with expected hours > 0
            const expected = data.settings.hours[dayIndex] || 0;
            if(expected > 0) return { isVocSchool:true, reason:'weekly' };
        }

        return { isVocSchool:false, reason:'none' };
    }

    function checkTodayVocSchool() {
        try {
            const today = new Date();
            const iso = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
            const res = isVocSchoolForDate(today);
            if(res.isVocSchool) {
                const exists = data.entries.some(e => e.date === iso && e.type === 'school');
                // Check if user already dismissed this date
                const dismissed = JSON.parse(localStorage.getItem('tg_school_dismissed') || '[]');
                if(!exists && !dismissed.includes(iso)) {
                    showCustomConfirm('🏫 Berufsschule heute?', `Heute (${iso}) sieht nach Berufsschule aus (${res.reason}). Soll ein Eintrag für heute angelegt werden?`, () => {
                        createSchoolEntryForDate(today);
                    }, () => {
                        // Store dismissed date so it won't be suggested again
                        const list = JSON.parse(localStorage.getItem('tg_school_dismissed') || '[]');
                        list.push(iso);
                        // Keep only last 90 days of dismissed dates to avoid unbounded growth
                        const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0,10);
                        const pruned = list.filter(d => d >= cutoff);
                        localStorage.setItem('tg_school_dismissed', JSON.stringify(pruned));
                    });
                }
            }
        } catch(e) { console.warn('checkTodayVocSchool error', e); }
    }

    function createSchoolEntryForDate(d) {
        const dateISO = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        const dayIndex = d.getDay();
        // Wie handleEntry(): ein ganzer Schultag zaehlt das Tagessoll. Hier standen feste 6,75 h,
        // damit zeigte die Historie fuer denselben Tag andere Stunden als das Dashboard.
        const expected = data.settings.hours[dayIndex] || 0;
        const worked = expected;

        const entry = {
            id: Date.now() + Math.random(),
            date: dateISO,
            type: 'school',
            worked: worked,
            expected: expected,
            diff: 0,
            info: 'Berufsschule (automatisch vorgeschlagen)',
            isPeriod: false,
            breakMins: 0, shiftEnd: '', shiftWarning: false
        };
        data.entries.push(entry);
        schultagAbgleichen(dateISO, schulJob(entry));
        data.entries.sort((a,b) => new Date(b.date) - new Date(a.date));
        save();
        showSuccessToast(`Berufsschule ${dateISO} eingetragen`, { icon: '🏫' });
    }

    // ═══ KURZER SCHULTAG ═══
    // Ein Schultag zaehlt mit dem ganzen Tagessoll: so will es § 15 Abs. 2 Nr. 2 BBiG bei mehr als
    // fuenf Unterrichtsstunden (einmal pro Woche), und so halten es viele Betriebe immer. Faellt
    // Unterricht aus, geht es danach in den Betrieb; dann zaehlt nur die Unterrichtszeit samt
    // Pausen und Weg zwischen Schule und Betrieb (Nr. 1), der Rest ist normale Arbeit.
    //
    // Datenform: entry.schoolSoll = Tagessoll, entry.schoolWeg = Minuten. Am kurzen Schultag ist
    // worked === expected === angerechnete Zeit und diff 0; der Arbeitseintrag desselben Tages
    // traegt den Rest (schoolSoll − expected). Dadurch stimmen alle Auswertungen, die Schule mit
    // `expected || worked` zaehlen oder nur Arbeit summieren, ohne eigene Sonderregel.
    // Das Soll steht am Eintrag und wird nicht aus den Einstellungen nachgeschlagen: sonst
    // schriebe eine spaetere Aenderung der Sollstunden alte Tage um.

    function schulL(de, en) { return document.documentElement.lang === 'en' ? en : de; }
    function schulJob(e) { return (typeof getEntryJobId === 'function') ? getEntryJobId(e) : ((e && e.jobId) || 'primary'); }
    function schulMin(s) { const t = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return t ? +t[1] * 60 + +t[2] : null; }
    function schulWegMin(v) { return Math.min(600, Math.max(0, parseInt(v, 10) || 0)); }
    function schulDauer(h) {
        const m = Math.round(Math.abs(h) * 60), hh = Math.floor(m / 60), mm = m % 60;
        // Geschuetzte Leerzeichen: „4 h“ und „15 min“ duerfen am Handy nicht auseinanderbrechen.
        return (hh ? hh + '\xa0h' : '') + (hh && mm ? '\xa0' : '') + (mm || !hh ? mm + '\xa0min' : '');
    }

    function istKurzerSchultag(e) { return !!e && e.type === 'school' && parseFloat(e.schoolSoll) > 0; }

    // Von der App eingetragener gesetzlicher Feiertag (feiertageAbgleichen in vacation-holidays.js).
    // Er weicht jedem eigenen Eintrag und traegt deshalb nirgends das Tagessoll.
    function istAutoFeiertag(e) { return !!e && e.type === 'holiday' && e.autoFeiertag === true; }
    // Zaehlt der Eintrag den ganzen Tag, sodass Arbeit daneben reines Plus ist?
    function zaehltGanzenTag(e) {
        return !!e && (e.type === 'school' || e.type === 'holiday') && !istAutoFeiertag(e) && (parseFloat(e.expected) || 0) > 0;
    }

    // Angerechnete Zeit in Stunden. Die Pausen in der Schule bleiben drin. null = Zeiten unbrauchbar.
    function schulZeit(von, bis, weg) {
        const a = schulMin(von), b = schulMin(bis);
        if (a === null || b === null || b <= a) return null;
        return (b - a + schulWegMin(weg)) / 60;
    }

    // Felder des Schuleintrags. Mehr als das Tagessoll zaehlt Schule nie, sie macht kein Plus.
    function kurzerSchultagWerte(von, bis, weg, soll) {
        const h = schulZeit(von, bis, weg);
        if (h === null || !(soll > 0)) return null;
        const zaehlt = Math.min(h, soll);
        return {
            type: 'school', worked: zaehlt, expected: zaehlt, diff: 0,
            schoolSoll: soll, schoolWeg: schulWegMin(weg),
            start: von, end: bis, shiftStart: von, shiftEnd: bis, endIsRaw: true,
            breakMins: 0, shiftWarning: false
        };
    }

    // Erstes Segment von entry.info. Beginnt immer mit „Berufsschule“: daran erkennt
    // ki-assistent.js (VERMERK) den Teil, den die App geschrieben hat.
    const SCHUL_ETIKETT = /^(Keine Berufsschule \(Regulär\)|Berufsschule( - .*angerechnet\)| \(ganzer Tag.*\)| \(automatisch vorgeschlagen\)| \d{1,2}:\d{2} - \d{1,2}:\d{2}( \(\d+m Weg\))?))$/;
    function schultagEtikett(e) {
        if (!istKurzerSchultag(e)) return 'Berufsschule (ganzer Tag)';
        return 'Berufsschule ' + e.start + ' - ' + e.end + (e.schoolWeg ? ' (' + e.schoolWeg + 'm Weg)' : '');
    }
    function schultagInfo(e, info) {
        const teile = String(info || '').split('|').map(s => s.trim()).filter(Boolean);
        if (teile.length && SCHUL_ETIKETT.test(teile[0])) teile.shift();
        return [schultagEtikett(e)].concat(teile).join(' | ');
    }

    // Was nach der Schule vom Tagessoll uebrig ist; null = an dem Tag steht kein kurzer Schultag.
    function schulTagesRest(dateStr, jobId, ausserId) {
        const kurz = (data.entries || []).filter(e => istKurzerSchultag(e) && e.date === dateStr && e.id !== ausserId && schulJob(e) === jobId);
        if (!kurz.length) return null;
        return Math.max(0, parseFloat(kurz[0].schoolSoll) - kurz.reduce((s, e) => s + (parseFloat(e.worked) || 0), 0));
    }

    // Soll fuer einen Arbeitseintrag: 0, wenn ein anderer Eintrag das Tagessoll schon traegt,
    // nach einem kurzen Schultag der Rest, sonst das Tagessoll aus den Einstellungen.
    function tagesSollTraegtAnderer(dateStr, jobId, ausserId) {
        return (data.entries || []).some(e => e && e.date === dateStr && e.id !== ausserId && !istKurzerSchultag(e) && !istAutoFeiertag(e)
            && schulJob(e) === jobId && (parseFloat(e.expected) || 0) > 0);
    }
    // Hat Arbeit an dem Tag Soll 0, weil ein anderer Eintrag (auch ein kurzer Schultag) ihn fuellt?
    function sollStehtAnderswo(dateStr, jobId, ausserId) {
        return tagesSollTraegtAnderer(dateStr, jobId, ausserId) || schulTagesRest(dateStr, jobId, ausserId) !== null;
    }
    function arbeitsSoll(dateStr, jobId, ausserId) {
        if (tagesSollTraegtAnderer(dateStr, jobId, ausserId)) return 0;
        const rest = schulTagesRest(dateStr, jobId, ausserId);
        if (rest !== null) return rest;
        const tag = new Date(dateStr + 'T00:00:00').getDay();
        return ((typeof getJobHours === 'function') ? getJobHours(jobId, tag) : (data.settings.hours || [])[tag]) || 0;
    }

    // anderswo: Die Arbeit hat Soll 0, weil ein anderer Eintrag den Tag traegt. Daran erkennt
    // sollNachtragen() sie, wenn der andere weg ist. Hat jemand das Soll von Hand auf 0 gesetzt,
    // steht stattdessen ohneSoll da und die 0 bleibt. false statt loeschen: P2P mischt per Object.assign.
    function setzeArbeitssoll(e, soll, anderswo) {
        e.expected = soll;
        e.diff = (parseFloat(e.worked) || 0) - soll;
        e.timestamp = Date.now();
        if (anderswo) e.sollAnderswo = true; else if (e.sollAnderswo) e.sollAnderswo = false;
    }
    // Traegt an einem Tag niemand mehr das Soll, traegt es wieder die frueheste solche Arbeit. Laeuft
    // in save(): So gilt es fuer jeden Weg, auf dem der andere Eintrag verschwindet (Loeschen,
    // Verschieben, KI, Import zuruecknehmen, zweites Geraet), ohne dass jeder Weg daran denken muss.
    function sollNachtragen() {
        const traegt = new Set(), offen = {};
        (data.entries || []).forEach(e => {
            if (!e || !e.date || istAutoFeiertag(e)) return;
            const k = e.date + '|' + schulJob(e);
            if ((parseFloat(e.expected) || 0) > 0) { if (!istKurzerSchultag(e)) traegt.add(k); }
            else if (e.sollAnderswo && entryCarriesDaySoll(e)) (offen[k] = offen[k] || []).push(e);
        });
        Object.keys(offen).filter(k => !traegt.has(k)).forEach(k => {
            const e = offen[k].sort((a, b) => String(a.start || a.shiftStart || '99:99').localeCompare(String(b.start || b.shiftStart || '99:99')))[0];
            const soll = arbeitsSoll(e.date, schulJob(e), e.id);
            if (soll > 0) setzeArbeitssoll(e, soll, false);
            // Der Tag hat gar kein Soll: abschliessen, sonst schriebe ihn eine spaetere Aenderung der
            // Sollstunden um. Nach einem kurzen Schultag bleibt das Kennzeichen, der kann noch wegfallen.
            else if (schulTagesRest(e.date, schulJob(e)) === null) offen[k].forEach(x => { x.sollAnderswo = false; });
        });
    }

    // Zieht das Soll der Arbeitseintraege nach, wenn sich am Schultag oder am eingetragenen Feiertag
    // etwas geaendert hat: kurzer Schultag → der frueheste Arbeitseintrag traegt den Rest, ganzer
    // Schultag oder Feiertag → keiner. tagesSoll gilt, wenn Schule oder Feiertag weg sind (geloescht,
    // verschoben, anderer Typ). Laeuft nur fuer den Tag, der gerade angefasst wird — Altbestand
    // aendert sich nicht von selbst.
    function schultagAbgleichen(dateStr, jobId, tagesSoll) {
        const tag = (data.entries || []).filter(e => e && e.date === dateStr && schulJob(e) === jobId && !istAutoFeiertag(e));
        const arbeit = tag.filter(e => entryCarriesDaySoll(e) && !(e.ohneSoll && !(parseFloat(e.expected) > 0)));
        if (!arbeit.length) return false;
        const rest = schulTagesRest(dateStr, jobId);
        let soll;
        if (rest !== null) soll = rest;
        else if (tag.some(zaehltGanzenTag)) soll = 0;
        else if (!(tagesSoll > 0) || tag.some(e => !entryCarriesDaySoll(e) && (parseFloat(e.expected) || 0) > 0)) return false;
        else soll = tagesSoll;
        arbeit.sort((a, b) => String(a.start || a.shiftStart || '99:99').localeCompare(String(b.start || b.shiftStart || '99:99'))
            || (parseFloat(b.worked) || 0) - (parseFloat(a.worked) || 0));
        let geaendert = false;
        arbeit.forEach((e, i) => {
            const neu = i === 0 ? soll : 0;
            if (Math.abs((parseFloat(e.expected) || 0) - neu) < 1e-6) return;
            setzeArbeitssoll(e, neu, neu === 0);
            geaendert = true;
        });
        return geaendert;
    }
    // Nach Loeschen oder Wiederherstellen eines Eintrags.
    function schultagNachziehen(e) {
        if (!e || !e.date) return false;
        const job = schulJob(e);
        const a = schultagAbgleichen(e.date, job, zaehltGanzenTag(e) ? parseFloat(e.schoolSoll) || parseFloat(e.expected) : 0);
        // Zurueckgeholte Arbeit, die das Soll trug, traegt es wieder, auch ein von Hand gesetztes.
        const wieder = entryCarriesDaySoll(e) && parseFloat(e.expected) > 0 && data.entries.some(x => x.id === e.id);
        const andere = !wieder ? [] : data.entries.filter(x => x.id !== e.id && x.date === e.date && schulJob(x) === job && entryCarriesDaySoll(x) && parseFloat(x.expected) > 0);
        andere.forEach(x => setzeArbeitssoll(x, 0, true));
        return a || andere.length > 0;
    }

    // Kurzer Schultag ohne Zeit im Betrieb: der Tag ist noch nicht vollstaendig.
    function betriebFehltNoch(liste) {
        const rest = {};   // je Job, jeder hat sein eigenes Tagessoll
        (liste || []).filter(istKurzerSchultag).forEach(e => {
            const j = schulJob(e);
            rest[j] = (j in rest ? rest[j] : parseFloat(e.schoolSoll)) - (parseFloat(e.worked) || 0);
        });
        return Object.keys(rest).reduce((s, j) => s + (rest[j] > 0.01 && !liste.some(e => entryCarriesDaySoll(e) && schulJob(e) === j) ? rest[j] : 0), 0);
    }

    // Beginn und Weg sind jede Woche gleich, nur das Ende wechselt: die zwei werden vorbelegt.
    function letzterKurzerSchultag() {
        return (data.entries || []).filter(istKurzerSchultag).reduce((m, e) => (!m || e.date > m.date ? e : m), null);
    }

    // ── Eintragsformular ──
    // #inpStart/#inpEnd sind im kurzen Modus die Zeit im BETRIEB (Pause, Job und Dauer rechnen
    // dort wie immer), die Schule hat eigene Felder.
    function schulFormularKurz() {
        const typ = document.getElementById('inpType');
        const r = document.querySelector('input[name="schoolDayMode"]:checked');
        return !!typ && typ.value === 'school' && !!r && r.value === 'kurz';
    }
    function schulFeld(id) { const el = document.getElementById(id); return el ? el.value : ''; }

    function schulFormularZeigen() {
        const box = document.getElementById('schoolDayBox');
        if (!box) return;
        const schule = document.getElementById('inpType').value === 'school', kurz = schulFormularKurz();
        box.hidden = !schule;
        document.getElementById('schoolTimeField').hidden = !kurz;
        document.getElementById('schoolTopicField').hidden = !kurz;
        document.getElementById('entryHoursField').hidden = kurz;   // gerechnet wird aus den Uhrzeiten
        // Am ganzen Schultag gibt es keine Uhrzeiten: gesperrte Felder wuerden nur fragen lassen.
        document.getElementById('entryTimeField').hidden = schule && !kurz;
        const wort = (id, text) => {
            const el = document.getElementById(id);
            if (!el) return;
            if (!el.dataset.sonst) el.dataset.sonst = el.textContent;
            el.textContent = kurz ? text : el.dataset.sonst;
        };
        wort('entryTimeLabel', schulL('Im Betrieb', 'At the company'));
        wort('entryNotesLabel', schulL('Notiz zum Betrieb', 'Note about the company part'));
        document.getElementById('schoolDayHint').textContent = kurz
            ? schulL('Wenn Unterricht ausfällt und du noch in den Betrieb gehst. Es zählt die Zeit in der Schule mit Pausen und dem Weg in den Betrieb.',
                     'For days when lessons are cancelled and you still go to the company. Your time at school counts, including breaks and the trip to the company.')
            : schulL('Zählt mit deinen Sollstunden, der Saldo bleibt gleich. Das steht dir einmal pro Woche bei mehr als fünf Unterrichtsstunden zu, oder wenn ihr es so vereinbart habt.',
                     'Counts as your target hours, your balance stays the same. You are entitled to this once a week with more than five lessons, or if you agreed on it with your company.');
        if (kurz) {
            const alt = letzterKurzerSchultag();
            const von = document.getElementById('inpSchoolStart'), weg = document.getElementById('inpSchoolWeg');
            if (alt && !von.value && !schulFeld('inpSchoolEnd')) { von.value = alt.start || ''; if (!weg.value && alt.schoolWeg) weg.value = alt.schoolWeg; }
        }
        schulSummeZeigen();
    }

    // Ein Satz unter den Zeiten: was zaehlt, was fehlt, bis wann. Rechnet wie die Buchung.
    function schulSummeZeigen() {
        const el = document.getElementById('schoolDaySum');
        if (!el) return;
        const kurz = schulFormularKurz();
        el.hidden = !kurz;
        if (!kurz) return;
        const datum = schulFeld('inpDate'), tag = (datum ? new Date(datum + 'T00:00:00') : new Date()).getDay();
        const job = (typeof getFormJobId === 'function') ? getFormJobId() : 'primary';
        const soll = ((typeof getJobHours === 'function') ? getJobHours(job, tag) : (data.settings.hours || [])[tag]) || 0;
        const von = schulFeld('inpSchoolStart'), bis = schulFeld('inpSchoolEnd');
        if (!(soll > 0)) { el.textContent = schulL('Für diesen Wochentag sind keine Sollstunden eingestellt.', 'No target hours are set for this weekday.'); return; }
        const h = schulZeit(von, bis, schulFeld('inpSchoolWeg'));
        if (h === null) {
            el.textContent = von && bis ? schulL('Das Unterrichtsende liegt vor dem Beginn.', 'Lessons end before they start.')
                : schulL('Trag ein, wann der Unterricht zu Ende war. Dann steht hier, wie lange du noch im Betrieb bist.', 'Enter when lessons ended. This line then shows how long you still have at the company.');
            return;
        }
        if (h >= soll) { el.textContent = schulL('Die Schule füllt deine ' + schulDauer(soll) + ' schon aus.', 'School already covers your ' + schulDauer(soll) + '.'); return; }
        const rest = soll - h, a = schulFeld('inpStart'), b = schulFeld('inpEnd');
        const schule = schulL('Schule zählt ' + schulDauer(h) + '. ', 'School counts ' + schulDauer(h) + '. ');
        const pauseFeld = schulFeld('inpBreak').trim(), pauseFest = pauseFeld !== '' && !isNaN(parseFloat(pauseFeld)) ? Math.max(0, parseFloat(pauseFeld)) : null;
        if (a && b) {
            const s = h + entryShiftHours(a, b, job, tag, pauseFest).worked, d = Math.round((s - soll) * 60);
            el.textContent = schule + schulL('Zusammen ' + schulDauer(s) + ' von ' + schulDauer(soll), 'Together ' + schulDauer(s) + ' of ' + schulDauer(soll))
                + (d ? schulL(', Saldo ', ', balance ') + (d > 0 ? '+' : '−') + schulDauer(d / 60) : schulL(', genau dein Soll', ', exactly your target')) + '.';
            return;
        }
        const fehlt = schulL('Im Betrieb fehlen noch ' + schulDauer(rest), 'Still to do at the company: ' + schulDauer(rest));
        if (a) {
            const brk = (typeof getJobBreak === 'function') ? getJobBreak(job) : data.settings.break;
            const auto = brk && brk.thresh > 0 && rest >= brk.thresh ? (Array.isArray(brk.min) ? brk.min[tag] : brk.min) || 0 : 0;
            const ende = (schulMin(a) + Math.round(rest * 60) + (pauseFest === null ? auto : pauseFest)) % 1440;
            const uhr = String(Math.floor(ende / 60)).padStart(2, '0') + ':' + String(Math.round(ende % 60)).padStart(2, '0');
            el.textContent = schule + fehlt + schulL(', also bis ' + uhr + ' Uhr.', ', so until ' + uhr + '.');
        } else {
            el.textContent = schule + fehlt + schulL('. Die Zeit dort kannst du auch später eintragen oder einstempeln.', '. You can also enter or clock that time later.');
        }
    }

    function schulFormularLeeren() {
        ['inpSchoolStart', 'inpSchoolEnd', 'inpSchoolWeg', 'inpSchoolTopic'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
        const ganz = document.querySelector('input[name="schoolDayMode"][value="ganz"]');
        if (ganz) ganz.checked = true;
        if (typeof toggleTimeInputs === 'function') toggleTimeInputs();
    }

    // Bucht Schule und, wenn angegeben, die Zeit im Betrieb. Steht an dem Tag schon ein Schultag
    // (die Nachfrage „Berufsschule heute?“ legt morgens einen ganzen an), wird der angepasst.
    function bucheKurzenSchultag(f) {
        const von = schulFeld('inpSchoolStart'), bis = schulFeld('inpSchoolEnd'), a = schulFeld('inpStart'), b = schulFeld('inpEnd');
        const fehlt = [!von && 'inpSchoolStart', !bis && 'inpSchoolEnd', !a && b && 'inpStart', a && !b && 'inpEnd'].filter(Boolean);
        if (fehlt.length) { shakeInputError(...fehlt); return false; }
        const fehler = (t, m, ids) => { showCustomMessage(t, m, 'error'); if (ids) shakeInputError(...ids); return false; };
        if (!(f.soll > 0)) return fehler(schulL('Kein Soll an diesem Tag', 'No target on this day'), schulL('Für diesen Wochentag sind keine Sollstunden eingestellt. Trag die Zeit im Betrieb als Arbeit ein.', 'No target hours are set for this weekday. Enter the time at the company as work.'));
        const werte = kurzerSchultagWerte(von, bis, schulFeld('inpSchoolWeg'), f.soll);
        if (!werte) return fehler(schulL('Unterricht prüfen', 'Check the lesson times'), schulL('Das Unterrichtsende liegt vor dem Beginn.', 'Lessons end before they start.'), ['inpSchoolEnd']);
        if (a) {
            const a0 = schulMin(a), b0 = schulMin(b) + (schulMin(b) < a0 ? 1440 : 0);
            if (a0 < schulMin(bis) && schulMin(von) < b0) return fehler(schulL('Zeiten überschneiden sich', 'Times overlap'), schulL('Schule und Betrieb liegen zur selben Zeit. Prüf Beginn und Ende.', 'School and company are at the same time. Check start and end.'), ['inpStart', 'inpEnd']);
        }

        const jetzt = Date.now(), thema = schulFeld('inpSchoolTopic').trim();
        let schule = data.entries.find(e => e.type === 'school' && e.date === f.dateStr && schulJob(e) === f.jobId);
        const neu = !schule;
        if (neu) {
            schule = { id: jetzt, date: f.dateStr, isPeriod: false, jobId: f.jobId, project: '', breakLog: [], mood: '', customFieldValues: f.felder };
            data.entries.push(schule);
        } else if (f.felder && Object.keys(f.felder).length) {
            schule.customFieldValues = Object.assign({}, schule.customFieldValues, f.felder);
        }
        Object.assign(schule, werte, { timestamp: jetzt });
        // Ohne Zeit im Betrieb gehoert alles, was im Formular steht, zur Schule.
        const notiz = [thema].concat(a ? [] : [f.notiz]).filter(Boolean).join('; ');
        if (!a && f.projekt) schule.project = f.projekt;
        schule.info = notiz ? schultagEtikett(schule) + ' | ' + notiz : schultagInfo(schule, schule.info);

        let arbeit = null;
        if (a) {
            const s = entryShiftHours(a, b, f.jobId, f.tag, f.pause), soll = arbeitsSoll(f.dateStr, f.jobId);
            arbeit = {
                id: jetzt + 1, date: f.dateStr, type: 'work', worked: s.worked, expected: soll, diff: s.worked - soll,
                info: (s.label + ' | ' + f.notiz).trim(), isPeriod: false, jobId: f.jobId, breakMins: s.breakMins,
                shiftStart: a, shiftEnd: b, start: a, end: b, endIsRaw: true, shiftWarning: s.worked > 10,
                project: f.projekt, customFieldValues: {}, timestamp: jetzt, breakLog: [], mood: ''
            };
            data.entries.push(arbeit);
        }
        schultagAbgleichen(f.dateStr, f.jobId);
        entryNachSpeichern(arbeit || schule, { type: 'school', source: arbeit ? 'schule_und_betrieb' : 'schule_kurz', neu: true });

        const offen = betriebFehltNoch(data.entries.filter(e => e.date === f.dateStr && schulJob(e) === f.jobId));
        if (offen) showCustomMessage(schulL('Schule gespeichert', 'School saved'), schulL('Im Betrieb fehlen noch ' + schulDauer(offen) + '. Trag sie danach als Arbeit ein oder stempel ein.', 'Still to do at the company: ' + schulDauer(offen) + '. Enter it as work afterwards or clock in.'), 'success');
        return true;
    }

    // Arbeit an einem ganzen Schultag zaehlt komplett als Plus. Meist ist das nicht gemeint:
    // der Schultag war kuerzer und wurde morgens schon als ganzer eingetragen.
    function frageKurzerSchultag(dateStr, jobId) {
        const tag = data.entries.filter(e => e && e.date === dateStr && schulJob(e) === jobId);
        const ganz = tag.find(e => e.type === 'school' && !istKurzerSchultag(e) && (parseFloat(e.expected) || 0) > 0);
        if (!ganz || !tag.some(entryCarriesDaySoll)) return false;
        showCustomConfirm(
            schulL('War die Schule kürzer?', 'Was school shorter?'),
            schulL('Der Tag steht als ganzer Schultag da, deshalb zählt deine Zeit im Betrieb komplett als Plus. Bist du nach der Schule noch in den Betrieb gegangen, zählt nur der Unterricht, und der Rest ist normale Arbeitszeit.',
                   'This day is entered as a full school day, so all your time at the company counts as extra. If you went to the company after school, only the lessons count and the rest is regular working time.'),
            () => { openEditModal(ganz.id); edSchuleModus('kurz'); },
            () => { /* bleibt Plus */ },
            { confirmText: schulL('Schultag anpassen', 'Adjust school day'), cancelText: schulL('So lassen', 'Keep as is') }
        );
        return true;
    }
