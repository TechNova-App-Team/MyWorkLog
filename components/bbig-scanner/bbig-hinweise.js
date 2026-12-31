// ═══ BBIG-HINWEISE MODULE ═══
// Was der Scanner zu einem Thema sagt, Deutsch und Englisch: [Titel, Text]. Wird erst geladen, wenn jemand tippt.
//   stufe    danger | warning | info
//   gesetz   Stand und Wortlaut folgen Assets/js/rechte-checker/faelle.js (RC_STAND), dort zuerst aendern
//   fall     Fall im Rechte-Checker, wird zum Link
//   vorfall  Den Bericht liest der Ausbilder mit: Hinweis auf das Schatten-Berichtsheft
//   frage    Titel und Text, wenn nur ein Wort dasteht und der Zusammenhang fehlt
//   passt    Aufschrift statt „Stimmt nicht"
//   immer    Name der Ausnahme, die der Knopf merkt: Wer einmal „Ich bin schon 18" sagt, wird nie wieder gefragt
//   oft      Fassung ab drei Tagen in zwei Wochen oder „den ganzen Tag"
//   sonst    [Muster auf „Wort | Regel", abweichende Angaben]: „Aufhebungsvertrag" braucht einen anderen Rat als „Abmahnung"
// Keine Rechtsberatung: Texte sagen, was gilt und wer hilft, nicht, wie der Einzelfall ausgeht.

(function () {
'use strict';

window.BBIG_HINWEISE = {
    gewalt: {
        stufe: 'danger', gesetz: '§ 14 Abs. 1 Nr. 5 BBiG / § 223 StGB', fall: 'anschreien-beleidigung', vorfall: true,
        de: ['Gewalt im Betrieb', 'Niemand darf dich schlagen, schubsen oder mit etwas bewerfen, auch nicht „im Spaß“. Das kann eine Straftat sein, und der Betrieb muss dich schützen. Lass Verletzungen ärztlich festhalten und hol dir Hilfe: Betriebsrat, JAV, Ausbildungsberatung der Kammer oder Polizei (110).'],
        en: ['Violence at work', 'Nobody may hit you, push you or throw things at you, not even “for fun”. It can be a criminal offence, and the company has to protect you. Have injuries documented by a doctor and get help: works council, JAV, the chamber’s training advisers or the police (110).'],
        frage: { de: ['Hat dich jemand körperlich angegriffen?', 'Dann ist das Gewalt und nie in Ordnung. Ging es um etwas anderes, zum Beispiel um Sahne oder einen Nagel, klick auf „Nein“.'],
            en: ['Did someone physically attack you?', 'If so, that is violence and never okay. If it was about something else, for example cream or a nail, click “No”.'] }
    },
    belaestigung: {
        stufe: 'danger', gesetz: '§ 3 Abs. 4 AGG / § 12 AGG', fall: 'sexuelle-belaestigung', vorfall: true,
        de: ['Sexuelle Belästigung', 'Berührungen, Sprüche oder Bilder mit sexuellem Bezug, die du nicht willst, sind verboten, egal ob vom Chef, von Kollegen oder von Kunden. Der Betrieb muss einschreiten, sobald er davon weiß, und du hast ein Beschwerderecht. Kostenlose, anonyme Hilfe: für Frauen das Hilfetelefon 116 016 (rund um die Uhr), für alle der Weiße Ring 116 006 (täglich 7 bis 22 Uhr).'],
        en: ['Sexual harassment', 'Unwanted touching, comments or pictures of a sexual nature are prohibited, whether they come from your boss, colleagues or customers. The company has to step in as soon as it knows, and you have a right to complain. Free, anonymous help: for women the helpline 116 016 (around the clock), for everyone Weisser Ring 116 006 (daily 7 am to 10 pm).'],
        frage: { de: ['Hat dich jemand sexuell belästigt?', 'Berührungen, Sprüche oder Bilder mit sexuellem Bezug muss niemand hinnehmen. War es etwas anderes, zum Beispiel beim Anlernen, klick auf „Nein“.'],
            en: ['Did someone sexually harass you?', 'Nobody has to put up with touching, comments or pictures of a sexual nature. If it was something else, for example while being shown how to do a task, click “No”.'] }
    },
    mobbing: {
        stufe: 'danger', gesetz: '§ 14 Abs. 1 Nr. 5 BBiG / § 241 Abs. 2 BGB', fall: 'anschreien-beleidigung', vorfall: true,
        de: ['Anschreien, Beleidigen, Mobbing', 'Kritik ist erlaubt, Demütigung nicht. Der Betrieb hat eine Fürsorgepflicht und muss dich schützen. Bei Wiederholung zählt, was du belegen kannst: Datum, Wortlaut, Zeugen. Ansprechpartner sind JAV, Betriebsrat und die Ausbildungsberatung der Kammer.'],
        en: ['Shouting, insults, bullying', 'Criticism is allowed, humiliation is not. The company has a duty of care and has to protect you. If it keeps happening, what counts is what you can prove: date, exact words, witnesses. Contacts are the JAV, the works council and the chamber’s training advisers.'],
        frage: { de: ['Hat dich jemand angeschrien oder fertiggemacht?', 'Kritik ist erlaubt, Demütigung nicht. War es harmlos, klick auf „Nein“.'],
            en: ['Did someone shout at you or put you down?', 'Criticism is allowed, humiliation is not. If it was harmless, click “No”.'] }
    },
    diskriminierung: {
        stufe: 'danger', gesetz: '§§ 7, 13, 15 AGG', fall: 'diskriminierung', vorfall: true,
        de: ['Benachteiligung wegen deiner Person', 'Herkunft, Geschlecht, Religion, Behinderung, Alter oder sexuelle Identität dürfen im Betrieb kein Nachteil sein. Du kannst dich beschweren, ohne dass dir das schaden darf. Willst du eine Entschädigung, musst du sie in der Regel binnen zwei Monaten, nachdem du davon erfahren hast, schriftlich vom Betrieb verlangen. Die Beschwerde allein reicht nicht. Ab diesem Schreiben bleiben drei Monate für eine Klage. Kostenlose Beratung: Antidiskriminierungsstelle des Bundes.'],
        en: ['Treated worse because of who you are', 'Origin, gender, religion, disability, age or sexual identity must not be a disadvantage at work. You may complain without being punished for it. If you want compensation, you usually have to demand it from the company in writing within two months of learning about it. A complaint alone is not enough. From that letter on, you have three months to go to court. Free advice: Federal Anti-Discrimination Agency.']
    },
    psyche: {
        stufe: 'danger', gesetz: '§ 5 ArbSchG / § 618 BGB', fall: 'psychische-belastung', vorfall: true,
        de: ['Das klingt nach zu viel', 'Der Betrieb muss auch vor seelischer Belastung schützen. Sprich mit jemandem, dem du vertraust, oder mit deinem Hausarzt. Die TelefonSeelsorge ist kostenlos und rund um die Uhr da: 0800 111 0 111. Du musst da nicht allein durch.'],
        en: ['That sounds like too much', 'The company has to protect you from mental strain too. Talk to someone you trust or to your doctor. The German crisis line TelefonSeelsorge is free and open around the clock: 0800 111 0 111. You do not have to go through this alone.']
    },
    kuendigung: {
        stufe: 'danger', gesetz: '§ 22 BBiG', fall: 'kuendigung-drohung', vorfall: true,
        de: ['Drohung mit Rauswurf', 'Nach der Probezeit kann dich der Betrieb nur aus einem wichtigen Grund kündigen, schriftlich und mit Begründung. Ein Fehler bei der Arbeit reicht dafür nicht. Unterschreib nichts unter Druck und frag die Ausbildungsberatung der Kammer.'],
        en: ['Threat of dismissal', 'After the probation period the company can only dismiss you for an important reason, in writing and with an explanation. A mistake at work is not enough. Do not sign anything under pressure and ask the chamber’s training advisers.'],
        sonst: [
            [/aufhebung|aufl(?:ö|oe)s|AUFLOES/i, { gesetz: '§ 22 BBiG / § 159 SGB III', fall: 'aufhebungsvertrag',
                de: ['Aufhebungsvertrag: nichts sofort unterschreiben', 'Ein gültiger Aufhebungsvertrag beendet deine Ausbildung zum vereinbarten Tag, und der Kündigungsschutz greift nicht mehr. Unter 18 müssen deine Eltern oder Erziehungsberechtigten zustimmen. Beim Arbeitslosengeld droht eine Sperrzeit. Nimm das Papier mit und lass es prüfen: Kammer, Gewerkschaft oder JAV.'],
                en: ['Termination agreement: do not sign right away', 'A valid termination agreement ends your apprenticeship on the agreed date, and protection against dismissal no longer applies. If you are under 18, your parents or guardians have to agree. Unemployment benefit may be suspended. Take the paper with you and have it checked: chamber, union or JAV.'] }],
            [/abmahn|verwarnung|abmanung|abmahnug/i, { stufe: 'warning', gesetz: '§ 22 BBiG', fall: 'abmahnung',
                de: ['Abmahnung', 'Eine Abmahnung muss genau sagen, was du wann falsch gemacht haben sollst und was sonst droht. Du kannst eine Gegendarstellung zur Personalakte geben. Unterschreib höchstens den Empfang, nicht den Inhalt.'],
                en: ['Written warning', 'A warning has to say exactly what you allegedly did wrong, when, and what happens otherwise. You can add a counter-statement to your personnel file. At most sign that you received it, not that you agree.'] }],
            [/probezeit|erprobung|PROBE/i, { stufe: 'warning', gesetz: '§ 20 BBiG', fall: 'probezeit-verlaengert',
                de: ['Probezeit verlängert?', 'Die Probezeit dauert mindestens einen und höchstens vier Monate. Länger geht nur, wenn die Ausbildung in dieser Zeit lange unterbrochen war, zum Beispiel durch Krankheit.'],
                en: ['Probation extended?', 'Probation lasts at least one and at most four months. Longer is only possible if the training was interrupted for a long time during that period, for example by illness.'] }]
        ]
    },
    ueberstunden: {
        stufe: 'warning', gesetz: '§ 17 Abs. 7 BBiG / § 3 ArbZG', fall: 'ueberstunden',
        de: ['Länger gearbeitet', 'Überstunden müssen dir bezahlt oder als Freizeit zurückgegeben werden. Unter 18 ist in der Regel bei 8 Stunden am Tag Schluss, oder bei 8,5, wenn ein anderer Tag der Woche kürzer ist. Ab 18 sind bis zu 10 Stunden möglich, wenn es später ausgeglichen wird. Schreib die Zeiten mit.'],
        en: ['Worked longer', 'Overtime has to be paid or given back as time off. Under 18, the limit is usually 8 hours a day, or 8.5 if another day that week is shorter. From 18, up to 10 hours are possible if it is balanced out later. Keep a record of the times.'],
        sonst: [[/RUHEKNAPP/, { stufe: 'info', gesetz: '§ 13 JArbSchG / § 5 ArbZG', fall: 'ruhezeit-zwischen-schichten', immer: 'ab18', passt: ['Ich bin schon 18', 'I am 18 or over'],
            de: ['Unter 18 ist das zu wenig Ruhe', 'Zwischen Feierabend und nächstem Arbeitsbeginn liegen hier keine 12 Stunden. So viele müssen es unter 18 sein, ab 18 reichen 11.'],
            en: ['Under 18, that is too little rest', 'There are less than 12 hours here between the end of work and the next start. That is the minimum under 18; from 18 on, 11 hours are enough.'] }],
        [/RUHE/, { gesetz: '§ 5 ArbZG / § 13 JArbSchG', fall: 'ruhezeit-zwischen-schichten',
            de: ['Zu wenig Ruhe zwischen zwei Schichten', 'Zwischen Feierabend und nächstem Arbeitsbeginn müssen 11 Stunden liegen, unter 18 sogar 12. In manchen Branchen, etwa Pflege und Gastronomie, darf es ab 18 eine Stunde weniger sein, wenn das ausgeglichen wird.'],
            en: ['Too little rest between shifts', 'There must be 11 hours between the end of work and the next start, 12 if you are under 18. In some sectors such as care and catering it may be one hour less from 18 on, if it is balanced out.'] }]]
    },
    nachtarbeit: {
        stufe: 'warning', gesetz: '§ 14 JArbSchG / § 6 ArbZG', fall: 'nachtarbeit',
        de: ['Nachts oder spät gearbeitet', 'Unter 18 ist zwischen 20 und 6 Uhr Schluss, mit Ausnahmen für Gastronomie, Schichtbetriebe, Landwirtschaft und Bäckereien. Ab 18 ist Nachtarbeit erlaubt, danach stehen dir 11 Stunden Ruhe zu.'],
        en: ['Worked late or at night', 'Under 18, no work between 8 pm and 6 am, with exceptions for catering, shift operations, farming and bakeries. From 18, night work is allowed, and you are entitled to 11 hours of rest afterwards.'],
        sonst: [[/BERUFSUEBLICH/, { stufe: 'info', immer: 'ab18', passt: ['Ich bin schon 18', 'I am 18 or over'],
            de: ['Spät oder früh: Unter 18 gibt es Grenzen', 'In deinem Beruf sind solche Zeiten üblich. Unter 18 gilt trotzdem, jeweils erst ab 16: Gastronomie bis 22 Uhr, Schichtbetriebe bis 23 Uhr, Landwirtschaft ab 5 oder bis 21 Uhr, Bäckereien und Konditoreien ab 5 Uhr (Bäckereien mit 17 ab 4 Uhr). Beginnt am nächsten Tag die Berufsschule vor 9 Uhr, ist um 20 Uhr Schluss.'],
            en: ['Late or early: there are limits under 18', 'Such hours are common in your trade. Under 18 there are limits all the same, and only from the age of 16: catering until 10 pm, shift operations until 11 pm, farming from 5 am or until 9 pm, bakeries and pastry shops from 5 am (bakeries from 4 am at 17). If vocational school starts before 9 am the next day, work ends at 8 pm.'] }]]
    },
    wochenende: {
        stufe: 'info', gesetz: '§§ 16, 17 JArbSchG / § 9 ArbZG', fall: 'wochenende',
        de: ['Am Wochenende gearbeitet', 'Unter 18 sind Samstag und Sonntag frei, außer in Branchen wie Gastronomie, Pflege oder, am Samstag, im Verkauf. Dafür gibt es einen anderen freien Tag. Ab 18 ist der Samstag ein normaler Werktag, sonntags brauchen Betriebe eine Ausnahme und geben einen Ersatzruhetag.'],
        en: ['Worked at the weekend', 'Under 18, Saturday and Sunday are free, except in sectors such as catering, care or, on Saturdays, retail. You then get another day off. From 18, Saturday is a normal working day; on Sundays companies need an exemption and owe you a substitute rest day.']
    },
    feiertag: {
        stufe: 'warning', gesetz: '§§ 9, 11 ArbZG / § 18 JArbSchG', fall: 'feiertagsarbeit',
        de: ['Am Feiertag gearbeitet', 'Gesetzliche Feiertage sind frei. Nur bestimmte Branchen dürfen arbeiten lassen, zum Beispiel Pflege, Gastronomie oder Notdienste. Fällt der Feiertag auf einen Werktag, bekommst du einen Ersatzruhetag: ab 18 innerhalb von acht Wochen, unter 18 in derselben oder der nächsten Woche. An Neujahr, Ostersonntag, 1. Mai und 25. Dezember ist Arbeit unter 18 ganz verboten.'],
        en: ['Worked on a public holiday', 'Public holidays are days off. Only certain sectors may have people work, for example care, catering or emergency services. If the holiday falls on a working day, you get a substitute rest day: within eight weeks from 18 on, in the same or the following week under 18. On New Year’s Day, Easter Sunday, 1 May and 25 December, work is not allowed at all under 18.']
    },
    pause: {
        stufe: 'danger', gesetz: '§ 4 ArbZG / § 11 JArbSchG', fall: 'pause',
        de: ['Pause fehlt oder war zu kurz', 'Ab 18: 30 Minuten bei mehr als 6 Stunden, 45 bei mehr als 9. Unter 18: 30 Minuten bei mehr als 4,5 Stunden, 60 bei mehr als 6. Jeder Abschnitt dauert mindestens 15 Minuten, und in dieser Zeit musst du nicht arbeiten und nicht bereitstehen.'],
        en: ['Break missing or too short', 'From 18: 30 minutes for more than 6 hours, 45 for more than 9. Under 18: 30 minutes for more than 4.5 hours, 60 for more than 6. Each part lasts at least 15 minutes, and during it you do not have to work or be on call.']
    },
    fremdarbeit: {
        passt: ['Gehört bei mir dazu', "It's part of mine"], stufe: 'info', gesetz: '§ 14 Abs. 3 BBiG', fall: 'putzen',
        de: ['Gehört das zu deiner Ausbildung?', 'Den eigenen Arbeitsplatz sauber halten gehört dazu. Putzen, Müll oder Schleppen für den ganzen Betrieb nicht, jedenfalls nicht ständig: Aufgaben müssen dem Zweck der Ausbildung dienen.'],
        en: ['Is that part of your training?', 'Keeping your own workplace clean is part of it. Cleaning, rubbish or hauling for the whole company is not, at least not all the time: tasks have to serve the purpose of the training.'],
        oft: { stufe: 'warning', de: ['Ist das noch Ausbildung?', 'Das kommt bei dir oft vor. Putzen, Müll oder Schleppen darf keine Daueraufgabe sein, wenn es deiner Ausbildung nicht dient. Frag nach dem Ausbildungsplan und zeig, wie oft es vorkommt. Dein Berichtsheft ist dafür der beste Beleg.'],
            en: ['Is this still training?', 'This happens a lot in your case. Cleaning, rubbish or hauling must not become a permanent job if it does not serve your training. Ask for the training plan and show how often it happens. Your report book is the best evidence for that.'] }
    },
    privat: {
        stufe: 'warning', gesetz: '§ 14 Abs. 3 BBiG', fall: 'privatbesorgungen',
        de: ['Privates für Chef oder Kollegen', 'Einkaufen, Auto waschen oder Rasen mähen für andere hat mit deiner Ausbildung nichts zu tun. Einmal Brötchen mitbringen ist nett, angeordnet werden darf es nicht.'],
        en: ['Private errands for boss or colleagues', 'Shopping, washing cars or mowing lawns for others has nothing to do with your training. Bringing rolls once is friendly, but nobody may order you to do it.']
    },
    eintoenig: {
        stufe: 'info', gesetz: '§ 14 Abs. 1 Nr. 1 BBiG', fall: 'eintoenig',
        de: ['Nichts gelernt oder immer dasselbe', 'Zur Ausbildung gehört ein Plan, der zeigt, was du wann lernst. Bleibt es bei Rumsitzen oder derselben Handarbeit, frag nach diesem Plan und danach, was als Nächstes dran ist.'],
        en: ['Learned nothing or always the same', 'An apprenticeship includes a plan that shows what you learn and when. If it stays at sitting around or the same manual task, ask for that plan and what comes next.']
    },
    allein: {
        stufe: 'warning', gesetz: '§ 14 Abs. 1 Nr. 2 BBiG / § 28 BBiG', fall: 'ausbilder-nie-da',
        de: ['Allein gelassen, ohne Anleitung', 'Jemand Geeignetes muss dich ausbilden und erreichbar sein. Selbstständig arbeiten ist gut, aber nur mit Aufgaben, die du gelernt hast, und mit jemandem für Fragen.'],
        en: ['Left alone, without guidance', 'Someone suitable has to train you and be reachable. Working independently is good, but only with tasks you have learned and someone to ask.'],
        frage: { de: ['Warst du allein, ohne jemanden für Fragen?', 'Selbstständig arbeiten ist gut. Fehlt aber jemand, der dich anleitet, ist das ein Problem.'],
            en: ['Were you alone, with nobody to ask?', 'Working independently is good. But if there is nobody to guide you, that is a problem.'] }
    },
    schule: {
        stufe: 'warning', gesetz: '§ 15 BBiG', fall: 'nach-schule-betrieb',
        de: ['Nach der Berufsschule noch in den Betrieb', 'Einmal pro Woche hast du nach mehr als fünf Unterrichtsstunden von mindestens 45 Minuten den Rest des Tages frei, egal wie alt du bist. In Blockwochen mit mindestens 25 Stunden an mindestens fünf Tagen gilt das für die ganze Woche. Erlaubt sind dann nur Ausbildungsveranstaltungen des Betriebs, höchstens zwei Stunden pro Woche.'],
        en: ['Back to work after vocational school', 'Once a week, after more than five lessons of at least 45 minutes, you have the rest of the day off, no matter how old you are. In block weeks with at least 25 hours on at least five days, that applies to the whole week. Only training events held by the company are allowed then, at most two hours a week.'],
        sonst: [
            [/VORSCHULE|vor (?:der|dem) |vor schul|dann (?:in die |zur )?\w*schul/i, { gesetz: '§ 15 Abs. 1 BBiG', fall: 'vor-der-berufsschule', de: ['Vor der Berufsschule arbeiten', 'Beginnt der Unterricht vor 9 Uhr, darf dich der Betrieb davor nicht beschäftigen.'], en: ['Working before vocational school', 'If lessons start before 9 am, the company may not have you work beforehand.'] }],
            [/ANRECH|SCHULENULL|minus|0,00/i, { fall: 'schule-nicht-angerechnet', de: ['Berufsschule nicht angerechnet', 'Unterricht samt Pausen zählt als Ausbildungszeit, ein Schultag mit mehr als fünf Unterrichtsstunden einmal pro Woche sogar als ganzer Arbeitstag. Nacharbeiten oder Minusstunden sind nicht erlaubt.'],
                en: ['School time not counted', 'Lessons including breaks count as training time, and one school day a week with more than five lessons counts as a full working day. Making up the hours or minus hours is not allowed.'] }],
            [/KEINESCHULE|SCHULWEG( |$)|statt|ausfall|verbot|erlaubt|schw(?:ä|ae)nz|sausen|absag|aus (?:der|dem) \w*(?:schul|unterricht)/i, { stufe: 'danger', gesetz: '§ 15 BBiG / § 14 Abs. 1 Nr. 4 BBiG', de: ['Berufsschule geht vor', 'Der Betrieb muss dich für den Unterricht freistellen, auch wenn viel los ist oder jemand fehlt. Die Zeit wird weiter bezahlt.'],
                en: ['Vocational school comes first', 'The company has to release you for lessons, even when it is busy or someone is missing. You are still paid for that time.'] }]
        ]
    },
    geld: {
        stufe: 'warning', gesetz: '§ 18 Abs. 2 BBiG / § 17 BBiG', fall: 'verguetung-zu-spaet',
        de: ['Vergütung fehlt oder stimmt nicht', 'Deine Vergütung muss spätestens am letzten Arbeitstag des Monats da sein, in der vereinbarten Höhe. Fordere fehlendes Geld schriftlich mit Frist an und heb die Abrechnungen auf.'],
        en: ['Pay is missing or wrong', 'Your pay has to arrive by the last working day of the month, in the agreed amount. Demand missing money in writing with a deadline and keep your payslips.'],
        sonst: [
            [/UMSONST/, { gesetz: '§ 17 Abs. 7 BBiG', fall: 'ueberstunden-verguetung', de: ['Unbezahlt gearbeitet', 'Zeit über deine vereinbarte Ausbildungszeit hinaus muss bezahlt oder als Freizeit ausgeglichen werden. Schreib auf, wann und wie lange du da warst.'],
                en: ['Worked without pay', 'Time beyond your agreed training hours has to be paid or balanced with time off. Write down when and how long you were there.'] }],
            [/KASSE/, { gesetz: '§ 12 Abs. 2 BBiG / Arbeitnehmerhaftung', fall: 'kassenfehlbetrag', de: ['Kassenminus vom Lohn abgezogen', 'Der Betrieb darf Fehlbeträge nicht einfach abziehen. Er müsste beweisen, dass du schuld bist, und bei kleinen Fehlern haftest du als Azubi in der Regel nicht.'],
                en: ['Till shortage taken from your pay', 'The company may not simply deduct shortages. It would have to prove that it was your fault, and as an apprentice you are usually not liable for small mistakes.'] }]
        ]
    },
    material: {
        stufe: 'warning', gesetz: '§ 14 Abs. 1 Nr. 3 BBiG', fall: 'arbeitsmaterial',
        de: ['Arbeitsmittel selbst bezahlt', 'Werkzeug, Material und Fachliteratur für die Ausbildung im Betrieb stellt der Betrieb kostenlos. Hast du schon bezahlt, heb den Beleg auf und verlang das Geld zurück.'],
        en: ['Paid for work equipment yourself', 'The company provides tools, material and technical literature for the training at work free of charge. If you have already paid, keep the receipt and ask for the money back.'],
        sonst: [
            [/schuh|helm|schutz|handschuh|brille|warn/i, { gesetz: '§ 3 Abs. 3 ArbSchG', fall: 'schutzkleidung', de: ['Schutzkleidung selbst bezahlt', 'Sicherheitsschuhe, Helm, Brille oder Handschuhe zahlt immer der Betrieb, komplett und ohne Eigenanteil.'],
                en: ['Paid for protective gear yourself', 'Safety shoes, helmet, goggles or gloves are always paid by the company, in full and without a contribution from you.'] }],
            [/schulb|taschenrechner|berufsschul/i, { stufe: 'info', fall: 'schulbuecher-kosten', de: ['Schulbücher selbst bezahlt', 'Was du im Betrieb brauchst, zahlt der Betrieb. Bei Büchern nur für die Berufsschule kommt es auf dein Bundesland und den Tarifvertrag an.'],
                en: ['Paid for school books yourself', 'The company pays for what you need at work. For books used only at vocational school it depends on your federal state and the collective agreement.'] }]
        ]
    },
    krank: {
        stufe: 'danger', gesetz: '§ 3 EntgFG / § 19 BBiG', fall: 'krank-arbeiten',
        de: ['Krank gearbeitet oder Druck bekommen', 'Wer arbeitsunfähig ist, muss nicht arbeiten, auch nicht von zu Hause. Deine Vergütung läuft bis zu sechs Wochen weiter, und Krankheitstage dürfen nicht vom Urlaub abgezogen oder nachgearbeitet werden. Wirst du im Urlaub krank, brauchst du dafür ein ärztliches Attest.'],
        en: ['Worked while sick or put under pressure', 'If you are unfit for work, you do not have to work, not from home either. Your pay continues for up to six weeks, and sick days may not be deducted from holiday or made up later. If you fall ill during your holiday, you need a doctor’s certificate for that.']
    },
    urlaub: {
        stufe: 'warning', gesetz: '§ 7 BUrlG', fall: 'urlaub-gestrichen',
        de: ['Urlaub gestrichen oder abgelehnt', 'Genehmigter Urlaub ist fest, der Betrieb kann ihn nicht einfach zurücknehmen. Ablehnen darf er einen Wunsch nur aus dringenden betrieblichen Gründen oder wenn andere aus sozialen Gründen Vorrang haben, zum Beispiel Eltern in den Schulferien. Lass dir den Grund schriftlich geben.'],
        en: ['Holiday cancelled or refused', 'Approved holiday is fixed, the company cannot simply take it back. It may only refuse a request for urgent operational reasons or if others have priority on social grounds, for example parents during school holidays. Ask for the reason in writing.'],
        sonst: [[/URLMUSS|(?:muss|soll)\w* .*urlaub|zwang|gezwungen|anordnung|betriebsurlaub/i, { fall: 'urlaub-bestimmen', de: ['Urlaub vorgeschrieben', 'Deine Wünsche müssen berücksichtigt werden. Betriebsferien sind erlaubt, aber nur für einen Teil deines Urlaubs. Ist gerade nichts zu tun, darf dir der Betrieb dafür keinen Urlaub abziehen.'],
            en: ['Told when to take holiday', 'Your wishes have to be considered. Company holidays are allowed, but only for part of your leave. If there is simply nothing to do, the company may not deduct holiday for it.'] }]]
    },
    sicherheit: {
        stufe: 'danger', gesetz: '§§ 3, 12 ArbSchG / § 22 JArbSchG', fall: 'sicherheitsbelehrung',
        de: ['Gefährliche Arbeit ohne Schutz', 'Vor gefährlichen Arbeiten muss man dich einweisen, und Schutzausrüstung stellt der Betrieb. Fehlt etwas davon, darfst du nachfragen und bei ernster Gefahr aufhören. Unter 18 sind viele gefährliche Arbeiten nur unter Aufsicht oder gar nicht erlaubt.'],
        en: ['Dangerous work without protection', 'You have to be instructed before dangerous work, and the company provides protective equipment. If something is missing, you may ask and, in serious danger, stop. Under 18, many dangerous tasks are only allowed under supervision or not at all.']
    },
    unfall: {
        stufe: 'danger', gesetz: '§ 193 SGB VII / § 24 DGUV Vorschrift 1', fall: 'arbeitsunfall',
        de: ['Verletzt bei der Arbeit', 'Sag im Betrieb Bescheid und lass auch Kleines ins Verbandbuch eintragen, sonst fehlt später der Nachweis. Kannst du morgen nicht arbeiten oder dauert die Behandlung wohl länger als eine Woche, gehst du zum Durchgangsarzt. Ist nur das Auge, das Ohr oder die Nase verletzt, direkt zum Augen- oder HNO-Arzt. Im Notfall 112. Sag dort, dass es bei der Arbeit oder auf dem Weg passiert ist.'],
        en: ['Injured at work', 'Tell the company and have even small injuries entered in the first-aid log, otherwise the proof is missing later. If you cannot work tomorrow or treatment will probably take longer than a week, go to a “Durchgangsarzt” (accident doctor). If only your eye, ear or nose is injured, go straight to an eye or ENT specialist. In an emergency call 112. Say that it happened at work or on the way.'],
        frage: { de: ['Hast du dich verletzt?', 'Dann sag im Betrieb Bescheid und lass es ins Verbandbuch eintragen.'], en: ['Did you hurt yourself?', 'If so, tell the company and have it entered in the first-aid log.'] }
    },
    zeitbetrug: {
        stufe: 'danger', gesetz: '§ 16 Abs. 2 ArbZG / § 17 Abs. 7 BBiG', fall: 'arbeitszeitkonto-manipulation', vorfall: true,
        de: ['Stunden stimmen nicht', 'Geleistete Zeit darf niemand streichen, kürzen oder umschreiben, und du musst nichts Falsches unterschreiben. Führ deine Zeiten zusätzlich selbst, dann kannst du den Unterschied zeigen.'],
        en: ['Hours do not add up', 'Nobody may delete, cut or rewrite hours you worked, and you do not have to sign anything false. Keep your own record as well, so you can show the difference.']
    },
    bericht: {
        stufe: 'info', gesetz: '§ 14 Abs. 2 BBiG / § 13 Nr. 7 BBiG', fall: 'berichtsheft-zuhause',
        de: ['Berichtsheft gehört in die Arbeitszeit', 'Der Betrieb muss dir Zeit geben, das Heft am Arbeitsplatz zu schreiben. Zu Hause musst du es nicht führen.'],
        en: ['The report book belongs in working hours', 'The company has to give you time to write it at work. You do not have to do it at home.'],
        sonst: [[/NIEUNTER|HEFTNEIN|UNTERSCHR|unterschr|pr(?:ü|ue)f|kontroll|abzeichn/i, { stufe: 'warning', fall: 'berichtsheft-unterschrift', de: ['Berichtsheft wird nicht durchgesehen', 'Dein Ausbilder muss das Heft regelmäßig durchsehen. Fehlen die Unterschriften, kann es bei der Zulassung zur Prüfung eng werden. Erinnere schriftlich daran und wende dich sonst an die Kammer.'],
            en: ['Nobody checks your report book', 'Your trainer has to look through it regularly. If signatures are missing, admission to the exam can become a problem. Send a written reminder and otherwise contact the chamber.'] }]]
    },
    pruefung: {
        stufe: 'warning', gesetz: '§ 15 BBiG', fall: 'pruefungsfreistellung',
        de: ['Für die Prüfung hast du frei', 'Der Betrieb muss dich für die Prüfung freistellen, dazu für den Arbeitstag direkt vor der schriftlichen Abschlussprüfung. Die Zeit wird bezahlt, Urlaub oder Überstunden gehen dafür nicht drauf.'],
        en: ['You get time off for the exam', 'The company has to release you for the exam and for the working day right before the written final exam. That time is paid; it does not cost you holiday or overtime.'],
        sonst: [[/GEBUEHR|geb(?:ü|ue)hr|kosten|zahl/i, { gesetz: '§ 37 Abs. 4 BBiG / § 48 Abs. 1 BBiG', fall: 'pruefungsgebuehr', de: ['Prüfungsgebühr zahlt der Betrieb', 'Die Kosten für Zwischen- und Abschlussprüfung trägt der Ausbildungsbetrieb. Hast du schon bezahlt, verlang das Geld zurück.'],
            en: ['The company pays the exam fee', 'The training company covers the cost of the intermediate and final exams. If you have already paid, ask for the money back.'] }]]
    }
};
})();
