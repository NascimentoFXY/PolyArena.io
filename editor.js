'use strict';
/* =========================================================
   EDITOR DE TANQUES — cria/edita classes dentro do jogo.
   Usa as globais do jogo (pasta game/): C, B, DEFAULT_CLASSES, SETTINGS, STATS, COL,
   normalizeClass, rebuildTree, applyClasses, saveClasses, applySettings,
   refreshTanks, drawTank, barrelPath, ctx, paused, player, playing, startGame.
   ========================================================= */
(() => {
  const css = `
  #editor{z-index:10;padding:0}
  #editor .ed{position:fixed;inset:0;background:#1a2030;color:#dfe6f2;display:flex;flex-direction:column;text-align:left}
  .ed-head{display:flex;align-items:center;gap:10px;padding:8px 16px;border-bottom:2px solid #2f3a52;flex-wrap:wrap;background:#1f2636}
  .ed-head h2{margin:0;font-size:22px;color:#3db4e6;flex:1;min-width:200px}
  .ed-mode{display:flex;border-radius:9px;overflow:hidden;border:2px solid #2f3a52}
  .ed-mode span{padding:5px 14px;cursor:pointer;font-weight:bold;font-size:14px;background:#141923;opacity:.7}
  .ed-mode span.sel{background:#3db4e6;color:#0b1520;opacity:1}
  .ed-mode span[data-mode=body].sel{background:#62dc95}
  .ed-body{flex:1;display:grid;grid-template-columns:200px minmax(0,1fr) 430px;min-height:0}
  .ed-list{overflow:auto;border-right:2px solid #2f3a52;padding:8px;background:#1f2636}
  .ed-item{padding:5px 8px;border-radius:6px;cursor:pointer;display:flex;justify-content:space-between;gap:6px;font-size:14px}
  .ed-item:hover{background:#2a3347}.ed-item.sel{background:#3db4e6;color:#0b1520}
  .ed-item small{opacity:.75;font-size:11px}
  .ed-group{font-size:11px;text-transform:uppercase;letter-spacing:1px;opacity:.55;margin:10px 4px 3px}
  .ed-center{display:grid;grid-template-rows:minmax(220px,42%) minmax(0,1fr);min-width:0;min-height:0}
  .ed-prevbox{position:relative;border-bottom:2px solid #2f3a52;min-height:0;overflow:hidden}
  #edCanvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  .ed-prevhint{position:absolute;left:12px;bottom:8px;font-size:12px;opacity:.65;pointer-events:none}
  .ed-treebox{overflow:auto;min-height:0}
  .ed-treehead{position:sticky;top:0;left:0;z-index:3;background:#1a2030f0;padding:8px 14px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;font-size:13px;border-bottom:1px solid #2f3a52}
  .ed-tree{position:relative;padding:4px 24px 30px;width:max-content;min-width:100%;box-sizing:border-box}
  .ed-tree svg{position:absolute;left:0;top:0;pointer-events:none}
  .tree-lvl{position:sticky;left:0;width:max-content;font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#8d9bb8;margin:18px 0 8px;padding:2px 8px;border-radius:6px;background:#232b3d}
  .tree-row{display:flex;gap:14px;justify-content:center}
  .tnode{position:relative;width:86px;padding:4px 2px 6px;border-radius:10px;background:#232b3d;border:2px solid #2f3a52;text-align:center;cursor:pointer;font-size:11px;line-height:1.15;user-select:none;flex:none}
  .tnode:hover{border-color:#6a7896}
  .tnode canvas{display:block;margin:0 auto}
  .tnode.parent{border-color:#62dc95;background:#1f3a30}
  .tnode.child{border-color:#3db4e6}
  .tnode.cur{border-color:#e8cf5c;background:#3a3522;cursor:default}
  .tnode .badge{position:absolute;top:-9px;left:-7px;background:#62dc95;color:#123;border-radius:9px;font-size:11px;padding:0 5px;font-weight:bold}
  .tnode .edit{position:absolute;top:2px;right:3px;opacity:0;font-size:12px;padding:0 4px;border-radius:5px;background:#3d4a66}
  .tnode:hover .edit{opacity:1}
  .tnode .edit:hover{background:#3db4e6;color:#0b1520}
  .legend{display:flex;gap:12px;opacity:.85}
  .legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
  .ed-side{border-left:2px solid #2f3a52;display:flex;flex-direction:column;min-height:0;background:#1f2636}
  .ed-tabs{display:flex;border-bottom:2px solid #2f3a52}
  .ed-tab{flex:1;padding:10px;text-align:center;cursor:pointer;font-weight:bold;opacity:.6;font-size:14px}
  .ed-tab:hover{opacity:.85}
  .ed-tab.sel{opacity:1;color:#e8cf5c;box-shadow:inset 0 -3px 0 #e8cf5c}
  .ed-pane{flex:1;overflow:auto;padding:4px 16px 16px}
  .ed-row{display:flex;align-items:center;gap:8px;margin:5px 0;font-size:14px}
  .ed-row label{flex:1}
  .ed h3{margin:14px 0 6px;font-size:15px;color:#e8cf5c}
  .ed input[type=number],.ed input[type=text],.ed select{font-size:14px;padding:4px 6px;border:2px solid #2f3a52;border-radius:6px;background:#141923;color:#fff;width:84px;text-align:left}
  .ed input[type=text]{width:190px}
  .ed select{width:170px}
  .ed input[type=checkbox]{width:auto;padding:0;margin:0 4px 0 0;vertical-align:middle}
  .ed input[type=range]{width:120px;padding:0;border:none;background:none}
  .ed-mults{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
  .ed .ed-btn{font-size:13px;padding:6px 10px;margin:0;box-shadow:none;background:#2f3a52;color:#dfe6f2}
  .ed .ed-btn:active{transform:translateY(1px);box-shadow:none}
  .ed .ed-btn.pri{background:#62dc95;color:#123}.ed .ed-btn.dang{background:#c4564a;color:#fff}
  .ed .ed-btn:disabled{opacity:.35;cursor:default;filter:none}
  .ed-chips{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
  .ed-chip{padding:3px 9px;border-radius:12px;background:#2f3a52;cursor:pointer;font-size:12px}
  .ed-chip.sel{background:#e8cf5c;color:#222}
  .ed-foot{display:flex;gap:8px;padding:8px 16px;border-top:2px solid #2f3a52;align-items:center;background:#1f2636}
  .ed-status{flex:1;font-size:14px}
  .ed-hint{font-size:12px;opacity:.65}
  .ed-warn{color:#f0b35a;font-size:13px;margin:3px 0}
  @media (max-width:900px){
    .ed-body{grid-template-columns:1fr;overflow:auto}
    .ed-list{max-height:30vh;border-right:none}
    .ed-center{grid-template-rows:260px auto}
    .ed-side{border-left:none;border-top:2px solid #2f3a52}
    .ed-pane{overflow:visible}
  }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const root = document.createElement('div');
  root.id = 'editor'; root.className = 'overlay hidden';
  root.innerHTML = `<div class="ed">
    <div class="ed-head">
      <h2 id="edTitle">Editor de Tanques</h2>
      <div class="ed-mode"><span class="sel" data-mode="tank">Tanques</span><span data-mode="body">Corpos</span></div>
      <label class="ed-row" style="margin:0"><input type="checkbox" id="edUncap"> Sem limite de nível (padrão: 45)</label>
      <button class="ed-btn" id="edExport">Exportar</button>
      <button class="ed-btn" id="edImport">Importar</button>
      <input type="file" id="edFile" accept=".json,application/json" hidden>
      <button class="ed-btn dang" id="edResetAll">Restaurar todos</button>
      <button class="ed-btn" id="edClose">Fechar (Esc)</button>
    </div>
    <div class="ed-body">
      <div class="ed-list" id="edList"></div>
      <div class="ed-center">
        <div class="ed-prevbox" id="edPrevBox">
          <canvas id="edCanvas"></canvas>
          <div class="ed-prevhint">Clique numa peça para selecionar · arraste para girar (Alt = sem encaixe) · <b>Shift + arrastar = mover a peça</b></div>
        </div>
        <div class="ed-treebox" id="edTreeBox">
          <div class="ed-treehead">
            <b style="color:#e8cf5c">Árvore de evolução</b>
            <span class="ed-hint">Clique num tanque para marcar/desmarcar de onde o tanque em edição evolui · ✎ abre o tanque para editar</span>
            <span class="legend"><span><i style="background:#e8cf5c"></i>em edição</span><span><i style="background:#62dc95"></i>evolui dele</span><span><i style="background:#3db4e6"></i>evolui para</span></span>
          </div>
          <div class="ed-tree" id="edTree"></div>
        </div>
      </div>
      <div class="ed-side">
        <div class="ed-tabs"><div class="ed-tab sel" data-tab="tank" id="edTabMain">Tanque</div><div class="ed-tab" data-tab="barrels" id="edTabParts">Canos / torretas</div><div class="ed-tab" data-tab="global" title="Multiplicar atributos de todos os tanques de uma vez">Global</div></div>
        <div class="ed-pane" id="paneTank"><div id="edForm"></div><div id="edInfo"></div></div>
        <div class="ed-pane" id="paneBarrels" style="display:none">
          <div class="ed-chips" id="edChips"></div>
          <div class="ed-chips" id="edAddBody">
            <button class="ed-btn" data-add="turret">+ Torreta</button>
            <button class="ed-btn" data-add="hangar">+ Hangar</button>
            <button class="ed-btn" data-add="aura">+ Aura</button>
            <button class="ed-btn" data-add="heal">+ Cura</button>
            <button class="ed-btn" data-add="deco">+ Forma</button>
          </div>
          <div class="ed-chips">
            <button class="ed-btn" data-act="add">+ Cano</button>
            <button class="ed-btn" data-act="dup">Duplicar</button>
            <button class="ed-btn" data-act="mirror">Espelhar</button>
            <button class="ed-btn" data-act="back" title="Desenhar atrás">◀ Ordem</button>
            <button class="ed-btn" data-act="front" title="Desenhar na frente">Ordem ▶</button>
            <button class="ed-btn dang" data-act="del">Excluir</button>
          </div>
          <div id="edBarrel"></div>
        </div>
        <div class="ed-pane" id="paneGlobal" style="display:none">
          <h3>Modificador global de atributos</h3>
          <div class="ed-hint">Multiplica os atributos de <b>todos</b> os tanques de uma vez (os multiplicadores de cada tanque, os mesmos da aba Tanque).
            Ex.: Vida Máxima 1,2 = todos os tanques com +20% de vida; 0,9 = −10%. Depois de aplicar, tudo volta para 1×.</div>
          <div class="ed-mults" id="edGlobal"></div>
          <div class="ed-row"><label><input type="checkbox" id="edGlobTanks" checked> Aplicar aos tanques</label></div>
          <div class="ed-row"><label><input type="checkbox" id="edGlobBodies"> Aplicar também aos corpos</label></div>
          <div class="ed-chips">
            <button class="ed-btn pri" id="edGlobApply">Aplicar a todos</button>
            <button class="ed-btn" id="edGlobReset">Voltar tudo para 1×</button>
          </div>
          <div class="ed-hint" id="edGlobInfo"></div>
        </div>
      </div>
    </div>
    <div class="ed-foot">
      <div class="ed-status" id="edStatus"></div>
      <button class="ed-btn dang" id="edDelete">Excluir</button>
      <button class="ed-btn" id="edRestore">Restaurar padrão</button>
      <button class="ed-btn" id="edTest">Salvar e testar</button>
      <button class="ed-btn pri" id="edSave">Salvar</button>
    </div>
  </div>`;
  document.body.appendChild(root);

  const $ = id => document.getElementById(id);
  const clone = o => JSON.parse(JSON.stringify(o));
  const strip = c => { const o = clone(c); delete o.up; return o; };
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const R2D = 180 / Math.PI;
  // O editor edita duas árvores: tanques (C) e corpos (BODIES). Tudo passa por estes acessores.
  let mode = 'tank';
  const DICT = () => mode === 'tank' ? C : BODIES;
  const DEFS = () => mode === 'tank' ? DEFAULT_CLASSES : DEFAULT_BODIES;
  const NORM = (c, id) => mode === 'tank' ? normalizeClass(c, id) : normalizeBody(c, id);
  const ROOT = () => mode === 'tank' ? 'recruta' : 'base';
  const REBUILD = () => mode === 'tank' ? rebuildTree() : rebuildBodies();
  const NOUN = () => mode === 'tank' ? 'tanque' : 'corpo';
  const KEYS = ['id', 'name', 'level', 'parents', 'barrels', 'size', 'fov', 'maxDrones', 'invis', 'spin', 'deco', 'lifesteal', 'mult',
    'sides', 'armorSides', 'armorStar', 'armorSize', 'armorSpin', 'parts', 'decos', 'kind', 'y', 'rot', 'aim', 'gun', 'n', 'drones', 'power', 'range', 'base',
    'shape', 'stretch', 'color', 'layer', ...Object.keys(B({}))];
  const canon = (c, id) => JSON.stringify(NORM(c, id), KEYS);
  const isDefault = id => !!DEFS()[id];
  const isModified = id => isDefault(id) && DICT()[id] && canon(DICT()[id], id) !== canon(DEFS()[id], id);
  const sortIds = (ids, V = DICT()) => ids.sort((a, b) => V[a].level - V[b].level || V[a].name.localeCompare(V[b].name));
  const dprOf = () => Math.min(window.devicePixelRatio || 1, 2);

  // Desenha usando o drawTank do jogo num canvas qualquer
  function withCtx(pc, fn) { const old = ctx; ctx = pc; try { fn(); } finally { ctx = old; } }
  function extentOf(cls) {
    let e = 1.15;
    for (const b of cls.barrels || []) e = Math.max(e, Math.hypot(Math.abs(b.mx || 0) + ((b.fwd || 0) + b.len) * 1.05, Math.abs(b.my || 0) + Math.abs(b.x) + b.w));
    if (mode === 'body') {
      e = Math.max(1.6, cls.armorSides >= 3 ? cls.armorSize * 1.05 : 0);
      for (const g of expandRadial(cls.parts || [])) e = Math.max(e, Math.hypot(g.x, g.y) + Math.max(g.size, g.kind === 'turret' ? g.len : 0) * 1.05);
      for (const g of expandRadial(cls.decos || [])) e = Math.max(e, Math.hypot(g.x, g.y) + g.size * Math.max(1, g.stretch) * 1.05);
    }
    return e;
  }
  // corpos aparecem vestidos num Recruta (o tanque mais simples), mirando para a frente
  function drawClass(pc, cls, x, y, r, ang, lw) {
    withCtx(pc, () => {
      if (mode === 'tank') {
        C.__edTmp = cls;
        try { drawTank(x, y, ang, r, '__edTmp', COL.player, 1, false, null, lw); } finally { delete C.__edTmp; }
      } else {
        BODIES.__edTmp = cls;
        try { drawTank(x, y, ang, r, C.recruta ? 'recruta' : Object.keys(C)[0], COL.player, 1, false, null, lw, '__edTmp', ang); } finally { delete BODIES.__edTmp; }
      }
    });
  }

  // Campos de cada cano: [chave, rótulo, tipo, ...]
  const TYPES = [['bullet', 'Projétil'], ['drone', 'Drone'], ['trap', 'Armadilha']];
  const SHAPES = [['rect', 'Reto'], ['flare', 'Cônico'], ['drone', 'Spawner'], ['trap', 'Lançador']];
  const BF = [
    ['type', 'Tipo de disparo', 'select', TYPES],
    ['shape', 'Formato do cano', 'select', SHAPES],
    ['a', 'Ângulo (°)', 'angle'],
    ['mx', 'Posição da base: frente/trás', 'num', -3, 3, 0.05, '', 'body'],
    ['my', 'Posição da base: lado', 'num', -3, 3, 0.05, '', 'body'],
    ['msize', 'Tamanho da base (0 = cano por baixo do corpo)', 'num', 0, 2, 0.05, '', 'body'],
    ['x', 'Deslocamento lateral', 'num', -3, 3, 0.05],
    ['fwd', 'Avanço (começa longe do centro)', 'num', -2, 4, 0.05],
    ['len', 'Comprimento', 'num', 0.3, 5, 0.05],
    ['w', 'Largura', 'num', 0.1, 3, 0.05],
    ['w0', 'Largura no começo × (junto do corpo)', 'num', 0, 4, 0.05],
    ['w1', 'Largura no fim × (ponta)', 'num', 0, 4, 0.05],
    ['delay', 'Atraso no ciclo (0–1)', 'num', 0, 1, 0.05],
    ['reload', 'Tempo de recarga ×', 'num', 0.05, 20, 0.05],
    ['dmg', 'Dano ×', 'num', 0, 20, 0.05],
    ['pen', 'Penetração ×', 'num', 0, 20, 0.05],
    ['speed', 'Velocidade do tiro ×', 'num', 0.05, 6, 0.05],
    ['size', 'Tamanho do projétil ×', 'num', 0.1, 4, 0.05],
    ['spread', 'Dispersão (rad)', 'num', 0, 3, 0.01],
    ['recoil', 'Recuo ×', 'num', 0, 60, 0.5],
    ['life', 'Duração do projétil ×', 'num', 0.1, 40, 0.1],
    ['fuse', 'Autodestruição do drone (s, 0 = nunca)', 'num', 0, 60, 0.5, 'drone'],
    ['rep', 'Espelhamento radial (cópias)', 'num', 1, 32, 1],
    ['stagger', 'Alternar disparos das cópias', 'check'],
  ];
  // ângulos de todas as cópias radiais de um cano (a primeira é o próprio cano)
  const repOf = b => Math.max(1, Math.min(32, Math.floor(+b.rep || 1)));
  // cópias radiais como o jogo as monta (corpos: base fora do centro = espalha as bases em volta)
  const copiesOf = b => mode === 'tank' ? expandBarrels([b]).map(g => ({ ...g, mx: 0, my: 0 })) : [];
  const typeName = t => (TYPES.find(x => x[0] === t) || [, t])[1];

  // ---- corpos: elementos (torreta, hangar, aura, cura) e formas cosméticas, cada um numa posição ----
  const KIND_NAMES = { turret: 'Torreta', hangar: 'Hangar', aura: 'Aura', heal: 'Cura' };
  const SHAPE_NAMES = { circle: 'Círculo', ring: 'Anel', poly: 'Polígono', star: 'Estrela', rect: 'Retângulo', blade: 'Lâmina' };
  const COLOR_NAMES = { team: 'Cor do time', dark: 'Escuro', metal: 'Metal', light: 'Claro', barrel: 'Cinza (cano)', black: 'Preto', red: 'Vermelho', orange: 'Laranja', gold: 'Dourado', green: 'Verde', blue: 'Azul', purple: 'Roxo' };
  const PF = [
    ['kind', 'Tipo de elemento', 'select', Object.entries(KIND_NAMES)],
    ['x', 'Posição: frente (+) / trás (−)', 'num', -4, 4, 0.05],
    ['y', 'Posição: lado', 'num', -4, 4, 0.05],
    ['size', 'Tamanho da base', 'num', 0.1, 2, 0.05],
    ['base', 'Cor da base', 'select', Object.entries(COLOR_NAMES), 0, 0, 'turret'],
    ['rot', 'Ângulo (°)', 'angle'],
    ['rep', 'Cópias em volta do centro', 'num', 1, 16, 1],
    ['aim', 'Mira', 'select', [['auto', 'Automática (mira sozinha)'], ['mouse', 'Segue a mira do tanque (+ ângulo)'], ['spin', 'Gira sem parar']], 0, 0, 'turret'],
    ['gun', 'Disparo', 'select', [['bullet', 'Projétil'], ['trap', 'Armadilha']], 0, 0, 'turret'],
    ['n', 'Canos lado a lado', 'num', 1, 5, 1, 'turret'],
    ['len', 'Comprimento do cano', 'num', 0.3, 4, 0.05, 'turret'],
    ['w', 'Largura do cano', 'num', 0.1, 2, 0.02, 'turret'],
    ['w0', 'Largura no começo × (cano: junto da base · hangar: atrás)', 'num', 0, 4, 0.05, 'turret hangar'],
    ['w1', 'Largura no fim × (cano: ponta · hangar: frente)', 'num', 0, 4, 0.05, 'turret hangar'],
    ['reload', 'Tempo de recarga ×', 'num', 0.1, 20, 0.05, 'turret hangar'],
    ['dmg', 'Dano ×', 'num', 0, 20, 0.05, 'turret hangar'],
    ['pen', 'Penetração ×', 'num', 0, 20, 0.05, 'turret'],
    ['speed', 'Velocidade do tiro ×', 'num', 0.1, 6, 0.05, 'turret'],
    ['drones', 'Drones extras (por cópia)', 'num', 0, 40, 1, 'hangar'],
    ['power', 'Força (aura: dano · cura: 1 ≈ 2,4% da vida/s)', 'num', 0, 20, 0.05, 'aura heal'],
    ['range', 'Raio da aura (× raio do tanque)', 'num', 0.5, 8, 0.1, 'aura'],
  ];
  const DF = [
    ['shape', 'Forma', 'select', Object.entries(SHAPE_NAMES)],
    ['color', 'Cor', 'select', Object.entries(COLOR_NAMES)],
    ['layer', 'Camada', 'select', [['over', 'Por cima do corpo'], ['under', 'Por baixo do corpo (aparece na borda)']]],
    ['x', 'Posição: frente (+) / trás (−)', 'num', -4, 4, 0.05],
    ['y', 'Posição: lado', 'num', -4, 4, 0.05],
    ['size', 'Tamanho', 'num', 0.03, 3, 0.01],
    ['sides', 'Lados / pontas', 'num', 3, 16, 1, 'poly star'],
    ['stretch', 'Alongamento', 'num', 0.1, 6, 0.05, 'poly rect blade'],
    ['rot', 'Ângulo (°)', 'angle'],
    ['spin', 'Giro (0 = parado; ± = sentido)', 'num', -0.3, 0.3, 0.005],
    ['rep', 'Cópias em volta do centro', 'num', 1, 24, 1],
  ];
  const INTS = ['rep', 'n', 'drones', 'sides'];
  const bodyItems = () => [...draft.parts.map((o, i) => ({ L: 'parts', i, o })), ...draft.decos.map((o, i) => ({ L: 'decos', i, o }))];
  const normItem = it => it.L === 'parts' ? normalizePart(it.o) : normalizeDeco(it.o);
  const itemName = it => it.L === 'parts' ? KIND_NAMES[it.o.kind] || 'Elemento' : 'Forma: ' + (SHAPE_NAMES[it.o.shape] || '');
  // arrastar sem Shift gira — menos nas peças redondas, que não têm ângulo: nelas arrastar já move
  const roundItem = n => n.kind === 'aura' || n.kind === 'heal' || n.shape === 'circle' || n.shape === 'ring';
  function itemCopies(it) { return expandRadial([normItem(it)]); }
  function hitBody(p) {
    const its = bodyItems(), x = (p.x - prev.cx) / prev.r, y = (p.y - prev.cy) / prev.r;
    const order = [...its.filter(it => it.L === 'parts').reverse(), ...its.filter(it => it.L === 'decos' && it.o.layer !== 'under').reverse(), ...its.filter(it => it.L === 'decos' && it.o.layer === 'under').reverse()];
    for (const it of order) {
      for (const g of itemCopies(it)) {
        const dx = x - g.x, dy = y - g.y;
        const rad = it.L === 'parts' ? Math.max(g.size, 0.18) : Math.max(0.12, g.size * (g.shape === 'blade' || g.shape === 'rect' || g.shape === 'poly' ? Math.max(1, g.stretch) : 1));
        if (dx * dx + dy * dy <= rad * rad) return { idx: its.indexOf(it), g };
        if (g.kind === 'turret') {
          const a = idleAim(g, 0), c = Math.cos(a), s = Math.sin(a), lx = dx * c + dy * s, ly = -dx * s + dy * c;
          if (lx >= 0 && lx <= g.len && Math.abs(ly) <= Math.max(g.w * g.n * 0.6, 0.2)) return { idx: its.indexOf(it), g };
        }
      }
    }
    return null;
  }
  function renderBodyItem() {
    const el = $('edBarrel'), it = bodyItems()[selBarrel];
    if (!it) { el.innerHTML = '<div class="ed-hint">Adicione elementos (torreta, hangar, aura, cura) e formas com os botões acima. Cada um vai numa posição: arraste com <b>Shift</b> na prévia para mover.</div>'; return; }
    const o = it.o, isPart = it.L === 'parts', fields = isPart ? PF : DF, tag = isPart ? o.kind : o.shape;
    const row = (label, inner) => `<div class="ed-row"><label>${label}</label>${inner}</div>`;
    el.innerHTML = `<h3>${esc(itemName(it))} ${isPart ? it.i + 1 : ''}</h3>` + fields.filter(f => !f[6] || f[6].split(' ').includes(tag)).map(([k, label, kind, a1, a2, a3]) => {
      if (kind === 'select') return row(label, `<select data-bf="${k}">${a1.map(([v, t]) => `<option value="${v}" ${o[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
      if (kind === 'angle') {
        const deg = Math.round((o.rot || 0) * R2D * 10) / 10;
        return row(label, `<input type="range" data-bf="rot" data-deg min="-180" max="180" step="1" value="${deg}"><input type="number" data-bf="rot" data-deg min="-360" max="360" step="1" value="${deg}">`);
      }
      return row(label, `<input type="number" data-bf="${k}" min="${a1}" max="${a2}" step="${a3}" value="${+(+o[k] || 0).toFixed(3)}">`);
    }).join('') + (isPart ? ({
      turret: '<div class="ed-hint">Torreta: fica numa base redonda e dispara sozinha (automática/giratória) ou junto com o tanque (segue a mira). O ângulo é para onde ela aponta quando está parada (na automática) ou o desvio em relação à mira. Com várias cópias no centro, os canos se espalham em volta.</div>',
      hangar: '<div class="ed-hint">Hangar: escotilha que solta drones. Com larguras iguais é um quadrado; mude a do começo (atrás) ou a do fim (frente) para virar um trapézio. Os drones seguem a mira do tanque.</div>',
      aura: '<div class="ed-hint">Aura: fere tudo que é inimigo dentro do raio, centrado neste elemento. Fica mais forte com o atributo Dano de projétil.</div>',
      heal: '<div class="ed-hint">Cura: recupera a vida do tanque o tempo todo. Vários núcleos de cura somam.</div>',
    }[o.kind] || '') : '<div class="ed-hint">Forma cosmética: só muda o visual. “Por baixo” fica atrás do corpo e aparece só na borda (bom para espinhos e lâminas).</div>');
    el.querySelectorAll('[data-bf]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.bf, list = draft[it.L];
      if (inp.tagName === 'SELECT') {
        if (k === 'kind') list[it.i] = normalizePart({ kind: inp.value, x: o.x, y: o.y, rot: o.rot, rep: o.rep });
        else { o[k] = inp.value; if (k === 'gun') [o.w0, o.w1] = partW(o.kind, o.gun); }
        renderChips(); renderBodyItem(); touch(); return;
      }
      let v = parseFloat(inp.value); if (!Number.isFinite(v)) return;
      if (inp.hasAttribute('data-deg')) { el.querySelectorAll('[data-deg]').forEach(x => { if (x !== inp) x.value = inp.value; }); v /= R2D; }
      if (INTS.includes(k)) v = Math.round(v);
      o[k] = v;
      renderChips(); touch();
    }));
  }
  function addBodyItem(kind) {
    if (kind === 'deco') { draft.decos.push(normalizeDeco({ shape: 'poly', sides: 6, size: 0.3, color: 'dark' })); selBarrel = draft.parts.length + draft.decos.length - 1; }
    else {
      const free = [[0, 0], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55], [0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]]
        .find(([x, y]) => !draft.parts.some(p => Math.hypot(p.x - x, p.y - y) < 0.3)) || [0, 0];
      draft.parts.push(normalizePart({ kind, x: free[0], y: free[1], size: Math.min(PART_SIZE[kind], free[0] || free[1] ? 0.34 : 1), rot: kind === 'hangar' ? Math.PI : 0 }));
      selBarrel = draft.parts.length - 1;
    }
    renderChips(); renderBodyItem(); touch();
  }
  root.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addBodyItem(b.dataset.add));

  let selId = null, draft = null, selBarrel = 0, dirty = false, wasPaused = false, isOpen = false;
  const prev = { r: 50, cx: 0, cy: 0, w: 0, h: 0, press: null, drag: false, hover: -1 };

  function status(t, color = '#dfe6f2') { $('edStatus').innerHTML = `<span style="color:${color}">${esc(t)}</span>`; }
  function showTab(name) {
    root.querySelectorAll('.ed-tab').forEach(t => t.classList.toggle('sel', t.dataset.tab === name));
    $('paneTank').style.display = name === 'tank' ? '' : 'none';
    $('paneBarrels').style.display = name === 'barrels' ? '' : 'none';
    $('paneGlobal').style.display = name === 'global' ? '' : 'none';
    if (name === 'global') renderGlobal();
  }
  root.querySelectorAll('.ed-tab').forEach(t => t.onclick = () => showTab(t.dataset.tab));

  // ---------- modificador global: multiplica os atributos (mult[0..7]) de todos os tanques/corpos ----------
  const GLOBAL = [1, 1, 1, 1, 1, 1, 1, 1];
  function renderGlobal() {
    $('edGlobal').innerHTML = STATS.map(([n, col], i) => `<div class="ed-row"><label style="color:${col}">${n}</label>` +
      `<input type="number" data-glob="${i}" min="0" max="20" step="0.05" value="${GLOBAL[i]}"></div>`).join('');
    $('edGlobal').querySelectorAll('[data-glob]').forEach(el => el.addEventListener('input', () => {
      const v = parseFloat(el.value); if (Number.isFinite(v) && v >= 0) GLOBAL[+el.dataset.glob] = v; globalInfo();
    }));
    globalInfo();
  }
  function globalInfo() {
    const ch = GLOBAL.map((v, i) => v !== 1 ? `${STATS[i][0]} ×${+v.toFixed(3)}` : '').filter(Boolean);
    const nT = $('edGlobTanks').checked ? Object.keys(C).length : 0, nB = $('edGlobBodies').checked ? Object.keys(BODIES).length : 0;
    $('edGlobInfo').innerHTML = ch.length ? `Vai aplicar <b>${ch.join(', ')}</b> em ${nT} tanques${nB ? ` e ${nB} corpos` : ''}.` : 'Tudo em 1× — nada a aplicar.';
  }
  $('edGlobTanks').onchange = $('edGlobBodies').onchange = globalInfo;
  $('edGlobReset').onclick = () => { GLOBAL.fill(1); renderGlobal(); };
  $('edGlobApply').onclick = () => {
    if (NET.client && !NET.admin) { status('Numa partida online, só o host e os ADMs podem editar os tanques.', '#ee6b5a'); return; }
    const doT = $('edGlobTanks').checked, doB = $('edGlobBodies').checked;
    if (GLOBAL.every(v => v === 1) || (!doT && !doB)) { status('Nada a aplicar: mude algum multiplicador e marque tanques e/ou corpos.', '#e8cf5c'); return; }
    const desc = GLOBAL.map((v, i) => v !== 1 ? `${STATS[i][0]} ×${+v.toFixed(3)}` : '').filter(Boolean).join(', ');
    if (!confirm(`Multiplicar em TODOS os ${doT && doB ? 'tanques e corpos' : doT ? 'tanques' : 'corpos'}:\n${desc}\n\nIsso é salvo na hora (dá para desfazer aplicando o inverso, ex.: 1,2 → 0,8333).`)) return;
    const mul = m => { for (let i = 0; i < 8; i++) m[i] = +((m[i] ?? 1) * GLOBAL[i]).toFixed(4); };
    if (doT) for (const id in C) mul(C[id].mult);
    if (doB) for (const id in BODIES) mul(BODIES[id].mult);
    if (draft && ((mode === 'tank' && doT) || (mode === 'body' && doB))) mul(draft.mult);   // o rascunho aberto também (senão ao salvar ele voltaria ao valor antigo)
    saveClasses(); refreshTanks();
    status(`Aplicado a todos: ${desc}.`, '#62dc95');
    GLOBAL.fill(1); renderGlobal(); renderForm(); renderInfo(); drawPreview();
  };

  // ---------- abrir / fechar ----------
  function open() {
    if (isOpen) return;
    isOpen = true; wasPaused = paused;
    if (!NET.host && !NET.client) paused = true; // online, o jogo continua para os outros jogadores
    for (const k in keys) keys[k] = false; mouse.down = mouse.right = false;
    root.classList.remove('hidden');
    $('edUncap').checked = SETTINGS.uncapped;
    setMode(mode, true);
  }
  function startId() {
    if (selId && DICT()[selId]) return selId;
    if (mode === 'tank') return player && !player.dead && C[player.cls] ? player.cls : 'recruta';
    return player && !player.dead && BODIES[player.hull] ? player.hull : 'base';
  }
  function setMode(m, force) {
    if (!force && m === mode) return;
    if (!force && dirty && !confirm('Descartar as alterações não salvas?')) return;
    if (m !== mode) selId = null;
    mode = m; dirty = false; prev.hover = -1;
    root.querySelectorAll('.ed-mode span').forEach(x => x.classList.toggle('sel', x.dataset.mode === mode));
    $('edTitle').textContent = mode === 'tank' ? 'Editor de Tanques' : 'Editor de Corpos';
    $('edTabMain').textContent = mode === 'tank' ? 'Tanque' : 'Corpo';
    $('edTabParts').textContent = mode === 'tank' ? 'Canos / torretas' : 'Elementos e formas';
    root.querySelector('[data-act="add"]').style.display = mode === 'tank' ? '' : 'none';
    $('edAddBody').style.display = mode === 'body' ? '' : 'none';
    select(startId(), true);
    status(mode === 'tank' ? 'Escolha um tanque à esquerda (ou na árvore) ou crie um novo.'
      : 'Corpos: monte com elementos (torretas, hangares, auras, cura) e formas, cada um onde quiser. Combina com qualquer tanque.');
  }
  root.querySelectorAll('.ed-mode span').forEach(x => x.onclick = () => setMode(x.dataset.mode));
  function close() {
    if (dirty && !confirm('Descartar as alterações não salvas?')) return;
    dirty = false; isOpen = false; prev.press = null; prev.drag = false;
    root.classList.add('hidden');
    paused = wasPaused;
  }
  function select(id, force) {
    if (!force && dirty && id !== selId && !confirm('Descartar as alterações não salvas?')) return;
    selId = id; draft = strip(DICT()[id]); selBarrel = 0; dirty = false;
    renderAll(); scrollTreeToCurrent();
  }
  // Mudou algo no rascunho. full = também redesenhar a árvore (nome, nível, pais)
  function touch(full) {
    dirty = true; drawPreview(); renderInfo(); updateFoot();
    if (full) renderTree(); else updateDraftIcon();
    status('Alterações não salvas', '#e8cf5c');
  }
  function renderAll() { renderList(); renderForm(); renderChips(); renderBarrel(); drawPreview(); renderTree(); renderInfo(); updateFoot(); }

  // ---------- lista de tanques ----------
  function renderList() {
    let h = `<button class="ed-btn pri" id="edNew" style="width:100%">+ Novo ${NOUN()}</button>
             <button class="ed-btn" id="edDup" style="width:100%;margin-top:6px">Duplicar selecionado</button>`;
    if (!DICT()[selId]) h += `<div class="ed-group">Não salvo</div><div class="ed-item sel"><span>${esc(draft.name)}</span><small>novo</small></div>`;
    let lastLv = null;
    for (const id of sortIds(Object.keys(DICT()).filter(id => !id.startsWith('__')))) {
      const c = DICT()[id];
      if (c.level !== lastLv) { h += `<div class="ed-group">Nível ${c.level}</div>`; lastLv = c.level; }
      const tag = !isDefault(id) ? 'criado' : isModified(id) ? 'editado' : '';
      h += `<div class="ed-item ${id === selId ? 'sel' : ''}" data-id="${esc(id)}"><span>${esc(c.name)}</span><small>${tag}</small></div>`;
    }
    $('edList').innerHTML = h;
    $('edList').querySelectorAll('.ed-item[data-id]').forEach(el => el.onclick = () => select(el.dataset.id));
    $('edNew').onclick = newTank;
    $('edDup').onclick = dupTank;
  }

  // ---------- formulário da classe ----------
  function renderForm() {
    if (mode === 'body') { renderBodyForm(); return; }
    const d = draft;
    $('edForm').innerHTML = `
      <h3>Identidade</h3>
      <div class="ed-row"><label>Nome</label><input type="text" data-f="name" maxlength="24" value="${esc(d.name)}"></div>
      <div class="ed-row"><label>Nível em que é obtido</label><input type="number" data-f="level" min="1" max="3000" step="1" value="${d.level}"></div>
      <div class="ed-hint">De quais tanques ele evolui: clique nos tanques da árvore, abaixo da prévia.</div>
      <h3>Propriedades</h3>
      <div class="ed-row"><label>Tamanho do tanque ×</label><input type="number" data-f="size" min="0.2" max="6" step="0.05" value="${d.size || 1}"></div>
      <div class="ed-row"><label>Campo de visão ×</label><input type="number" data-f="fov" min="0.3" max="4" step="0.05" value="${d.fov}"></div>
      <div class="ed-row"><label>Máximo de drones</label><input type="number" data-f="maxDrones" min="0" max="80" step="1" value="${d.maxDrones}"></div>
      <div class="ed-row"><label><input type="checkbox" data-f="invis" ${d.invis ? 'checked' : ''}>Fica invisível quando parado</label></div>
      <div class="ed-row"><label><input type="checkbox" data-f="spin" ${d.spin ? 'checked' : ''}>Gira sozinho</label></div>
      <div class="ed-row"><label>Roubo de vida (% do dano que vira vida)</label><input type="number" data-f="lifesteal" min="0" max="100" step="1" value="${Math.round((d.lifesteal || 0) * 100)}"></div>
      <div class="ed-row"><label>Enfeite visual</label><select data-deco>${[['', 'Nenhum'], ['ascended', 'Anel prateado (nível 90)'], ['celestial', 'Celestial (estrelas)'], ['divine', 'Divine (halo dourado)'], ['angelical', 'Angelical (halo e orbes)'], ['ethereal', 'Etéreo (anéis violeta)'], ['primordial', 'Primordial (coroa de chamas)'], ['cosmic', 'Cósmico (órbitas e planetas)'], ['infinite', 'Infinito (anel arco-íris)']]
        .map(([v, n]) => `<option value="${v}" ${(d.deco || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <h3>Multiplicadores de atributos base</h3>
      <div class="ed-mults">${STATS.map(([n, col], i) => `<div class="ed-row"><label style="color:${col}">${n}</label><input type="number" data-mult="${i}" min="0" max="20" step="0.05" value="${d.mult[i]}"></div>`).join('')}</div>
      <div class="ed-hint">1 = normal; 1.5 = +50%; 0.5 = metade. Em Recarga, valores maiores atiram mais rápido.
      Esses multiplicadores valem para o tanque inteiro; os de cada cano ficam na aba “Canos / torretas”.</div>
      <h3>Evolução</h3>`;
    const f = $('edForm');
    f.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => {
      const k = el.dataset.f;
      if (el.type === 'checkbox') d[k] = el.checked;
      else if (el.type === 'number') {
        const v = parseFloat(el.value); if (!Number.isFinite(v)) return;
        d[k] = k === 'level' || k === 'maxDrones' ? Math.max(k === 'level' ? 1 : 0, Math.round(v)) : k === 'size' ? Math.min(6, Math.max(0.2, v))
          : k === 'lifesteal' ? Math.min(1, Math.max(0, v / 100)) : v;
      } else { d[k] = el.value; if (!DICT()[selId]) renderList(); }
      touch(k === 'name' || k === 'level');
    }));
    f.querySelector('[data-deco]').addEventListener('change', e => { d.deco = e.target.value; touch(); });
    f.querySelectorAll('[data-mult]').forEach(el => el.addEventListener('input', () => {
      const v = parseFloat(el.value); if (!Number.isFinite(v)) return;
      d.mult[+el.dataset.mult] = Math.max(0, v); touch();
    }));
  }

  // formulário do corpo
  function renderBodyForm() {
    const d = draft, opt = (list, cur) => list.map(([v, n]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${n}</option>`).join('');
    const num = (k, label, min, max, step, val) => `<div class="ed-row"><label>${label}</label><input type="number" data-f="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
    $('edForm').innerHTML = `
      <h3>Identidade</h3>
      <div class="ed-row"><label>Nome</label><input type="text" data-f="name" maxlength="24" value="${esc(d.name)}"></div>
      <div class="ed-row"><label>Nível em que é obtido</label><input type="number" data-f="level" min="1" max="3000" step="1" value="${d.level}"></div>
      <div class="ed-hint">De quais corpos ele evolui: clique nos corpos da árvore, abaixo da prévia. O corpo combina com qualquer tanque.</div>
      <h3>Formato</h3>
      <div class="ed-row"><label>Formato do corpo</label><select data-f="sides">${opt([[0, 'Redondo'], [3, 'Triângulo'], [4, 'Quadrado'], [5, 'Pentágono'], [6, 'Hexágono'], [7, 'Heptágono'], [8, 'Octógono'], [10, 'Decágono'], [12, 'Dodecágono']], d.sides || 0)}</select></div>
      ${num('size', 'Tamanho ×', 0.3, 4, 0.05, d.size || 1)}
      <h3>Blindagem (atrás do tanque)</h3>
      ${num('armorSides', 'Lados / pontas (0 = sem blindagem)', 0, 24, 1, d.armorSides || 0)}
      <div class="ed-row"><label><input type="checkbox" data-f="armorStar" ${d.armorStar ? 'checked' : ''}>Em estrela (espinhos)</label></div>
      ${num('armorSize', 'Tamanho da blindagem ×', 1, 3, 0.05, d.armorSize || 1.3)}
      ${num('armorSpin', 'Giro (−0,3 a 0,3; 0 = segue o tanque)', -0.3, 0.3, 0.005, d.armorSpin || 0)}
      <div class="ed-hint">Torretas, hangares, auras, cura e formas cosméticas ficam na aba <b>Elementos e formas</b>: adicione quantos quiser e posicione cada um na prévia (Shift + arrastar).</div>
      <h3>Multiplicadores de atributos</h3>
      <div class="ed-mults">${STATS.map(([n, col], i) => `<div class="ed-row"><label style="color:${col}">${n}</label><input type="number" data-mult="${i}" min="0" max="20" step="0.05" value="${d.mult[i]}"></div>`).join('')}</div>
      <div class="ed-hint">Multiplicam os do tanque (ex.: Vida 1,5 = +50% de vida para qualquer tanque com este corpo).</div>
      <h3>Evolução</h3>`;
    const f = $('edForm');
    f.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => {
      const k = el.dataset.f;
      if (el.type === 'checkbox') d[k] = el.checked;
      else if (el.type === 'number') {
        const v = parseFloat(el.value); if (!Number.isFinite(v)) return;
        d[k] = ['level', 'armorSides'].includes(k) ? Math.max(k === 'level' ? 1 : 0, Math.round(v)) : v;
      } else if (k === 'sides') d[k] = +el.value || 0;
      else { d[k] = el.value; if (k === 'name' && !DICT()[selId]) renderList(); }
      touch(k === 'name' || k === 'level');
    }));
    f.querySelectorAll('[data-mult]').forEach(el => el.addEventListener('input', () => {
      const v = parseFloat(el.value); if (!Number.isFinite(v)) return;
      d.mult[+el.dataset.mult] = Math.max(0, v); touch();
    }));
  }

  // ---------- canos ----------
  function renderChips() {
    if (mode === 'body') {
      $('edChips').innerHTML = bodyItems().map((it, i) => `<span class="ed-chip ${i === selBarrel ? 'sel' : ''}" data-b="${i}" ${it.L === 'decos' ? 'style="font-style:italic"' : ''}>${esc(itemName(it))}${(it.o.rep || 1) > 1 ? ' ×' + it.o.rep : ''}</span>`).join('')
        || '<span class="ed-hint">Corpo vazio: adicione elementos e formas.</span>';
      $('edChips').querySelectorAll('[data-b]').forEach(el => el.onclick = () => { selBarrel = +el.dataset.b; renderChips(); renderBodyItem(); drawPreview(); });
      return;
    }
    $('edChips').innerHTML = draft.barrels.map((b, i) =>
      `<span class="ed-chip ${i === selBarrel ? 'sel' : ''}" data-b="${i}">${i + 1}. ${typeName(b.type)} ${Math.round(b.a * R2D)}°${repOf(b) > 1 ? ' ×' + repOf(b) : ''}</span>`).join('')
      || '<span class="ed-hint">Nenhum cano ainda.</span>';
    $('edChips').querySelectorAll('[data-b]').forEach(el => el.onclick = () => { selBarrel = +el.dataset.b; renderChips(); renderBarrel(); drawPreview(); });
  }
  function renderBarrel() {
    if (mode === 'body') { renderBodyItem(); return; }
    const el = $('edBarrel'), b = draft.barrels[selBarrel];
    if (!b) { el.innerHTML = '<div class="ed-hint">Clique em “+ Cano” para adicionar uma torreta.</div>'; return; }
    const row = (label, inner) => `<div class="ed-row"><label>${label}</label>${inner}</div>`;
    el.innerHTML = `<h3>${mode === 'body' ? (b.msize > 0 ? 'Torreta' : 'Cano do corpo') : 'Cano'} ${selBarrel + 1}</h3>`
      + (mode === 'body' ? `<div class="ed-hint">Torretas ficam por cima do corpo, numa base redonda, e miram conforme a “Mira das torretas” (aba Corpo).
        O ângulo é relativo à mira. Base 0 = cano por baixo do corpo (como um hangar).</div>` : '')
      + BF.filter(f => (!f[6] || f[6] === b.type) && (!f[7] || f[7] === mode)).map(([k, label, kind, a1, a2, a3]) => {
      if (kind === 'select') return row(label, `<select data-bf="${k}">${a1.map(([v, t]) => `<option value="${v}" ${b[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
      if (kind === 'check') return row(label, `<input type="checkbox" data-bf="${k}" ${b[k] ? 'checked' : ''}>`);
      if (kind === 'angle') {
        const deg = Math.round(b.a * R2D * 10) / 10;
        return row(label, `<input type="range" data-bf="a" data-deg min="-180" max="180" step="1" value="${deg}"><input type="number" data-bf="a" data-deg min="-360" max="360" step="1" value="${deg}">`);
      }
      return row(label, `<input type="number" data-bf="${k}" min="${a1}" max="${a2}" step="${a3}" value="${+(+b[k] || 0).toFixed(3)}">`);
    }).join('') + `<div class="ed-hint">Espelhamento radial: o cano é repetido em volta do tanque, igualmente espaçado
      (2 = frente e trás, 4 = em cruz, 8 = octo…). Mudar este cano muda todas as cópias.
      “Alternar disparos” faz as cópias atirarem em sequência, em vez de todas juntas.</div>` +
      (b.type === 'drone' ? `<div class="ed-hint">Autodestruição: depois desse tempo o drone some (como um tiro no fim do alcance)
      e o tanque lança outro no lugar (um ciclo contínuo de drones).</div>` : '');
    el.querySelectorAll('[data-bf]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.bf;
      if (inp.type === 'checkbox') b[k] = inp.checked;
      else if (inp.tagName === 'SELECT') {
        b[k] = inp.value;
        if (k === 'type') {
          if (b.type === 'drone') { b.shape = 'drone'; if (!draft.maxDrones) { draft.maxDrones = 6; renderForm(); } }
          else if (b.type === 'trap') { b.shape = 'trap'; if (b.life < 5) b.life = 12; if (b.speed < 1.5) b.speed = 2; }
          else if (b.shape === 'drone' || b.shape === 'trap') b.shape = 'rect';
        }
        // trocar o formato volta as larguras do começo/fim para as dele (dá para ajustar depois)
        if (k === 'type' || k === 'shape') { [b.w0, b.w1] = BARREL_W[b.shape] || BARREL_W.rect; renderBarrel(); }
      } else {
        let v = parseFloat(inp.value); if (!Number.isFinite(v)) return;
        if (inp.hasAttribute('data-deg')) { el.querySelectorAll('[data-deg]').forEach(o => { if (o !== inp) o.value = inp.value; }); v /= R2D; }
        if (k === 'rep') v = Math.max(1, Math.min(32, Math.round(v)));
        b[k] = v;
      }
      renderChips(); touch();
    }));
  }
  function syncAngleInputs() {
    if (mode === 'body') {
      const it = bodyItems()[selBarrel]; if (!it) return;
      const deg = Math.round((it.o.rot || 0) * R2D * 10) / 10;
      $('edBarrel').querySelectorAll('[data-deg]').forEach(o => { o.value = deg; });
      for (const k of ['x', 'y']) $('edBarrel').querySelectorAll(`[data-bf="${k}"]`).forEach(o => { o.value = +(+it.o[k] || 0).toFixed(3); });
      return;
    }
    const b = draft.barrels[selBarrel]; if (!b) return;
    const deg = Math.round(b.a * R2D * 10) / 10;
    $('edBarrel').querySelectorAll('[data-deg]').forEach(o => { o.value = deg; });
    for (const k of ['x', 'fwd', 'mx', 'my']) $('edBarrel').querySelectorAll(`[data-bf="${k}"]`).forEach(o => { o.value = +(+b[k] || 0).toFixed(3); });
  }
  root.querySelectorAll('[data-act]').forEach(btn => btn.onclick = () => {
    if (mode === 'body') { bodyAct(btn.dataset.act); return; }
    const bs = draft.barrels, b = bs[selBarrel], act = btn.dataset.act;
    if (act === 'add') { bs.push(B({})); selBarrel = bs.length - 1; }
    else if (!b) return;
    else if (act === 'dup') { bs.splice(selBarrel + 1, 0, clone(b)); selBarrel++; }
    else if (act === 'mirror') {
      const m = clone(b);
      if (Math.abs(b.a) < 1e-6 && Math.abs(b.x) < 1e-6 && Math.abs(b.my || 0) < 1e-6) {
        if (mode === 'body' && Math.abs(b.mx || 0) > 1e-6) m.mx = -b.mx; else m.a = Math.PI; // peça central: espelha para trás
      } else { m.a = -b.a; m.x = -b.x; m.my = -(b.my || 0); }
      bs.splice(selBarrel + 1, 0, m); selBarrel++;
    }
    else if (act === 'back' && selBarrel > 0) { [bs[selBarrel - 1], bs[selBarrel]] = [bs[selBarrel], bs[selBarrel - 1]]; selBarrel--; }
    else if (act === 'front' && selBarrel < bs.length - 1) { [bs[selBarrel + 1], bs[selBarrel]] = [bs[selBarrel], bs[selBarrel + 1]]; selBarrel++; }
    else if (act === 'del') { bs.splice(selBarrel, 1); selBarrel = Math.max(0, Math.min(selBarrel, bs.length - 1)); }
    renderChips(); renderBarrel(); touch();
  });

  // ações nos elementos/formas do corpo (a ordem vale dentro de cada lista)
  function bodyAct(act) {
    const it = bodyItems()[selBarrel]; if (!it) return;
    const list = draft[it.L], i = it.i, base = it.L === 'parts' ? 0 : draft.parts.length;
    if (act === 'dup') { const c = clone(it.o); if (Math.abs(c.x) > 1e-6 || Math.abs(c.y) > 1e-6) c.y = (c.y || 0) + 0.3; list.splice(i + 1, 0, c); selBarrel = base + i + 1; }
    else if (act === 'mirror') { const c = clone(it.o); if (Math.abs(c.y) > 1e-6) { c.y = -c.y; c.rot = -(c.rot || 0); } else { c.x = -c.x; c.rot = Math.PI - (c.rot || 0); } list.splice(i + 1, 0, c); selBarrel = base + i + 1; }
    else if (act === 'back' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; selBarrel--; }
    else if (act === 'front' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; selBarrel++; }
    else if (act === 'del') { list.splice(i, 1); selBarrel = Math.max(0, Math.min(selBarrel, bodyItems().length - 1)); }
    renderChips(); renderBodyItem(); touch();
  }

  // ---------- prévia grande ----------
  function drawPreview() {
    const box = $('edPrevBox'), cv = $('edCanvas'), dpr = dprOf();
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const pc = cv.getContext('2d'), d = NORM(draft, draft.id);
    pc.setTransform(dpr, 0, 0, dpr, 0, 0); pc.clearRect(0, 0, w, h);
    pc.strokeStyle = '#252d3d'; pc.lineWidth = 1; pc.beginPath();
    for (let x = (w / 2) % 30; x <= w; x += 30) { pc.moveTo(x, 0); pc.lineTo(x, h); }
    for (let y = (h / 2) % 30; y <= h; y += 30) { pc.moveTo(0, y); pc.lineTo(w, y); }
    pc.stroke();
    prev.w = w; prev.h = h; prev.cx = w / 2; prev.cy = h / 2;
    prev.r = Math.min(90, (Math.min(w, h) / 2 - 18) / extentOf(d));
    drawClass(pc, d, prev.cx, prev.cy, prev.r, 0, Math.max(2.5, prev.r * 0.08));
    if (Math.abs((d.size || 1) - 1) > 0.001) {   // compara com o tamanho normal
      pc.save(); pc.setLineDash([5, 5]); pc.lineWidth = 2; pc.strokeStyle = '#ffffff66';
      pc.beginPath(); pc.arc(prev.cx, prev.cy, prev.r / d.size, 0, Math.PI * 2); pc.stroke(); pc.restore();
      pc.fillStyle = '#9fb3d1'; pc.font = '12px "Segoe UI",sans-serif'; pc.textAlign = 'left'; pc.textBaseline = 'alphabetic';
      pc.fillText(`tamanho ×${+d.size.toFixed(2)} (tracejado = tamanho normal)`, 10, 18);
    }
    const outline = (i, color, dash, lw) => {
      const b = d.barrels[i]; if (!b) return;
      copiesOf(b).forEach((g, k) => {
        pc.save(); pc.translate(prev.cx + g.mx * prev.r, prev.cy + g.my * prev.r);
        pc.setLineDash(dash); pc.lineWidth = k ? lw * 0.6 : lw; pc.strokeStyle = color; pc.globalAlpha = k ? 0.55 : 1;
        if (g.msize > 0) { pc.beginPath(); pc.arc(0, 0, g.msize * prev.r, 0, Math.PI * 2); pc.stroke(); }
        pc.rotate(g.a);
        withCtx(pc, () => barrelPath(g, prev.r, 0));
        pc.stroke();
        pc.restore();
      });
    };
    if (mode === 'body') {
      const outlineB = (i, color, dash, lw) => {
        const it = bodyItems()[i]; if (!it) return;
        itemCopies(it).forEach((g, k) => {
          pc.save(); pc.translate(prev.cx + g.x * prev.r, prev.cy + g.y * prev.r);
          pc.setLineDash(dash); pc.lineWidth = k ? lw * 0.6 : lw; pc.strokeStyle = color; pc.globalAlpha = k ? 0.55 : 1;
          const rad = it.L === 'parts' ? g.size : g.size * (g.shape === 'blade' || g.shape === 'rect' || g.shape === 'poly' ? Math.max(1, g.stretch) : 1);
          pc.beginPath(); pc.arc(0, 0, Math.max(rad, 0.08) * prev.r + 3, 0, Math.PI * 2); pc.stroke();
          if (!k && !roundItem(g)) {   // traço do ângulo
            const a = it.L === 'parts' ? idleAim(g, 0) : g.rot;
            pc.setLineDash([]); pc.beginPath(); pc.moveTo(0, 0); pc.lineTo(Math.cos(a) * (rad * prev.r + 14), Math.sin(a) * (rad * prev.r + 14)); pc.stroke();
          }
          pc.restore();
        });
      };
      if (prev.hover >= 0 && prev.hover !== selBarrel) outlineB(prev.hover, '#ffffffaa', [4, 4], 2);
      outlineB(selBarrel, '#e8cf5c', [7, 5], 3);
      const it = bodyItems()[selBarrel];
      if (it && prev.drag) {
        const o = it.o, tx = prev.cx + (+o.x || 0) * prev.r, ty = prev.cy + (+o.y || 0) * prev.r - ((+o.size || 0.3) * prev.r + 22);
        const txt = prev.press && prev.press.move ? `posição ${(+o.x).toFixed(2)}, ${(+o.y).toFixed(2)}` : Math.round((o.rot || 0) * R2D) + '°';
        pc.font = 'bold 15px "Segoe UI",sans-serif'; pc.textAlign = 'center'; pc.textBaseline = 'middle';
        pc.lineWidth = 4; pc.strokeStyle = '#111722'; pc.setLineDash([]);
        pc.strokeText(txt, tx, ty); pc.fillStyle = '#e8cf5c'; pc.fillText(txt, tx, ty);
      }
    } else {
    if (prev.hover >= 0 && prev.hover !== selBarrel) outline(prev.hover, '#ffffffaa', [4, 4], 2);
    outline(selBarrel, '#e8cf5c', [7, 5], 3);
    }
    const b = mode === 'tank' && d.barrels[selBarrel];
    if (b && prev.drag) {
      const ox = prev.cx + (b.mx || 0) * prev.r, oy = prev.cy + (b.my || 0) * prev.r, far = ((b.fwd || 0) + b.len) * prev.r + 26;
      const tx = ox + Math.cos(b.a) * far, ty = oy + Math.sin(b.a) * far;
      pc.font = 'bold 15px "Segoe UI",sans-serif'; pc.textAlign = 'center'; pc.textBaseline = 'middle';
      pc.lineWidth = 4; pc.strokeStyle = '#111722'; pc.setLineDash([]);
      const txt = prev.press && prev.press.move
        ? (mode === 'body' ? `base ${(+b.mx).toFixed(2)}, ${(+b.my).toFixed(2)}` : `lado ${(+b.x).toFixed(2)} · avanço ${(+b.fwd || 0).toFixed(2)}`)
        : Math.round(b.a * R2D) + '°';
      pc.strokeText(txt, tx, ty); pc.fillStyle = '#e8cf5c'; pc.fillText(txt, tx, ty);
    }
    pc.fillStyle = '#9fb3d1'; pc.font = '12px "Segoe UI",sans-serif'; pc.textAlign = 'right'; pc.textBaseline = 'alphabetic';
    pc.fillText('frente →', w - 10, 18);
  }
  function canvasPos(e) { const r = $('edCanvas').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function hitBarrel(p) {
    const bs = draft.barrels.map(b => B(b));
    for (let i = bs.length - 1; i >= 0; i--) {
      for (const g of copiesOf(bs[i])) {
        const dx = (p.x - prev.cx) / prev.r - g.mx, dy = (p.y - prev.cy) / prev.r - g.my;
        if (g.msize > 0 && dx * dx + dy * dy <= g.msize * g.msize) return i;   // base da torreta
        const c = Math.cos(g.a), s = Math.sin(g.a);
        const lx = dx * c + dy * s - (g.fwd || 0), ly = -dx * s + dy * c;
        if (lx >= 0 && lx <= g.len && Math.abs(ly - g.x) <= Math.max(g.w * 0.75, 0.3)) return i;
      }
    }
    return -1;
  }
  // Clique só seleciona; o ângulo muda apenas ao arrastar (mais de 4 px), de forma relativa (sem pulo)
  $('edCanvas').addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    if (mode === 'body') {
      const p = canvasPos(e), h = hitBody(p); if (!h) return;
      if (h.idx !== selBarrel) { selBarrel = h.idx; renderChips(); renderBodyItem(); }
      showTab('barrels');
      const o = bodyItems()[h.idx].o, px = prev.cx + h.g.x * prev.r, py = prev.cy + h.g.y * prev.r;   // gira em volta da própria posição
      prev.press = { i: h.idx, x: p.x, y: p.y, off: h.g.off, px, py, p0: Math.atan2(p.y - py, p.x - px), r0: +o.rot || 0, x0: +o.x || 0, y0: +o.y || 0,
        move: e.shiftKey || roundItem(h.g) };
      prev.drag = false; drawPreview(); e.preventDefault(); return;
    }
    const p = canvasPos(e), i = hitBarrel(p);
    if (i < 0) return;
    if (i !== selBarrel) { selBarrel = i; renderChips(); renderBarrel(); }
    showTab('barrels');
    const b = draft.barrels[i], px = prev.cx + (b.mx || 0) * prev.r, py = prev.cy + (b.my || 0) * prev.r;   // gira em volta da própria base
    prev.press = { i, x: p.x, y: p.y, a0: b.a, px, py, p0: Math.atan2(p.y - py, p.x - px), move: e.shiftKey,
      x0: +b.x || 0, f0: +b.fwd || 0, mx0: +b.mx || 0, my0: +b.my || 0 };
    prev.drag = false; drawPreview();
    e.preventDefault();
  });
  addEventListener('mousemove', e => {
    if (!isOpen) return;
    const cv = $('edCanvas');
    if (prev.press) {
      const p = canvasPos(e), pr = prev.press;
      if (!prev.drag && Math.hypot(p.x - pr.x, p.y - pr.y) < 4) return;
      prev.drag = true; cv.style.cursor = 'grabbing';
      if (mode === 'body') {
        const it = bodyItems()[pr.i]; if (!it) return;
        const o = it.o;
        if (pr.move) {   // move a peça (encaixe de 0,05; Alt = livre). Arrastando uma cópia, a original se move junto
          const snap = v => e.altKey ? Math.round(v * 1000) / 1000 : Math.round(v * 20) / 20;
          const dx = (p.x - pr.x) / prev.r, dy = (p.y - pr.y) / prev.r, c = Math.cos(-pr.off), s = Math.sin(-pr.off);
          o.x = Math.max(-4, Math.min(4, snap(pr.x0 + dx * c - dy * s))); o.y = Math.max(-4, Math.min(4, snap(pr.y0 + dx * s + dy * c)));
        } else {
          let a = pr.r0 + angDiff(pr.p0, Math.atan2(p.y - pr.py, p.x - pr.px));
          if (!e.altKey && !e.ctrlKey) a = Math.round(a * R2D / 5) * 5 / R2D;
          o.rot = Math.atan2(Math.sin(a), Math.cos(a));
        }
        renderChips(); syncAngleInputs(); touch(); return;
      }
      const b = draft.barrels[pr.i]; if (!b) return;
      if (pr.move) {   // Shift: move a peça (encaixe de 0,05; Alt = livre)
        const snap = v => e.altKey ? Math.round(v * 1000) / 1000 : Math.round(v * 20) / 20;
        const dx = (p.x - pr.x) / prev.r, dy = (p.y - pr.y) / prev.r;
        if (mode === 'body') { b.mx = Math.max(-3, Math.min(3, snap(pr.mx0 + dx))); b.my = Math.max(-3, Math.min(3, snap(pr.my0 + dy))); }
        else {   // tanque: o movimento vira deslocamento lateral e avanço ao longo do cano
          const c = Math.cos(b.a), s = Math.sin(b.a);
          b.fwd = Math.max(-2, Math.min(4, snap(pr.f0 + dx * c + dy * s)));
          b.x = Math.max(-3, Math.min(3, snap(pr.x0 - dx * s + dy * c)));
        }
      } else {
        let a = pr.a0 + angDiff(pr.p0, Math.atan2(p.y - pr.py, p.x - pr.px));
        if (!e.altKey && !e.ctrlKey) a = Math.round(a * R2D / 5) * 5 / R2D;
        b.a = Math.atan2(Math.sin(a), Math.cos(a));
      }
      renderChips(); syncAngleInputs(); touch();
    } else if (e.target === cv) {
      const hb = mode === 'body' ? hitBody(canvasPos(e)) : null, h = mode === 'body' ? (hb ? hb.idx : -1) : hitBarrel(canvasPos(e));
      cv.style.cursor = h >= 0 && hb && roundItem(hb.g) ? 'move' : h >= 0 ? (e.shiftKey ? 'move' : 'grab') : 'default';
      if (h !== prev.hover) { prev.hover = h; drawPreview(); }
    } else if (prev.hover !== -1) { prev.hover = -1; drawPreview(); }
  });
  addEventListener('mouseup', () => {
    if (!prev.press) return;
    prev.press = null; prev.drag = false; $('edCanvas').style.cursor = 'grab'; drawPreview();
  });

  // celular: arrastar o dedo na prévia gira o cano (converte o toque nos eventos de mouse acima)
  {
    const cv = $('edCanvas'); cv.style.touchAction = 'none';
    const fwd = type => e => {
      const t = e.changedTouches[0]; if (!t) return; e.preventDefault();
      cv.dispatchEvent(new MouseEvent(type, { clientX: t.clientX, clientY: t.clientY, button: 0, bubbles: true }));
    };
    cv.addEventListener('touchstart', fwd('mousedown'), { passive: false });
    cv.addEventListener('touchmove', fwd('mousemove'), { passive: false });
    cv.addEventListener('touchend', fwd('mouseup'), { passive: false });
  }

  // ---------- árvore de evolução ----------
  // Inclui o rascunho (mesmo que ainda não salvo) para mostrar como vai ficar
  function viewClasses() { const V = { ...DICT() }; V[draft.id] = NORM(draft, draft.id); return V; }
  const ICON = 64;
  function drawIcon(cv, cls) {
    const dpr = dprOf();
    cv.width = ICON * dpr; cv.height = (ICON - 8) * dpr; cv.style.width = ICON + 'px'; cv.style.height = (ICON - 8) + 'px';
    const pc = cv.getContext('2d'); pc.setTransform(dpr, 0, 0, dpr, 0, 0); pc.clearRect(0, 0, ICON, ICON);
    const r = Math.min(14, ((ICON - 8) / 2 - 3) / extentOf(cls));
    drawClass(pc, cls, ICON / 2, (ICON - 8) / 2, r, -Math.PI / 4, Math.max(1.5, r * 0.13));
  }
  function renderTree() {
    const V = viewClasses(), ids = Object.keys(V), d = draft;
    const levels = [...new Set(ids.map(id => V[id].level))].sort((a, b) => a - b);
    // Ordena cada linha pela posição média dos pais (diminui cruzamentos)
    const pos = {}, rows = [];
    for (const lv of levels) {
      const row = ids.filter(id => V[id].level === lv);
      const key = id => { const ps = V[id].parents.filter(p => pos[p] !== undefined); return ps.length ? ps.reduce((s, p) => s + pos[p], 0) / ps.length : 2; };
      row.sort((a, b) => key(a) - key(b) || V[a].name.localeCompare(V[b].name));
      row.forEach((id, i) => { pos[id] = (i + 0.5) / row.length; });
      rows.push([lv, row]);
    }
    const isPar = id => d.parents.includes(id), isChild = id => id !== d.id && V[id].parents.includes(d.id);
    let h = '<svg id="edTreeSvg"></svg>';
    for (const [lv, row] of rows) {
      h += `<div class="tree-lvl">Nível ${lv}${!SETTINGS.uncapped && lv > BASE_MAX_LEVEL ? ' — precisa de “Sem limite de nível”' : ''}</div><div class="tree-row">`;
      for (const id of row) {
        const cls = id === d.id ? 'cur' : isPar(id) ? 'parent' : isChild(id) ? 'child' : '';
        const tip = id === d.id ? 'Tanque em edição' : isPar(id) ? 'Clique para remover como pré-requisito' : 'Clique para fazer o tanque em edição evoluir deste';
        h += `<div class="tnode ${cls}" data-id="${esc(id)}" title="${esc(V[id].name)} (nível ${lv}) — ${tip}">`
          + (isPar(id) ? '<span class="badge">✓</span>' : '')
          + (id !== d.id && DICT()[id] ? `<span class="edit" data-edit="1" title="Abrir no editor">✎</span>` : '')
          + `<canvas></canvas><div>${esc(V[id].name)}</div></div>`;
      }
      h += '</div>';
    }
    const tree = $('edTree');
    tree.innerHTML = h;
    tree.querySelectorAll('.tnode').forEach(n => {
      const id = n.dataset.id;
      drawIcon(n.querySelector('canvas'), V[id]);
      n.onclick = e => {
        if (e.target.dataset.edit) { select(id); return; }
        if (id === d.id) return;
        d.parents = isPar(id) ? d.parents.filter(p => p !== id) : [...d.parents, id];
        touch(true);
      };
    });
    drawEdges(V);
  }
  function drawEdges(V) {
    const tree = $('edTree'), svg = $('edTreeSvg'); if (!svg) return;
    V = V || viewClasses();
    const nodes = {}; tree.querySelectorAll('.tnode').forEach(n => { nodes[n.dataset.id] = n; });
    svg.setAttribute('width', tree.scrollWidth); svg.setAttribute('height', tree.scrollHeight);
    const d = draft; let dim = '', hi = '';
    for (const id in V) {
      const cn = nodes[id]; if (!cn) continue;
      for (const p of V[id].parents) {
        const pn = nodes[p]; if (!pn) continue;
        const x1 = pn.offsetLeft + pn.offsetWidth / 2, y1 = pn.offsetTop + pn.offsetHeight;
        const x2 = cn.offsetLeft + cn.offsetWidth / 2, y2 = cn.offsetTop;
        const dy = Math.max(30, Math.abs(y2 - y1) / 2);
        const path = `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
        if (id === d.id) hi += `<path d="${path}" stroke="#62dc95" stroke-width="3" fill="none"/>`;
        else if (p === d.id) hi += `<path d="${path}" stroke="#3db4e6" stroke-width="2.5" fill="none"/>`;
        else dim += `<path d="${path}" stroke="#3a4660" stroke-width="2" fill="none"/>`;
      }
    }
    svg.innerHTML = dim + hi;
  }
  function updateDraftIcon() {
    const n = [...$('edTree').querySelectorAll('.tnode')].find(x => x.dataset.id === draft.id);
    if (n) drawIcon(n.querySelector('canvas'), NORM(draft, draft.id));
  }
  function scrollTreeToCurrent() {
    const n = [...$('edTree').querySelectorAll('.tnode')].find(x => x.dataset.id === draft.id);
    if (n) n.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function renderInfo() {
    const V = DICT(), d = draft, name = id => V[id] ? esc(V[id].name) : '?';
    const children = Object.keys(V).filter(id => id !== d.id && V[id].parents.includes(d.id));
    const warns = [];
    if (d.id !== ROOT() && !d.parents.length) warns.push(`Nenhum ${NOUN()} evolui para este: ele não poderá ser obtido. Marque um na árvore.`);
    if (mode === 'tank' && d.barrels.some(b => b.type === 'drone') && !d.maxDrones) warns.push(mode === 'body' ? 'Há lançadores de drone, mas “Drones extras” é 0.' : 'Há canos de drone, mas o máximo de drones é 0.');
    if (!SETTINGS.uncapped && d.level > BASE_MAX_LEVEL) warns.push(`Nível ${d.level} só é alcançável com “Sem limite de nível”.`);
    $('edInfo').innerHTML = `
      <div style="font-size:13px;margin:3px 0"><b style="color:#62dc95">Evolui de:</b> ${d.parents.map(name).join(', ') || '—'}</div>
      <div style="font-size:13px;margin:3px 0"><b style="color:#3db4e6">Evolui para:</b> ${children.map(name).join(', ') || '—'}</div>
      ${warns.map(w => `<div class="ed-warn">⚠ ${w}</div>`).join('')}`;
  }
  function updateFoot() {
    const saved = !!DICT()[selId];
    $('edDelete').disabled = selId === ROOT();
    $('edRestore').disabled = !saved || !isDefault(selId) || (!isModified(selId) && !dirty);
  }

  // ---------- ações ----------
  function newId() { return (mode === 'tank' ? 'custom_' : 'cbody_') + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  function newTank() {
    if (dirty && !confirm('Descartar as alterações não salvas?')) return;
    const id = newId();
    draft = strip(mode === 'tank' ? normalizeClass({ name: 'Novo Tanque', level: 15, parents: ['recruta'], barrels: [B({})] }, id)
      : normalizeBody({ name: 'Novo Corpo', level: 15, parents: ['base'], parts: [{ kind: 'turret' }] }, id));
    selId = id; selBarrel = 0; dirty = true;
    renderAll(); scrollTreeToCurrent(); status(`Novo ${NOUN()} — ajuste e clique em Salvar.`, '#e8cf5c');
  }
  function dupTank() {
    if (dirty && !confirm('Descartar as alterações não salvas?')) return;
    const id = newId();
    draft = { ...clone(draft), id, name: (draft.name + ' (cópia)').slice(0, 24) };
    selId = id; selBarrel = 0; dirty = true;
    renderAll(); scrollTreeToCurrent(); status('Cópia criada — clique em Salvar para guardar.', '#e8cf5c');
  }
  function save() {
    if (!String(draft.name).trim()) { status(`Dê um nome ao ${NOUN()}.`, '#ee6b5a'); return false; }
    DICT()[draft.id] = NORM(draft, draft.id);
    REBUILD(); saveClasses(); refreshTanks();
    selId = draft.id; draft = strip(DICT()[selId]); dirty = false;
    renderList(); renderTree(); renderInfo(); updateFoot();
    status('Salvo! As mudanças já valem no jogo.', '#62dc95');
    return true;
  }
  $('edSave').onclick = save;
  $('edTest').onclick = () => {
    if (!save()) return;
    const c = DICT()[selId];
    if (NET.client) { NET.send({ t: 'test', id: selId, body: mode === 'body' }); dirty = false; close(); return; }
    const need = scoreForLevel(Math.min(c.level, MAX_LEVEL));
    if (!playing()) startGame(need);
    else if (player.score < need) player.addScore(need - player.score);
    if (mode === 'body') player.setHull(selId); else player.setClass(selId);
    dirty = false; close();
    msg('Testando: ' + c.name, '#e8cf5c');
  };
  $('edDelete').onclick = () => {
    const V = DICT();
    if (selId === ROOT()) return;
    if (!V[selId]) { dirty = false; select(ROOT(), true); return; }
    if (!confirm(`Excluir o ${NOUN()} "${V[selId].name}"?` + (isDefault(selId) ? `\n(É um ${NOUN()} padrão: “Restaurar todos” traz ele de volta.)` : ''))) return;
    const id = selId;
    delete V[id];
    for (const c of Object.values(V)) c.parents = c.parents.filter(p => p !== id);
    REBUILD(); saveClasses(); refreshTanks();
    dirty = false; select(ROOT(), true); status('Excluído.', '#ee6b5a');
  };
  $('edRestore').onclick = () => {
    if (!isDefault(selId)) return;
    DICT()[selId] = NORM(DEFS()[selId], selId);
    REBUILD(); saveClasses(); refreshTanks();
    select(selId, true); status('Restaurado ao padrão.', '#62dc95');
  };
  $('edResetAll').onclick = () => {
    const what = mode === 'tank' ? 'tanques' : 'corpos';
    if (!confirm(`Restaurar TODOS os ${what} ao padrão? Os ${what} criados por você serão apagados.\n(Dica: use Exportar antes para guardar uma cópia.)`)) return;
    if (mode === 'tank') applyClasses(DEFAULT_CLASSES); else applyBodies(DEFAULT_BODIES);
    saveClasses(); refreshTanks();
    dirty = false; select(ROOT(), true); status(`Todos os ${what} foram restaurados.`, '#62dc95');
  };
  $('edUncap').onchange = () => {
    SETTINGS.uncapped = $('edUncap').checked;
    applySettings(); saveClasses(); renderInfo(); renderTree();
    status(SETTINGS.uncapped ? `Limite de nível removido (até ${UNCAPPED_MAX_LEVEL}).` : `Limite de nível ${BASE_MAX_LEVEL} reativado.`, '#62dc95');
  };
  $('edExport').onclick = () => {
    const data = JSON.stringify({ version: 1, uncapped: SETTINGS.uncapped, classes: C, bodies: BODIES }, (k, v) => k === 'up' ? undefined : v, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'polytank-tanques.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status('Arquivo exportado.', '#62dc95');
  };
  $('edImport').onclick = () => { if (!dirty || confirm('Descartar as alterações não salvas?')) $('edFile').click(); };
  $('edFile').onchange = async () => {
    const file = $('edFile').files[0]; $('edFile').value = '';
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!obj || typeof obj.classes !== 'object') throw new Error('formato inválido');
      applyClasses(obj.classes);
      if (obj.bodies && typeof obj.bodies === 'object') applyBodies(obj.bodies);
      if ('uncapped' in obj) SETTINGS.uncapped = !!obj.uncapped;
      $('edUncap').checked = SETTINGS.uncapped;
      applySettings(); saveClasses(); refreshTanks();
      dirty = false; select(ROOT(), true); status(`Importados ${Object.keys(C).length} tanques e ${Object.keys(BODIES).length} corpos.`, '#62dc95');
    } catch (err) { status('Não foi possível importar: ' + err.message, '#ee6b5a'); }
  };
  $('edClose').onclick = close;
  addEventListener('keydown', e => { if (isOpen && e.key === 'Escape') close(); });
  addEventListener('resize', () => { if (isOpen) { drawPreview(); drawEdges(); } });
  $('openEditor').onclick = open;
  $('openEditor2').onclick = open;

  window.Editor = { open, close, isOpen: () => isOpen };
})();
