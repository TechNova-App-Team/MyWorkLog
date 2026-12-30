// ═══ LANDING / STARTSEITE MODULE ═══
// Startseite fuer Erstbesucher (#pro-intro, Markup in index.template.html). Seit v10.7.0
// eine normale Seite zum Scrollen; davor eine Three.js-Kamerafahrt (Tag intro-backup-v10.6.0).
// Hier liegen nur: wann sie kommt, das Blatt, die Messpunkte und die Ausgaenge.
// Hintergrund und Fallen: .claude/notes/intro-video.md.
(function(){
    if(localStorage.getItem('pro_intro_seen')==='true') return;
    // Die Adresse beim Laden (Inline-Skript in index.template.html), nicht die jetzige: bis dieses
    // async-Skript laeuft, haben die App-Skripte ihre Kennung oft schon herausgenommen.
    var ort=window.mwlEinstieg||location;
    // Wer per QR-Code hier landet (#p2p=<code>), oeffnet die App auf dem ZWEITEN Geraet
    // meist zum allerersten Mal — genau der Fall, in dem das Intro sonst laeuft. Es liegt
    // auf z-index 99999 und sperrt body-Scroll, der P2P-Wizard nur auf 200: der Wizard
    // waere unsichtbar dahinter, Eingaben unmoeglich, die Seite wirkt eingefroren.
    // Deshalb Intro ueberspringen — und 'pro_intro_seen' bewusst NICHT setzen, damit es
    // beim naechsten normalen Aufruf ganz normal kommt.
    // #ordner=<id>: kam ueber die Navigation von einer eigenen Seite und will genau dorthin.
    if(/[#&](p2p|ordner)=/.test(ort.hash||'')){ return; }
    // Dasselbe fuer den Direktlink in den Import-Assistenten (/?import=tabelle von /wechseln/).
    if(/[?&]import=tabelle(?:&|$)/.test(ort.search)){ return; }
    // Und fuer den Anmeldedialog (/?cloud=login von /freunde/ und /kaufen/): er laege unsichtbar unter dem Intro.
    if(/[?&]cloud=login(?:&|$)/.test(ort.search)){ return; }
    // Shortcuts am App-Symbol (app-shortcuts.js): wer die Stempeluhr startet, will keinen Rundgang davor.
    if(/[?&]action=(?:start|new)(?:&|$)/.test(ort.search)){ return; }
    var intro=document.getElementById('pro-intro');
    if(!intro) return;
    intro.style.display='block';
    document.body.style.overflow='hidden';

    // Die App liegt fertig darunter. Ohne inert laufen Tab-Taste und Screenreader in das verdeckte
    // Dashboard, und der Sprunglink fuehrt an der Startseite vorbei. Nur was jetzt oder bei
    // DOMContentLoaded da ist: spaeter angehaengte Dialoge (mwl-dialog, cloud-e2e) liegen UEBER der
    // Startseite und muessen bedienbar bleiben.
    var ruhend=[];
    function appRuht(){
      if(intro.style.display==='none') return;
      [].forEach.call(document.body.children,function(el){
        if(el===intro||el.inert||/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) return;
        el.inert=true; ruhend.push(el);
      });
    }
    function appWach(){ ruhend.forEach(function(el){ el.inert=false; }); ruhend=[]; }
    appRuht();
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',appRuht);
    // Der eine Weg zu, auch fuer p2p-sync.js (p2pDismissIntro).
    window.viSchliessen=function(){
      intro.style.display='none';
      document.body.style.overflow='';
      appWach();
    };

    // Handschrift fuer die Unterschrift, nur hier geladen. Alle anderen Schriften hat die App.
    (function(){
      if(document.getElementById('viFonts')) return;
      var l=document.createElement('link');
      l.id='viFonts'; l.rel='stylesheet';
      l.href='/Assets/fonts/caveat-1e8ab137.css';
      document.head.appendChild(l);
    })();
    var EN=document.documentElement.lang==='en';
    var REDUCE=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ═══ MESSPUNKTE (PostHog ueber mwlEvent) ═══
       Ereignis 'intro'; der Analytics-Proxy wertet je Ereignis nur 'aktion' aus, darum steht
       alles Wichtige im Aktionsnamen. Die Ausgaenge heissen wie bis v10.6.0, damit sich vorher
       und nachher vergleichen laesst. 'kapitel_N' (alte Stationen) gibt es nicht mehr,
       dafuer 'abschnitt_N' fuer die drei Teile unter dem Blatt und 'ende_erreicht'. */
    var weitestes=0;
    function mess(aktion, props, opts){
      if(typeof mwlEvent!=='function') return;
      var p={aktion:aktion, fassung:'heft', schmal:window.innerWidth<=900};
      if(props) for(var k in props) p[k]=props[k];
      mwlEvent('intro', p, opts);
    }
    mess('gestartet');
    if(typeof IntersectionObserver==='function'){
      var teile=intro.querySelectorAll('[data-teil]');
      var io=new IntersectionObserver(function(es){
        es.forEach(function(e){
          if(!e.isIntersecting) return;
          io.unobserve(e.target);
          var n=+e.target.getAttribute('data-teil');
          if(n>weitestes) weitestes=n;
          mess(n===teile.length?'ende_erreicht':'abschnitt_'+n);
        });
      },{root:intro, rootMargin:'0px 0px -35% 0px'});
      teile.forEach(function(t){ io.observe(t); });
    }

    /* ═══ DAS BLATT ═══ */
    // Kalenderwoche und Datum der laufenden Woche; im Markup steht eine feste Woche.
    (function(){
      var kw=document.getElementById('viKw'), wo=document.getElementById('viWoche'), blatt=document.getElementById('viBlatt');
      if(!blatt) return;
      var mo=new Date(); mo.setHours(12,0,0,0); mo.setDate(mo.getDate()-(mo.getDay()+6)%7);
      var fr=new Date(mo); fr.setDate(mo.getDate()+4);
      var doDatum=new Date(mo); doDatum.setDate(mo.getDate()+3);          // ISO 8601: der Donnerstag bestimmt das Jahr
      var erster=new Date(doDatum.getFullYear(),0,4,12);
      var nr=1+Math.round(((doDatum-erster)/864e5-3+(erster.getDay()+6)%7)/7);
      function tag(d){ return EN?d.toLocaleDateString('en-GB',{day:'numeric',month:'short'}):d.getDate()+'.'+(d.getMonth()+1)+'.'; }
      if(kw) kw.textContent=(EN?'Week ':'KW ')+nr;
      if(wo) wo.textContent=tag(mo)+(EN?' to ':' bis ')+tag(fr);
      if(REDUCE) return;
      blatt.querySelectorAll('.vi-tage tr').forEach(function(tr,i){ tr.style.setProperty('--i',i); });
      blatt.querySelector('.vi-bu').style.setProperty('--i',5.6);
      blatt.classList.add('schreibt');
    })();

    /* ═══ AUSGAENGE ═══ */
    // weg: 'zeit' (Zeiten erfassen, oben), 'ende' (Zeiten erfassen, unten), 'skip' (Zur App), 'escape'.
    //
    // Der Weg ins Berichtsheft ist ein echter Link (href, /en/ setzt i18n-build) und
    // laeuft NICHT ueber finishIntro: die Blende waere verschenkt, die Seite geht ja.
    // Hier nur Messung per sendBeacon (sonst verliert das Entladen das Ereignis) und
    // das Intro als gesehen markieren, damit der Rueckweg aufs Dashboard fuehrt.
    window.viZumHeft=function(wo){
      mess('verlassen_heft_'+(wo==='ende'?'ende':'hero'), {kapitel: weitestes}, {transport:'sendBeacon'});
      try{ localStorage.setItem('pro_intro_seen','true'); }catch(e){}
    };
    // Zurueck aus dem Heft: '/' hat kein no-store, der Browser stellt die Seite also aus
    // dem Back-Forward-Cache wieder her — samt offenem Intro, denn der Einstiegs-Guard
    // oben laeuft dabei nicht erneut. Dann still schliessen: kein zweites Ausgangs-
    // Ereignis, keine Blende (Codex-Review 20.12.2026, in jsdom nachgestellt).
    window.addEventListener('pageshow',function(e){
      if(!e.persisted || intro.style.display==='none') return;
      var gesehen=false; try{ gesehen=localStorage.getItem('pro_intro_seen')==='true'; }catch(_){}
      if(!gesehen) return;
      viSchliessen();
    });
    window.finishIntro=function(weg){
      mess('verlassen_'+(weg||'sonst'), {kapitel: weitestes});
      localStorage.setItem('pro_intro_seen','true');
      intro.classList.add('vi-geht');
      appWach();
      // Dashboard-Karten staffeln sich ein, waehrend die Startseite verblasst
      document.body.classList.add('mwl-navigated');
      setTimeout(viSchliessen,REDUCE?0:240);
    };

    document.addEventListener('keydown',function(e){
      if(intro.style.display==='none') return;
      if(e.key==='Escape') finishIntro('escape');
    });
})();
