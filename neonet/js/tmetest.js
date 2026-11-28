/* TME: .tmp/.keys nur lesen; /tmp R/W-Berechtigung prüfen, ohne Dateien zu schreiben. */
(() => {
  'use strict';
  const get=id=>document.getElementById(id);
  const SID=/^[0-9A-F]{128}$/;
  const STREAMS=['sop_1.bin','cop_1.bin','ssp_1.bin','csp_1.bin','scp_1.bin','ccp_1.bin','sop_2.bin','cop_2.bin','ssp_2.bin','csp_2.bin','scp_2.bin','ccp_2.bin'];
  let markerDirectory=null, dataDirectory=null, keyDirectory=null, sessions=[], scanning=false, checking=false;
  const errorText=e=>String(e?.name||'Fehler')+(e?.message?': '+String(e.message):'');
  const shortID=id=>id.slice(0,12)+'…'+id.slice(-12);
  function result(state,message) {get('tme-state').textContent=state;get('tme-log').textContent=message;}
  async function permission(handle,mode='read') {
    if (typeof handle.queryPermission!=='function') return 'nicht abfragbar';
    try {return await handle.queryPermission({mode});} catch(e) {return 'nicht abfragbar ('+errorText(e)+')';}
  }
  function updateChoice() {
    const select=get('tme-session-choice');
    const previous=select.value;
    select.replaceChildren();
    if (!sessions.length) {const option=document.createElement('option');option.value='';option.textContent='Keine gültige Session-Mitteilung gefunden';select.appendChild(option);}
    for (const session of sessions) {const option=document.createElement('option');option.value=session.id;option.textContent=shortID(session.id);select.appendChild(option);}
    if (sessions.some(x=>x.id===previous)) select.value=previous;
    select.disabled=!sessions.length;
    get('tme-marker-count').textContent=String(sessions.length);
    get('tme-file-check').disabled=!sessions.length||!dataDirectory||scanning||checking;
  }
  function reset() {
    markerDirectory=null;dataDirectory=null;keyDirectory=null;sessions=[];scanning=false;checking=false;
    get('tme-marker-status').textContent='Noch keine Freigabe.';
    get('tme-root-status').textContent='Noch keine Freigabe.';
    get('tme-keys-status').textContent='Noch keine Freigabe.';
    get('tme-select-marker').disabled=false;
    get('tme-select-root').disabled=false;
    get('tme-select-keys').disabled=false;
    updateChoice();
    result('NICHT GETESTET','Bitte zuerst den Ordner .tmp mit den Session-Mitteilungen freigeben.');
  }
  function ready() {return Boolean(markerDirectory&&dataDirectory&&sessions.length&&!scanning&&!checking);}
  async function discover() {
    scanning=true;get('tme-select-marker').disabled=true;get('tme-file-check').disabled=true;
    let found=[],unreadable=0,rejected=0;
    try {
      for await (const [name,handle] of markerDirectory.entries()) {
        if (!SID.test(name)||handle.kind!=='file') continue;
        try {
          const file=await handle.getFile();
          if (file.size!==134) {rejected++;continue;}
          const body=await file.text();
          if (body!=='/tmp/'+name+'\n') {rejected++;continue;}
          found.push({id:name,modified:file.lastModified||0});
        } catch (_) {unreadable++;}
      }
      found.sort((a,b)=>b.modified-a.modified||a.id.localeCompare(b.id));
      sessions=found;
      updateChoice();
      get('tme-marker-status').textContent='Ordnername: '+markerDirectory.name+'; Leserecht: '+await permission(markerDirectory);
      if (!sessions.length) result('KEINE SESSION','Im ausgewählten Ordner wurden keine gültigen Session-Mitteilungen gefunden.\nErwartet: Dateiname = 128 Groß-HEX-Zeichen, Inhalt = /tmp/<gleiche ID> plus LF.\nNicht passende Einträge: '+rejected+'; Lesefehler: '+unreadable+'.');
      else result('SESSION GEFUNDEN',sessions.length+' gültige Session-Mitteilung(en) in .tmp erkannt.\nNicht passende ID-Dateien: '+rejected+'; Lesefehler: '+unreadable+'.\n'+(sessions.length===1?'Die einzige Session wird nach der /tmp-Freigabe automatisch geprüft.':'Bitte bei mehreren Sessions die richtige aus der Liste wählen.')+'\nKeine Session-ID musste eingegeben werden.');
    } catch(e) {sessions=[];updateChoice();result('LESEFEHLER','Der .tmp-Ordner konnte nicht durchsucht werden.\n'+errorText(e));}
    finally {scanning=false;get('tme-select-marker').disabled=false;updateChoice();}
    if (ready()&&sessions.length===1) await checkSession();
  }
  async function selectDirectory(kind) {
    const marker=kind==='marker',keys=kind==='keys';
    const button=get(marker?'tme-select-marker':keys?'tme-select-keys':'tme-select-root');
    if (!window.isSecureContext||typeof window.showDirectoryPicker!=='function') {result('NICHT VERFÜGBAR','Dieser Browser stellt showDirectoryPicker() im aktuellen Kontext nicht bereit.');return;}
    button.disabled=true;
    try {
      // Beim ersten Aufruf kann der Browser keinen absoluten Linux-Pfad als startIn übernehmen.
      const options={id:marker?'neonet-tme-markers':keys?'neonet-tme-keys':'neonet-tme-root',mode:marker||keys?'read':'readwrite'};
      const start=keys?markerDirectory:marker?keyDirectory:null;
      if(start)options.startIn=start;
      // Der Aufruf erfolgt vor dem ersten await unmittelbar aus der Klickaktion.
      const handle=await window.showDirectoryPicker(options);
      if (handle?.kind!=='directory') throw new Error('Kein Verzeichnishandle erhalten.');
      const expected=marker?'.tmp':keys?'.keys':'tmp';
      if (handle.name!==expected) {
        result('FALSCHER ORDNER','Ausgewählt: '+handle.name+'. Erwartet: '+expected+'.\n.tmp und .keys befinden sich im IDE-Programmverzeichnis; /tmp ist ein anderer Linux-Systemordner.');
        return;
      }
      if (marker) {
        markerDirectory=handle;sessions=[];updateChoice();
        get('tme-marker-status').textContent='Ordnername: '+handle.name+'; Leserecht: '+await permission(handle);
        await discover();
      } else if (keys) {
        keyDirectory=handle;
        get('tme-keys-status').textContent='Ordnername: '+handle.name+'; Leserecht: '+await permission(handle);
        result('SCHLÜSSELORDNER FREIGEGEBEN','Die Freigabe von .keys wurde angenommen.\nEs wurden keine PEM-Dateien und keine Schlüssel gelesen.\nDer absolute Pfad ist über die Browser-API nicht auslesbar.');
      } else {
        const rwPermission=await permission(handle,'readwrite');
        if(rwPermission!=='granted')throw new Error('/tmp: Lese-/Schreibberechtigung nicht erteilt: '+rwPermission);
        dataDirectory=handle;
        get('tme-root-status').textContent='Ordnername: '+handle.name+'; Lese-/Schreibrecht: '+rwPermission;
        result('DATENORDNER FREIGEGEBEN','Der Datenordner wurde freigegeben.\nEin Ordnername „tmp“ bestätigt allein nicht dessen absoluten Pfad; überprüfe im Dialog die Auswahl /tmp.\n'+(sessions.length?'Session-Mitteilungen vorhanden: '+sessions.length+'.':'Bitte noch .tmp mit den Session-Mitteilungen freigeben.'));
        updateChoice();
        if (ready()&&sessions.length===1) await checkSession();
      }
    } catch(e) {result('KEINE FREIGABE','Die Verzeichnisauswahl wurde abgebrochen oder verweigert.\n'+errorText(e));}
    finally {button.disabled=false;}
  }
  async function checkSession() {
    if (!ready()) {result('NICHT BEREIT','Benötigt werden .tmp-Leserechte, /tmp-Lese-/Schreibrechte und eine gültige Session-Mitteilung.');return;}
    const id=get('tme-session-choice').value;
    if (!sessions.some(x=>x.id===id)||!SID.test(id)) {result('UNGÜLTIGE SESSION','Session-ID nicht in den geprüften .tmp-Mitteilungen vorhanden.');return;}
    checking=true;updateChoice();
    try {
      const folder=await dataDirectory.getDirectoryHandle(id,{create:false});
      const checked=[];
      for (const name of STREAMS) {
        try {
          const handle=await folder.getFileHandle(name,{create:false});
          const file=await handle.getFile();
          const sample=await file.slice(0,1).arrayBuffer();
          checked.push({name,size:file.size,read:sample.byteLength,ok:true});
        } catch(e) {checked.push({name,ok:false,error:errorText(e)});}
      }
      const present=checked.filter(x=>x.ok),missing=checked.filter(x=>!x.ok);
      result(missing.length?'UNVOLLSTÄNDIG':'12 DATEIEN LESBAR',
        'Session aus .tmp: '+shortID(id)+'\nZiel: /tmp/<SessionID> (über freigegebenes /tmp-Handle)\nUnterordner gefunden.\n'+
        present.map(x=>x.name+': '+x.size+' Bytes, Leseprobe '+x.read+' Byte(s)').join('\n')+
        (missing.length?'\nNicht lesbar / fehlend:\n'+missing.map(x=>x.name+': '+x.error).join('\n'):'\nAlle zwölf vorgesehenen Dateinamen sind lesbar.')+
        '\nDie Inhalte werden nicht angezeigt oder übertragen.');
    } catch(e) {
      result('SESSIONORDNER FEHLT','Session aus .tmp: '+shortID(id)+'\nDer gleichnamige Unterordner konnte im freigegebenen Datenordner nicht geöffnet werden.\n'+errorText(e)+'\nPrüfe, ob im zweiten Dialog tatsächlich /tmp gewählt wurde.');
    } finally {checking=false;updateChoice();}
  }
  get('tme-origin').textContent=location.origin;
  get('tme-api').textContent=(window.isSecureContext?'Sicherer Kontext':'Unsicherer Kontext')+'; '+(typeof window.showDirectoryPicker==='function'?'showDirectoryPicker verfügbar':'showDirectoryPicker nicht verfügbar');
  get('tme-select-marker').addEventListener('click',()=>{void selectDirectory('marker');});
  get('tme-select-root').addEventListener('click',()=>{void selectDirectory('root');});
  get('tme-copy-root').addEventListener('click',()=>{if(!navigator.clipboard?.writeText){result('PFAD /tmp','Zwischenablage nicht verfügbar. Linux-Pfad: /tmp.');return;}void navigator.clipboard.writeText('/tmp').then(()=>result('PFAD KOPIERT','/tmp wurde kopiert. Im Linux-Dateidialog Strg+L, Strg+V und Enter verwenden.'),e=>result('KOPIEREN FEHLGESCHLAGEN',errorText(e)));});
  get('tme-select-keys').addEventListener('click',()=>{void selectDirectory('keys');});
  get('tme-file-check').addEventListener('click',()=>{void checkSession();});
  get('tme-reset').addEventListener('click',reset);
  updateChoice();
})();