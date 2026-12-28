// ═══ PROFIL MODULE ═══
    // Profilmenue. Aufgerufen wird es ueber das Bild im Ordnerruecken bzw. im Fach „Mehr“ (Assets/js/ordner.js).

    let ausloeser = null;   // bekommt den Fokus zurueck, wenn das Menue zugeht
    function toggleProfilePopover() {
        const popover = document.getElementById('profilePopover');
        if (!popover) return;
        const isOpen = popover.classList.contains('active');
        if (isOpen) {
            closeProfilePopover();
        } else {
            // Update popover content before showing
            try {
                const name = (typeof data !== 'undefined' && data.settings && data.settings.name) ? data.settings.name : 'Benutzer';
                const custom = (typeof data !== 'undefined' && data.settings && data.settings.avatarInitials) ? String(data.settings.avatarInitials).trim() : '';
                const popName = document.getElementById('popoverName');
                const popAvatar = document.getElementById('popoverAvatar');
                const popStatus = document.getElementById('popoverStatus');
                if (popName) popName.textContent = name || 'Benutzer';
                if (popAvatar) {
                    if (custom) {
                        popAvatar.textContent = custom.substring(0, 2).toUpperCase();
                    } else {
                        const parts = (name || '').trim().split(/\s+/);
                        popAvatar.textContent = parts.length >= 2 
                            ? (parts[0][0] + parts[parts.length-1][0]).toUpperCase()
                            : (name || 'U').substring(0, 2).toUpperCase();
                    }
                }
                // Die Unterzeile sagt jetzt, was dieses Profil IST (lokal, nur auf
                // diesem Geraet) — sie stand vorher auf "Online" und las sich wie
                // eine Chat-Praesenz. Den Netzzustand traegt der Punkt am Profilbild
                // im Ordnerruecken (Assets/js/ordner.js).
                if (popStatus && !popStatus.textContent.trim()) popStatus.textContent = 'Lokales Profil';
                updatePopoverThemeBtns();
            } catch(err) {}
            ausloeser = document.activeElement;
            popover.classList.add('active');
            popover.focus({ preventScroll: true });
        }
    }

    function closeProfilePopover() {
        const popover = document.getElementById('profilePopover');
        if (!popover || !popover.classList.contains('active')) return;
        if (popover.contains(document.activeElement) && ausloeser) ausloeser.focus({ preventScroll: true });
        popover.classList.remove('active');
    }

    function updatePopoverThemeBtns() {
        const mode = (typeof data !== 'undefined' && data.settings) ? (data.settings.themeMode || 'dark') : 'dark';
        const btnDark = document.getElementById('ppThemeDark');
        const btnLight = document.getElementById('ppThemeLight');
        const btnSystem = document.getElementById('ppThemeSystem');
        // `is-on` statt `active-theme`: Erscheinungsbild und Sprache benutzen
        // denselben Segment-Regler, also auch dieselbe Zustandsklasse.
        [btnDark, btnLight, btnSystem].forEach(b => {
            if (!b) return;
            b.classList.remove('is-on');
            b.removeAttribute('aria-pressed');
        });
        const active = mode === 'light' ? btnLight : mode === 'system' ? btnSystem : btnDark;
        if (active) { active.classList.add('is-on'); active.setAttribute('aria-pressed', 'true'); }
    }

    // startOnboardingTour() steht in components/core/onboarding-tour.js.

    document.addEventListener('click', function (e) {
        const popover = document.getElementById('profilePopover');
        if (popover && popover.classList.contains('active') && !popover.contains(e.target) && !e.target.closest('[data-ziel="profil"]')) closeProfilePopover();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeProfilePopover(); });
