'use strict';
/* =========================================================
   PAINEL ADM (tecla L) — ferramentas de administrador durante a partida.
   Teleporte (arena principal, a atual e as próximas 5), modo deus, níveis e atributos.
   Jogando sozinho ou como host: sempre liberado. Numa partida online: só ADMs
   (o host dá ADM em "Configurar partida").
   ========================================================= */
(() => {
  const st = document.createElement('style');
  st.textContent = `
    #admin{position:fixed;top:60px;left:12px;z-index:6;width:250px;background:#1f2636f2;border:2px solid #e8cf5c;border-radius:12px;
      padding:10px 12px;color:#dfe6f2;font:14px "Segoe UI",sans-serif;box-shadow:0 6px 24px #0008}
    #admin .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
    #admin .hd b{color:#e8cf5c;letter-spacing:1px}
    #admin .x{background:none;box-shadow:none;color:#9fb3d1;font-size:18px;padding:0 4px;margin:0}
    #admin .now{font-size:13px;opacity:.8;margin-bottom:8px}
    #admin .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:8px}
    #admin .grid button{font-size:13px;padding:6px 0;margin:0;border-radius:6px;background:#2f3a52;color:#dfe6f2;box-shadow:0 2px 0 #1a2233}
    #admin .wide.on{background:#e8cf5c;color:#123;box-shadow:0 2px 0 #8a7a2f}
    #admin .grid button.here{background:#e8cf5c;color:#123;box-shadow:0 2px 0 #8a7a2f}
    #admin .row{display:flex;gap:6px;align-items:center}
    #admin input{width:70px;font-size:15px;padding:5px 6px;border-width:2px}
    #admin .row button{font-size:14px;padding:6px 10px;margin:0}
    #admin .tip{font-size:11px;opacity:.6;margin-top:6px}
    #admin{max-height:calc(100vh - 80px);overflow:auto}
    #admin .sec{border-top:1px solid #2f3a52;margin-top:10px;padding-top:8px}
    #admin .lbl{font-size:12px;opacity:.75;margin-bottom:4px}
    #admin .wide{width:100%;font-size:14px;padding:7px 0;margin:0}
    #admin .mul{display:grid;grid-template-columns:1fr 64px;gap:3px 6px;align-items:center;font-size:12px;margin-bottom:6px}
    #admin .mul input{width:56px;font-size:13px;padding:3px 4px}
    #admin .mul span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  document.head.appendChild(st);
  const root = document.createElement('div');
  root.id = 'admin'; root.className = 'hidden';
  root.innerHTML = `<div class="hd"><b>⚙ ADM</b><button class="x" id="admClose" title="Fechar (L)">✕</button></div>
    <div class="now" id="admNow"></div>
    <div style="font-size:12px;opacity:.75;margin-bottom:4px">Teleportar para a arena:</div>
    <div class="grid" id="admGrid"></div>
    <div class="row"><input id="admZone" type="number" min="0" max="2000" step="1" placeholder="nº"><button id="admGo">Ir</button></div>
    <div class="tip">0 = arena principal · ignora o nível pedido pela barreira · L abre/fecha</div>
    <div class="sec">
      <button class="wide" id="admGod" title="Não leva dano de nada (tiros, corpos, formas, auras)">Modo deus: desligado</button>
    </div>
    <div class="sec">
      <div class="lbl">Nível</div>
      <div class="row"><input id="admLvl" type="number" min="1" max="3000" step="1" value="10"><button id="admLvlGo">+ níveis</button><button id="admLvlMax" title="Sobe até o nível máximo da partida">Máx.</button></div>
    </div>
    <div class="sec">
      <div class="lbl">Atributos</div>
      <button class="wide" id="admMax">Maximizar todos</button>
    </div>
    <div class="sec">
      <div class="lbl">Multiplicar atributos (× · só o seu tanque, até morrer)</div>
      <div class="mul" id="admMul"></div>
      <div class="row"><button id="admMulGo" style="flex:1">Aplicar</button><button id="admMulReset" style="flex:1">Voltar a 1×</button></div>
    </div>`;
  document.body.appendChild(root);
  const $ = id => document.getElementById(id);
  let open = false, shownZone = -1, shownLast = -1;

  const allowed = () => !NET.client || NET.admin;
  function go(zi) {
    if (!playing()) return;
    adminTeleport(player, zi);
    setTimeout(render, 100);
  }
  // botões: arena principal, a atual e só as próximas 5 (outras pelo campo nº)
  function render() {
    if (!open || !player) return;
    const here = zoneIdAt(player.x), god = !!player.god;
    $('admGod').textContent = 'Modo deus: ' + (god ? 'LIGADO' : 'desligado'); $('admGod').classList.toggle('on', god);
    const key = player.level;
    if (here === shownZone && key === shownLast) return;
    shownZone = here; shownLast = key;
    $('admNow').innerHTML = `Você está na <b>${here ? zoneById(here).name : 'Arena principal'}</b> · nível ${player.level}`;
    let h = '';
    const ids = [0]; for (let i = Math.max(1, here); i <= here + 5; i++) ids.push(i);
    for (const i of ids) {
      const Z = zoneById(i);
      h += `<button data-z="${i}" class="${i === here ? 'here' : ''}" title="${i ? Z.name + ' · nível ' + Z.req + '+ · ' + Z.xp + '× XP' : 'Arena principal'}">${i ? i : 'Princ.'}</button>`;
    }
    $('admGrid').innerHTML = h;
    $('admGrid').querySelectorAll('[data-z]').forEach(b => b.onclick = () => { b.blur(); go(+b.dataset.z); });
  }
  // multiplicadores: um campo por atributo, preenchido com os do tanque atual
  $('admMul').innerHTML = STATS.map(([name, col], i) =>
    `<span style="color:${col}">${name}</span><input type="number" data-m="${i}" min="0" max="1000" step="0.1" value="1">`).join('');
  const mulInputs = () => [...$('admMul').querySelectorAll('[data-m]')];
  function fillMul() { const A = player && player.admMul; mulInputs().forEach((inp, i) => { inp.value = A ? +A[i].toFixed(3) : 1; }); }
  function act(m) { if (playing()) { adminAction(player, m); setTimeout(() => { shownLast = -1; render(); }, 150); } }
  $('admLvlGo').onclick = () => { const n = Math.floor(+$('admLvl').value); if (n > 0) act({ op: 'lvl', n }); };
  $('admLvlMax').onclick = () => act({ op: 'lvl', n: 1e6 });
  $('admMax').onclick = () => act({ op: 'max' });
  $('admGod').onclick = () => { $('admGod').blur(); act({ op: 'god', on: !(player && player.god) }); };
  $('admMulGo').onclick = () => act({ op: 'mul', mul: mulInputs().map(inp => { const v = parseFloat(inp.value); return Number.isFinite(v) ? v : 1; }) });
  $('admMulReset').onclick = () => { mulInputs().forEach(inp => { inp.value = 1; }); act({ op: 'mul', mul: [1, 1, 1, 1, 1, 1, 1, 1] }); };
  // teclas dentro dos campos não controlam o tanque; Enter confirma, Esc/L fecham
  root.addEventListener('keydown', e => {
    if (e.target.tagName !== 'INPUT') return;
    e.stopPropagation();
    if (e.key === 'Escape' || e.code === 'KeyL') { e.preventDefault(); hide(); }
    else if (e.key === 'Enter') {
      if (e.target.id === 'admLvl') $('admLvlGo').click();
      else if (e.target.dataset.m !== undefined) $('admMulGo').click();
    }
  });
  function show() {
    if (!playing()) return;
    if (!allowed()) { msg('O painel ADM é só para o host e os ADMs.', '#e8cf5c'); return; }
    open = true; shownZone = shownLast = -1; root.classList.remove('hidden'); render(); fillMul();
  }
  function hide() { open = false; root.classList.add('hidden'); if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur(); }
  $('admClose').onclick = hide;
  $('admGo').onclick = () => { const v = $('admZone').value; if (v !== '') { go(+v); $('admZone').blur(); } };
  $('admZone').addEventListener('keydown', e => { if (e.key === 'Enter') $('admGo').click(); });
  // cliques no painel não atiram
  root.addEventListener('mousedown', e => e.stopPropagation());
  // fecha sozinho ao morrer / sair, ou se perder o ADM; atualiza a arena atual
  setInterval(() => { if (open && (!playing() || !allowed())) hide(); else render(); }, 300);
  window.Admin = { toggle: () => (open ? hide() : show()), isOpen: () => open, go };
})();
