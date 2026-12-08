'use strict';
/* =========================================================
   CONFIGURAR PARTIDA — formas (XP, raridade, vida…), velocidade de spawn,
   bots e ADMs (quem pode usar o editor de tanques numa partida online).
   Usa as globais do jogo (pasta game/) (SHAPE_T, MATCH, applyMatch, saveMatch, DEFAULT_SHAPES,
   BOTS_ON, setBots, paused, NET) e o visual do editor (classes .ed-*).
   ========================================================= */
(() => {
  const css = `
  #match{z-index:10;padding:0}
  #match .ed{position:fixed;inset:0;background:#1a2030;color:#dfe6f2;display:flex;flex-direction:column;text-align:left}
  #match .ed-body{grid-template-columns:240px minmax(0,1fr) 360px}
  .mt-item{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;cursor:pointer;font-size:14px}
  .mt-item:hover{background:#2a3347}.mt-item.sel{background:#3db4e6;color:#0b1520}
  .mt-item canvas{flex:none}
  .mt-item small{display:block;opacity:.75;font-size:11px}
  .mt-form{overflow:auto;padding:8px 20px 20px}
  .mt-prev{display:flex;align-items:center;gap:18px;margin:6px 0 4px}
  .mt-pct{font-size:12px;opacity:.75;min-width:70px;text-align:right}
  .mt-side{border-left:2px solid #2f3a52;overflow:auto;padding:4px 16px 16px;background:#1f2636}
  .mt-player{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:#232b3d;margin:4px 0;font-size:14px}
  .mt-player span{flex:1}
  @media (max-width:900px){ #match .ed-body{grid-template-columns:1fr;overflow:auto} #match .ed-list,#match .mt-side{border:none;border-top:2px solid #2f3a52} }
  #match input[type=color]{width:60px;height:30px;padding:0 2px;border:2px solid #2f3a52;border-radius:6px;background:#141923}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // raridade = peso relativo no sorteio
  const RARITY = [[0, 'Nunca'], [0.5, 'Lendária'], [1.5, 'Épica'], [4, 'Muito rara'], [12, 'Rara'], [25, 'Incomum'], [45, 'Comum'], [100, 'Muito comum']];
  const FIELDS = [
    ['name', 'Nome', 'text'],
    ['color', 'Cor', 'color'],
    ['sides', 'Lados', 'num', 3, 12, 1],
    ['r', 'Tamanho (raio)', 'num', 5, 300, 1],
    ['hp', 'Vida', 'num', 1, 1e6, 1],
    ['xp', 'XP ao destruir', 'num', 0, 1e7, 1],
    ['touch', 'Dano ao encostar (por tick)', 'num', 0, 100, 0.05],
    ['res', 'Resistência a projéteis', 'num', 0, 1000, 0.5],
    ['w', 'Raridade no campo (peso)', 'rarity'],
    ['wn', 'Raridade no ninho, centro (peso)', 'rarity'],
    ['max', 'Máximo ao mesmo tempo (0 = sem limite)', 'num', 0, 5000, 1],
    ['boss', 'Chefe (pesado, aparece no minimapa)', 'check'],
  ];

  const root = document.createElement('div');
  root.id = 'match'; root.className = 'overlay hidden';
  root.innerHTML = `<div class="ed">
    <div class="ed-head">
      <h2>Configurar partida</h2>
      <button class="ed-btn" id="mtEnemies">Inimigos das arenas (I)</button>
      <button class="ed-btn dang" id="mtDefaults">Restaurar formas padrão</button>
      <button class="ed-btn" id="mtClose">Fechar (Esc)</button>
    </div>
    <div class="ed-body">
      <div class="ed-list">
        <div class="ed-group">Formas</div>
        <div id="mtList"></div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
          <button class="ed-btn" id="mtNew">+ Nova forma</button>
          <button class="ed-btn" id="mtDup">Duplicar</button>
          <button class="ed-btn dang" id="mtDel">Excluir</button>
        </div>
      </div>
      <div class="mt-form" id="mtForm"></div>
      <div class="mt-side">
        <h3>Modo de partida</h3>
        <div class="ed-row"><label>Modo</label><select id="mtMode"><option value="normal">Normal</option><option value="unlimited">Sem limites</option></select></div>
        <div class="ed-hint" id="mtModeHint"></div>
        <h3>Spawn das formas</h3>
        <div class="ed-row"><label>Máximo de formas no mapa</label><input type="number" id="mtMax" min="0" max="5000" step="10"></div>
        <div class="ed-row"><label>Formas que surgem por segundo</label><input type="number" id="mtRate" min="0" max="600" step="1"></div>
        <div class="ed-hint">Padrão: 480 formas, 20 por segundo. Formas destruídas voltam nessa velocidade até o mapa encher.</div>
        <h3>Inimigos</h3>
        <div class="ed-row"><label><input type="checkbox" id="mtEnemiesOn"> Inimigos nas arenas</label></div>
        <div class="ed-hint">Desligado: as arenas de nível ficam só com formas (os inimigos somem ao aplicar).</div>
        <h3>Bots</h3>
        <div class="ed-row"><label><input type="checkbox" id="mtBots"> Bots na partida</label></div>
        <div class="ed-row"><label>Quantidade de bots</label><input type="number" id="mtBotCount" min="0" max="80" step="1"></div>
        <div class="ed-row"><label>Bônus por nível, composto (0,007 = +0,7%)</label><input type="number" id="mtBoost" min="0" max="0.05" step="0.001"></div>
        <div class="ed-hint">Cada nível multiplica vida, dano de corpo, penetração e dano por (1 + bônus). 0,007 dobra a cada 100 níveis
          (nv 100 = 2×, 200 = 4×, 500 = 32×). A força dos inimigos das arenas acompanha este valor. 0 desliga.</div>
        <div class="ed-hint">Cada bot tem uma personalidade: <b>Tryhard</b> (caça quem tem pontuação parecida ou maior),
          <b>Casual</b> (farma e briga às vezes), <b>Farmer</b> (só farma; foge e revida), <b>Oportunista</b> (persegue quem está
          com pouca vida) e <b>Aríete</b> (bate de corpo). Os bots preferem quem tem pontos perto dos deles e
          quase sempre deixam em paz quem está bem abaixo, a não ser que levem tiro.</div>
        <h3>Jogadores e ADMs</h3>
        <div class="ed-hint">Um ADM pode abrir o editor de tanques (T) e usar o ganho de XP (K). As mudanças dele valem para todos.</div>
        <div id="mtPlayers"></div>
        <h3>Atalhos</h3>
        <div class="ed-hint" style="line-height:1.7"><kbd>P</kbd> esta tela (host) · <kbd>T</kbd> editor de tanques · <kbd>I</kbd> editor de inimigos<br>
          <kbd>K</kbd> sobe 1 nível (<kbd>Shift</kbd>+<kbd>K</kbd> = 5) · <kbd>O</kbd> autodestruição</div>
      </div>
    </div>
    <div class="ed-foot">
      <div class="ed-status" id="mtStatus"></div>
      <button class="ed-btn" id="mtCancel">Descartar alterações</button>
      <button class="ed-btn pri" id="mtSave">Aplicar</button>
    </div>
  </div>`;
  document.body.appendChild(root);

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  let draft = null, sel = 0, dirty = false, isOpen = false, wasPaused = false;

  function status(t, color = '#dfe6f2') { $('mtStatus').innerHTML = `<span style="color:${color}">${esc(t)}</span>`; }
  function drawShape(cv, T, size) {
    const dpr = window.devicePixelRatio || 1;
    cv.width = size * dpr; cv.height = size * dpr; cv.style.width = cv.style.height = size + 'px';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = size * 0.36; c.beginPath();
    for (let i = 0; i < T.sides; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / T.sides;
      i ? c.lineTo(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r) : c.moveTo(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    }
    c.closePath(); c.fillStyle = T.color; c.fill();
    c.lineWidth = Math.max(2, size / 14); c.lineJoin = 'round'; c.strokeStyle = shade(T.color, -0.38); c.stroke();
  }
  const sum = k => draft.shapes.reduce((a, T) => a + T[k], 0);
  const pct = (T, k) => { const s = sum(k); return s > 0 && T[k] > 0 ? (T[k] / s * 100) : 0; };
  const fmtPct = v => v === 0 ? '—' : v < 1 ? v.toFixed(2) + '%' : v.toFixed(1) + '%';

  function renderList() {
    const el = $('mtList'); el.innerHTML = '';
    draft.shapes.forEach((T, i) => {
      const d = document.createElement('div');
      d.className = 'mt-item' + (i === sel ? ' sel' : '');
      const cv = document.createElement('canvas'); drawShape(cv, T, 34);
      const info = document.createElement('div');
      info.innerHTML = `${esc(T.name)}<small>${T.xp} XP · campo ${fmtPct(pct(T, 'w'))} · ninho ${fmtPct(pct(T, 'wn'))}</small>`;
      d.append(cv, info);
      d.onclick = () => { sel = i; renderList(); renderForm(); };
      el.appendChild(d);
    });
  }
  function renderForm() {
    const T = draft.shapes[sel], f = $('mtForm');
    if (!T) { f.innerHTML = '<div class="ed-hint" style="margin-top:20px">Nenhuma forma. Clique em “+ Nova forma”.</div>'; return; }
    const row = (label, inner, extra = '') => `<div class="ed-row"><label>${label}</label>${inner}${extra}</div>`;
    f.innerHTML = `<div class="mt-prev"><canvas id="mtPrev"></canvas><div><h3 style="margin:0" id="mtTitle">${esc(T.name)}</h3>
      <div class="ed-hint" id="mtSub">Vale ${T.xp} XP · ${T.hp} de vida</div></div></div>` + FIELDS.map(([k, label, kind, a, b, s]) => {
      if (kind === 'text') return row(label, `<input type="text" data-k="${k}" maxlength="24" value="${esc(T[k])}">`);
      if (kind === 'color') return row(label, `<input type="color" data-k="${k}" value="${T[k]}">`);
      if (kind === 'check') return row(`<input type="checkbox" data-k="${k}" ${T[k] ? 'checked' : ''}>${label}`, '');
      if (kind === 'rarity')   // peso exato (0 = nunca); a % ao lado é a chance real comparada com as outras formas
        return row(label, `<input type="number" data-k="${k}" min="0" max="10000" step="0.01" value="${T[k]}">`, `<span class="mt-pct" data-pct="${k}">${fmtPct(pct(T, k))}</span>`);
      return row(label, `<input type="number" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${T[k]}">`);
    }).join('') + `<div class="ed-hint" style="margin-top:8px">Raridade = peso no sorteio (0 = nunca aparece). A porcentagem é a chance de cada forma nova ser deste tipo
      (comparando com as outras formas do mesmo lugar). 12% das formas nascem no ninho, no centro do mapa.</div>`;
    drawShape($('mtPrev'), T, 90);
    f.querySelectorAll('[data-k]').forEach(el => el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'color' ? 'change' : 'input', () => {
      const k = el.dataset.k;
      if (el.type === 'checkbox') T[k] = el.checked;
      else if (el.type === 'number' || el.tagName === 'SELECT') { const v = parseFloat(el.value); if (!Number.isFinite(v)) return; T[k] = v; }
      else T[k] = el.value;
      Object.assign(T, normalizeShape(T));
      dirty = true; status('Alterações não aplicadas.', '#e8cf5c');
      renderList();
      if (k === 'color' || k === 'sides') drawShape($('mtPrev'), T, 90);
      $('mtTitle').textContent = T.name; $('mtSub').textContent = `Vale ${T.xp} XP · ${T.hp} de vida`;
      f.querySelectorAll('[data-pct]').forEach(s => { s.textContent = fmtPct(pct(T, s.dataset.pct)); });
    }));
  }
  const MODE_HINT = {
    normal: 'Atributos até 7 cada, nível até 45 (ou o limite do editor de tanques).',
    unlimited: `Sem teto nos atributos nem nos pontos, e nível até ${UNCAPPED_MAX_LEVEL}. Continua ganhando 1 ponto a cada 3 níveis depois do 45. ` +
      'Acima de 7, Velocidade do projétil e Velocidade crescem pela metade (senão os tiros atravessariam os alvos sem colidir).',
  };
  function renderSide() {
    $('mtMode').value = draft.mode; $('mtModeHint').textContent = MODE_HINT[draft.mode];
    $('mtMax').value = draft.maxShapes; $('mtRate').value = draft.spawnRate;
    $('mtEnemiesOn').checked = draft.enemiesOn !== false; $('mtBots').checked = BOTS_ON; $('mtBotCount').value = draft.botCount; $('mtBoost').value = draft.levelGrowth;
    renderPlayers();
  }
  function renderPlayers() {
    const el = $('mtPlayers'); if (!el) return;
    if (!NET.host) { el.innerHTML = '<div class="ed-hint" style="margin-top:6px">Hospede uma partida online para ver os jogadores e dar ADM.</div>'; return; }
    const list = NET.players ? NET.players() : [];
    if (!list.length) { el.innerHTML = '<div class="ed-hint" style="margin-top:6px">Nenhum jogador conectado ainda.</div>'; return; }
    el.innerHTML = list.map(p => `<div class="mt-player"><span>${esc(p.name || 'Tanque sem nome')}${p.alive ? '' : ' <small>(morto)</small>'}</span>
      <label><input type="checkbox" data-cid="${p.cid}" ${p.admin ? 'checked' : ''}> ADM</label></div>`).join('');
    el.querySelectorAll('[data-cid]').forEach(cb => cb.onchange = () => NET.setAdmin(+cb.dataset.cid, cb.checked));
  }
  $('mtMax').addEventListener('input', () => { const v = parseFloat($('mtMax').value); if (Number.isFinite(v)) { draft.maxShapes = v; dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); } });
  $('mtRate').addEventListener('input', () => { const v = parseFloat($('mtRate').value); if (Number.isFinite(v)) { draft.spawnRate = v; dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); } });
  $('mtMode').onchange = () => { draft.mode = $('mtMode').value; $('mtModeHint').textContent = MODE_HINT[draft.mode]; dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); };
  $('mtBoost').addEventListener('input', () => { const v = parseFloat($('mtBoost').value); if (Number.isFinite(v)) { draft.levelGrowth = Math.min(0.05, Math.max(0, v)); dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); } });
  $('mtBotCount').addEventListener('input', () => { const v = parseFloat($('mtBotCount').value); if (Number.isFinite(v)) { draft.botCount = v; dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); } });
  $('mtEnemiesOn').onchange = () => { draft.enemiesOn = $('mtEnemiesOn').checked; dirty = true; status('Alterações não aplicadas.', '#e8cf5c'); };
  $('mtBots').onchange = () => { setBots($('mtBots').checked); const b = $('botsOn'); if (b) b.checked = BOTS_ON; status($('mtBots').checked ? 'Bots ligados.' : 'Bots desligados.', '#62dc95'); };

  $('mtNew').onclick = () => {
    draft.shapes.push(normalizeShape({ name: 'Nova forma', sides: 7, r: 26, hp: 60, xp: 60, res: 10, touch: 0.4, color: '#5ad1e0', w: 12, wn: 0 }));
    sel = draft.shapes.length - 1; dirty = true; renderList(); renderForm(); status('Forma criada — clique em Aplicar para valer no jogo.', '#e8cf5c');
  };
  $('mtDup').onclick = () => {
    const T = draft.shapes[sel]; if (!T) return;
    draft.shapes.splice(sel + 1, 0, { ...T, name: (T.name + ' (cópia)').slice(0, 24) }); sel++; dirty = true; renderList(); renderForm();
  };
  $('mtDel').onclick = () => {
    if (!draft.shapes[sel]) return;
    if (draft.shapes.length <= 1) { status('A partida precisa de pelo menos uma forma.', '#ee6b5a'); return; }
    draft.shapes.splice(sel, 1); sel = Math.max(0, sel - 1); dirty = true; renderList(); renderForm();
    status('Forma excluída — clique em Aplicar para valer no jogo.', '#e8cf5c');
  };
  $('mtDefaults').onclick = () => {
    if (!confirm('Voltar todas as formas ao padrão do jogo? (spawn e bots não mudam)')) return;
    draft.shapes = DEFAULT_SHAPES.map(T => ({ ...T })); sel = 0; dirty = true; renderList(); renderForm();
    status('Formas padrão restauradas — clique em Aplicar.', '#e8cf5c');
  };
  function apply() {
    const modeChanged = draft.mode !== MATCH.mode;
    applyMatch(draft); saveMatch(); syncBots();
    if (modeChanged) msg(MATCH.mode === 'unlimited' ? 'Modo Sem limites ativado!' : 'Modo Normal ativado', '#e8cf5c');
    if (NET.host && NET.sendShapes) NET.sendShapes();
    draft = matchData(); dirty = false;
    renderList(); renderForm(); renderSide();
    status('Aplicado! As formas já valem no jogo.', '#62dc95');
  }
  $('mtSave').onclick = apply;
  $('mtCancel').onclick = () => { draft = matchData(); sel = Math.min(sel, draft.shapes.length - 1); dirty = false; renderList(); renderForm(); renderSide(); status('Alterações descartadas.'); };

  function open() {
    if (isOpen) return;
    if (NET.client) { msg('Só o host pode configurar a partida.', '#e8cf5c'); return; }
    if (window.Editor && Editor.isOpen && Editor.isOpen()) return;
    isOpen = true; wasPaused = paused;
    if (!NET.host) paused = true;   // hospedando, o jogo continua para os outros
    for (const k in keys) keys[k] = false; mouse.down = mouse.right = false;
    draft = matchData(); sel = Math.min(sel, draft.shapes.length - 1); dirty = false;
    root.classList.remove('hidden');
    renderList(); renderForm(); renderSide();
    status('Mude as formas e clique em Aplicar. Spawn e bots: ' + (NET.host ? 'valem para a partida online.' : 'valem para esta partida.'));
  }
  function close() {
    if (dirty && !confirm('Aplicar as alterações antes de fechar?\n\nOK = aplicar · Cancelar = descartar')) dirty = false;
    else if (dirty) apply();
    isOpen = false; root.classList.add('hidden');
    paused = wasPaused;
  }
  $('mtClose').onclick = close;
  $('mtEnemies').onclick = () => { if (window.EnemyEditor) EnemyEditor.open(); };
  addEventListener('keydown', e => { if (isOpen && e.key === 'Escape') close(); });

  // botão no menu
  const btn = document.createElement('button');
  btn.className = 'alt'; btn.id = 'openMatch'; btn.textContent = 'Configurar partida';
  btn.onclick = open;
  const anchor = document.getElementById('openEditor');
  if (anchor) anchor.after(' ', btn);

  window.Match = { open, close, isOpen: () => isOpen, refreshPlayers: () => { if (isOpen) renderPlayers(); } };
})();
