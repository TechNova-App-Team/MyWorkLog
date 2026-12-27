// ═══ IHK PDF IMPORT MODULE ═══
// Ermöglicht das Importieren von offiziellen IHK-PDF-Exporten in die MyWorkLog-App.
// Lädt pdf.js bei Bedarf, parst den Text und mappt die Struktur in das
// interne Berichtsheft-Datenmodell.

const IHK_PDFJS_URL = '/Assets/js/vendor/pdf-3.11.174.min.js?v=5b5799e6f8';
const IHK_WORKER_URL = '/Assets/js/vendor/pdf.worker-3.11.174.min.js?v=feabdf3097';

let ihkParsedWeeks = [];
let ihkParsedMeta = null;

// pdf.js erst holen, wenn es jemand braucht (1,4 MB): dieser Import und die Vorschau im PDF-Dialog.
let _pdfjsLadung = null;
function ladePdfjs() {
    return _pdfjsLadung || (_pdfjsLadung = new Promise((fertig, fehler) => {
        const script = document.createElement('script');
        script.src = IHK_PDFJS_URL;
        script.onload = () => {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = IHK_WORKER_URL;
            fertig(window.pdfjsLib);
        };
        script.onerror = () => {
            _pdfjsLadung = null;    // naechster Versuch darf wieder laden
            script.remove();
            fehler(new Error('pdf.js nicht geladen'));
        };
        document.head.appendChild(script);
    }));
}

// --- UI Steuerung ---

function openIhkImport() {
    bhMess('ihk_import_offen');
    const ov = document.getElementById('ihkImport');
    if (!ov) return;
    
    // Reset state
    ihkParsedWeeks = [];
    ihkParsedMeta = null;
    document.getElementById('ihkFileInput').value = '';
    document.getElementById('ihkError').style.display = 'none';
    ihkSetStep('start');
    
    // Show overlay
    ov.classList.add('active');
    
    ladePdfjs().catch(() => { /* ihkHandleFile versucht es noch einmal und meldet es dann */ });
}

function closeIhkImport() {
    const ov = document.getElementById('ihkImport');
    if (ov) ov.classList.remove('active');
}

function ihkSetStep(step) {
    document.getElementById('ihkStep_start').style.display = step === 'start' ? 'block' : 'none';
    document.getElementById('ihkStep_busy').style.display = step === 'busy' ? 'block' : 'none';
    document.getElementById('ihkStep_result').style.display = step === 'result' ? 'block' : 'none';
}

function ihkShowError(msg) {
    const err = document.getElementById('ihkError');
    err.textContent = msg;
    err.style.display = 'block';
    ihkSetStep('start');
}

// --- Drag & Drop ---

function ihkInitDropzone() {
    const drop = document.getElementById('ihkDropzone');
    if (!drop) return;
    
    drop.addEventListener('dragover', e => {
        e.preventDefault();
        drop.classList.add('dragover');
    });
    
    drop.addEventListener('dragleave', e => {
        e.preventDefault();
        drop.classList.remove('dragover');
    });
    
    drop.addEventListener('drop', e => {
        e.preventDefault();
        drop.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            ihkHandleFile(e.dataTransfer.files[0]);
        }
    });
}

// Ensure dropzone events are bound when DOM is ready
document.addEventListener('DOMContentLoaded', ihkInitDropzone);

function ihkFileSelected(input) {
    if (input.files && input.files.length > 0) {
        ihkHandleFile(input.files[0]);
    }
}

// --- Parsing Logik ---

async function ihkHandleFile(file) {
    if (file.type !== 'application/pdf') {
        ihkShowError(L('Bitte eine PDF-Datei auswählen.', 'Please choose a PDF file.'));
        return;
    }

    document.getElementById('ihkError').style.display = 'none';
    ihkSetStep('busy');
    document.getElementById('ihkBar').style.width = '10%';

    // Warten statt abweisen. Schlug das Laden beim Oeffnen fehl, hiess es hier bei jedem Versuch
    // „wird noch geladen“, obwohl nichts mehr lud.
    let pdfjsLib;
    try {
        pdfjsLib = await ladePdfjs();
    } catch (e) {
        ihkShowError(L('Das Lesen von PDFs konnte nicht geladen werden. Prüfe deine Verbindung und wähle die Datei noch einmal aus.',
            'The PDF reader could not be loaded. Check your connection and choose the file again.'));
        return;
    }

    try {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, isEvalSupported: false }).promise;
        
        document.getElementById('ihkBar').style.width = '40%';
        
        let allPagesText = [];
        
        // Extrahiere Text aus allen Seiten, behalte Struktur durch Newlines grob bei
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            
            // Text sortieren nach Y-Position (von oben nach unten), dann X-Position (links nach rechts)
            const items = textContent.items.map(item => ({
                str: item.str,
                x: Math.round(item.transform[4]),
                y: Math.round(item.transform[5])
            })).filter(i => i.str.trim());
            
            // Y-Achse runden, um Zeilen zu bilden (Toleranz 5px)
            items.forEach(item => {
                item.rowY = Math.round(item.y / 5) * 5;
            });
            
            items.sort((a, b) => {
                // Y-Achse geht in PDF von unten nach oben, also umkehren
                if (b.rowY !== a.rowY) return b.rowY - a.rowY; 
                return a.x - b.x;
            });
            
            let pageJoined = "";
            for (let j=0; j<items.length; j++) {
                if (j > 0) {
                    if (items[j].rowY !== items[j-1].rowY) {
                        pageJoined += " | ";
                    } else {
                        const prevEnd = items[j-1].x + (items[j-1].width || (items[j-1].str.length * 5));
                        const gap = items[j].x - prevEnd;
                        if (gap > 15) {
                            pageJoined += " | ";
                        } else if (gap > 3) {
                            pageJoined += " ";
                        }
                    }
                }
                pageJoined += items[j].str.trim();
            }
            allPagesText.push(pageJoined);
            
            if (i === 6) {
                console.log("DEBUG PAGE 6 START:", pageJoined.substring(0, 300));
            }
            
            if (i % 10 === 0) {
                document.getElementById('ihkBar').style.width = (40 + (i / pdf.numPages) * 40) + '%';
            }
        }
        
        document.getElementById('ihkBar').style.width = '90%';
        
        // Verarbeiten
        ihkProcessExtractedText(allPagesText);
        
    } catch (e) {
        console.error('PDF Parse Error:', e);
        ihkShowError(L('Fehler beim Lesen der PDF: ', 'Error reading the PDF: ') + e.message);
    }
}

function ihkProcessExtractedText(pagesText) {
    // 1. Finde Metadaten auf Seite 1 (Deckblatt)
    let meta = { name: '-', beruf: '-', betrieb: '-', start: '-', end: '-' };
    const page1 = pagesText[0] || '';
    
    // Rohe Extraktion aus der IHK Struktur "Label | Value | Label | Value"
    const mName = page1.match(/Name,\s*Vorname[\s\|]*([^\|]+)/);
    if (mName) meta.name = mName[1].trim();
    
    const mBeruf = page1.match(/Ausbildungsberuf[\s\|]*([^\|]+)/);
    if (mBeruf) meta.beruf = mBeruf[1].trim();
    
    const mBetrieb = page1.match(/Ausbildungsbetrieb[\s\|]*([^\|]+)/);
    if (mBetrieb) meta.betrieb = mBetrieb[1].trim();
    
    // Bestimme das Basis-Jahr der Ausbildung aus dem Startdatum
    let baseYear = new Date().getFullYear();
    let startDate = null;
    const mStart = page1.match(/Ausbildungsbeginn[\s\|:]*([0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4})/i);
    if (mStart) {
        meta.start = mStart[1].trim();
        const parts = meta.start.split('.');
        const sDay = parseInt(parts[0], 10);
        const sMonth = parseInt(parts[1], 10);
        const sYear = parseInt(parts[2], 10);
        if (!isNaN(sDay) && !isNaN(sMonth) && !isNaN(sYear)) {
            startDate = new Date(sYear, sMonth - 1, sDay);
            baseYear = sYear;
        }
    }
    const mEnd = page1.match(/(?:Ausbildungsende|Ende\s+der\s+Ausbildung)[\s\|:]*([0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4})/i);
    if (mEnd) meta.end = mEnd[1].trim();

    if (!startDate) {
        try {
            const pcfg = JSON.parse(localStorage.getItem('pdf_personal_cfg') || '{}');
            if (pcfg && pcfg.beginn) {
                const bStr = String(pcfg.beginn).trim();
                if (bStr.includes('.')) {
                    const [d, m, y] = bStr.split('.').map(Number);
                    if (y && m && d) { startDate = new Date(y, m - 1, d); baseYear = y; }
                } else if (bStr.includes('-')) {
                    const [y, m, d] = bStr.split('-').map(Number);
                    if (y && m && d) { startDate = new Date(y, m - 1, d); baseYear = y; }
                }
            }
        } catch (e) {}
    }
    ihkParsedMeta = meta;
    
    // 2. Tagesberichte parsen (Seiten nach dem Inhaltsverzeichnis, idR ab S. 6)
    // Wir suchen nach dem Start-Muster: "Ausbildungswoche | DD.MM.YYYY bis DD.MM.YYYY"
    let currentWeek = null;
    let weeksMap = new Map(); // Key: "YYYY-WW" zur Zusammenführung bei Umbruch auf nächste Seite
    
    pagesText.forEach((pageText, pageIndex) => {
        // Das Portal kennt zwei Fuehrungsarten, und der Export benennt sie im
        // Seitenkopf: "Ausbildungsnachweis auf Tagesbasis" (ein Block je Tag)
        // und "Ausbildungsnachweis auf Wochenbasis" (ein Freitext je Woche).
        // 🔴 Bis v7.4.3 wurde alles ohne "Tagesbasis" uebersprungen — ein
        // Wochen-Export lief damit auf "keine auswertbaren Tagesberichte", obwohl
        // Kopfzeile, Wochenzeile und Status identisch aufgebaut sind.
        const istTag = /Ausbildungsnachweis[\s\|]*auf[\s\|]*Tagesbasis/i.test(pageText);
        const istWoche = !istTag && /Ausbildungsnachweis[\s\|]*(auf[\s\|]*)?Wochen(basis|nachweis)?/i.test(pageText);
        // Ohne einen der beiden Koepfe ist es Deckblatt oder Inhaltsverzeichnis —
        // das listet Wochenzeilen auf, ohne ein Nachweis zu sein. Bewusst KEIN
        // Notnagel "irgendwo steht Ausbildungsnachweis": der stuende auch dort.
        if (!istTag && !istWoche) return;

        // Neuer Wochen-Start auf der Seite?
        const weekMatch = pageText.match(/Ausbildungswoche[\s\|]*([0-9]{2}\.[0-9]{2}\.[0-9]{4})[\s\|]*bis[\s\|]*([0-9]{2}\.[0-9]{2}\.[0-9]{4})/);

        if (weekMatch) {
            console.log(`DEBUG: Found week on page ${pageIndex + 1}:`, weekMatch[0]);
            const startStr = weekMatch[1];
            const endStr = weekMatch[2];
            
            const startParts = startStr.split('.');
            const dateFrom = `${startParts[2]}-${startParts[1]}-${startParts[0]}`;
            
            const endParts = endStr.split('.');
            const dateTo = `${endParts[2]}-${endParts[1]}-${endParts[0]}`;
            
            // Finde KW
            const d = new Date(parseInt(startParts[2], 10), parseInt(startParts[1], 10)-1, parseInt(startParts[0], 10));
            
            // Die IHK PDF hat KW, wir berechnen sie
            // (Verwende die Hilfsfunktion aus bh-bericht.js)
            const weekNum = typeof getWeekNumber === 'function' ? getWeekNumber(d) : 1;
            
            // Berechne Ausbildungsjahr basierend auf Startdatum oder expliziter Nennung
            let yearNum = null;
            const mYear = pageText.match(/Ausbildungsjahr[\s\|:]*([1-4])/i) || pageText.match(/([1-4])\.\s*Ausbildungsjahr/i);
            if (mYear) {
                yearNum = parseInt(mYear[1], 10);
            }
            if (!yearNum || isNaN(yearNum)) {
                const wThursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3);
                yearNum = typeof ihkCalculateAusbildungsjahr === 'function'
                    ? ihkCalculateAusbildungsjahr(wThursday, startDate, baseYear)
                    : (baseYear ? Math.min(4, Math.max(1, parseInt(startParts[2], 10) - baseYear + (d.getMonth() >= 8 ? 1 : 0))) : 1);
            }
            
            // Status parsen
            let status = 'complete'; // Default
            const headerText = pageText.substring(0, weekMatch.index);
            if (headerText.includes('freigegeben') || headerText.includes('akzeptiert')) {
                status = 'signed';
            }
            
            const weekKey = `${startParts[2]}-${weekNum}`;
            if (!weeksMap.has(weekKey)) {
                weeksMap.set(weekKey, {
                    // Mit Datum: ein Heft ueber drei Jahre hat jede KW dreimal, alle in derselben Millisekunde.
                    id: 'ihk_' + Date.now().toString() + '_' + weekNum + '_' + dateFrom,
                    year: yearNum,
                    week: weekNum,
                    dateFrom: dateFrom,
                    dateTo: dateTo,
                    department: '', // Wird gefüllt falls gefunden
                    activities: '',
                    // Die Fuehrungsart der Woche kommt vom Seitenkopf: Tagesbasis
                    // → 'daily' (Tagesfelder), Wochenbasis → 'weekly' (ein Freitext).
                    mode: istTag ? 'daily' : 'weekly',
                    dailyActivities: { monday:'', tuesday:'', wednesday:'', thursday:'', friday:'', saturday:'', sunday:'' },
                    dailyHours: { monday:'', tuesday:'', wednesday:'', thursday:'', friday:'', saturday:'', sunday:'' },
                    dailySchool: { monday:false, tuesday:false, wednesday:false, thursday:false, friday:false, saturday:false, sunday:false },
                    instruction: '',
                    school: '',
                    hours: 0,
                    status: status,
                    // 🔴 Herkunft MUSS mitfahren. Eine so importierte Woche wurde bei
                    // der IHK bereits gefuehrt, oft schon abgezeichnet — ohne diese
                    // Marke laeuft sie im Ausbilder-Cockpit als "wartet auf Ihre
                    // Freigabe" und erzeugt Arbeit, die es nicht gibt. Das Vokabel
                    // steht in QUELLE_ERLAUBT (bh-b2b.js) und im DB-CHECK
                    // berichte_quelle_check — wer es hier aendert, zieht beide nach.
                    source: 'ihk-import',
                    // Der Stand, den das PDF behauptet. Getrennt von `status`, weil
                    // `status` der Azubi spaeter aendern kann; dies bleibt der Befund
                    // aus dem Dokument.
                    ihkSigned: status === 'signed',
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    _rawText: '' // Für Debug/Weiterverarbeitung
                });
            }
            currentWeek = weeksMap.get(weekKey);
        }
        
        if (currentWeek) {
            currentWeek._rawText += ' ' + pageText;
        }
    });
    
    // 3. Extrahiere die Tagesdetails aus dem zusammengefassten RawText der Wochen
    const dayMap = { 'Mo': 'monday', 'Di': 'tuesday', 'Mi': 'wednesday', 'Do': 'thursday', 'Fr': 'friday', 'Sa': 'saturday', 'So': 'sunday' };
    
    weeksMap.forEach(week => {
        const text = week._rawText;

        // Wochenbasis: ein Freitext je Woche statt Tagesbloecke — eigener Weg.
        if (week.mode === 'weekly') {
            ihkWocheAusText(week, dayMap);
            delete week._rawText;
            return;
        }

        // Wir suchen nach Blöcken: "Tag | DD.MM.YYYY | Ort | anwesend" ... bis zum nächsten Tag oder Dauer gesamt
        // Format: "Mo | 08.09.2025 | Betrieb | anwesend | 08:45 | • | ... | Qualifikationen: | - | ..."
        
        Object.keys(dayMap).forEach(dayPrefix => {
            const dayKey = dayMap[dayPrefix];
            // Regex für den Tagesstart: "Mo | 01.09.2025 | Betrieb | anwesend | 08:45"
            const dayRegex = new RegExp(`${dayPrefix}[\\s\\|]*([0-9]{2}\\.[0-9]{2}\\.[0-9]{4})[\\s\\|]+([^\\|]+?)[\\s\\|]+(anwesend|abwesend)[\\s\\|]+([0-9]{2}:[0-9]{2})`, 'i');
            const match = text.match(dayRegex);
            
            if (match) {
                const ort = match[2].trim();
                const anwesend = match[3].toLowerCase() === 'anwesend';
                const stunden = match[4].trim(); // z.B. "08:45"
                
                if (ort.toLowerCase().includes('schule')) {
                    week.dailySchool[dayKey] = true;
                }
                // Wir setzen week.department hier bewusst nicht auf 'Betrieb',
                // damit die Anzeige konsistent auf den Default ('Ausbildungsnachweis') fällt.
                
                // Konvertiere HH:MM zu Dezimalstunden für dailyHours
                if (stunden) {
                    const [hh, mm] = stunden.split(':').map(Number);
                    week.dailyHours[dayKey] = hh + (mm / 60);
                }
                
                // Extrahiere Tätigkeiten (alles zwischen Stunden und 'Qualifikationen:' oder nächstem Tag)
                // Da das Text-Parsing sehr roh ist (getrennt mit |), versuchen wir eine Heuristik
                const startPos = text.indexOf(match[0]) + match[0].length;
                let endPos = text.length;
                
                // Finde den Start des nächsten Tages oder "Dauer gesamt:"
                const nextTags = ['Mo[\\s\\|]+', 'Di[\\s\\|]+', 'Mi[\\s\\|]+', 'Do[\\s\\|]+', 'Fr[\\s\\|]+', 'Sa[\\s\\|]+', 'So[\\s\\|]+', 'Dauer[\\s\\|]*gesamt:'];
                let minNext = -1;
                nextTags.forEach(tag => {
                    const regex = new RegExp(tag);
                    const tagMatch = text.slice(startPos).match(regex);
                    if (tagMatch) {
                        const pos = startPos + tagMatch.index;
                        if (minNext === -1 || pos < minNext) minNext = pos;
                    }
                });
                
                if (minNext !== -1) endPos = minNext;
                
                let daySlice = text.substring(startPos, endPos);
                
                const { activities, qualifikationen } = ihkZeilenAusTeilen(daySlice);
                
                // Falls der Tag leer ist, aber "Urlaub", "Feiertag" oder "Krankheit" vermerkt war,
                // tragen wir das als Tätigkeit ein, damit es nicht so aussieht als fehle etwas.
                if (activities.length === 0 && !anwesend && ort) {
                    activities.push('• ' + ort);
                }
                
                week.dailyActivities[dayKey] = activities.join('\n');
                
                // Sammle Qualifikationen für das Wochen-Feld 'instruction'
                ihkQualifikationenAnhaengen(week, qualifikationen);
            }
        });
        
        // Dauer gesamt parsen
        const dauerMatch = text.match(/Dauer[\s\|]*gesamt:[\s\|]*([0-9]{2}:[0-9]{2})/);
        if (dauerMatch) {
            const [hh, mm] = dauerMatch[1].split(':').map(Number);
            week.hours = hh + (mm / 60);
        } else {
            // Summiere die ermittelten dailyHours
            week.hours = Object.values(week.dailyHours).reduce((sum, h) => sum + (parseFloat(h) || 0), 0);
        }
        
        // Lösche raw text
        delete week._rawText;
    });
    
    ihkParsedWeeks = Array.from(weeksMap.values());
    console.log(`DEBUG: Total parsed weeks in Map: ${ihkParsedWeeks.length}`);
    
    if (ihkParsedWeeks.length === 0) {
        ihkShowError(L('Es konnten keine auswertbaren Tagesberichte in der PDF gefunden werden. Möglicherweise ist das Format abweichend.',
            'No readable daily records were found in the PDF. The format may differ from what is expected.'));
        return;
    }
    
    // Sortiere nach Datum
    ihkParsedWeeks.sort((a, b) => new Date(b.dateFrom) - new Date(a.dateFrom));
    
    // 4. Baue UI
    document.getElementById('ihkBar').style.width = '100%';
    setTimeout(() => {
        ihkShowResult(meta);
    }, 400);
}


// Aufzaehlungs-Logik fuer einen Textausschnitt "a | b | • | c | …" (pdf.js-Zeilen,
// mit | getrennt). Liefert Taetigkeiten und Qualifikationen als Zeilenlisten.
// Seit v7.4.4 von BEIDEN Fuehrungsarten benutzt: der Tages-Parser ruft sie je
// Tag, der Wochen-Parser fuer den ganzen Freitext. Die Aufzaehlungszeichen
// darin sind teils Symbol-Font-Zeichen (U+F0A7, U+F0B7), die ein Editor als
// Leerzeichen zeigt — nicht "aufraeumen".
function ihkZeilenAusTeilen(daySlice) {
    // Tätigkeiten haben Bullet Points '•' (im geparsten PDF manchmal als andere Zeichen)
    // Wir filtern nach Sätzen, die nach '•' oder nach '|' stehen
    let activities = [];
    let qualifikationen = [];
    let inQuali = false;
    
    const parts = daySlice.split('|').map(p => p.trim());
    let pendingIndent = '';
    
    parts.forEach(part => {
        if (part === 'Qualifikationen:') {
            inQuali = true;
            pendingIndent = '';
            return;
        }
        
        // IHK-typische Aufzählungszeichen (Haupt- und Unterpunkte)
        // Häufig wird der hohle Kreis ◦ vom PDF-Parser als Buchstabe 'o' erkannt.
        if (part === '•' || part === '') {
            pendingIndent = '• ';
            return;
        } else if (part === '◦' || part === '-' || part === '–' || part === 'o') {
            pendingIndent = '    ◦ '; // Unterpunkte explizit mit '◦' und Einrückung darstellen
            return;
        }
        
        let cleanPart = part;
        let currentIndent = pendingIndent;
        let isNewPoint = false;
        
        if (cleanPart.startsWith('• ') || cleanPart.startsWith(' ')) {
            cleanPart = cleanPart.substring(2).trim();
            currentIndent = '• ';
            isNewPoint = true;
        } else if (cleanPart.startsWith('◦ ') || cleanPart.startsWith('- ') || cleanPart.startsWith('– ') || cleanPart.startsWith('o ')) {
            cleanPart = cleanPart.substring(2).trim();
            currentIndent = '    ◦ ';
            isNewPoint = true;
        } else if (cleanPart.startsWith('•') || cleanPart.startsWith('')) {
            cleanPart = cleanPart.substring(1).trim();
            currentIndent = '• ';
            isNewPoint = true;
        } else if (cleanPart.startsWith('◦') || cleanPart.startsWith('-') || cleanPart.startsWith('–')) {
            // Bei '-' ohne Leerzeichen könnte es ein Wort sein, aber als Startzeichen meist ein Bullet
            cleanPart = cleanPart.substring(1).trim();
            currentIndent = '    ◦ ';
            isNewPoint = true;
        } else if (pendingIndent !== '') {
            isNewPoint = true;
        }
        
        if (!cleanPart) return; // Skip bullets selbst
        if (cleanPart.match(/^[0-9]{2}:[0-9]{2}$/)) return; // Skip wiederholte Zeiten
        if (cleanPart.startsWith('<') && cleanPart.endsWith('>')) return; // Skip Hex-Blöcke
        
        const pLower = cleanPart.toLowerCase();
        if (pLower.match(/^seite\s*\d+/)) return;
        if (pLower.includes('ausbildungsnachweis auf tagesbasis')) return;
        if (pLower.includes('auszubildende/r')) return;
        if (pLower === 'ausbilder' || pLower === 'status') return;
        if (pLower.includes('eingereicht am')) return;
        if (pLower.includes('freigegeben')) return;
        if (pLower.includes('ausbildungswoche')) return;
        if (pLower.match(/^[0-9]{2}\.[0-9]{2}\.[0-9]{4}/)) return;
        
        const targetList = inQuali ? qualifikationen : activities;
        
        if (cleanPart.length > 3) {
            if (isNewPoint || targetList.length === 0) {
                targetList.push(currentIndent + cleanPart);
            } else {
                // Prüfe, ob es sich um einen Zeilenumbruch innerhalb eines Satzes handelt
                let last = targetList.pop();
                const lastTrimmed = last.trim();
                const endedWithPunctuation = /[.:!?]$/.test(lastTrimmed);
                
                if (endedWithPunctuation) {
                    // Vorheriger Satz ist abgeschlossen -> Neue Zeile
                    targetList.push(last);
                    targetList.push(currentIndent + cleanPart);
                } else {
                    // Fortsetzung des vorherigen Satzes (Wrap)
                    if (last.endsWith('-')) {
                        // Trennungsstrich am Zeilenende entfernen (z.B. Skrip- ten -> Skripten)
                        last = last.substring(0, last.length - 1) + cleanPart;
                    } else {
                        last = last + ' ' + cleanPart;
                    }
                    targetList.push(last);
                }
            }
            pendingIndent = '';
        }
    });

    return { activities, qualifikationen };
}


// Qualifikationen aus einer Zeilenliste in das Wochenfeld 'instruction' —
// ohne die Aufzaehlungszeichen, die ihkZeilenAusTeilen davorsetzt ("    ◦ ").
// Bis v7.4.3 landete die Einrueckung mit im Feld.
function ihkQualifikationenAnhaengen(week, qualifikationen) {
    qualifikationen.forEach(q => {
        const sauber = String(q).replace(/^[\s•◦\-–]+/, '').trim();
        if (!sauber) return;
        if (!week.instruction.includes(sauber)) {
            week.instruction += (week.instruction ? ', ' : '') + sauber;
        }
    });
}

// ═══ WOCHENBASIS ═══
// Ein Wochen-Eintrag im Portal besteht laut Nutzerhandbuch aus: einem Ort fuer
// die ganze Woche (Schule / Betrieb / Unterweisung / Schule/Betrieb — bei
// letzterem ZWEI Freitexte), dem Freitext, der Anwesenheit je Wochentag und
// wahlweise Qualifikation und Ausbildungsstunden. Der Export setzt das wie die
// Tagesseite als "Label | Wert | …"-Zeilen. Gelesen wird deshalb tolerant:
// Kopf und Fusszeile abschneiden, Ort erkennen, Freitext ueber dieselbe
// Aufzaehlungs-Logik wie beim Tag, Stunden aus "Dauer gesamt" ODER
// "Ausbildungsstunden". Was die Heuristik nicht zuordnen kann, bleibt als
// Text in den Taetigkeiten — lieber eine Zeile zu viel als eine verloren.
// 🔴 Beim Schreiben (v7.4.4) lag kein echter Wochen-Export vor; die Erwartungen
// stehen als synthetische Seiten in tools/ihk-import-parse.test.mjs. Wer einen
// echten hat, gleicht dort ab.
function ihkWocheAusText(week, dayMap) {
    const text = week._rawText || '';

    // 1) Kopf bis einschliesslich Wochenzeile (und ggf. "2. Ausbildungsjahr") weg
    const wm = text.match(/Ausbildungswoche[\s\|]*[0-9]{2}\.[0-9]{2}\.[0-9]{4}[\s\|]*bis[\s\|]*[0-9]{2}\.[0-9]{2}\.[0-9]{4}/);
    let body = wm ? text.slice(wm.index + wm[0].length) : text;
    body = body.replace(/^[\s\|]*(?:[1-4]\.\s*)?Ausbildungsjahr[\s\|:]*[1-4]?\.?/i, ' | ');

    // 2) Ort der Woche
    let ort = '';
    const ortM = body.match(/(?:^|\|)\s*Ort\s*(?:\||:)\s*(Schule\s*\/\s*Betrieb|Betrieb\s*\/\s*Schule|Schule|Betrieb|Unterweisung)\s*(?=\||$)/i);
    if (ortM) {
        ort = ortM[1].replace(/\s+/g, '');
        body = body.slice(0, ortM.index) + ' | ' + body.slice(ortM.index + ortM[0].length);
    }

    // 3) Wo der Freitext endet: erster Tagesblock, "Anwesenheit", Stunden, Fusszeile
    const endRes = [
        /(?:^|\|)\s*Anwesenheit\s*(?=\||$)/i,
        /(?:^|\|)\s*(?:Mo|Di|Mi|Do|Fr|Sa|So)\s*\|\s*[0-9]{2}\.[0-9]{2}\.[0-9]{4}\s*\|/,
        /(?:^|\|)\s*Dauer[\s\|]*gesamt/i,
        /(?:^|\|)\s*Ausbildungsstunden\s*(?=\||:|$)/i,
        /Auszubildende\/r/i,
        /(?:^|\|)\s*Ausbilder\s*(?=\||$)/i,
        /(?:^|\|)\s*Status\s*(?=\||$)/i,
        /Eingereicht am/i,
        /(?:^|\|)\s*Seite\s*[0-9]+/i
    ];
    let ende = body.length;
    endRes.forEach(re => { const m = body.match(re); if (m && m.index < ende) ende = m.index; });
    const textTeil = body.slice(0, ende);
    const rest = body.slice(ende);

    // 4) Schule/Betrieb: zwei Freitexte, jeder unter seiner Ueberschrift
    let schuleTeil = '', betriebTeil = textTeil;
    if (/schule/i.test(ort) && /betrieb/i.test(ort)) {
        const sM = textTeil.match(/(?:^|\|)\s*Schule\s*(?=\|)/i);
        const bM = textTeil.match(/(?:^|\|)\s*Betrieb\s*(?=\|)/i);
        if (sM && bM) {
            const sStart = sM.index + sM[0].length, bStart = bM.index + bM[0].length;
            if (sM.index < bM.index) { schuleTeil = textTeil.slice(sStart, bM.index); betriebTeil = textTeil.slice(bStart); }
            else { betriebTeil = textTeil.slice(bStart, sM.index); schuleTeil = textTeil.slice(sStart); }
        }
    } else if (/^schule$/i.test(ort)) {
        // Reine Schulwoche: der Text gehoert ins Schulfeld, nicht zu den Taetigkeiten
        schuleTeil = textTeil; betriebTeil = '';
    }

    const b = betriebTeil ? ihkZeilenAusTeilen(betriebTeil) : { activities: [], qualifikationen: [] };
    const s = schuleTeil ? ihkZeilenAusTeilen(schuleTeil) : { activities: [], qualifikationen: [] };
    week.activities = b.activities.join('\n');
    week.school = s.activities.join('\n');
    ihkQualifikationenAnhaengen(week, b.qualifikationen.concat(s.qualifikationen));
    // Notnagel: wenn beides leer blieb, aber Text da war, lieber roh uebernehmen
    if (!week.activities && !week.school && textTeil.replace(/[\s\|]/g, '').length > 3) {
        week.activities = textTeil.split('|').map(p => p.trim()).filter(p => p.length > 3).join('\n');
    }

    // 5) Anwesenheit je Tag. Die Wochenbasis kennt keinen Ort je Tag — Schultage
    //    nur dann, wenn die ganze Woche "Schule" ist.
    const nurSchule = /^schule$/i.test(ort);
    const dayRe = /(?:^|\|)\s*(Mo|Di|Mi|Do|Fr|Sa|So)\s*\|\s*([0-9]{2}\.[0-9]{2}\.[0-9]{4})\s*\|(?:\s*(?:Schule\s*\/\s*Betrieb|Schule|Betrieb|Unterweisung)\s*\|)?\s*(anwesend|abwesend)/gi;
    let dm;
    while ((dm = dayRe.exec(rest))) {
        const kurz = dm[1].charAt(0).toUpperCase() + dm[1].charAt(1).toLowerCase();
        const key = dayMap[kurz];
        if (key && nurSchule && dm[3].toLowerCase() === 'anwesend') week.dailySchool[key] = true;
    }

    // 6) Stunden der Woche: "Dauer gesamt: HH:MM" oder "Ausbildungsstunden | HH:MM"
    const hM = rest.match(/(?:Dauer[\s\|]*gesamt:?|Ausbildungsstunden:?)[\s\|]*([0-9]{1,3}):([0-9]{2})/i);
    week.hours = hM ? Number(hM[1]) + Number(hM[2]) / 60 : 0;
}

function ihkFindReportIndex(list, week) {
    if (!Array.isArray(list) || !week) return -1;
    if (week.dateFrom) {
        const byDate = list.findIndex(r => r.dateFrom === week.dateFrom);
        if (byDate !== -1) return byDate;
    }
    const wCalYear = parseInt(String(week.dateFrom || '').slice(0, 4), 10);
    if (Number.isFinite(wCalYear) && week.week) {
        const byCalWeek = list.findIndex(r => {
            const rCalYear = parseInt(String(r.dateFrom || '').slice(0, 4), 10);
            return rCalYear === wCalYear && r.week === week.week;
        });
        if (byCalWeek !== -1) return byCalWeek;
    }
    // Nur ohne Datum: sonst traefe KW 48/2025 die KW 48/2026, sobald ein Ausbildungsjahr falsch ist
    return list.findIndex(r => (!r.dateFrom || !week.dateFrom) && r.year === week.year && r.week === week.week);
}

function ihkShowResult(meta) {
    ihkSetStep('result');
    
    // Meta ausgeben
    document.getElementById('ihkMetaName').textContent = meta.name;
    document.getElementById('ihkMetaBeruf').textContent = meta.beruf;
    document.getElementById('ihkMetaBetrieb').textContent = meta.betrieb;
    
    // Wochenliste bauen
    const list = document.getElementById('ihkWeeksList');
    list.innerHTML = '';
    
    let duplicateCount = 0;
    
    ihkParsedWeeks.forEach((week, idx) => {
        // Prüfe auf Duplikate in den bestehenden reports (bh-basis.js -> reports array)
        let isDuplicate = false;
        if (typeof reports !== 'undefined') {
            isDuplicate = ihkFindReportIndex(reports, week) !== -1;
        }
        
        if (isDuplicate) duplicateCount++;
        
        const card = document.createElement('label');
        card.className = `ihk-week-card ${isDuplicate ? 'duplicate' : 'selected'}`;
        
        // Format Datum
        const df = week.dateFrom.split('-').reverse().join('.');
        const dt = week.dateTo.split('-').reverse().join('.');
        
        card.innerHTML = `
            <input type="checkbox" class="ihk-week-check" value="${idx}" ${isDuplicate ? '' : 'checked'}>
            <div class="ihk-week-info">
                <span class="ihk-week-dates">${L('KW', 'CW')} ${week.week} (${df} - ${dt})</span>
                <div class="ihk-week-details">
                    <span>${week.hours.toFixed(1)} ${L('Std.', 'hrs')}</span>
                    ${week.status === 'signed'
                        ? `<span style="color:var(--success);">${L('Geprüft & Unterschrieben', 'Reviewed & signed')}</span>`
                        : `<span>${L('Fertiggestellt', 'Completed')}</span>`}
                    ${isDuplicate ? `<span class="ihk-week-duplicate-badge">${L('Bereits vorhanden', 'Already there')}</span>` : ''}
                </div>
            </div>
        `;
        
        // Toggle class on check
        const cb = card.querySelector('input');
        cb.addEventListener('change', () => {
            if (cb.checked) card.classList.add('selected');
            else card.classList.remove('selected');
        });
        
        list.appendChild(card);
    });
    
    document.getElementById('ihkWeeksTitle').textContent = L(`${ihkParsedWeeks.length} Wochen gefunden`,
        `${ihkParsedWeeks.length} weeks found`);
    
    // Button state
    const btn = document.getElementById('ihkBtnImport');
    const importLabel = (n) => n === 1
        ? L('1 Woche importieren', 'Import 1 week')
        : L(`${n} Wochen importieren`, `Import ${n} weeks`);
    btn.textContent = importLabel(ihkParsedWeeks.length - duplicateCount);

    // Listen for changes to update button
    list.addEventListener('change', () => {
        const checked = list.querySelectorAll('input:checked').length;
        btn.textContent = importLabel(checked);
        btn.disabled = checked === 0;
    });
}

function ihkToggleSelectAll(btn) {
    const list = document.getElementById('ihkWeeksList');
    const checkboxes = list.querySelectorAll('input[type="checkbox"]');
    const anyUnchecked = Array.from(checkboxes).some(cb => !cb.checked);
    
    checkboxes.forEach(cb => {
        cb.checked = anyUnchecked;
        const card = cb.closest('.ihk-week-card');
        if (anyUnchecked) card.classList.add('selected');
        else card.classList.remove('selected');
    });
    
    // Trigger change event to update button text
    list.dispatchEvent(new Event('change'));
}

function ihkExecuteImport() {
    const list = document.getElementById('ihkWeeksList');
    const checkedBoxes = list.querySelectorAll('input:checked');
    
    if (checkedBoxes.length === 0) return;
    
    if (typeof reports === 'undefined' || typeof saveToStorage !== 'function') {
        bhAlert(L('Import nicht möglich', 'Import not possible'),
            L('Der Berichtsheft-Speicher ist auf dieser Seite nicht verfügbar. Es wurde nichts importiert und nichts geändert — lade die Seite neu und versuche es erneut.',
              'The report-book storage is not available on this page. Nothing was imported and nothing was changed — reload the page and try again.'));
        return;
    }
    
    let importCount = 0;
    const importierte = [];

    checkedBoxes.forEach(cb => {
        const idx = parseInt(cb.value, 10);
        const week = ihkParsedWeeks[idx];
        if (week) {
            importierte.push(week);
            // Extra prüfen ob Duplikat überschrieben werden soll
            const existingIdx = ihkFindReportIndex(reports, week);
            if (existingIdx !== -1) {
                // Behalte die ID des alten Berichts
                week.id = reports[existingIdx].id;
                reports[existingIdx] = week;
            } else {
                reports.push(week);
            }
            importCount++;
        }
    });
    
    // Gescheitert: Dialog und Auswahl bleiben stehen, ein zweiter Klick versucht es neu.
    if (!saveToStorage()) return;

    // Deckblatt-Metadaten in pdf_personal_cfg sichern falls noch leer
    if (ihkParsedMeta && ihkParsedMeta.start && ihkParsedMeta.start !== '-') {
        try {
            const pcfg = JSON.parse(localStorage.getItem('pdf_personal_cfg') || '{}');
            let pChanged = false;
            if (!pcfg.beginn) { pcfg.beginn = pdfIsoDatum(ihkParsedMeta.start); pChanged = true; }
            if (!pcfg.name && ihkParsedMeta.name && ihkParsedMeta.name !== '-') { pcfg.name = ihkParsedMeta.name; pChanged = true; }
            if (!pcfg.beruf && ihkParsedMeta.beruf && ihkParsedMeta.beruf !== '-') { pcfg.beruf = ihkParsedMeta.beruf; pChanged = true; }
            if (!pcfg.betrieb && ihkParsedMeta.betrieb && ihkParsedMeta.betrieb !== '-') { pcfg.betrieb = ihkParsedMeta.betrieb; pChanged = true; }
            if (pChanged) localStorage.setItem('pdf_personal_cfg', JSON.stringify(pcfg));
        } catch (e) {}
    }
    
    // 🔴 Erst nach saveToStorage(): der Betrieb muss die importierten Wochen
    // auch bekommen. saveReport() stoesst b2bOnReportSaved() an, der Import
    // laeuft aber daran vorbei — ohne diese Schleife lagen sie bis zum
    // naechsten Bearbeiten nur lokal auf dem Geraet.
    if (typeof b2bOnReportSaved === 'function') {
        importierte.forEach(function (w) { b2bOnReportSaved(w); });
    }

    if (typeof updateUI === 'function') updateUI();
    if (typeof showToast === 'function') showToast(
        importCount === 1
            ? L('1 Bericht importiert', '1 report imported')
            : L(`${importCount} Berichte importiert`, `${importCount} reports imported`),
        'success');
    
    closeIhkImport();
    
    // Konfetti bei erfolgreichem Import
    if (typeof launchConfetti === 'function') launchConfetti();
}
