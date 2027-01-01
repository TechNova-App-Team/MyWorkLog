// ═══ BH-TAGESMODUS ═══
// Umschaltung Tages-/Wochenmodus samt Tagesfeldern und Stundensumme.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// DAILY / WEEKLY MODE
// ═══════════════════════════════════════

const DAYS = [
    { key: 'monday', name: 'Montag', short: 'Mo' },
    { key: 'tuesday', name: 'Dienstag', short: 'Di' },
    { key: 'wednesday', name: 'Mittwoch', short: 'Mi' },
    { key: 'thursday', name: 'Donnerstag', short: 'Do' },
    { key: 'friday', name: 'Freitag', short: 'Fr' }
];

// Legt den Schieber exakt unter den aktiven Reiter. Bei Breite 0 (Dialog noch
// zu) wird nichts gesetzt — der ResizeObserver holt es nach, sobald er sichtbar ist.
function syncModeSliders() {
    document.querySelectorAll('.mode-toggle').forEach(toggle => {
        const slider = toggle.querySelector('.mode-toggle-slider');
        const active = toggle.querySelector('.mode-toggle-btn.active');
        if (!slider || !active || !active.offsetWidth) return;
        slider.style.width = active.offsetWidth + 'px';
        slider.style.transform = `translateX(${active.offsetLeft}px)`;
    });
}

if (window.ResizeObserver) {
    const _modeRO = new ResizeObserver(syncModeSliders);
    document.querySelectorAll('.mode-toggle').forEach(t => _modeRO.observe(t));
}
window.addEventListener('resize', syncModeSliders);

function setMode(mode) {
    currentMode = mode;
    localStorage.setItem(MODE_KEY, mode);

    // Main page toggle
    const btnWeekly = document.getElementById('btnWeekly');
    const btnDaily = document.getElementById('btnDaily');
    const slider = document.getElementById('modeSlider');
    // Modal toggle
    const btnWeeklyM = document.getElementById('btnWeeklyModal');
    const btnDailyM = document.getElementById('btnDailyModal');
    const sliderM = document.getElementById('modeSliderModal');

    const weeklyGroup = document.getElementById('weeklyFieldGroup');
    const dailyGroup = document.getElementById('dailyFieldsGroup');

    const schoolGroup = document.getElementById('schoolFieldGroup');

    if (mode === 'daily') {
        if (btnDaily) btnDaily.classList.add('active');
        if (btnWeekly) btnWeekly.classList.remove('active');
        if (btnDailyM) btnDailyM.classList.add('active');
        if (btnWeeklyM) btnWeeklyM.classList.remove('active');
        if (weeklyGroup) weeklyGroup.style.display = 'none';
        if (schoolGroup) schoolGroup.style.display = 'none'; // Hide in daily
        if (dailyGroup) dailyGroup.classList.add('active');
        // Remove required from weekly textarea so form can submit
        const weeklyTA = document.getElementById('reportActivities');
        if (weeklyTA) weeklyTA.removeAttribute('required');
        renderDailyFields();
    } else {
        if (btnWeekly) btnWeekly.classList.add('active');
        if (btnDaily) btnDaily.classList.remove('active');
        if (btnWeeklyM) btnWeeklyM.classList.add('active');
        if (btnDailyM) btnDailyM.classList.remove('active');
        if (weeklyGroup) weeklyGroup.style.display = '';
        if (schoolGroup) schoolGroup.style.display = ''; // Show in weekly
        if (dailyGroup) dailyGroup.classList.remove('active');
        // Restore required
        const weeklyTA = document.getElementById('reportActivities');
        if (weeklyTA) weeklyTA.setAttribute('required', '');
        bhFeiertagZeile();
    }

    syncModeSliders();
}

// Der Umschalter im Formular. setMode() baut die Tagesfelder neu: bis v10.9.4 war danach alles weg, was in den
// Tagen stand, schon nach einem Tipp auf das ohnehin gewaehlte „Täglich“.
function bhFormatWaehlen(mode) {
    const tage = mode === 'daily' && document.getElementById('daily_0') ? bhTageMerken() : null;
    setMode(mode);
    if (tage) bhTageEinsetzen(tage);
}

function renderDailyFields() {
    const container = document.getElementById('dailyFieldsContainer');
    if (!container) return;

    // Get the week dates — Jahr aus „Datum von", sonst zeigt eine Woche aus dem
    // Vorjahr beim Bearbeiten die Tagesdaten des laufenden Jahres.
    const weekNum = parseInt(document.getElementById('reportWeek')?.value) || getWeekNumber(new Date());
    const { monday } = getWeekDates(weekNum, bhFormularJahr());
    const monDate = new Date(monday);
    const feiertage = bhFeiertageDerWoche(monday);

    container.innerHTML = DAYS.map((day, i) => {
        const dayDate = new Date(monDate);
        dayDate.setDate(monDate.getDate() + i);
        const feiertag = feiertage.find(f => f.i === i);
        const dateStr = dayDate.toLocaleDateString((window.mwlLocale ? window.mwlLocale() : document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE'), { day: '2-digit', month: '2-digit' });

        return `
                    <div class="daily-day-block">
                        <div class="daily-day-header">
                            <span class="day-name">${day.name}</span>
                            <span class="day-date">${dateStr}</span>
                            ${feiertag ? `<button type="button" class="tag-feiertag" id="daily_feiertag_${i}" aria-pressed="false" data-datum="${feiertag.datum}" data-sicher="${feiertag.sicher ? 1 : ''}" data-text="${escapeHtml(bhFeiertagText(feiertag.name))}"
                                title="${escapeHtml(feiertag.sicher ? L('Als Feiertag eintragen oder wieder herausnehmen', 'Enter as public holiday or remove it again') : L('Gilt nicht überall. Antippen, wenn du frei hattest', 'Not a holiday everywhere. Tap if you had the day off'))}"
                                onclick="bhFeiertagUmschalten(${i})"><span>${escapeHtml(feiertag.name)}</span></button>` : ''}
                            <label class="daily-school-toggle">
                                ${L('Schultag', 'School day')}
                                <input type="checkbox" id="daily_school_${i}" class="daily-school-input" data-day="${day.key}" onchange="toggleSchoolDay(this)">
                                <span class="toggle-track"></span>
                            </label>
                            <div class="day-hours">
                                <input type="number" step="any" min="0" max="12" value="${bhSollStunden(i)}"
                                       id="daily_hours_${i}" class="daily-hours-input" data-day="${day.key}" 
                                       oninput="updateDailyTotalHours()">
                                <span>${L('Std.', 'hrs')}</span>
                            </div>
                        </div>
                        <textarea class="daily-textarea" id="daily_${i}" data-day="${day.key}" rows="4"
                                  placeholder="${L(`${day.name}: Tätigkeiten beschreiben...`, 'Describe what you did...')}"
                                  oninput="onDailyInput()"></textarea>
                    </div>
                `;
    }).join('');

    // Neue Woche: sichere Feiertage stehen gleich drin, ausser an dem Tag wurde laut Zeiterfassung
    // gearbeitet oder der Tag ist ohnehin frei. Regionale und alles in einer gespeicherten Woche
    // traegt nur ein Klick ein.
    if (!editingId) feiertage.forEach(f => {
        if (!f.sicher || !bhSollStunden(f.i) || bhTagErfasst(f.datum)) return;
        document.getElementById('daily_' + f.i).value = bhFeiertagText(f.name);
    });
    bhFeiertagKnoepfe();
    updateDailyTotalHours();
}

// ── Feiertage ──
// Steht im Feld nur der Feiertag, hat der Nutzer dort noch nichts geschrieben.
function bhNurFeiertag(ta) {
    const knopf = ta && document.getElementById('daily_feiertag_' + ta.id.slice(6));
    return !!knopf && BH_FEIERTAG_ZEILE.test(ta.value.trim());
}

function bhFeiertagKnoepfe() {
    document.querySelectorAll('.tag-feiertag').forEach(k => {
        const ta = document.getElementById('daily_' + k.id.slice(15));
        k.setAttribute('aria-pressed', String(!!ta && ta.value.split('\n').some(z => BH_FEIERTAG_ZEILE.test(z.trim()))));
    });
}

function bhFeiertagUmschalten(i) {
    const k = document.getElementById('daily_feiertag_' + i), ta = document.getElementById('daily_' + i);
    if (!k || !ta) return;
    const zeilen = ta.value.split('\n'), ohne = zeilen.filter(z => !BH_FEIERTAG_ZEILE.test(z.trim()));
    ta.value = ohne.length < zeilen.length ? ohne.join('\n').trim()
        : [k.dataset.text, ta.value.trim()].filter(Boolean).join('\n');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
}

// Wochentext: eine Zeile zum Eintragen, nichts von selbst. Ein Fliesstext hat keinen freien Tag, in den
// der Feiertag ungefragt passte.
function bhFeiertagZeile() {
    const gruppe = document.getElementById('weeklyFieldGroup'), feld = document.getElementById('reportActivities');
    if (!gruppe || !feld) return;
    const kw = parseInt(document.getElementById('reportWeek')?.value, 10) || getWeekNumber(new Date());
    const offen = bhFeiertageDerWoche(getWeekDates(kw, bhFormularJahr()).monday).filter(f => {
        const tag = f.datum.slice(8), monat = f.datum.slice(5, 7);
        return !feld.value.includes(f.name) && !feld.value.split('\n').some(z => /Feiertag|Public holiday/.test(z) && (z.includes(tag + '.' + monat + '.') || z.includes(tag + '/' + monat)));
    });
    let el = document.getElementById('rmFeiertage');
    if (!offen.length) { if (el) el.hidden = true; return; }
    if (!el) {
        el = document.createElement('div');
        el.id = 'rmFeiertage';
        el.className = 'rm-feiertage';
        gruppe.insertBefore(el, gruppe.querySelector('.rm-mess'));
    }
    el.hidden = false;
    el.replaceChildren(...offen.map(f => {
        const tag = L(DAYS[f.i].name + ', ' + f.datum.slice(8) + '.' + f.datum.slice(5, 7) + '.',
            (window.mwlEn ? window.mwlEn(DAYS[f.i].name) : DAYS[f.i].name) + ', ' + f.datum.slice(8) + '/' + f.datum.slice(5, 7));
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'tag-feiertag';
        k.append(Object.assign(document.createElement('span'), { textContent: f.name }), ' ', Object.assign(document.createElement('span'), { textContent: L('eintragen', 'add') }));
        k.onclick = () => {
            feld.value = [feld.value.trim(), tag + ': ' + bhFeiertagText(f.name)].filter(Boolean).join('\n');
            feld.dispatchEvent(new Event('input', { bubbles: true }));
            bhFeiertagZeile();
        };
        return k;
    }));
}

// Andere Woche im offenen Formular: Datum und Feiertage neu, der Text bleibt. Bis v10.7.0 leerte jeder
// Wechsel der KW alle fuenf Tage. Der Feiertag gehoert zum Datum, nicht zum Wochentag: er geht nicht mit,
// steht aber wieder da, wenn man zurueckblaettert.
let bhFeiertagWahl = {};
function bhWocheGewechselt() {
    if (currentMode !== 'daily') { bhFeiertagZeile(); return; }
    const tage = bhTageMerken();
    renderDailyFields();
    bhTageEinsetzen(tage);
}
function bhTageMerken() {
    const text = {}, stunden = getDailyHoursFromForm(), schule = getDailySchoolFromForm();
    document.querySelectorAll('.daily-textarea').forEach(ta => {
        const k = document.getElementById('daily_feiertag_' + ta.id.slice(6));
        const ohne = k ? ta.value.split('\n').filter(z => !BH_FEIERTAG_ZEILE.test(z.trim())) : [];
        const stand = !!k && ohne.length < ta.value.split('\n').length;
        if (k) bhFeiertagWahl[k.dataset.datum] = stand;
        text[ta.dataset.day] = stand ? ohne.join('\n').trim() : ta.value;
    });
    return { text, stunden, schule };
}
function bhTageEinsetzen({ text, stunden, schule }) {
    setDailyFieldsFromData(text, stunden, schule);
    document.querySelectorAll('.tag-feiertag[data-datum]').forEach(k => {
        const soll = bhFeiertagWahl[k.dataset.datum];
        if (soll !== undefined && String(soll) !== k.getAttribute('aria-pressed')) bhFeiertagUmschalten(Number(k.id.slice(15)));
    });
}

function updateDailyTotalHours() {
    const inputs = document.querySelectorAll('.daily-hours-input');
    let total = 0;
    inputs.forEach(inp => total += parseFloat(inp.value) || 0);
    total = Math.round(total * 100) / 100;
    const el = document.getElementById('dailyTotalHours');
    // Gleiche Schreibweise wie die Tagesfelder daneben (native Zahlenfelder
    // zeigen „8,75") — „39.5" neben „8,75" sah nach zwei Systemen aus.
    if (el) el.textContent = bhStunden(total);

    // Also sync to the main hours field
    const hoursField = document.getElementById('reportHours');
    if (hoursField && currentMode === 'daily') {
        hoursField.value = total;
    }
}

function onDailyInput() {
    bhEntwurfSpaeter();
}

function getDailyActivitiesFromForm() {
    const result = {};
    DAYS.forEach(day => {
        const ta = document.querySelector(`.daily-textarea[data-day="${day.key}"]`);
        result[day.key] = ta ? ta.value : '';
    });
    return result;
}

function getDailyHoursFromForm() {
    const result = {};
    DAYS.forEach(day => {
        const inp = document.querySelector(`.daily-hours-input[data-day="${day.key}"]`);
        result[day.key] = inp ? (parseFloat(inp.value) || 0) : 0;
    });
    return result;
}

function getDailySchoolFromForm() {
    const result = {};
    DAYS.forEach(day => {
        const cb = document.querySelector(`.daily-school-input[data-day="${day.key}"]`);
        result[day.key] = cb ? cb.checked : false;
    });
    return result;
}

function toggleSchoolDay(checkbox) {
    const block = checkbox.closest('.daily-day-block');
    if (block) {
        if (checkbox.checked) {
            block.classList.add('is-school-day');
        } else {
            block.classList.remove('is-school-day');
        }
    }
}

// genau: auch leere Tage uebernehmen. Sonst stuende ein geleerter Tag mit dem alten Text wieder da.
function setDailyFieldsFromData(dailyActivities, dailyHours, dailySchool, genau) {
    if (!dailyActivities) return;
    DAYS.forEach(day => {
        const ta = document.querySelector(`.daily-textarea[data-day="${day.key}"]`);
        if (ta && (genau || dailyActivities[day.key])) ta.value = dailyActivities[day.key] || '';

        const inp = document.querySelector(`.daily-hours-input[data-day="${day.key}"]`);
        if (inp && dailyHours && dailyHours[day.key] !== undefined) inp.value = dailyHours[day.key];

        const cb = document.querySelector(`.daily-school-input[data-day="${day.key}"]`);
        if (cb && dailySchool) {
            cb.checked = !!dailySchool[day.key];
            toggleSchoolDay(cb); // Update UI class
        }
    });
    bhFeiertagKnoepfe();
    updateDailyTotalHours();
}

// Samstag und Sonntag bringt nur der IHK-Import mit, das Formular hat keine Felder dafuer.
const WOCHENENDE = [{ key: 'saturday', name: L('Samstag', 'Saturday') }, { key: 'sunday', name: L('Sonntag', 'Sunday') }];

function combineDailyToWeeklyText(dailyActivities) {
    if (!dailyActivities) return '';
    return [...DAYS, ...WOCHENENDE].map(day => {
        const text = dailyActivities[day.key];
        return text ? `${day.name}:\n${text}` : null;
    }).filter(Boolean).join('\n\n');
}

document.addEventListener('input', e => { if (e.target && e.target.classList && e.target.classList.contains('daily-textarea')) bhFeiertagKnoepfe(); });
