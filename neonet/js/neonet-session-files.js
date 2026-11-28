/* Gemeinsame Online-/Offline-Sessionanzeige: .tmp/.keys lesend, /tmp mit freigegebenem Lese-/Schreibrecht. */
(() => {
  'use strict';
  const FILES=Object.freeze(['sop_1.bin','cop_1.bin','ssp_1.bin','csp_1.bin','scp_1.bin','ccp_1.bin','sop_2.bin','cop_2.bin','ssp_2.bin','csp_2.bin','scp_2.bin','ccp_2.bin']);
  const SESSION=/^[0-9A-F]{128}$/;
  const TAB=/^[0-9a-f]{32}$/;
  const MAX_AGE=24*60*60*1000;
  const ELOG_NAME='elog.bin';
  const ELOG_PLAIN_LIMIT=1024-485;
  const ERROR_CATEGORIES=new Set(['DATEIFEHLER','PRÜFUNG','PFADDATEN','SCAN-FEHLER']);
  let current=null,marker=null,root=null,keys=null,grantedAt=0,visible=false,working=false;
  const lines=[];
  const get=id=>document.getElementById(id);
  const short=id=>id?String(id).slice(0,12)+'…'+String(id).slice(-12):'–';
  const text=error=>String(error?.name||'Fehler')+(error?.message?': '+String(error.message):'');
  function trace(category,message) {
    const stamp=new Date().toLocaleTimeString('de-DE');
    const clean=String(message).replace(/(Bearer\s+)\S+/gi,'$1[VERDECKT]').slice(0,600);
    lines.push(stamp+' ['+category+'] '+clean);
    if(lines.length>250) lines.shift();
    if(current&&ERROR_CATEGORIES.has(category)){
      current.errors.push(new Date().toISOString()+' '+category+': '+clean.slice(0,140));
      if(current.errors.length>50)current.errors.shift();
      void writeDiagnostic(current);
    }
    const log=get('neonet-transfer-log');
    if(log&&visible){log.textContent=lines.join('\n');log.scrollTop=log.scrollHeight;}
  }
  function mod3(sessionId) {
    if(typeof sessionId!=='string'||!SESSION.test(sessionId))throw new Error('Session-ID muss exakt 128 Groß-HEX-Zeichen enthalten.');
    let sum=0;
    for(let i=0;i<128;i+=2)sum=(sum+Number.parseInt(sessionId.slice(i,i+2),16))%3;
    return sum;
  }
  function pathId(raw,id) {
    if(typeof raw!=='string'||!SESSION.test(id))throw new Error('Ungültige Session-Zuordnung.');
    const result=/^\/tmp\/([0-9A-F]{128})\n?$/.exec(raw);
    if(!result||result[1]!==id)throw new Error('Session-Pfaddatenstrom passt nicht zur IDE-Session-ID.');
    return '/tmp/'+id;
  }
  function activePermission() {
    if(!grantedAt)return false;
    if(Date.now()-grantedAt<MAX_AGE)return true;
    marker=null;root=null;keys=null;grantedAt=0;
    trace('BERECHTIGUNG','Die 24-Stunden-Frist ist abgelaufen; gespeicherte Browserhandles werden nicht weiter verwendet.');
    return false;
  }
  function setPath(raw,origin) {
    if(!current)throw new Error('Keine verifizierte IDE-Session vorhanden.');
    current.path=pathId(raw,current.sessionId);
    trace('PFADDATEN',origin+': '+current.path+' (Session-Zuordnung geprüft).');
    paint();
    if(root)void writeDiagnostic(current);
    if(root&&!working&&current?.mod===0)void readAll();
  }
  function acceptResponse(body,tabId,status) {
    if(typeof body!=='string'||!body){trace('IDE-ANTWORT','HTTP '+status+': Keine Session-Metadaten in der Antwort.');return false;}
    let obj;
    try{obj=JSON.parse(body);}catch(_){trace('IDE-ANTWORT','HTTP '+status+': Kein JSON mit gebundener Session-ID; separater Pfadstrom kann erst mit Session-Zuordnung genutzt werden.');return false;}
    if(!obj||typeof obj!=='object'||Array.isArray(obj)){trace('IDE-ANTWORT','Session-Metadaten fehlen.');return false;}
    if(status!==202){trace('IDE-ANTWORT','HTTP '+status+': Keine freigegebene Session aus nicht-202-Antwort.');return false;}
    if(!TAB.test(tabId)||obj.tab_id!==tabId){trace('PRÜFUNG','Tab-ID fehlt oder weicht von der gesendeten Tab-ID ab. Keine MOD0-Freigabe.');return false;}
    let rest;
    try{rest=mod3(obj.session_id);}catch(error){trace('PRÜFUNG',text(error)+' Keine MOD0-Freigabe.');return false;}
    if(![0,1,2].includes(obj.mod3)||obj.mod3!==rest){trace('PRÜFUNG','MOD3 widerspricht der vollständigen Session-ID. Keine MOD0-Freigabe.');return false;}
    if(obj.sce2!=='verified'){trace('PRÜFUNG','SCE2 durch IDE nicht als verified bestätigt. Keine MOD0-Freigabe.');return false;}
    current={tabId,sessionId:obj.session_id,mod:rest,path:null,files:0,errors:[],writing:false,reported:0,elogBytes:0};
    trace('SESSION','IDE-Session '+short(current.sessionId)+' bestätigt; MOD3='+rest+'; SCE2=verified.');
    if(rest===0)trace('MOD0','Alle zwölf Dateien erforderlich. Speicherortstrom oder passende .tmp-Datei wird erwartet.');
    else trace('MOD'+rest,'Bestehender Verteilungsweg bleibt unverändert; kein zusätzlicher Web-Abruf ohne vorhandenen Liefervertrag.');
    paint();return true;
  }
  function startScan() { current=null;trace('SESSION','Neuer Auftrag; vorherige Sessiondaten werden für diesen Auftrag nicht weiterverwendet.');paint(); }
  function acceptPathStream(raw) {
    try{setPath(raw,'getrennter IDE-Pfadstrom');return true;}
    catch(error){trace('PFADDATEN','Abgelehnt: '+text(error));return false;}
  }
  function paint(){
    if(!visible||!get('neonet-session-state'))return;
    activePermission();
    get('neonet-session-state').textContent=current?'IDE-Session '+short(current.sessionId)+' · MOD3='+current.mod+(current.path?' · Pfad empfangen':' · Pfad ausstehend'):'Noch keine verifizierte IDE-Session.';
    get('neonet-marker-grant').disabled=working||!current||current.mod!==0;
    get('neonet-root-grant').disabled=working||!current||current.mod!==0;
    get('neonet-key-grant').disabled=working||!current||!current.path;
    get('neonet-read-all').disabled=working||!current||current.mod!==0||!current.path||!root;
    get('neonet-firefox-files').disabled=working||!current||current.mod!==0||!current.path;
    const mark=get('neonet-permissions');
    if(mark)mark.textContent='Tab-Freigabe: '+(marker?' .tmp bereit':' .tmp fehlt')+' | '+(root?' /tmp R/W bereit':' /tmp R/W fehlt')+(keys?' .keys bereit (noch keine PEM-Verarbeitung)':' .keys fehlt')+(grantedAt?' | gültig bis '+new Date(grantedAt+MAX_AGE).toLocaleString('de-DE'):' | noch nicht begonnen');
    const elog=get('neonet-elog-state');
    if(elog)elog.textContent=current?'Diagnose: /tmp/'+short(current.sessionId)+'/'+ELOG_NAME+' · '+(current.elogBytes?current.elogBytes+' Bytes Klartext abgelegt':current.errors.length?'Fehler erkannt, lokale Ablage noch ausstehend':'Noch kein Fehler protokolliert'):'Diagnose: Keine aktive IDE-Session.';
    const log=get('neonet-transfer-log');if(log)log.textContent=lines.join('\n')||'Noch keine Übertragung protokolliert.';
  }
  async function installHandle(which,handle){
    const name=which==='marker'?'.tmp':which==='keys'?'.keys':'tmp';
    if(!handle||handle.kind!=='directory'||handle.name!==name)throw new Error('Falsches Verzeichnis gewählt: erwartet '+(which==='root'?'/tmp':name)+'.');
    if(which==='root'){
      if(typeof handle.queryPermission!=='function'||await handle.queryPermission({mode:'readwrite'})!=='granted')throw new Error('/tmp: Schreibberechtigung wurde nicht bestätigt.');
    }
    if(!activePermission())grantedAt=Date.now();
    if(which==='marker')marker=handle;else if(which==='keys')keys=handle;else root=handle;
    trace('BERECHTIGUNG',(which==='root'?'Lese-/Schreibfreigabe':'Lesefreigabe')+' für '+(which==='root'?'/tmp':name)+' in dieser Tab-Session erhalten.'+(which==='keys'?' Keine PEM-Dateien gelesen.':''));paint();
    if(which==='root'&&current?.path)void writeDiagnostic(current);
  }
  function diagnosticData(rec){
    // Die IDE verschlüsselt die Klartextbytes 1:1; 485 Byte ELOG-v1-Overhead bleiben frei.
    const enc=new TextEncoder();
    const header='SessionID='+rec.sessionId+'\nTabID='+rec.tabId+'\nFehleranzahl='+rec.errors.length+'\n';
    const available=ELOG_PLAIN_LIMIT-enc.encode(header).byteLength;
    if(available<=0)throw new Error('Diagnosekopf zu groß.');
    const newest=[];
    let total=0;
    for(let i=rec.errors.length-1;i>=0;i--){
      const line=rec.errors[i]+'\n';
      const len=enc.encode(line).byteLength;
      if(total+len>available)break;
      newest.unshift(line);total+=len;
    }
    if(!newest.length)throw new Error('Kein Diagnoseereignis passt in die 1-KiB-ELOG-Grenze.');
    return enc.encode(header+newest.join(''));
  }
  async function writeDiagnostic(rec){
    if(!rec||rec.writing||!rec.errors.length||rec.reported===rec.errors.length||!root||!rec.path||current!==rec)return;
    if(!activePermission()||!SESSION.test(rec.sessionId)||rec.path!=='/tmp/'+rec.sessionId)return;
    rec.writing=true;
    try{
      if(typeof root.queryPermission!=='function'||await root.queryPermission({mode:'readwrite'})!=='granted')throw new Error('/tmp-Schreibfreigabe fehlt.');
      if(current!==rec||!activePermission())return;
      const folder=await root.getDirectoryHandle(rec.sessionId,{create:false});
      const target=await folder.getFileHandle(ELOG_NAME,{create:true});
      const bytes=diagnosticData(rec);
      const count=rec.errors.length;
      const writer=await target.createWritable();
      try{await writer.write(bytes);await writer.close();}
      catch(error){try{await writer.abort();}catch(_){}throw error;}
      rec.reported=count;
      rec.elogBytes=bytes.byteLength;
      trace('ELOG SCHREIBEN','/tmp/'+short(rec.sessionId)+'/'+ELOG_NAME+': '+bytes.byteLength+' Klartextbytes abgelegt; IDE muss die Datei selbst lesen und verschlüsseln.');
    }catch(error){
      trace('ELOG FEHLER','Speichern von '+ELOG_NAME+' fehlgeschlagen: '+text(error));
    }finally{
      rec.writing=false;
      paint();
      // Mehrere unmittelbar aufeinanderfolgende Fehler werden nacheinander in dieselbe Datei übernommen.
      if(current===rec&&root&&rec.reported>0&&rec.reported<rec.errors.length)void writeDiagnostic(rec);
    }
  }
  async function readMarker() {
    if(!current||current.mod!==0||!marker)return;
    const id=current.sessionId;
    try{
      const handle=await marker.getFileHandle(id,{create:false});
      const file=await handle.getFile();
      if(file.size>512)throw new Error('Pfadmitteilung zu groß.');
      const raw=await file.text();
      trace('DATEI LESEN','.tmp/'+short(id)+' ('+file.size+' Bytes)');
      setPath(raw,'.tmp-Datei');
    }catch(error){trace('DATEIFEHLER','.tmp/'+short(id)+': '+text(error));}
    paint();
  }
  async function pick(which){
    if(!current||working||(which==='keys'?!current.path:current.mod!==0))return;
    if(typeof window.showDirectoryPicker!=='function'){trace('BROWSER','showDirectoryPicker nicht verfügbar. Firefox: Sessiondateien über die Dateiauswahl auswählen.');return;}
    working=true;paint();
    try{
      // Ein frei wählbarer absoluter Pfad ist für startIn nicht erlaubt. Vorhandene Handles dürfen als Startpunkt dienen.
      const options={id:which==='marker'?'neonet-hp-marker':which==='keys'?'neonet-hp-keys':'neonet-hp-tmp',mode:which==='root'?'readwrite':'read'};
      const start=which==='keys'?marker:which==='marker'?keys:null;
      if(start)options.startIn=start;
      // Die Verzeichnisauswahl bleibt unmittelbar an die Benutzeraktion gebunden.
      const handle=await window.showDirectoryPicker(options);
      await installHandle(which,handle);
      if(which==='marker')await readMarker();
    }catch(error){trace('BERECHTIGUNG',text(error));}
    finally{working=false;paint();if(which==='root'&&current?.path&&root)void readAll();else if(which==='marker'&&current?.path&&root)void readAll();}
  }
  async function readAll() {
    if(working||!current||current.mod!==0||!current.path||!root)return;
    if(!activePermission()){paint();return;}
    working=true;paint();const sid=current.sessionId;
    let received=0;
    try{
      const dir=await root.getDirectoryHandle(sid,{create:false});
      trace('VERZEICHNIS','/tmp/'+short(sid)+' geöffnet.');
      for(const name of FILES){
        if(!current||current.sessionId!==sid)throw new Error('Session während des Abrufs gewechselt.');
        try{
          const handle=await dir.getFileHandle(name,{create:false});
          const file=await handle.getFile();
          const data=await file.arrayBuffer();
          trace('DATEI LESEN','/tmp/'+short(sid)+'/'+name+': '+data.byteLength+' Bytes gelesen (lokal).');received++;
        }catch(error){trace('DATEIFEHLER',name+': '+text(error));}
      }
      current.files=received;
      trace('ERGEBNIS',received+'/12 Binärdateien gelesen. '+(received===12?'Fachliche Dekodierung/Prüfung noch nicht angebunden; kein MOD0-Abschluss.':'Datensatz unvollständig; keine Freigabe und kein Abschluss.'));
    }catch(error){trace('DATEIFEHLER',text(error));}
    finally{working=false;paint();}
  }
  async function firefoxFiles(list){
    if(!current||current.mod!==0||!current.path)return;
    working=true;paint();const id=current.sessionId;
    const found=new Map();
    for(const file of list){
      const parts=String(file.webkitRelativePath||'').split('/');
      if(parts.length===2&&parts[0]===id&&FILES.includes(parts[1])&&!found.has(parts[1]))found.set(parts[1],file);
    }
    let count=0;
    for(const name of FILES){
      const file=found.get(name);
      if(!file){trace('DATEIFEHLER',name+': nicht in gewähltem Sessionverzeichnis enthalten.');continue;}
      try{const data=await file.arrayBuffer();trace('DATEI LESEN',name+': '+data.byteLength+' Bytes über Firefox-Dateiauswahl gelesen.');count++;}
      catch(error){trace('DATEIFEHLER',name+': '+text(error));}
    }
    trace('ERGEBNIS',count+'/12 Dateien lokal gelesen; keine fachliche Freigabe oder MOD0-Abschluss.');
    working=false;paint();
  }
  function mount(){
    visible=true;
    get('neonet-marker-grant')?.addEventListener('click',()=>{void pick('marker');});
    get('neonet-root-grant')?.addEventListener('click',()=>{void pick('root');});
    get('neonet-key-grant')?.addEventListener('click',()=>{void pick('keys');});
    get('neonet-copy-tmp')?.addEventListener('click',()=>{if(!navigator.clipboard?.writeText){trace('BROWSER','Zwischenablage nicht verfügbar; Linux-Pfad lautet /tmp.');return;}void navigator.clipboard.writeText('/tmp').then(()=>trace('BEDIENUNG','Linux-Systempfad /tmp in Zwischenablage kopiert. Im Dateidialog Strg+L, Strg+V verwenden.'),error=>trace('BROWSER','Kopieren fehlgeschlagen: '+text(error)));});
    get('neonet-read-all')?.addEventListener('click',()=>{void readAll();});
    get('neonet-firefox-files')?.addEventListener('click',()=>get('neonet-firefox-input').click());
    get('neonet-firefox-input')?.addEventListener('change',event=>{void firefoxFiles(Array.from(event.target.files||[]));});
    paint();
  }
  function leave(){visible=false;}
  function clear(){current=null;marker=null;root=null;keys=null;grantedAt=0;trace('SESSION','Tab-Sitzungsdaten verworfen.');paint();}
  window.addEventListener('pagehide',clear);
  window.NeoNetSessionFiles=Object.freeze({FILES,trace,mod3,pathId,startScan,acceptResponse,acceptPathStream,mount,leave,snapshot:()=>({sessionId:current?.sessionId||null,mod:current?.mod??null,path:current?.path||null,files:current?.files||0,grantedAt})});
})();