// ═══ LANDING / STARTSEITE MODULE ═══
// Startseite fuer Erstbesucher (#pro-intro, Markup in index.template.html). Seit v10.7.0
// ohne Three.js (davor: Tag intro-backup-v10.6.0), seit v10.9.1 der Schreibtisch voller Zettel.
// Hier liegen: wann sie kommt, der Tisch, die Messpunkte und die Ausgaenge.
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

    // Handschrift fuer die Zettel, nur hier geladen. Alle anderen Schriften hat die App.
    // caveat-1e8ab137.css reicht nicht: das ist ein Ausschnitt mit den Buchstaben einer einzigen Unterschrift.
    (function(){
      if(document.getElementById('viFonts')) return;
      var l=document.createElement('link');
      l.id='viFonts'; l.rel='stylesheet';
      l.href='/Assets/fonts/caveat-latein-600.css';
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
      var p={aktion:aktion, fassung:'zettel', schmal:window.innerWidth<=900};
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
    })();

    /* ═══ DER SCHREIBTISCH ═══ */
    // Ein Wert p (0 bis 1, aus dem Scrollweg) stellt alles: deshalb laeuft es vor und zurueck gleich,
    // und „Aufräumen" ist nichts weiter als ein gefuehrter Scroll.
    (function(){
      var held=intro.querySelector('.vi-held'), sz=intro.querySelector('.vi-szene');
      var blatt=document.getElementById('viBlatt'), tisch=intro.querySelector('.vi-tisch');
      var text=document.getElementById('viHeroFoot'), fertig=document.getElementById('viFertig');
      if(!held||!sz||!blatt||!tisch) return;
      function zahlen(s){ return s?s.split(' ').map(Number):null; }
      var dinge=[].map.call(sz.querySelectorAll('.vi-ding'),function(el,i){
        var z=el.dataset.ziel, fest=zahlen(/ /.test(z)?z:'');
        return {el:el, i:i, da:zahlen(el.dataset.da), handy:zahlen(el.dataset.handy), zeile:/^\d$/.test(z)?+z:-1, art:z, fest:fest, dx:0, dy:0, tiefe:0.35+(i*7%10)/12};
      });
      var zeilen=[].slice.call(blatt.querySelectorAll('.vi-tage tr'));
      var W,H,schmal,G,mitte,ziele=[],hoch=0,tief=0,p=-1,zeiger={x:0,y:0},sanft={x:0,y:0},los=0,laeuft=false,fahrt=0,gemeldet=false;
      function klemm(x){ return x<0?0:x>1?1:x; }
      function weich(x){ x=klemm(x); return x<0.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2; }
      function aus(x){ return 1-Math.pow(1-klemm(x),4); }
      // offset* kennt keine Transforms: gemessen wird die Endlage, auch waehrend das Blatt noch unten steht
      function ort(el){ var x=el.offsetWidth/2,y=el.offsetHeight/2; while(el&&el!==sz){ x+=el.offsetLeft; y+=el.offsetTop; el=el.offsetParent; } return {x:x-W/2,y:y-H/2}; }
      function messen(){
        W=sz.clientWidth; H=sz.clientHeight; schmal=W<=900;
        G=schmal?Math.min(1,Math.max(0.5,Math.min(W/390,H/800)*0.72)):Math.min(1.3,Math.max(0.62,Math.min(W/1440,H/830)));
        mitte=ort(tisch); ziele=zeilen.map(ort);
        dinge.forEach(function(d){ d.el.style.display=schmal&&!d.handy?'none':''; });
        // Am Handy ist der Text je nach Sprache und Schriftgroesse verschieden hoch: was oben liegt, rueckt
        // als Gruppe ueber ihn, was unten liegt, unter ihn. Sonst lag auf 360x640 ein Zettel unter der Ueberschrift.
        hoch=tief=0;
        if(schmal){
          var kopf=text.firstElementChild, fuss=text.lastElementChild, oben=kopf.offsetTop-H/2-6, unten=fuss.offsetTop+fuss.offsetHeight-H/2+6;
          dinge.forEach(function(d){
            if(!d.handy) return;
            var w=d.handy[2]*Math.PI/180, halb=(d.el.offsetHeight*Math.abs(Math.cos(w))+d.el.offsetWidth*Math.abs(Math.sin(w)))/2*G*(d.handy[3]||1), y=d.handy[1]*H/100;
            if(y<0) hoch=Math.min(hoch,oben-(y+halb)); else tief=Math.max(tief,unten-(y-halb));
          });
        }
        p=-1; weiter();
      }
      function stand(){ return klemm(intro.scrollTop/Math.max(1,held.offsetHeight-intro.clientHeight)); }
      function malen(jetzt){
        laeuft=false;
        if(intro.style.display==='none') return;
        if(!los) los=jetzt;
        var t=REDUCE?9e9:jetzt-los, q=stand();
        if(REDUCE) q=q>0.35?1:0;
        sanft.x+=(zeiger.x-sanft.x)*0.09; sanft.y+=(zeiger.y-sanft.y)*0.09;
        dinge.forEach(function(d){
          var h=schmal?d.handy:d.da; if(!h) return;
          var ein=aus((t-120-d.i*38)/900), gr=G*(h[3]||1);
          var x=h[0]*W/100*(1+(1-ein)*1.1)+d.dx+sanft.x*d.tiefe*26, y=(h[1]*H/100+(h[1]<0?hoch:tief))*(1+(1-ein)*1.1)+d.dy+sanft.y*d.tiefe*18, r=h[2]+(1-ein)*(d.i%2?46:-46), o=klemm(ein*3);
          var a,b,zx,zy,zr=0,zg,zo=1;
          if(d.zeile>=0){ a=0.36+d.zeile*0.09; b=a+0.13; zx=ziele[d.zeile].x; zy=ziele[d.zeile].y; zg=G*0.34; zo=0; }
          else { a=0.05+d.i*0.011; b=a+0.32;
            if(d.art==='weg'||(schmal&&d.fest)){ zx=(h[0]<0?-1:1)*W*0.85; zy=h[1]*H/100+H*0.1; zr=h[0]<0?-420:420; zg=gr; if(d.fest) zr=h[2]*3; }
            else if(d.fest){ zx=d.fest[0]*W/100; zy=d.fest[1]*H/100; zr=d.fest[2]; zg=G*d.fest[3]; }
            else { zx=mitte.x; zy=mitte.y; zg=gr*0.9; b=a+0.36; }
          }
          var e=weich((q-a)/(b-a));
          x+=(zx-x)*e; y+=(zy-y)*e-Math.sin(Math.PI*e)*70*G; r+=(zr-r)*e; var g=gr+(zg-gr)*e+Math.sin(Math.PI*e)*0.08;
          if(!zo) o*=1-klemm((e-0.86)/0.14);
          d.el.style.transform='translate(-50%,-50%) translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) rotate('+r.toFixed(2)+'deg) scale('+g.toFixed(3)+')';
          d.el.style.opacity=o.toFixed(2);
        });
        if(q!==p){
          p=q;
          var w=klemm(p/0.13), auf=aus((p-0.1)/0.3), f=klemm((p-0.84)/0.1);
          text.style.opacity=1-w; text.style.transform='translateY('+(-w*40)+'px)'; text.style.visibility=w<1?'':'hidden';
          tisch.style.transform='translateY('+((1-auf)*H*1.05).toFixed(1)+'px) rotate('+((1-auf)*-9).toFixed(2)+'deg)';
          zeilen.forEach(function(tr,i){ tr.style.setProperty('--z',weich((p-0.45-i*0.09)/0.09).toFixed(3)); });
          blatt.classList.toggle('unterschrieben',p>0.89); blatt.classList.toggle('gestempelt',p>0.95);
          sz.style.setProperty('--fertig',f.toFixed(2)); fertig.style.opacity=f; fertig.style.visibility=f>0?'visible':'hidden';
          sz.classList.toggle('liegt',p<0.04);
          if(p>0.95&&!gemeldet){ gemeldet=true; mess('aufgeraeumt'); }
        }
        if(t<2400||Math.abs(zeiger.x-sanft.x)+Math.abs(zeiger.y-sanft.y)>0.004) weiter();
      }
      function weiter(){ if(!laeuft){ laeuft=true; requestAnimationFrame(malen); } }
      sz.classList.add('spielt');
      messen();
      intro.addEventListener('scroll',weiter,{passive:true});
      window.addEventListener('resize',messen);
      if(document.fonts&&document.fonts.ready) document.fonts.ready.then(messen);
      if(!REDUCE) sz.addEventListener('pointermove',function(e){ if(e.pointerType!=='mouse') return; zeiger.x=0.5-e.clientX/W; zeiger.y=0.5-e.clientY/H; weiter(); });

      // Zettel herumschieben, solange noch Chaos ist. Am Handy nur seitlich, senkrecht bleibt Scrollen.
      dinge.forEach(function(d){
        d.el.addEventListener('pointerdown',function(e){
          if(p>0.04||e.button) return;
          var x=e.clientX-d.dx, y=e.clientY-d.dy;
          function zieh(m){ d.dx=m.clientX-x; d.dy=m.clientY-y; weiter(); }
          function ende(){ d.el.classList.remove('zieh'); d.el.removeEventListener('pointermove',zieh); d.el.removeEventListener('pointerup',ende); d.el.removeEventListener('pointercancel',ende); }
          try{ d.el.setPointerCapture(e.pointerId); }catch(_){}
          d.el.classList.add('zieh');
          d.el.addEventListener('pointermove',zieh); d.el.addEventListener('pointerup',ende); d.el.addEventListener('pointercancel',ende);
        });
      });

      // Gefuehrter Scroll; wer selbst scrollt oder tippt, uebernimmt sofort.
      window.viAufraeumen=function(){
        var von=intro.scrollTop, bis=held.offsetHeight-intro.clientHeight, start=0, ich=++fahrt;
        if(REDUCE){ intro.scrollTop=bis; return; }
        requestAnimationFrame(function schritt(jetzt){
          if(ich!==fahrt) return;
          if(!start) start=jetzt;
          var k=klemm((jetzt-start)/4200);
          intro.scrollTop=von+(bis-von)*(k<0.5?2*k*k:1-Math.pow(-2*k+2,2)/2);
          if(k<1) requestAnimationFrame(schritt);
        });
      };
      ['wheel','touchstart','keydown'].forEach(function(n){ intro.addEventListener(n,function(){ fahrt++; },{passive:true}); });
    })();

    /* ═══ AUSGAENGE ═══ */
    // weg: 'zeit' (Zeiten erfassen, oben), 'ende' (Zeiten erfassen, unten), 'skip' (Zur App), 'escape'.
    //
    // Der Weg ins Berichtsheft ist ein echter Link (href, /en/ setzt i18n-build) und
    // laeuft NICHT ueber finishIntro: die Blende waere verschenkt, die Seite geht ja.
    // Hier nur Messung per sendBeacon (sonst verliert das Entladen das Ereignis) und
    // das Intro als gesehen markieren, damit der Rueckweg aufs Dashboard fuehrt.
    window.viZumHeft=function(wo){
      mess('verlassen_heft_'+(/^(?:ende|blatt)$/.test(wo)?wo:'hero'), {kapitel: weitestes}, {transport:'sendBeacon'});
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
