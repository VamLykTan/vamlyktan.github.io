/* NeoNet-TME: browser-only read permission test; no network or persistent storage. */
(() => {
  'use strict';
  const get=id=>document.getElementById(id);
  let selectedDirectory=null;
  const errorText=error=>String(error?.name||'Fehler')+(error?.message?': '+String(error.message):'');
  function result(label,message) {
    get('tme-state').textContent=label;
    get('tme-log').textContent=message;
  }
  function reset() {
    selectedDirectory=null;
    get('tme-session').value='';
    get('tme-selection').textContent='Noch kein Verzeichnis ausgewählt.';
    get('tme-file-check').disabled=true;
    result('NICHT GETESTET','Bereit. Erst beim Klick auf „Verzeichnis auswählen“ öffnet sich der Browserdialog.');
  }
  get('tme-origin').textContent=location.origin;
  get('tme-secure').textContent=window.isSecureContext?'Ja':'Nein';
  get('tme-api').textContent=typeof window.showDirectoryPicker==='function'?'showDirectoryPicker verfügbar':'showDirectoryPicker nicht verfügbar';
  get('tme-select').addEventListener('click',async()=>{
    selectedDirectory=null;
    get('tme-file-check').disabled=true;
    get('tme-selection').textContent='Auswahl läuft …';
    if (!window.isSecureContext || typeof window.showDirectoryPicker!=='function') {
      get('tme-selection').textContent='Keine Verzeichnisfreigabe möglich.';
      result('NICHT VERFÜGBAR','Der Browser stellt showDirectoryPicker() in diesem Kontext nicht bereit. Für diesen Test Chrome/Chromium über HTTPS verwenden.');
      return;
    }
    try {
      // Der Picker muss unmittelbar durch den Klick ausgelöst werden; keine vorgeschalteten await-Aufrufe.
      const handle=await window.showDirectoryPicker({id:'neonet-tme-tmp',mode:'read'});
      if (handle?.kind!=='directory') throw new Error('Der Browser lieferte kein Verzeichnishandle.');
      selectedDirectory=handle;
      let permission='nicht gesondert abfragbar';
      if (typeof handle.queryPermission==='function') {
        try { permission=await handle.queryPermission({mode:'read'}); }
        catch(error) { permission='Abfrage fehlgeschlagen ('+errorText(error)+')'; }
      }
      get('tme-selection').textContent='Ordnername: '+handle.name+'; Leserecht: '+permission;
      get('tme-file-check').disabled=false;
      const looksLikeTmp=handle.name==='tmp';
      result(looksLikeTmp?'AUSWAHL MÖGLICH':'ORDNER AUSGEWÄHLT',
        'Der Browser hat die Ordnerauswahl angenommen.\n'+
        'Ordnername: '+handle.name+'\nLeserecht: '+permission+'\n'+
        (looksLikeTmp?'Bitte im Browserdialog verifizieren, dass dies tatsächlich /tmp war.':'Der Ordner heißt nicht tmp; für den /tmp-Test bitte erneut auswählen.')+'\n'+
        'Der absolute Pfad ist per Browser-API nicht auslesbar.');
    } catch(error) {
      get('tme-selection').textContent='Auswahl nicht abgeschlossen.';
      result('KEINE FREIGABE','Die Verzeichnisauswahl wurde nicht abgeschlossen.\n'+errorText(error)+'\n'+
        'AbortError kann sowohl Abbruch durch den Benutzer als auch Ablehnung eines sensiblen Verzeichnisses bedeuten.');
    }
  });
  get('tme-file-check').addEventListener('click',async()=>{
    if (!selectedDirectory) {result('NICHT BEREIT','Bitte zuerst /tmp auswählen.');return;}
    const path=get('tme-session').value.replace(/\r?\n$/,'');
    const match=/^\/tmp\/([0-9A-F]{128})$/.exec(path);
    if (!match) {result('UNGÜLTIGE EINGABE','Erwartet wird genau /tmp/ gefolgt von 128 Groß-HEX-Zeichen; ein abschließender Zeilenumbruch ist erlaubt.');return;}
    if (selectedDirectory.name!=='tmp') {result('FALSCHER ORDNER','Der ausgewählte Ordner heißt nicht tmp. Bitte /tmp im Browserdialog auswählen.');return;}
    get('tme-file-check').disabled=true;
    try {
      const folder=await selectedDirectory.getDirectoryHandle(match[1],{create:false});
      const fileHandle=await folder.getFileHandle('sop_1.bin',{create:false});
      const file=await fileHandle.getFile();
      const bytes=await file.slice(0,1).arrayBuffer();
      result('DATEI LESBAR','Session-Unterordner gefunden.\nDatei sop_1.bin gefunden.\nDateigröße: '+file.size+' Bytes.\nProbe-Lesezugriff: '+bytes.byteLength+' Byte(s).\nKeine Daten versendet, gespeichert oder angezeigt.');
    } catch(error) {
      result('LESETEST FEHLGESCHLAGEN','Der Browser konnte Session-Unterordner oder Testdatei nicht lesen.\n'+errorText(error)+'\nKeine Änderung an Dateien vorgenommen.');
    } finally {get('tme-file-check').disabled=false;}
  });
  get('tme-reset').addEventListener('click',reset);
})();