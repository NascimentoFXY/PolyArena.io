'use strict';
/* =========================================================
   MODO ONLINE (rede local) — modelo "host".
   - O HOST roda a simulação normal (pasta game/) e manda, ~30x por segundo, uma "foto"
     do que cada jogador enxerga.
   - Os CLIENTES não simulam: mandam comandos (movimento, mira, tiro, upgrades)
     e desenham o que recebem, suavizando o movimento entre as fotos.
   - O server.py só repassa mensagens entre host e clientes.
   ========================================================= */
(() => {
  const SNAP_EVERY = 2;                 // ticks entre fotos (60/2 = 30 por segundo)
  const TYPE_CODE = { bullet: 0, drone: 1, trap: 2 }, CODE_TYPE = ['bullet', 'drone', 'trap'];
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  let ws = null, hostAvail = false, hostUrls = [];
  // Online pela internet, sem servidor: ligado no site publicado (*.github.io), num link de sala (?sala=CÓDIGO)
  // ou à força com ?p2p. Nos outros casos (server.py / index.html aberto direto) continua como antes.
  const PARAMS = new URLSearchParams(location.search);
  const ROOM = (PARAMS.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const P2P = /\.github\.io$/i.test(location.hostname) || !!ROOM || PARAMS.has('p2p');
  const PEER_PREFIX = 'polytank-arena-sala-';
  const PEERJS_URLS = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];
  // Servidores que ajudam os navegadores a se conectarem direto (STUN, gratuitos).
  // Redes muito fechadas (4G, CGNAT de operadora) precisam de um servidor de RETRANSMISSÃO (TURN):
  // para ter um, adicione aqui { urls: 'turn:...', username: '...', credential: '...' }.
  // (os TURN gratuitos que vinham no PeerJS foram desativados)
  const ICE_SERVERS = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  const JOIN_TIMEOUT = 15000;   // ms esperando a conexão com o host antes de desistir e avisar

  // ---------- interface no menu ----------
  const st = document.createElement('style');
  st.textContent = `
    .netbox{margin-top:16px;padding:10px 12px;border:2px dashed #2f3a52;border-radius:10px}
    .netbox .ttl{font-weight:bold;color:#e8cf5c;margin-bottom:4px}
    #netStatus{font-size:14px;opacity:.85;margin-bottom:6px}
    .netbox button{margin:4px}
    #netBadge{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:4;background:#0b0e15d0;color:#dfe6f2;
      font:13px "Segoe UI",sans-serif;padding:4px 12px;border-radius:12px;border:1px solid #2f3a52;pointer-events:none;white-space:nowrap}
    #netBadge b{color:#62dc95}
    #netBadge button{pointer-events:auto;font-size:12px;padding:2px 10px;margin:0 0 0 8px;box-shadow:none;vertical-align:middle}
    #netCode input{width:110px;font-size:16px;padding:6px 8px;text-transform:uppercase}
    #netCode button{font-size:15px;padding:7px 14px}`;
  document.head.appendChild(st);
  const box = document.createElement('div');
  box.className = 'netbox';
  box.innerHTML = `<div class="ttl">${P2P ? 'Online (pela internet)' : 'Online (rede local)'}</div><div id="netStatus">${P2P ? 'Carregando…' : 'Procurando servidor…'}</div>
    <button class="alt" id="netHost" style="display:none">${P2P ? 'Criar sala' : 'Hospedar partida'}</button>
    <button class="alt" id="netJoin" style="display:none">Entrar na partida</button>
    <div id="netCode" style="display:none"><input id="netCodeIn" maxlength="8" placeholder="código"><button class="alt" id="netCodeGo">Entrar na sala</button></div>`;
  document.querySelector('#menu .panel .help').before(box);
  // ---------- sincronização automática dos saves (navegador ⇄ dados-salvos.js) ----------
  // Ao conectar, o servidor manda o que tem no arquivo; aqui o mais novo vence:
  //  - o deste navegador é mais novo (feito com o servidor desligado)  -> vai para o arquivo;
  //  - o do arquivo é mais novo (feito em outra janela/endereço)       -> passa a valer aqui.
  // Enquanto conectado, cada salvamento de uma janela chega às outras na hora.
  const SAVE_KEYS = { tanks: STORE_KEY, match: MATCH_KEY, enemies: ENEMIES_KEY };
  let reloadWanted = false;
  function syncFromServer(all) {
    if (!all || typeof all !== 'object' || NET.client) return;
    for (const kind of Object.keys(SAVE_KEYS)) {
      const srv = all[kind], srvAt = (srv && typeof srv === 'object' && srv.savedAt) || 0, mine = SAVE_AT[kind] || 0;
      if (srvAt > mine) {
        // o do arquivo é mais novo: guarda neste navegador (o antigo fica em "-anterior") e recarrega quando der
        try {
          const cur = localStorage.getItem(SAVE_KEYS[kind]);
          if (cur) localStorage.setItem(SAVE_KEYS[kind] + '-anterior', cur);
          localStorage.setItem(SAVE_KEYS[kind], JSON.stringify(srv));
        } catch (e) { }
        delete DISK.pending[kind];
        reloadWanted = true;
      } else if (mine > srvAt && !DISK.pending[kind]) {
        const local = readLocal(SAVE_KEYS[kind]);   // o deste navegador é mais novo: vai para o arquivo
        if (local && (local.savedAt || 0) === mine) DISK.pending[kind] = local;
      }
    }
    flushSaves(true);
    if (reloadWanted) tryReload();
  }
  // recarregar só quando não atrapalha: fora da partida, sem editor aberto e fora do modo online
  const busy = () => playing() || NET.host || NET.client ||
    ['Editor', 'Match', 'EnemyEditor', 'Generator'].some(n => window[n] && window[n].isOpen && window[n].isOpen());
  function tryReload() {
    if (!reloadWanted) return;
    if (!busy()) { location.reload(); return; }
    if (!tryReload.told) { tryReload.told = true; msg('Tanques/configurações atualizados em outra janela — carregam ao voltar ao menu.', '#e8cf5c'); }
  }
  setInterval(tryReload, 1000);
  const badge = document.createElement('div'); badge.id = 'netBadge'; badge.style.display = 'none';
  document.body.appendChild(badge);
  const $ = id => document.getElementById(id);
  const setStatus = html => { $('netStatus').innerHTML = html; };
  function refreshButtons() {
    const on = ws && ws.readyState === 1;
    $('netHost').style.display = on && !hostAvail ? '' : 'none';
    $('netJoin').style.display = on && hostAvail ? '' : 'none';
    $('netCode').style.display = P2P && on && !hostAvail ? '' : 'none';
    if (on) setStatus(P2P
      ? (hostAvail ? `Sala <b>${ROOM}</b>: clique em “Entrar na partida”.` : 'Crie uma sala e mande o link para os amigos — ou digite o código de uma sala.')
      : (hostAvail ? 'Há uma partida aberta nesta rede.' : 'Nenhuma partida aberta. Hospede uma!'));
  }
  // sai da partida online (no modo pela internet, volta para a página sem o código da sala)
  function leaveReload() { if (ROOM) location.href = location.pathname + (PARAMS.has('p2p') ? '?p2p' : ''); else location.reload(); }

  // =========================================================
  //  ONLINE PELA INTERNET (sem servidor) — usado no site publicado (GitHub Pages)
  //  O navegador de quem cria a sala vira o "servidor": os outros se conectam direto a ele (WebRTC).
  //  Um serviço público e gratuito (PeerJS) só apresenta os navegadores um ao outro.
  //  Esta "conexão" imita o server.py (mesmas mensagens), então o resto do modo online não muda.
  // =========================================================
  function loadPeerJS() {
    return new Promise((ok, fail) => {
      if (window.Peer) return ok();
      let i = 0;
      const next = () => {
        if (i >= PEERJS_URLS.length) return fail();
        const s = document.createElement('script'); s.src = PEERJS_URLS[i++];
        s.onload = () => window.Peer ? ok() : next(); s.onerror = next;
        document.head.appendChild(s);
      };
      next();
    });
  }
  const roomLink = code => location.origin + location.pathname + '?sala=' + code;
  function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  // mensagens grandes (lista de tanques ao entrar) vão em pedaços, para caber em qualquer navegador
  const CHUNK = 16000;
  function sendText(c, text) {
    if (!c || !c.open) return;
    if (text.length <= CHUNK) { c.send(text); return; }
    const id = Math.random().toString(36).slice(2, 8), n = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < n; i++) c.send('\u0001' + id + '|' + i + '|' + n + '|' + text.slice(i * CHUNK, (i + 1) * CHUNK));
  }
  function onText(c, fn) {
    const parts = {};
    c.on('data', d => {
      if (typeof d !== 'string') return;
      if (d[0] !== '\u0001') { fn(d); return; }
      const [id, i, n] = d.slice(1).split('|', 3), body = d.slice(1 + id.length + i.length + n.length + 3);
      const p = parts[id] || (parts[id] = { got: 0, list: [] });
      if (p.list[+i] === undefined) { p.list[+i] = body; p.got++; }
      if (p.got === +n) { delete parts[id]; fn(p.list.join('')); }
    });
  }
  function makeP2P() {
    const T = { readyState: 0, onopen: null, onmessage: null, onclose: null };
    let peer = null, role = '', hostConn = null, queue = [], nextCid = 1;
    const conns = new Map();
    const emit = data => { if (T.onmessage) T.onmessage({ data }); };
    // fila de saída do host (maior entre os jogadores): se a rede engasgar, net.js pula fotos do mundo
    Object.defineProperty(T, 'bufferedAmount', { get() { let m = 0; for (const c of conns.values()) m = Math.max(m, (c.dataChannel && c.dataChannel.bufferedAmount) || 0); return m; } });
    function host() {
      if (role) return;
      role = 'host';
      const code = newCode();
      peer = new Peer(PEER_PREFIX + code, { debug: 0, config: { iceServers: ICE_SERVERS } });
      peer.on('open', () => { T.room = code; emit('#hosted ' + JSON.stringify([roomLink(code)])); });
      peer.on('error', e => {
        if (e.type === 'unavailable-id') { role = ''; peer.destroy(); host(); }   // código já usado: sorteia outro
        else if (!NET.host) { role = ''; emit('#error Não foi possível criar a sala (' + (e.type || e) + '). Verifique a internet.'); }
      });
      peer.on('disconnected', () => { setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { } }, 1500); });
      peer.on('connection', c => {
        const cid = nextCid++;
        c.on('open', () => conns.set(cid, c));
        onText(c, text => emit(cid + '|' + text));
        const gone = () => { if (conns.delete(cid)) emit('#leave ' + cid); };
        c.on('close', gone); c.on('error', gone);
      });
    }
    function join() {
      role = 'client';
      peer = new Peer({ debug: 0, config: { iceServers: ICE_SERVERS } });
      let done = false;
      const fail = text => { if (done) return; done = true; clearTimeout(timer); alert(text); leaveReload(); };
      // sem resposta: em vez de carregar para sempre, explica o que houve
      const timer = setTimeout(() => fail(hostConn
        ? `Não deu para conectar ao host da sala ${ROOM}.\n\nA sala existe, mas a rede de um de vocês bloqueia a conexão direta entre navegadores (comum em 4G/dados móveis e em algumas operadoras). Tente outra rede (ex.: Wi‑Fi em vez de 4G) ou que outra pessoa crie a sala.`
        : 'O serviço que encontra as salas não respondeu. Verifique a internet e tente de novo.'), JOIN_TIMEOUT);
      peer.on('open', () => {
        hostConn = peer.connect(PEER_PREFIX + ROOM, { serialization: 'raw', reliable: true });
        hostConn.on('open', () => { done = true; clearTimeout(timer); for (const q of queue) sendText(hostConn, q); queue = []; });
        onText(hostConn, text => emit(text));
        hostConn.on('close', () => { if (done) emit('#hostleft'); });
        msg('Conectando ao host da sala ' + ROOM + '…', '#e8cf5c');
      });
      peer.on('error', e => fail(e.type === 'peer-unavailable'
        ? `A sala ${ROOM} não existe mais (o host fechou o jogo ou o link está errado).`
        : 'Não foi possível conectar à sala (' + (e.type || e) + ').'));
    }
    T.send = text => {
      if (text[0] === '#') {
        if (text === '#status') emit('#status ' + (ROOM ? '1' : '0'));
        else if (text === '#host') host();
        return;   // #getsaves / #save: sem servidor não há arquivo para salvar (fica salvo neste navegador)
      }
      if (role === 'host') {   // "cid|json" ou "*|json", como no server.py
        const i = text.indexOf('|'), tg = text.slice(0, i), payload = text.slice(i + 1);
        if (tg === '*') for (const c of conns.values()) sendText(c, payload);
        else sendText(conns.get(+tg), payload);
        return;
      }
      if (!role && ROOM) join();
      if (role === 'client') { if (hostConn && hostConn.open) sendText(hostConn, text); else if (queue.length < 20) queue.push(text); }
    };
    T.close = () => { try { if (peer) peer.destroy(); } catch (e) { } };
    loadPeerJS().then(() => { T.readyState = 1; if (T.onopen) T.onopen(); }, () => { T.readyState = 3; if (T.onclose) T.onclose(); });
    return T;
  }
  function nick() { const n = $('nick').value.trim().slice(0, 16); localStorage.setItem('polytank-nick', n); return n; }

  // ---------- conexão ----------
  function connect() {
    // aberto direto do arquivo (index.html): tenta o servidor no endereço padrão, para salvar no dados-tanques.js / dados-salvos.js
    const fileMode = !/^https?:$/.test(location.protocol);
    try { ws = P2P ? makeP2P() : new WebSocket(fileMode ? 'ws://localhost:8080/ws' : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
    catch (e) { setStatus('Para jogar online, rode <b>py server.py</b> na pasta do jogo e abra o endereço que ele mostrar.'); retry(); return; }
    let opened = false;
    ws.onopen = () => {
      opened = true;
      ws.send('#status');
      // o servidor responde com #saves (o que está no arquivo); aí decidimos quem é mais novo
      if (ENGINE) { ws.send('#getsaves'); DISK.send = flushSaves; }   // jogo publicado: nada é gravado no computador
    };
    ws.onmessage = e => onMessage(e.data);
    ws.onclose = () => {
      DISK.send = null;
      if (NET.client) { alert('Conexão com a partida perdida.'); leaveReload(); return; }
      if (P2P) { setStatus('Não foi possível carregar o modo online (sem internet?). Recarregue a página para tentar de novo.'); return; }
      if (NET.host) { NET.host = false; badge.style.display = 'none'; msg('Servidor desconectado: modo online encerrado.', '#ee6b5a'); }
      refreshButtons();
      setStatus('Servidor online não encontrado. Para jogar online, rode <b>py server.py</b> e abra o endereço que ele mostrar.');
      if (opened) msg('Servidor desligado — salvando só neste navegador até ele voltar.', '#e8cf5c');
      retry();
    };
  }
  // servidor desligado: continua tentando; quando ele ligar, os saves se acertam sozinhos
  function retry() { clearTimeout(retry.t); retry.t = setTimeout(connect, 3000); }
  let quietSave = false;
  function flushSaves(quiet) {
    if (!ws || ws.readyState !== 1 || NET.client) return;
    quietSave = !!quiet;
    for (const kind of Object.keys(DISK.pending)) { ws.send('#save ' + kind + ' ' + JSON.stringify(DISK.pending[kind])); delete DISK.pending[kind]; }
  }
  function onMessage(text) {
    if (text[0] === '#') {
      const sp = text.indexOf(' '), cmd = sp < 0 ? text : text.slice(0, sp), arg = sp < 0 ? '' : text.slice(sp + 1);
      if (cmd === '#status') { hostAvail = arg === '1'; refreshButtons(); }
      else if (cmd === '#hostup') { hostAvail = true; if (!NET.host) refreshButtons(); }
      else if (cmd === '#hosted') becomeHost(JSON.parse(arg));
      else if (cmd === '#error') { setStatus(arg); if (playing()) msg(arg, '#ee6b5a'); }
      else if (cmd === '#saved') { if (!quietSave) msg('Salvo no computador (' + ({ tanks: 'dados-tanques.js', enemies: 'dados-inimigos.js' }[arg] || 'dados-salvos.js') + ')', '#62dc95'); }
      else if (cmd === '#saves') { let all = null; try { all = JSON.parse(arg); } catch (e) { } syncFromServer(all); }
      else if (cmd === '#hostleft') {
        if (NET.client) { alert('O host encerrou a partida.'); leaveReload(); }
        else { hostAvail = false; refreshButtons(); }
      }
      else if (cmd === '#leave' && NET.host) removeRemote(+arg);
      return;
    }
    if (NET.host) {
      const i = text.indexOf('|');
      let m; try { m = JSON.parse(text.slice(i + 1)); } catch (e) { return; }
      hostHandle(+text.slice(0, i), m);
    } else if (NET.client) {
      clientHandle(JSON.parse(text));
    }
  }
  // hospedar: escolhe o modo antes (os amigos que entrarem jogam nele)
  $('netHost').onclick = () => { if (ws && ws.readyState === 1) ws.send('#host'); };   // usa o modo escolhido no menu
  $('netJoin').onclick = () => startClient();
  // digitar o código de uma sala = abrir o link dela
  $('netCodeGo').onclick = () => {
    const c = $('netCodeIn').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c) location.href = location.pathname + '?sala=' + c;
  };
  $('netCodeIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('netCodeGo').click(); });

  // =========================================================
  //  HOST
  // =========================================================
  const remotes = new Map();   // cid -> { tank, lastScore, born, view }
  let deaths = [];
  const toClient = (cid, obj) => { if (ws && ws.readyState === 1) ws.send(cid + '|' + JSON.stringify(obj)); };
  const toAll = obj => { if (ws && ws.readyState === 1) ws.send('*|' + JSON.stringify(obj)); };
  NET.toClient = toClient; NET.toAll = toAll;
  const exportClasses = () => JSON.parse(JSON.stringify(C, (k, v) => k === 'up' ? undefined : v));

  function becomeHost(urls) {
    NET.host = true; hostUrls = urls;
    if (!playing()) startGame(0);
    updateBadge();
    msg('Partida online aberta!', '#62dc95');
    if (P2P) copyLink(true);
  }
  // copia o link da sala (pela internet) para mandar aos amigos
  function copyLink(auto) {
    const link = hostUrls[0] || '';
    const ok = () => msg('Link da sala copiado — mande para os amigos!', '#62dc95');
    const fail = () => { if (!auto) prompt('Copie o link da sala:', link); };
    try { navigator.clipboard.writeText(link).then(ok, fail); } catch (e) { fail(); }
  }
  function updateBadge() {
    if (!NET.host) return;
    const lan = hostUrls.find(u => !u.includes('localhost')) || hostUrls[0] || '';
    const n = [...remotes.values()].filter(r => r.tank && !r.tank.dead).length;
    const who = `<b>ONLINE</b> · ${n} jogador${n === 1 ? '' : 'es'} conectado${n === 1 ? '' : 's'}`;
    if (P2P) {
      badge.innerHTML = `${who} · sala <b>${String(ws.room || '').replace(/[^A-Z0-9]/g, '')}</b><button class="alt" id="netCopy">Copiar link</button>`;
      $('netCopy').onclick = e => { e.stopPropagation(); copyLink(false); };
      $('netCopy').onmousedown = e => e.stopPropagation();
    } else badge.innerHTML = `${who} · amigos <i>na mesma rede Wi‑Fi</i> entram por <b>${lan}</b>`;
    badge.style.display = '';
    if (window.Match) Match.refreshPlayers();
  }
  function hostHandle(cid, m) {
    const r = remotes.get(cid), t = r && r.tank && !r.tank.dead ? r.tank : null;
    switch (m.t) {
      case 'join': {
        if (t) return;
        const name = String(m.name || '').slice(0, 16);
        const nt = new Tank(name, false);
        nt.remote = true; nt.cid = cid; nt.net = null;
        if (teamsOn()) { if (r && r.team) assignTeam(nt, r.team); } else nt.color = COL.enemy;   // renasce no mesmo time
        const bonus = m.again && r ? respawnScore(r.lastScore) : 0;
        if (bonus > 0) { nt.addScore(bonus); nt.hp = nt.maxHp; }
        tanks.push(nt);
        remotes.set(cid, { tank: nt, team: nt.team, name, admin: r ? !!r.admin : false, lastScore: r ? r.lastScore : 0, born: tick, view: r ? r.view : null });
        if (m.v !== GAME_VERSION) msg(`${name || 'Um jogador'} está com outra versão do jogo (${m.v ? 'v' + m.v : 'antiga'}; a sua é v${GAME_VERSION}) — peça para ele recarregar a página`, '#e8cf5c');
        toClient(cid, { t: 'welcome', v: GAME_VERSION, id: nt.id, classes: exportClasses(), bodies: exportBodies(), uncapped: SETTINGS.uncapped, shapes: SHAPE_T, enemies: ENEMY_T, mode: MATCH.mode, gm: GAME_MODE, adm: r ? !!r.admin : false });
        msg((name || 'Tanque sem nome') + ' entrou na partida', '#62dc95');
        updateBadge();
        break;
      }
      case 'in':
        if (r) r.view = { w: Math.min(+m.vw || 1100, 3000), h: Math.min(+m.vh || 700, 2000) };
        if (t) t.net = m;
        break;
      case 'stat': if (t) t.upgradeStat(m.i | 0); break;
      case 'invite': if (t) inviteSend(t, +m.to); break;                       // convite de time (Arena com Times)
      case 'inviteAns': if (t) inviteAnswer(t, +m.from, !!m.ok); break;
      case 'cls': if (t && upgradeOptions(t).includes(m.id)) t.setClass(m.id); break;
      case 'hull': if (t && hullOptions(t).includes(m.id)) t.setHull(m.id); break;
      case 'die': if (t) selfDestruct(t); break;
      case 'xp': if (t && r.admin) gainLevels(t, Math.max(1, Math.min(5, m.n | 0))); break;
      case 'tp': if (t && r.admin) adminTeleport(t, m.z); break;   // painel ADM: teleporte de arena
      case 'admin': if (t && r.admin) adminAction(t, m); break;    // painel ADM: maximizar, níveis, multiplicadores
      case 'classes':   // um ADM salvou no editor de tanques
        if (!r || !r.admin || !m.classes || typeof m.classes !== 'object') break;
        applyClasses(m.classes); SETTINGS.uncapped = !!m.uncapped;
        if (m.bodies && typeof m.bodies === 'object') applyBodies(m.bodies);
        applySettings(); saveClasses(); refreshTanks();
        msg((r.name || 'Um ADM') + ' alterou os tanques', '#e8cf5c');
        break;
      case 'test':      // "Salvar e testar" de um ADM
        if (t && r.admin && m.body && BODIES[m.id]) {   // testar um corpo
          const need = scoreForLevel(Math.min(BODIES[m.id].level, MAX_LEVEL));
          if (t.score < need) t.addScore(need - t.score);
          t.setHull(m.id); notify(t, 'Testando o corpo: ' + BODIES[m.id].name, '#9ff0c0');
        } else if (t && r.admin && C[m.id]) {
          const need = scoreForLevel(Math.min(C[m.id].level, MAX_LEVEL));
          if (t.score < need) t.addScore(need - t.score);
          t.setClass(m.id); notify(t, 'Testando: ' + C[m.id].name, '#e8cf5c');
        }
        break;
    }
  }
  NET.players = () => [...remotes].map(([cid, r]) => ({ cid, name: r.name, admin: !!r.admin, alive: !!(r.tank && !r.tank.dead) }));
  NET.setAdmin = (cid, on) => {
    const r = remotes.get(cid); if (!r) return;
    r.admin = ENGINE && !!on;   // jogo publicado: sem ADM
    toClient(cid, { t: 'adm', on: r.admin });
    msg((r.name || 'Tanque sem nome') + (r.admin ? ' agora é ADM' : ' não é mais ADM'), '#e8cf5c');
    if (window.Match) Match.refreshPlayers();
  };
  NET.sendShapes = () => toAll({ t: 'shapes', shapes: SHAPE_T, enemies: ENEMY_T, mode: MATCH.mode });
  function removeRemote(cid) {
    const r = remotes.get(cid); if (!r) return;
    const t = r.tank;
    if (t && !t.dead) {
      t.dead = true;
      compact(tanks, x => x !== t);
      for (const b of bullets) if (b.owner === t) b.dead = true;
      msg((t.name || 'Tanque sem nome') + ' saiu da partida', '#9fb3d1');
    }
    remotes.delete(cid);
    updateBadge();
  }
  NET.onRemoteDeath = t => {
    const r = remotes.get(t.cid); if (!r) return;
    r.lastScore = t.score; r.team = t.team;
    toClient(t.cid, { t: 'dead', by: t.killerName || '???', score: t.score, level: t.level, cls: t.cls, kills: t.kills, secs: Math.floor((tick - r.born) / 60) });
    updateBadge();
  };
  // chamado no fim de cada tick da simulação do host
  NET.fxNew = [];   // explosões de drones desde a última foto: [x, y, raio, id do dono]
  NET.hostStep = () => {
    for (const d of dying) if (d.t === 1) deaths.push(d.e.id);
    if (tick % SNAP_EVERY) return;
    if (!remotes.size) { deaths = []; NET.fxNew.length = 0; return; }
    // placar e hexágonos são de cada arena: calculados uma vez por arena que tem alguém
    const lbz = {}, hxz = {};
    const lbOf = z => lbz[z] || (lbz[z] = leaderboardList(z).map(e => [e.id, e.name, Math.floor(e.score), Math.round(e.x), Math.round(e.y), e.color || 0]));
    const hxOf = z => hxz[z] || (hxz[z] = bigHexes(z).map(s => [Math.round(s.x), Math.round(s.y), s.color]));
    for (const [cid, r] of remotes) {
      const t = r.tank; if (!t) continue;
      const z = zoneIdAt(t.x), lb = lbOf(z), hx = hxOf(z);
      const hw = (r.view ? r.view.w : 1100) + 200, hh = (r.view ? r.view.h : 700) + 200;
      const inV = e => Math.abs(e.x - t.x) < hw + e.r && Math.abs(e.y - t.y) < hh + e.r;
      const k = [], sh = [], bu = [];
      for (const o of tanks) if (inV(o)) k.push([o.id, Math.round(o.x), Math.round(o.y), r2(o.angle), r1(o.vx + o.kvx), r1(o.vy + o.kvy), o.cls,
        Math.ceil(o.hp), Math.round(o.maxHp), o.level, Math.floor(o.score), r2(o.alpha), o.flash > 0 ? 1 : 0, o.prot > 0 ? 1 : 0, o.name, r1(o.r), o.hull, Array.isArray(o.tAim) ? o.tAim.map(r2) : [], o.team]);
      // inimigo: [..., maxHp, r, mira de cada elemento (torretas/lançadores)]
      for (const s of shapes) if (inV(s)) sh.push(s.E ? [s.id, -1 - s.en, Math.round(s.x), Math.round(s.y), r2(s.angle), Math.ceil(s.hp), s.flash > 0 ? 1 : 0, Math.round(s.maxHp), r1(s.r),
          s.tAim && s.E.H.slots.length ? s.tAim.map(r2) : 0]
        : [s.id, s.ti, Math.round(s.x), Math.round(s.y), r2(s.angle), Math.ceil(s.hp), s.flash > 0 ? 1 : 0]);
      for (const b of bullets) if (inV(b)) bu.push([b.id, b.owner.id, TYPE_CODE[b.type], Math.round(b.x), Math.round(b.y), r1(b.vx), r1(b.vy), r1(b.r), r2(b.angle), b.flash > 0 ? 1 : 0]);
      const snap = { t: 's', k, sh, bu, lb, hx, d: deaths };
      if (MODE().dom) snap.dm = domTeams();                                          // times dos 4 dominadores
      if (MODE().invite && tick % 60 < SNAP_EVERY) snap.ro = rosterList().map(e => [e.id, e.name, e.team]);   // jogadores e times (painel de convites)
      const fxs = NET.fxNew.filter(f => Math.abs(f[0] - t.x) < hw + f[2] && Math.abs(f[1] - t.y) < hh + f[2]);
      if (fxs.length) snap.fx = fxs;
      if (!t.dead) snap.me = { sc: Math.floor(t.score), lv: t.level, st: t.stats, cl: t.cls, pa: t.path, hu: t.hull, hp: t.hullPath, ki: t.kills, af: t.autoFire,
        q: t.net ? t.net.q : null, ms: r2(t.maxSpeed), bp: t.bonusPts || 0, am: t.admMul || 0, gd: t.god ? 1 : 0, kv: [r2(t.kvx), r2(t.kvy), r2(t.rpx), r2(t.rpy)] };
      if (ws.bufferedAmount > 512 * 1024) continue;   // rede do host engasgada: pula esta foto em vez de acumular atraso
      toClient(cid, snap);
    }
    deaths = []; NET.fxNew.length = 0;
  };
  // no cliente, os tanques do mundo são só desenhos: quem recalcula tudo é o host
  const origRefresh = refreshTanks, origApplySettings = applySettings;
  refreshTanks = function () { if (!NET.client) origRefresh(); };
  applySettings = function () { if (NET.client) MAX_LEVEL = levelCap(); else origApplySettings(); };
  // ao salvar no editor, o host manda os tanques novos para todos
  const origSave = saveClasses;
  saveClasses = function () {
    if (NET.client) {   // ADM online: as mudanças vão para o host (não mexem nos tanques salvos deste navegador)
      if (NET.admin) send({ t: 'classes', classes: exportClasses(), bodies: exportBodies(), uncapped: SETTINGS.uncapped });
      return;
    }
    origSave();
    if (NET.host) toAll({ t: 'classes', classes: exportClasses(), bodies: exportBodies(), uncapped: SETTINGS.uncapped });
  };
  // Janela minimizada / aba em segundo plano: o navegador para de desenhar quadros, mas a partida
  // online precisa continuar. Se nenhum quadro rodou há 50 ms, este relógio avança a simulação.
  // (timers comuns ficam quase parados em abas ocultas; um Worker continua batendo ~60x/s)
  const keepAlive = () => { const now = performance.now(); if ((NET.host || NET.client) && now - last > 50) simulate(now); };
  try {
    const src = 'setInterval(() => postMessage(0), 16);';
    const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
    worker.onmessage = keepAlive;
  } catch (e) {
    setInterval(keepAlive, 50);
  }

  // =========================================================
  //  CLIENTE
  // =========================================================
  const ents = { k: new Map(), sh: new Map(), bu: new Map() };
  let myId = -1, myName = '';
  // previsão do próprio tanque: o cliente move o tanque na hora e depois corrige pelo que o host diz
  let seq = 0, hist = [], pend = { x: 0, y: 0 };

  function startClient(again) {
    if (!ws || ws.readyState !== 1) return;
    if (!NET.client) {
      NET.client = true;
      // descarta o mundo local (bots/formas) — agora o mundo vem do host
      tanks.length = 0; bullets.length = 0; shapes.length = 0; dying.length = 0; respawnQueue.length = 0;
      player = null;
    }
    myName = nick();
    ws.send(JSON.stringify({ t: 'join', name: myName, again: !!again, v: GAME_VERSION }));
    setStatus('Entrando…');
  }
  function clientHandle(m) {
    if (m.t === 's') applySnap(m);
    else if (m.t === 'msg') msg(m.text, m.color);
    else if (m.t === 'banner') BANNER = { text: m.text, color: m.color, until: tick + (m.n | 0) };
    else if (m.t === 'invite') showInvite(m.from, m.fromId, m.team);
    else if (m.t === 'welcome') {
      myId = m.id;
      if (m.gm && GAME_MODES[m.gm]) GAME_MODE = m.gm;   // o modo é o do host (não muda o escolhido neste navegador)
      NET.admin = !!m.adm;
      if (Array.isArray(m.shapes)) setShapes(m.shapes, m.mode, m.enemies);
      applyClasses(m.classes);                 // não salva: os tanques do host valem só nesta partida
      if (m.bodies) applyBodies(m.bodies);
      SETTINGS.uncapped = !!m.uncapped; MAX_LEVEL = levelCap();
      const p = new Tank(myName, false);
      p.id = myId; p.team = myId; p.color = COL.player; p.st = tick;
      p.upgradeStat = i => { send({ t: 'stat', i }); return true; };
      p.setClass = id => { send({ t: 'cls', id }); };
      p.setHull = id => { send({ t: 'hull', id }); };
      player = p; ents.k.set(myId, p);
      hist = []; pend = { x: 0, y: 0 }; p.netInit = false;
      playerStart = tick;
      document.getElementById('menu').classList.add('hidden');
      msg('Conectado à partida online!', '#62dc95');
      if (m.v !== GAME_VERSION) msg(`O host está com outra versão do jogo (${m.v ? 'v' + m.v : 'antiga'}; a sua é v${GAME_VERSION}). Se algo estranhar, recarreguem a página.`, '#e8cf5c');
    }
    else if (m.t === 'dead') {
      if (!player) return;
      Object.assign(player, { dead: true, killerName: m.by, score: m.score, level: m.level, kills: m.kills });
      if (C[m.cls]) player.cls = m.cls;
      playerStart = tick - m.secs * 60;
      ents.k.delete(myId);
      compact(tanks, t => t !== player);
      onPlayerDeath();
    }
    else if (m.t === 'adm') {
      NET.admin = !!m.on;
      msg(NET.admin ? 'Você agora é ADM: T abre o editor de tanques, K sobe de nível.' : 'Você não é mais ADM.', '#e8cf5c');
    }
    else if (m.t === 'shapes') {
      const was = MATCH.mode; setShapes(m.shapes, m.mode, m.enemies);
      msg(was !== MATCH.mode ? (MATCH.mode === 'unlimited' ? 'Modo Sem limites ativado!' : 'Modo Normal ativado') : 'O host atualizou a partida', '#e8cf5c');
    }
    else if (m.t === 'classes') {
      applyClasses(m.classes);
      if (m.bodies) applyBodies(m.bodies);
      SETTINGS.uncapped = !!m.uncapped; MAX_LEVEL = levelCap();
      msg('O host atualizou os tanques', '#e8cf5c');
    }
  }
  const send = obj => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
  NET.send = send;
  function setShapes(list, mode, enemies) {
    if (mode) { MATCH.mode = mode === 'unlimited' ? 'unlimited' : 'normal'; MAX_LEVEL = levelCap(); }
    if (Array.isArray(enemies)) { ENEMY_T.length = 0; for (const o of enemies) ENEMY_T.push(normalizeEnemy(o)); }
    if (!Array.isArray(list) || !list.length) return;
    SHAPE_T.length = 0; for (const o of list) SHAPE_T.push(normalizeShape(o));
    ents.sh.clear(); shapes.length = 0;   // recria as formas com o visual novo na próxima foto
  }

  function syncMap(map, rows, make, fill) {
    const seen = new Set();
    for (const a of rows) {
      const id = a[0]; seen.add(id);
      let e = map.get(id);
      if (!e) { e = make(a); map.set(id, e); fill(e, a); e.x = e.tx; e.y = e.ty; e.angle = e.ta; }
      else fill(e, a);
      e.st = tick;
    }
    for (const id of [...map.keys()]) if (!seen.has(id) && !(map === ents.k && id === myId && player && !player.dead)) map.delete(id);
  }
  function applySnap(s) {
    // quem morreu desde a última foto vira animação de morte
    for (const id of s.d) for (const map of [ents.k, ents.sh, ents.bu]) {
      const e = map.get(id);
      if (e && e !== player) { dying.push({ e: { ...e }, t: 0 }); map.delete(id); }
    }
    syncMap(ents.k, s.k, () => ({ kind: 'tank', kick: [], alpha: 1 }), (t, a) => {
      const [id, x, y, ang, vx, vy, cls, hp, maxHp, lv, sc, al, fl, pr, name, r, hull, tAim, team] = a;
      const own = id === myId;
      t.id = id; t.team = team !== undefined ? team : id;
      if (own) { t.sx = x; t.sy = y; }
      else { t.tx = x; t.ty = y; t.tvx = vx; t.tvy = vy; t.vx = vx; t.vy = vy; }
      if (!own || C[cls] && C[cls].spin || (own && player.autoSpin)) t.ta = ang;
      else if (t.ta === undefined) t.ta = ang;
      t.cls = C[cls] ? cls : 'recruta'; t.hp = hp; t.maxHp = maxHp; t.level = lv; t.score = sc;
      t.alpha = al; if (fl) t.flash = 3; t.prot = pr ? 30 : 0; t.name = name; t.r = r;
      t.hull = BODIES[hull] ? hull : ''; t.tAim = Array.isArray(tAim) ? tAim : [];
      t.color = teamsOn() ? teamColor(t.team) : own ? COL.player : COL.enemy;
    });
    syncMap(ents.sh, s.sh, a => {
      if (a[1] < 0) {   // inimigo das arenas
        const E = ENEMY_T[-1 - a[1]] || ENEMY_T[0];
        return { kind: 'shape', ti: -1, en: -1 - a[1], E, sides: E.sides, color: E.color, r: a[8] || E.r, maxHp: a[7] || E.hp, fade: 1, flash: 0, kick: [] };
      }
      const T = SHAPE_T[a[1]] || SHAPE_T[0];
      return { kind: 'shape', ti: a[1], sides: T.sides, color: T.color, r: T.r, maxHp: T.hp * zoneAt(a[2]).hp, fade: 1, flash: 0 };
    }, (e, a) => {
      e.id = a[0]; e.tx = a[2]; e.ty = a[3]; e.ta = a[4]; e.hp = a[5]; if (a[6]) e.flash = 3;
      if (e.E) { e.maxHp = a[7] || e.maxHp; e.r = a[8] || e.r; e.tta = Array.isArray(a[9]) ? a[9] : null; if (e.tta && (!e.tAim || e.tAim.length !== e.tta.length)) e.tAim = e.tta.slice(); }
    });
    // projéteis e drones de inimigos ficam com a cor do inimigo que atirou (como no host)
    syncMap(ents.bu, s.bu, a => ({ kind: 'bullet', type: CODE_TYPE[a[2]], owner: { alpha: 1 }, flash: 0,
      color: teamsOn() && ents.k.get(a[1]) ? ents.k.get(a[1]).color : a[1] === myId ? COL.player : (ents.sh.get(a[1]) && ents.sh.get(a[1]).E ? ents.sh.get(a[1]).color : COL.enemy) }), (e, a) => {
      e.id = a[0]; e.tx = a[3]; e.ty = a[4]; e.tvx = a[5]; e.tvy = a[6]; e.r = a[7]; e.ta = a[8]; if (a[9]) e.flash = 3;
    });
    if (s.me && player && !player.dead) {
      player.score = s.me.sc; player.level = s.me.lv; player.stats = s.me.st; player.path = s.me.pa; player.kills = s.me.ki;
      player.bonusPts = s.me.bp || 0; player.admMul = s.me.am || null; player.god = !!s.me.gd;   // painel ADM (pontos extras e multiplicadores)
      if (C[s.me.cl]) player.cls = s.me.cl;
      if (BODIES[s.me.hu]) player.hull = s.me.hu;
      if (Array.isArray(s.me.hp)) player.hullPath = s.me.hp;
      reconcile(s.me);
    }
    if (s.fx) for (const [x, y, r, own] of s.fx) fx.push({ x, y, r, t: 0, color: own === myId ? COL.player : COL.enemy });
    NET.lb = s.lb.map(([id, name, score, x, y, color]) => ({ id, name, score, x, y, color: color || undefined }));
    if (s.dm) NET.dom = s.dm;
    if (s.ro) NET.roster = s.ro.map(([id, name, team]) => ({ id, name, team }));
    NET.hexes = s.hx;
    tanks.length = 0; for (const t of ents.k.values()) tanks.push(t);
    shapes.length = 0; for (const e of ents.sh.values()) shapes.push(e);
    bullets.length = 0; for (const e of ents.bu.values()) bullets.push(e);
  }
  // compara a posição que o host calculou (para o comando nº q) com a que este cliente previu
  // para o mesmo comando, e corrige a diferença aos poucos
  function reconcile(me) {
    const p = player;
    if (me.ms) p.maxSpeed = me.ms;
    if (me.kv) { p.kvx = me.kv[0]; p.kvy = me.kv[1]; p.rpx = me.kv[2]; p.rpy = me.kv[3]; }
    if (p.sx === undefined) return;
    if (!p.netInit || me.q == null) {
      p.x = p.sx; p.y = p.sy; pend = { x: 0, y: 0 }; hist = []; p.netInit = me.q != null; return;
    }
    while (hist.length && hist[0].q < me.q) hist.shift();
    const h = hist[0]; if (!h || h.q !== me.q) return;
    const ex = p.sx - h.x, ey = p.sy - h.y;
    for (const e of hist) { e.x += ex; e.y += ey; }
    pend.x += ex; pend.y += ey;
    if (pend.x * pend.x + pend.y * pend.y > 350 * 350) { p.x += pend.x; p.y += pend.y; pend = { x: 0, y: 0 }; }
  }
  // mesmo movimento do tankUpdate do host (sem colisões: essas chegam pela correção)
  function predictMove(p) {
    const m = Math.hypot(p.ix, p.iy); let ix = 0, iy = 0; if (m > 0.01) { ix = p.ix / m; iy = p.iy / m; }
    const drag = moveDragFor(p.level), acc = (p.maxSpeed || 4) * (1 - drag);
    p.mvx = (p.mvx || 0) * drag + ix * acc; p.mvy = (p.mvy || 0) * drag + iy * acc;
    p.kvx += p.rpx * RECOIL_RAMP; p.kvy += p.rpy * RECOIL_RAMP;
    p.rpx *= 1 - RECOIL_RAMP; p.rpy *= 1 - RECOIL_RAMP;
    p.kvx *= RECOIL_DRAG; p.kvy *= RECOIL_DRAG;
    const cx = pend.x * 0.15, cy = pend.y * 0.15; pend.x -= cx; pend.y -= cy;
    p.vx = p.mvx + p.kvx; p.vy = p.mvy + p.kvy;
    const zi = zoneIdAt(p.x);   // limites da arena (e barreiras) como no host
    p.x += p.vx + cx; p.y += p.vy + cy;
    confine(p, zi);
  }
  // chamado no lugar da simulação, 60x por segundo
  NET.clientStep = () => {
    tick++;
    for (const m of msgs) m.t--;
    compact(msgs, m => m.t > 0);
    compact(dying, d => ++d.t < 12);
    for (const f of fx) f.t++;
    compact(fx, f => f.t < FX_T);
    if (player && !player.dead) {
      const spin = C[player.cls] && C[player.cls].spin;
      const keepAngle = player.angle;
      playerInput(player);
      if (spin || player.autoSpin) player.angle = keepAngle;
      if (player.netInit) predictMove(player);
      statQueueStep(player);   // fila de atributos (M + número)
      seq++;
      hist.push({ q: seq, x: player.x + pend.x, y: player.y + pend.y });
      if (hist.length > 180) hist.shift();
      send({ t: 'in', q: seq, a: r2(player.angle), ix: player.ix, iy: player.iy, ax: Math.round(player.aimX), ay: Math.round(player.aimY),
        f: player.fire ? 1 : 0, r: player.repel ? 1 : 0, af: player.autoFire ? 1 : 0, as: player.autoSpin ? 1 : 0, to: player.turretsOff ? 1 : 0,
        vw: Math.round(W / 2 / cam.s), vh: Math.round(H / 2 / cam.s) });
    }
    // suaviza: anda na direção da posição prevista (última foto + velocidade × tempo)
    for (const map of [ents.k, ents.sh, ents.bu]) for (const e of map.values()) {
      if (e === player) {
        if (e.ta !== undefined && ((C[e.cls] && C[e.cls].spin) || player.autoSpin)) e.angle += angDiff(e.angle, e.ta) * 0.45;
        if (e.flash > 0) e.flash--;
        continue;
      }
      if (e.tx === undefined) continue;
      const dt = Math.min(6, tick - e.st);
      const px = e.tx + (e.tvx || 0) * dt, py = e.ty + (e.tvy || 0) * dt;
      e.x += (px - e.x) * 0.45; e.y += (py - e.y) * 0.45;
      const ownAim = e === player && !(C[e.cls] && C[e.cls].spin) && !player.autoSpin;
      if (!ownAim && e.ta !== undefined) e.angle += angDiff(e.angle, e.ta) * 0.45;
      if (e.tta && e.tAim) for (let i = 0; i < e.tta.length; i++) e.tAim[i] += angDiff(e.tAim[i], e.tta[i]) * 0.45;   // miras dos elementos dos inimigos
      if (e.flash > 0) e.flash--;
    }
  };

  // botões que mudam de comportamento no cliente
  const play = document.getElementById('play'), origPlay = play.onclick;
  play.onclick = () => { if (NET.client) startClient(true); else origPlay(); };   // cliente: renasce na partida do host
  if (window.Editor) {
    const origOpen = Editor.open;
    Editor.open = () => { if (NET.client && !NET.admin) msg('Numa partida online, só o host e os ADMs podem editar os tanques.', '#e8cf5c'); else origOpen(); };
    const b2 = document.getElementById('openEditor2'); if (b2) b2.onclick = Editor.open;
    const b1 = document.getElementById('openEditor'); if (b1) b1.onclick = Editor.open;
  }

  connect();
})();
