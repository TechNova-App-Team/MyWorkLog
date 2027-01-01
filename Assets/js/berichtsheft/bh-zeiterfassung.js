// ═══ BH-ZEITERFASSUNG ═══
// Uebernahme erfasster Zeiten aus der Haupt-App (tg_pro_data) in die Tagesfelder.
// Herausgeloest aus pages/berichtsheft/index.html.

// ═══════════════════════════════════════
// AUTO-FILL FROM TIMETRACKER
// ═══════════════════════════════════════

// Eine erfasste Woche → Text pro Wochentag. Nutzt die Tracking-Pipe des AI Studios,
// damit Bulk-Import und Modal-Button exakt dasselbe Ergebnis liefern.
// Liefert {texts:{monday:'…'}, hours:{monday:7.5}, total, found}
function _trackingToDailyText(kw, year) {
    const empty = { texts: {}, hours: {}, total: 0, found: 0 };

    // AIStudio ist ein const weiter unten im selben Script — beim Aufruf längst
    // initialisiert, aber der TDZ-Zugriff soll nie den ganzen Import reißen.
    let week = null;
    try { week = AIStudio.loadTrackingForWeek(kw, year); } catch (e) { return empty; }
    if (!week || !week.hasData) return empty;

    const STATUS_TEXT = {
        urlaub: L('URLAUB', 'VACATION'),
        krank: L('KRANK', 'SICK'),
        feiertag: L('FEIERTAG', 'PUBLIC HOLIDAY'),
    };
    const texts = {}, hours = {};
    let total = 0;

    DAYS.forEach((d, i) => {
        const day = week.perDay[i];
        if (!day) { texts[d.key] = ''; hours[d.key] = 0; return; }

        hours[d.key] = day.hours;
        total += day.hours;

        const noActivity = L('keine Tätigkeiten', 'no activities');
        if (day.status && STATUS_TEXT[day.status]) {
            texts[d.key] = `${STATUS_TEXT[day.status]}: ${noActivity}`;
            return;
        }
        if (day.isFrei) { texts[d.key] = `${L('GLEITTAG', 'FLEX DAY')}: ${noActivity}`; return; }

        const lines = day.items.map(it =>
            it.kind === 'notiz' ? '• ' + it.text : `• ${it.label}: ${it.text}`
        );
        // Schule und Betrieb am selben Tag: sonst staende nur die Arbeit im Bericht.
        if (day.isSchool && (lines.length === 0 || day.schuleUndBetrieb)) {
            lines.unshift(L('• Berufsschule besucht', '• Attended vocational school'));
        }
        texts[d.key] = lines.join('\n');
    });

    return { texts, hours, total: Math.round(total * 100) / 100, found: week.total, days: week.days };
}

// Modal-Button „Aus Zeiterfassung füllen" — füllt die Tagesfelder der eingestellten KW.
function fillDailyFromTracking() {
    const kw = parseInt(document.getElementById('reportWeek')?.value, 10) || getWeekNumber(new Date());
    const { texts, hours, total, found, days } = _trackingToDailyText(kw, bhFormularJahr());

    if (!days) {
        showToast(L(`Für KW ${kw} sind keine Zeiten erfasst.`, `No times logged for week ${kw}.`), 'info');
        return;
    }

    let filled = 0;
    DAYS.forEach((d, i) => {
        const ta = document.getElementById(`daily_${i}`);
        if (ta && bhNurFeiertag(ta) && /^(FEIERTAG|PUBLIC HOLIDAY):/.test(texts[d.key] || '')) filled++;   // steht schon da, mit Namen
        else if (ta && texts[d.key]) {
            // Bestehenden Text nicht überschreiben, sondern ergänzen
            ta.value = ta.value.trim() && !bhNurFeiertag(ta) ? ta.value.trim() + '\n' + texts[d.key] : texts[d.key];
            ta.dispatchEvent(new Event('input'));
            filled++;
        }
        const inp = document.getElementById(`daily_hours_${i}`);
        if (inp && hours[d.key] > 0) inp.value = hours[d.key];
    });

    if (typeof updateDailyTotalHours === 'function') updateDailyTotalHours();

    showToast(found > 0
        ? L(`KW ${kw}: ${found} Angaben aus ${days} Tagen übernommen`,
            `Week ${kw}: ${found} details from ${days} days taken over`)
        : L(`KW ${kw}: ${total} Std. übernommen, keine Projekte oder Notizen hinterlegt`,
            `Week ${kw}: ${total} hrs taken over, no projects or notes recorded`),
        found > 0 ? 'success' : 'info');
}

function autoFillFromTimeTracker() {
    bhMess('zeiten_uebernehmen');
    const timeTrackerData = localStorage.getItem('tg_pro_data');
    if (!timeTrackerData) {
        showToast(L('Keine TimeTracker-Daten gefunden.', 'No TimeTracker data found.'), 'error');
        return;
    }

    let data;
    try {
        data = JSON.parse(timeTrackerData);
    } catch (e) {
        showToast(L('Fehler beim Lesen der TimeTracker-Daten.', 'Error reading the TimeTracker data.'), 'error');
        return;
    }
    const entries = data.entries || [];

    if (entries.length === 0) {
        showToast(L('Keine Einträge im TimeTracker.', 'No entries in the TimeTracker.'), 'info');
        return;
    }

    // Group entries by week
    const weekGroups = {};
    entries.forEach(entry => {
        const date = new Date(entry.date);
        const week = getWeekNumber(date);
        // ISO-Wochenjahr, nicht Kalenderjahr: der 30.12. gehoert zu KW 1 des
        // Folgejahres, sonst entstehen zwei halbe Berichte fuer eine Woche.
        const jahr = isoWeekYear(date);
        const key = `${jahr}-${week}`;

        if (!weekGroups[key]) {
            weekGroups[key] = { week, year: jahr, entries: [], totalHours: 0 };
        }
        weekGroups[key].entries.push(entry);
        weekGroups[key].totalHours += entry.worked || 0;
    });

    let imported = 0;
    Object.values(weekGroups).forEach(group => {
        const { monday, friday } = getWeekDates(group.week, group.year);

        // Mit Jahr vergleichen: vorher galt KW 38 als „schon da", sobald
        // irgendein Jahr eine KW 38 hatte — ab dem zweiten Lehrjahr fiel damit
        // jede Woche still unter den Tisch, die es im ersten schon gab.
        const exists = reports.some(r => r.week === group.week
            && String(r.dateFrom || '').slice(0, 4) === monday.slice(0, 4));
        if (exists) return;
        // Nur der Feiertag, den die App selbst eingetragen hat: daraus wird kein Bericht.
        if (group.entries.every(e => e.type === 'holiday' && e.autoFeiertag === true)) return;

        // Projekte, Notizen und Custom-Fields pro Tag statt „• Arbeitszeit erfasst".
        const daily = _trackingToDailyText(group.week, group.year);
        const hasContent = daily.found > 0;
        const activities = hasContent
            ? combineDailyToWeeklyText(daily.texts)
            : '• Arbeitszeiten wurden erfasst';

        reports.push({
            id: Date.now().toString() + imported,
            // Lehrjahr aus dem Ausbildungsbeginn; ohne Angabe bleibt 1 — vorher
            // stand JEDE importierte Woche im 1. Ausbildungsjahr.
            year: bhAusbildungsjahrGeschaetzt(monday) || 1,
            week: group.week,
            dateFrom: monday,
            dateTo: friday,
            department: '',
            activities: activities,
            // Im Tagesmodus anlegen, wenn echte Tagesinhalte da sind — sonst bleibt
            // der Bericht ein Textblock und die Tagesfelder wären beim Öffnen leer.
            mode: hasContent ? 'daily' : 'weekly',
            dailyActivities: hasContent ? daily.texts : null,
            dailyHours: hasContent ? daily.hours : null,
            school: '',
            hours: hasContent ? daily.total : group.totalHours,
            status: 'incomplete',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        });
        imported++;
    });

    if (imported > 0) {
        if (!saveToStorage()) return;
        updateUI();
        showToast(imported === 1
            ? L('1 Bericht importiert', '1 report imported')
            : L(`${imported} Berichte importiert`, `${imported} reports imported`), 'success');
        launchConfetti();
    } else {
        showToast(L('Alle Wochen bereits dokumentiert.', 'All weeks already documented.'), 'info');
    }
}

