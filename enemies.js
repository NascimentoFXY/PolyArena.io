'use strict';
/* =========================================================
   EDITOR DE INIMIGOS — os "guardiões" das arenas de nível.
   Formato do corpo, canos (periféricos), comportamento, velocidade, raridade e atributos.
   Os valores são os da Arena 1; cada arena seguinte multiplica vida, dano, tamanho, velocidade,
   XP e agressividade (ARENA_CFG.enemyHp / enemyDmg / enemySize... em game/arenas.js).
   Raridade 'w' = peso no sorteio: chance = w / soma dos w dos inimigos liberados naquela arena.
   Usa as globais do jogo (pasta game/) (ENEMY_T, DEFAULT_ENEMIES, normalizeEnemy, ENEMY_BEHAVIORS, ARENA_CFG, zoneById,
   applyMatch, matchData, saveMatch, drawEnemyBody, NET, paused) e o visual do editor (classes .ed-*).
   ========================================================= */
(() => {
  const css = `
  #enemyEd{z-index:10;padding:0}
  #enemyEd .ed{position:fixed;inset:0;background:#1a2030;color:#dfe6f2;display:flex;flex-direction:column;text-align:left}
  #enemyEd .ed-body{grid-template-columns:240px minmax(0,1fr) 380px}
  #enemyEd .mt-item{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;cursor:pointer;font-size:14px}
  #enemyEd .mt-item:hover{background:#2a3347}#enemyEd .mt-item.sel{background:#3db4e6;color:#0b1520}
  #enemyEd .mt-item small{display:block;opacity:.75;font-size:11px}
  #enemyEd .en-center{display:flex;flex-direction:column;min-height:0;min-width:0}
  #enemyEd .en-prev{position:relative;flex:0 0 46%;border-bottom:2px solid #2f3a52;min-height:180px}
  #enemyEd .en-prev canvas{position:absolute;inset:0;width:100%;height:100%}
  #enemyEd .en-form{flex:1;overflow:auto;padding:4px 20px 20px}
  #enemyEd .en-side{border-left:2px solid #2f3a52;overflow:auto;padding:4px 16px 16px;background:#1f2636}
  #enemyEd table{border-collapse:collapse;font-size:12px;width:100%;margin-top:4px}
  #enemyEd td,#enemyEd th{padding:3px 5px;border-bottom:1px solid #2f3a52;text-align:right}
  #enemyEd th:first-child,#enemyEd td:first-child{text-align:left}
  #enemyEd input[type=color]{width:60px;height:30px;padding:0 2px;border:2px solid #2f3a52;border-radius:6px;background:#141923}
  @media (max-width:900px){ #enemyEd .ed-body{grid-template-columns:1fr;overflow:auto} }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // chance real (%) de um inimigo novo da arena 'a' ser este (horda não sorteia torre/guarda/passivo)
  // usa o peso real da arena (w ^ ARENA_CFG.rarePow): raros ficam mais comuns nas arenas fundas
  const chanceIn = (E, a) => {
    const tot = draft.reduce((s, o) => s + enemyWeight(o, a), 0);
    return tot > 0 ? enemyWeight(E, a) / tot * 100 : 0;
  };
  const pctTxt = v => v === 0 ? '0%' : v < 1 ? v.toFixed(2) + '%' : v.toFixed(1) + '%';
  const chanceText = E => `Chance: ${pctTxt(chanceIn(E, E.from))} na Arena ${E.from} · ${pctTxt(chanceIn(E, Math.max(10, E.from)))} na Arena ${Math.max(10, E.from)}`;
  const SIDES = [[0, 'Círculo'], [3, 'Triângulo'], [4, 'Quadrado'], [5, 'Pentágono'], [6, 'Hexágono'], [7, 'Heptágono'], [8, 'Octógono'], [10, 'Decágono'], [12, 'Dodecágono']];
  // [chave, rótulo, tipo, min, max, passo, mostrar só para estes comportamentos]
  const FIELDS = [
    ['h', 'Identidade'],
    ['name', 'Nome', 'text'],
    ['color', 'Cor', 'color'],
    ['sides', 'Formato do corpo', 'select', SIDES],
    ['r', 'Tamanho (raio)', 'num', 8, 400, 1],
    ['spikes', 'Espinhos em volta (girando)', 'check'],
    ['core', 'Miolo escuro', 'check'],
    ['h', 'Comportamento'],
    ['behavior', 'Comportamento', 'select', ENEMY_BEHAVIORS],
    ['speed', 'Velocidade (0 = parado; tanque ≈ 4,4)', 'num', 0, 12, 0.1],
    ['aggro', 'Distância em que nota um tanque', 'num', 100, 5000, 10],
    ['pref', 'Distância que mantém do alvo', 'num', 0, 3000, 10, 'shooter guard'],
    ['leash', 'Quanto se afasta de onde nasceu', 'num', 100, 6000, 10, 'guard'],
    ['turn', 'Velocidade de giro (mira)', 'num', 0.005, 1, 0.005],
    ['h', 'Atributos (na Arena 1)'],
    ['hp', 'Vida', 'num', 1, 1e8, 10],
    ['touch', 'Dano ao encostar (por tick)', 'num', 0, 1000, 0.1],
    ['res', 'Resistência a projéteis', 'num', 0, 1000, 0.5],
    ['reload', 'Tempo de recarga dos canos ×', 'num', 0.1, 20, 0.05],
    ['dmg', 'Dano dos tiros ×', 'num', 0, 100, 0.05],
    ['pen', 'Penetração dos tiros ×', 'num', 0, 100, 0.05],
    ['bspeed', 'Velocidade dos tiros ×', 'num', 0.1, 5, 0.05],
    ['maxDrones', 'Máx. de drones (canos do tipo Drone)', 'num', 0, 60, 1],
    ['h', 'Aparição'],
    ['xp', 'XP ao destruir (na Arena 1)', 'num', 0, 1e9, 10],
    ['w', 'Raridade', 'rarity'],
    ['from', 'Aparece a partir da arena', 'num', 1, 9999, 1],
  ];
  const BFIELDS = [
    ['type', 'Tipo de disparo', 'select', [['bullet', 'Projétil'], ['trap', 'Armadilha'], ['drone', 'Drone (limite: Máx. de drones)']]],
    ['shape', 'Formato do cano', 'select', [['rect', 'Reto'], ['flare', 'Cônico']]],
    ['a', 'Ângulo (°)', 'deg'],
    ['x', 'Deslocamento lateral', 'num', -3, 3, 0.05],
    ['len', 'Comprimento', 'num', 0.3, 5, 0.05],
    ['w', 'Largura', 'num', 0.1, 3, 0.05],
    ['w0', 'Largura no começo × (junto do corpo)', 'num', 0, 4, 0.05],
    ['w1', 'Largura no fim × (ponta)', 'num', 0, 4, 0.05],
    ['reload', 'Recarga ×', 'num', 0.05, 20, 0.05],
    ['dmg', 'Dano ×', 'num', 0, 20, 0.05],
    ['pen', 'Penetração ×', 'num', 0, 20, 0.05],
    ['speed', 'Velocidade do tiro ×', 'num', 0.05, 6, 0.05],
    ['delay', 'Atraso no ciclo (0–1)', 'num', 0, 1, 0.05],
    ['rep', 'Cópias em volta (espelhamento radial)', 'num', 1, 32, 1],
    ['stagger', 'Alternar disparos das cópias', 'check'],
  ];
  // elementos do corpo (mesmos dos corpos dos tanques + lançador). [chave, rótulo, tipo, min, max, passo, só para estes tipos]
  const KIND_NAMES = { turret: 'Torreta', hangar: 'Hangar de drones', aura: 'Aura', heal: 'Cura', launcher: 'Lançador' };
  const PF = [
    ['kind', 'Tipo de elemento', 'select', Object.entries(KIND_NAMES)],
    ['x', 'Posição: frente (+) / trás (−)', 'num', -4, 4, 0.05],
    ['y', 'Posição: lado', 'num', -4, 4, 0.05],
    ['size', 'Tamanho da base', 'num', 0.1, 2, 0.05],
    ['rot', 'Ângulo (°)', 'deg'],
    ['rep', 'Cópias em volta do centro', 'num', 1, 16, 1],
    ['aim', 'Mira', 'select', [['auto', 'Automática (mira no alvo)'], ['mouse', 'Fixa: aponta para a frente do inimigo (+ ângulo)'], ['spin', 'Gira sem parar']], 0, 0, 'turret launcher'],
    ['gun', 'Disparo', 'select', [['bullet', 'Projétil'], ['trap', 'Armadilha']], 0, 0, 'turret'],
    ['n', 'Canos lado a lado', 'num', 1, 5, 1, 'turret'],
    ['len', 'Comprimento do cano', 'num', 0.3, 4, 0.05, 'turret launcher'],
    ['w', 'Largura do cano', 'num', 0.1, 2, 0.02, 'turret launcher'],
    ['w0', 'Largura no começo × (cano: junto da base · hangar: atrás)', 'num', 0, 4, 0.05, 'turret hangar launcher'],
    ['w1', 'Largura no fim × (cano: ponta · hangar: frente)', 'num', 0, 4, 0.05, 'turret hangar launcher'],
    ['reload', 'Tempo de recarga ×', 'num', 0.1, 20, 0.05, 'turret hangar'],
    ['dmg', 'Dano ×', 'num', 0, 20, 0.05, 'turret hangar'],
    ['pen', 'Penetração ×', 'num', 0, 20, 0.05, 'turret'],
    ['speed', 'Velocidade do tiro ×', 'num', 0.1, 6, 0.05, 'turret'],
    ['drones', 'Drones (por cópia)', 'num', 0, 40, 1, 'hangar'],
    ['power', 'Força (aura: dano · cura: 1 ≈ 2,4% da vida/s)', 'num', 0, 20, 0.05, 'aura heal'],
    ['range', 'Raio da aura (× raio do inimigo)', 'num', 0.5, 8, 0.1, 'aura'],
    ['spawn', 'Inimigos que ele lança', 'spawn', 0, 0, 0, 'launcher'],
    ['reload', 'Segundos entre lançamentos', 'num', 0.3, 60, 0.1, 'launcher'],
    ['max', 'Máximo de lançados vivos (por cópia)', 'num', 1, 30, 1, 'launcher'],
    ['speed', 'Força do lançamento', 'num', 0, 40, 0.5, 'launcher'],
    ['xp', 'XP dos lançados (fração do normal)', 'num', 0, 1, 0.05, 'launcher'],
  ];
  const KIND_HINT = {
    turret: 'Torreta: base redonda com canos; na mira automática segue o alvo do inimigo sozinha.',
    hangar: 'Hangar: solta drones que perseguem o alvo do inimigo (sem alvo, ficam rodeando). Com larguras iguais é um quadrado; mude a do começo (atrás) ou a do fim (frente) para virar um trapézio.',
    aura: 'Aura: fere tanques, drones e armadilhas dentro do raio. Cresce com o dano da arena.',
    heal: 'Cura: recupera a vida do inimigo o tempo todo.',
    launcher: 'Lançador: dispara inimigos que já existem (marque quais). Os lançados nascem caçando o alvo, com a força da arena, e dão menos XP. Lançados não lançam outros.',
  };
  const INTS = ['rep', 'n', 'drones', 'max'];

  const root = document.createElement('div');
  root.id = 'enemyEd'; root.className = 'overlay hidden';
  root.innerHTML = `<div class="ed">
    <div class="ed-head">
      <h2>Editor de Inimigos</h2>
      <span class="ed-hint">Os inimigos das arenas de nível (à direita da arena principal). Os números são da Arena 1; cada arena multiplica vida e dano.</span>
      <button class="ed-btn" id="enExport" title="Baixa um arquivo .json com os inimigos, formas e configurações da partida">Exportar</button>
      <button class="ed-btn" id="enImport" title="Carrega um .json exportado (ou recuperado) — só vale ao clicar em Aplicar">Importar</button>
      <input type="file" id="enFile" accept=".json,application/json" style="display:none">
      <button class="ed-btn dang" id="enDefaults">Restaurar inimigos padrão</button>
      <button class="ed-btn" id="enClose">Fechar (Esc)</button>
    </div>
    <div class="ed-body">
      <div class="ed-list">
        <div class="ed-group">Inimigos</div>
        <div id="enList"></div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
          <button class="ed-btn" id="enNew">+ Novo inimigo</button>
          <button class="ed-btn" id="enDup">Duplicar</button>
          <button class="ed-btn dang" id="enDel">Excluir</button>
        </div>
      </div>
      <div class="en-center">
        <div class="en-prev" id="enPrevBox"><canvas id="enPrev"></canvas></div>
        <div class="en-form" id="enForm"></div>
      </div>
      <div class="en-side">
        <h3>Periféricos (canos e elementos)</h3>
        <div class="ed-chips">
          <button class="ed-btn" data-add="barrel">+ Cano</button>
          <button class="ed-btn" data-add="turret">+ Torreta</button>
          <button class="ed-btn" data-add="hangar">+ Hangar (drones)</button>
          <button class="ed-btn" data-add="aura">+ Aura</button>
          <button class="ed-btn" data-add="heal">+ Cura</button>
          <button class="ed-btn" data-add="launcher">+ Lançador</button>
        </div>
        <div class="ed-chips" id="enChips"></div>
        <div class="ed-chips">
          <button class="ed-btn" id="enBDup">Duplicar</button>
          <button class="ed-btn" id="enBMirror">Espelhar</button>
          <button class="ed-btn dang" id="enBDel">Excluir</button>
        </div>
        <div id="enBarrel"></div>
        <h3>Força por arena</h3>
        <div id="enTable"></div>
        <div class="ed-hint">Vida, dano ao encostar e dano dos tiros crescem com a força da arena; o XP cresce com o XP da arena.
          Mude o ritmo em <b>ARENA_CFG</b>, em game/arenas.js.</div>
      </div>
    </div>
    <div class="ed-foot">
      <div class="ed-status" id="enStatus"></div>
      <button class="ed-btn" id="enCancel">Descartar alterações</button>
      <button class="ed-btn pri" id="enSave">Aplicar</button>
    </div>
  </div>`;
  document.body.appendChild(root);

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const R2D = 180 / Math.PI;
  let draft = [], sel = 0, selB = 0, dirty = false, isOpen = false, wasPaused = false, raf = 0;

  function status(t, color = '#dfe6f2') { $('enStatus').innerHTML = `<span style="color:${color}">${esc(t)}</span>`; }
  function changed(msg = 'Alterações não aplicadas.') { dirty = true; status(msg, '#e8cf5c'); renderList(); renderTable(); }
  const extent = E => {
    const N = normalizeEnemy(E); let e = E.spikes ? 1.35 : 1.05;
    for (const b of N.guns) e = Math.max(e, Math.hypot(b.len + 0.1, Math.abs(b.x) + b.w / 2));
    for (const s of N.H.slots) e = Math.max(e, Math.hypot(s.x, s.y) + Math.max(s.size, s.len || 0) + 0.1, s.kind === 'aura' ? s.range * 0.7 : 0);
    return e;
  };
  function drawOn(cv, E, size, ang) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth || size, h = cv.clientHeight || size;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const N = normalizeEnemy(E), r = Math.min(w, h) / 2 / extent(N) * 0.9;
    const old = ctx; ctx = c;
    try { ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(ang); drawEnemyBody(N, r, N.color, false, null, Math.max(1.5, r * 0.08), ang, ang); ctx.restore(); } finally { ctx = old; }
  }

  function renderList() {
    const el = $('enList'); el.innerHTML = '';
    draft.forEach((E, i) => {
      const d = document.createElement('div'); d.className = 'mt-item' + (i === sel ? ' sel' : '');
      const cv = document.createElement('canvas'); cv.style.width = cv.style.height = '36px'; cv.style.flex = 'none';
      const info = document.createElement('div');
      const beh = (ENEMY_BEHAVIORS.find(b => b[0] === E.behavior) || [, ''])[1].split(' ')[0];
      info.innerHTML = `${esc(E.name)}<small>${beh} · arena ${E.from}+ · peso ${E.w} (${pctTxt(chanceIn(E, Math.max(10, E.from)))})</small>`;
      d.append(cv, info); d.onclick = () => { sel = i; selB = 0; renderAll(); };
      el.appendChild(d); drawOn(cv, E, 36, -Math.PI / 4);
    });
  }
  function renderForm() {
    const E = draft[sel], f = $('enForm');
    if (!E) { f.innerHTML = '<div class="ed-hint" style="margin-top:20px">Nenhum inimigo. Clique em “+ Novo inimigo”.</div>'; return; }
    const row = (label, inner) => `<div class="ed-row"><label>${label}</label>${inner}</div>`;
    f.innerHTML = FIELDS.filter(F => !F[6] || F[6].split(' ').includes(E.behavior)).map(([k, label, kind, a, b, s]) => {
      if (k === 'h') return `<h3>${label}</h3>`;
      if (kind === 'text') return row(label, `<input type="text" data-k="${k}" maxlength="24" value="${esc(E[k])}">`);
      if (kind === 'color') return row(label, `<input type="color" data-k="${k}" value="${E[k]}">`);
      if (kind === 'check') return row(`<input type="checkbox" data-k="${k}" ${E[k] ? 'checked' : ''}>${label}`, '');
      if (kind === 'select') return row(label, `<select data-k="${k}">${a.map(([v, n]) => `<option value="${v}" ${String(E[k]) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select>`);
      if (kind === 'rarity')   // peso exato no sorteio (0 = nunca); mostra a chance real na arena
        return row(label, `<input type="number" data-k="${k}" min="0" max="10000" step="0.01" value="${E[k]}">`) +
          `<div class="ed-hint" id="enPct" style="margin:-2px 0 6px">${chanceText(E)}</div>`;
      return row(label, `<input type="number" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${+(+E[k]).toFixed(4)}">`);
    }).join('') + `<div class="ed-hint" style="margin-top:8px"><b>Investe</b>: vai direto no tanque e bate com o corpo. <b>Atirador</b>: chega até a
      distância escolhida e fica rodeando enquanto atira. <b>Guarda</b>: só sai de perto de onde nasceu até o limite e volta.
      <b>Torre</b>: fica parado mirando. <b>Passivo</b>: ignora todo mundo até levar tiro. Todos revidam em quem atirou neles.</div>`;
    f.querySelectorAll('[data-k]').forEach(el => el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'color' ? 'change' : 'input', () => {
      const k = el.dataset.k;
      if (k === 'name') for (const o of draft) for (const p of o.parts || []) if (p.spawn) p.spawn = p.spawn.map(n => n === E.name ? el.value : n);   // lançadores seguem o nome novo
      if (el.type === 'checkbox') E[k] = el.checked;
      else if (el.type === 'number' || (el.tagName === 'SELECT' && k !== 'behavior')) { const v = parseFloat(el.value); if (!Number.isFinite(v)) return; E[k] = v; }
      else E[k] = el.value;
      if (k === 'behavior') renderForm();
      else if ((k === 'w' || k === 'from') && $('enPct')) $('enPct').textContent = chanceText(E);
      drawPreview(); changed();
    }));
  }
  // lista única: canos (presos ao corpo, atiram para onde o inimigo olha) + elementos (cada um numa posição)
  const items = E => E ? [...E.barrels.map((o, i) => ({ L: 'barrels', i, o })), ...(E.parts || (E.parts = [])).map((o, i) => ({ L: 'parts', i, o }))] : [];
  const TYPE_NAMES = { bullet: 'Projétil', trap: 'Armadilha', drone: 'Drone' };
  function renderChips() {
    const E = draft[sel], el = $('enChips');
    if (!E) { el.innerHTML = ''; return; }
    el.innerHTML = items(E).map((it, n) => {
      const o = it.o, txt = it.L === 'barrels' ? `Cano ${TYPE_NAMES[o.type] || 'Projétil'} ${Math.round((o.a || 0) * R2D)}°` : KIND_NAMES[o.kind] || 'Elemento';
      return `<span class="ed-chip ${n === selB ? 'sel' : ''}" data-b="${n}">${n + 1}. ${txt}${(o.rep || 1) > 1 ? ' ×' + o.rep : ''}</span>`;
    }).join('') || '<span class="ed-hint">Sem periféricos: só bate com o corpo. Use os botões acima.</span>';
    el.querySelectorAll('[data-b]').forEach(c => c.onclick = () => { selB = +c.dataset.b; renderChips(); renderBarrel(); });
  }
  function renderPart(el, E, it) {
    const o = it.o, row = (label, inner) => `<div class="ed-row"><label>${label}</label>${inner}</div>`;
    el.innerHTML = `<h3>${esc(KIND_NAMES[o.kind] || 'Elemento')}</h3>` + PF.filter(f => !f[6] || f[6].split(' ').includes(o.kind)).map(([k, label, kind, a1, a2, a3]) => {
      if (kind === 'select') return row(label, `<select data-p="${k}">${a1.map(([v, t]) => `<option value="${v}" ${(o[k] || a1[0][0]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
      if (kind === 'deg') return row(label, `<input type="number" data-p="rot" data-deg min="-360" max="360" step="5" value="${Math.round((o.rot || 0) * R2D)}">`);
      if (kind === 'spawn') {
        const others = draft.filter(x => x !== E);
        return `<div class="ed-row" style="align-items:flex-start"><label>${label}</label><div>${others.map(x => `<label style="display:block;font-size:13px"><input type="checkbox" data-spawn="${esc(x.name)}" ${(o.spawn || []).includes(x.name) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('') || '<span class="ed-hint">Crie outros inimigos primeiro.</span>'}</div></div>`;
      }
      return row(label, `<input type="number" data-p="${k}" min="${a1}" max="${a2}" step="${a3}" value="${+(+(o[k] ?? 0)).toFixed(3)}">`);
    }).join('') + `<div class="ed-hint">${KIND_HINT[o.kind] || ''}</div>`;
    el.querySelectorAll('[data-p]').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      const k = inp.dataset.p;
      if (inp.tagName === 'SELECT') {
        if (k === 'kind') { E.parts[it.i] = normalizePart({ kind: inp.value, x: o.x, y: o.y, rot: o.rot, rep: o.rep, spawn: [] }); renderChips(); renderBarrel(); }
        else { o[k] = inp.value; if (k === 'gun') { [o.w0, o.w1] = partW(o.kind, o.gun); renderBarrel(); } }
      } else {
        let v = parseFloat(inp.value); if (!Number.isFinite(v)) return;
        if (inp.hasAttribute('data-deg')) v /= R2D; if (INTS.includes(k)) v = Math.round(v);
        o[k] = v;
      }
      renderChips(); drawPreview(); changed();
    }));
    el.querySelectorAll('[data-spawn]').forEach(cb => cb.onchange = () => {
      const s = new Set(o.spawn || []); if (cb.checked) s.add(cb.dataset.spawn); else s.delete(cb.dataset.spawn);
      o.spawn = [...s]; changed();
    });
  }
  function renderBarrel() {
    const E = draft[sel], el = $('enBarrel'), it = items(E)[selB];
    if (!it) { el.innerHTML = ''; return; }
    if (it.L === 'parts') { renderPart(el, E, it); return; }
    const b = it.o;
    const row = (label, inner) => `<div class="ed-row"><label>${label}</label>${inner}</div>`;
    el.innerHTML = '<h3>Cano</h3>' + BFIELDS.map(([k, label, kind, a1, a2, a3]) => {
      if (kind === 'select') return row(label, `<select data-b="${k}">${a1.map(([v, n]) => `<option value="${v}" ${(b[k] || a1[0][0]) === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`);
      if (kind === 'check') return row(label, `<input type="checkbox" data-b="${k}" ${b[k] ? 'checked' : ''}>`);
      if (kind === 'deg') return row(label, `<input type="number" data-b="a" data-deg min="-360" max="360" step="5" value="${Math.round((b.a || 0) * R2D)}">`);
      return row(label, `<input type="number" data-b="${k}" min="${a1}" max="${a2}" step="${a3}" value="${+(+(b[k] ?? B({})[k])).toFixed(3)}">`);
    }).join('');
    el.querySelectorAll('[data-b]').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input', () => {
      const k = inp.dataset.b;
      if (inp.type === 'checkbox') b[k] = inp.checked;
      else if (inp.tagName === 'SELECT') {
        b[k] = inp.value;
        // formato do cano como o jogo vai usar (armadilha/drone têm o deles); as larguras voltam ao padrão desse formato
        const shape = b.type === 'trap' ? 'trap' : b.type === 'drone' ? 'drone' : b.shape === 'flare' ? 'flare' : 'rect';
        [b.w0, b.w1] = BARREL_W[shape]; renderBarrel();
      }
      else { let v = parseFloat(inp.value); if (!Number.isFinite(v)) return; if (inp.hasAttribute('data-deg')) v /= R2D; if (k === 'rep') v = Math.max(1, Math.round(v)); b[k] = v; }
      renderChips(); drawPreview(); changed();
    }));
  }
  function renderTable() {
    const E = draft[sel], el = $('enTable'); if (!E) { el.innerHTML = ''; return; }
    const N = normalizeEnemy(E), rows = [];
    for (const i of [1, 2, 3, 5, 8, 12]) {
      const Z = zoneById(i);
      const M = Z.e;
      rows.push(`<tr><td>Arena ${i} <small style="opacity:.6">(nv ${Z.req})</small></td><td>${fmt(N.hp * M.hp)}</td><td>${(N.touch * M.dmg).toFixed(1)}</td><td>${(4 * M.dmg * N.dmg).toFixed(1)}</td><td>${M.size.toFixed(2)}×</td><td>${fmt(N.xp * M.xp)}</td><td>${pctTxt(chanceIn(N, i))}</td></tr>`);
    }
    el.innerHTML = `<table><tr><th>Onde</th><th>Vida</th><th>Encostar</th><th>Tiro</th><th>Tamanho</th><th>XP</th><th>Chance</th></tr>${rows.join('')}</table>` +
      (N.from > 1 ? `<div class="ed-hint">Só aparece a partir da Arena ${N.from}.</div>` : '');
  }
  // prévia grande, girando devagar para mostrar os canos
  function drawPreview() { const cv = $('enPrev'), E = draft[sel]; if (!E || !cv.clientWidth) return; drawOn(cv, E, 200, -Math.PI / 2 + Math.sin(performance.now() / 1500) * 0.6); }
  function loop() { if (!isOpen) return; drawPreview(); raf = requestAnimationFrame(loop); }
  function renderAll() { renderList(); renderForm(); renderChips(); renderBarrel(); renderTable(); drawPreview(); }

  $('enNew').onclick = () => {
    draft.push(clone(normalizeEnemy({ name: 'Novo inimigo', color: '#5ad1e0', sides: 6, r: 36, hp: 600, behavior: 'shooter', barrels: [{ len: 1.6, w: 0.6 }] })));
    sel = draft.length - 1; selB = 0; renderAll(); changed('Inimigo criado — clique em Aplicar para valer no jogo.');
  };
  $('enDup').onclick = () => { const E = draft[sel]; if (!E) return; draft.splice(sel + 1, 0, { ...clone(E), name: (E.name + ' (cópia)').slice(0, 24) }); sel++; renderAll(); changed(); };
  $('enDel').onclick = () => { if (!draft[sel]) return; draft.splice(sel, 1); sel = Math.max(0, sel - 1); selB = 0; renderAll(); changed('Inimigo excluído — clique em Aplicar.'); };
  const refresh = () => { renderChips(); renderBarrel(); drawPreview(); changed(); };
  root.querySelectorAll('[data-add]').forEach(btn => btn.onclick = () => {
    const E = draft[sel]; if (!E) return; const kind = btn.dataset.add;
    if (kind === 'barrel') { E.barrels.push(clone(B({ len: 1.6, w: 0.6, recoil: 0 }))); selB = E.barrels.length - 1; }
    else {
      const used = E.parts || (E.parts = []);
      const free = [[0, 0], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55], [0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]].find(([x, y]) => !used.some(p => Math.hypot(p.x - x, p.y - y) < 0.3)) || [0, 0];
      const off = free[0] || free[1];
      used.push(clone(normalizePart({ kind, x: free[0], y: free[1], size: off ? 0.32 : undefined, rot: kind === 'hangar' && !off ? Math.PI : 0,
        spawn: kind === 'launcher' ? draft.filter(x => x !== E && x.speed > 0).slice(0, 2).map(x => x.name) : undefined })));
      selB = E.barrels.length + used.length - 1;
    }
    refresh();
  });
  $('enBDup').onclick = () => { const E = draft[sel], it = items(E)[selB]; if (!it) return; E[it.L].splice(it.i + 1, 0, clone(it.o)); selB++; refresh(); };
  $('enBMirror').onclick = () => {
    const E = draft[sel], it = items(E)[selB]; if (!it) return; const b = it.o, m = clone(b);
    if (it.L === 'barrels') { if (Math.abs(b.a || 0) < 1e-6 && Math.abs(b.x || 0) < 1e-6) m.a = Math.PI; else { m.a = -(b.a || 0); m.x = -(b.x || 0); } }
    else if (Math.abs(b.y) < 1e-6) { m.x = -b.x; m.rot = Math.PI - (b.rot || 0); } else { m.y = -b.y; m.rot = -(b.rot || 0); }
    E[it.L].splice(it.i + 1, 0, m); selB++; refresh();
  };
  $('enBDel').onclick = () => { const E = draft[sel], it = items(E)[selB]; if (!it) return; E[it.L].splice(it.i, 1); selB = Math.max(0, selB - 1); refresh(); };
  $('enDefaults').onclick = () => {
    if (!confirm('Voltar todos os inimigos ao padrão do jogo? Os inimigos criados por você serão apagados.')) return;
    draft = clone(DEFAULT_ENEMIES); sel = 0; selB = 0; renderAll(); changed('Inimigos padrão restaurados — clique em Aplicar.');
  };
  // ---- exportar / importar (cópia de segurança, levar para outro navegador, recuperar uma versão antiga) ----
  let importedMatch = null;   // partida inteira vinda do arquivo (formas e configurações), aplicada junto no Aplicar
  $('enExport').onclick = () => {
    const data = { ...matchData(), enemies: draft, savedAt: Date.now() };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = `polytank-partida_${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    status('Arquivo exportado (inimigos + formas + configurações da partida).', '#62dc95');
  };
  $('enImport').onclick = () => $('enFile').click();
  $('enFile').onchange = async () => {
    const f = $('enFile').files[0]; $('enFile').value = ''; if (!f) return;
    let obj; try { obj = JSON.parse(await f.text()); } catch (e) { status('Arquivo inválido: não é um JSON.', '#ee6b5a'); return; }
    const list = Array.isArray(obj) ? obj : obj && Array.isArray(obj.enemies) ? obj.enemies : null;
    if (!list || !list.length) { status('Esse arquivo não tem inimigos.', '#ee6b5a'); return; }
    importedMatch = !Array.isArray(obj) && Array.isArray(obj.shapes) && obj.shapes.length &&
      confirm(`O arquivo também tem ${obj.shapes.length} formas e as configurações da partida.\n\nOK = restaurar tudo (inimigos, formas e configurações)\nCancelar = só os inimigos`) ? obj : null;
    draft = list.map(o => clone(normalizeEnemy(o))); sel = 0; selB = 0; renderAll();
    changed(`${draft.length} inimigos carregados de "${f.name}"${importedMatch ? ' (com formas e configurações)' : ''} — clique em Aplicar para valer.`);
  };
  function apply() {
    const base = importedMatch ? { ...importedMatch } : matchData(); importedMatch = null;
    applyMatch({ ...base, enemies: draft }); saveMatch();
    if (NET.host && NET.sendShapes) NET.sendShapes();
    draft = clone(ENEMY_T); dirty = false; renderAll();
    status('Aplicado! Os inimigos das arenas renascem com o modelo novo.', '#62dc95');
  }
  $('enSave').onclick = apply;
  $('enCancel').onclick = () => { importedMatch = null; draft = clone(ENEMY_T); sel = Math.min(sel, draft.length - 1); dirty = false; renderAll(); status('Alterações descartadas.'); };

  function open() {
    if (isOpen) return;
    if (NET.client) { msg('Só o host pode editar os inimigos.', '#e8cf5c'); return; }
    if ((window.Editor && Editor.isOpen()) || (window.Match && Match.isOpen())) { if (window.Match && Match.isOpen()) Match.close(); else return; }
    isOpen = true; wasPaused = paused;
    if (!NET.host) paused = true;
    for (const k in keys) keys[k] = false; mouse.down = mouse.right = false;
    draft = clone(ENEMY_T); sel = Math.min(sel, Math.max(0, draft.length - 1)); selB = 0; dirty = false; importedMatch = null;
    root.classList.remove('hidden');
    renderAll(); loop();
    status('Escolha um inimigo à esquerda ou crie um novo. As mudanças valem ao clicar em Aplicar.');
  }
  function close() {
    if (dirty && !confirm('Aplicar as alterações antes de fechar?\n\nOK = aplicar · Cancelar = descartar')) dirty = false;
    else if (dirty) apply();
    isOpen = false; cancelAnimationFrame(raf); root.classList.add('hidden');
    paused = wasPaused;
  }
  $('enClose').onclick = close;
  addEventListener('keydown', e => { if (isOpen && e.key === 'Escape') close(); });

  // botão no menu, ao lado de "Configurar partida"
  const btn = document.createElement('button');
  btn.className = 'alt'; btn.id = 'openEnemies'; btn.textContent = 'Editor de inimigos';
  btn.onclick = open;
  const anchor = document.getElementById('openMatch') || document.getElementById('openEditor');
  if (anchor) anchor.after(' ', btn);

  window.EnemyEditor = { open, close, isOpen: () => isOpen };
})();
