/* NeoNet Web-Config: freiwilliger Seitenstatus an die lokale IDE (kein Token, keine AVR-Befehle). */
(() => {
  'use strict';
  const url = new URL(window.location.href);
  const offline = url.origin === 'http://127.0.0.1:8080' &&
    (url.pathname === '/' || url.pathname === '/index.html');
  const online = url.origin === 'https://vamlyktan.github.io' &&
    (url.pathname === '/neonet/' || url.pathname === '/neonet/index.html');
  if (!offline && !online) return;
  if (!window.crypto?.getRandomValues) return;
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  const id = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  window.NeoNetPagePresence=Object.freeze({getId:()=>id});
  const endpoint = 'http://127.0.0.1:8081/api/v1/page-presence/' + (offline ? 'offline' : 'online');
  let timer;
  function report(closing) {
    window.NeoNetSessionFiles?.trace('TAB-ID',(closing?'DOWN':'UP')+' an IDE: '+id+' ('+(offline?'offline':'online')+').');
    return fetch(endpoint, {
      method:'POST', mode:'cors', credentials:'omit', cache:'no-store',
      redirect:'error', keepalive:Boolean(closing),
      headers:{'Content-Type':'text/plain'},
      body:(closing ? 'DOWN|' : 'UP|') + id + '|' + url.pathname,
      ...(online ? {targetAddressSpace:'loopback',referrerPolicy:'no-referrer'} : {})
    }).then(response=>{window.NeoNetSessionFiles?.trace('TAB-ANTWORT','Page-Presence HTTP '+response.status+' (Antwort sichtbar, keine Hardwarebestätigung).');}).catch(error=>{window.NeoNetSessionFiles?.trace('TAB-FEHLER',String(error?.message||error));});
  }
  function start() {
    if (timer !== undefined) return;
    report(false);
    timer = window.setInterval(() => report(false), 7000);
  }
  function stop() {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    report(true);
  }
  window.addEventListener('pageshow', start);
  window.addEventListener('pagehide', stop);
  if (document.readyState === 'complete' || document.readyState === 'interactive') start();
  else window.addEventListener('DOMContentLoaded', start, {once:true});
})();