'use strict';
/* =========================================================
   PAINEL ADM (tecla L) — ferramentas de administrador durante a partida.
   Por enquanto: teleporte para qualquer arena, sem precisar do nível.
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
    #admin .grid button.here{background:#e8cf5c;color:#123;box-shadow:0 2px 0 #8a7a2f}
    #admin .row{display:flex;gap:6px;align-items:center}
    #admin input{width:70px;font-size:15px;padding:5px 6px;border-width:2px}
    #admin .row button{font-size:14px;padding:6px 10px;margin:0}
    #admin .tip{font-size:11px;opacity:.6;margin-top:6px}`;
  document.head.appendChild(st);
  const root = document.createElement('div');
  root.id = 'admin'; root.className = 'hidden';
  root.innerHTML = `<div class="hd"><b>⚙ ADM</b><button class="x" id="admClose" title="Fechar (L)">✕</button></div>
    <div class="now" id="admNow"></div>
    <div style="font-size:12px;opacity:.75;margin-bottom:4px">Teleportar para a arena:</div>
    <div class="grid" id="admGrid"></div>
    <div class="row"><input id="admZone" type="number" min="0" max="2000" step="1" placeholder="nº"><button id="admGo">Ir</button></div>
    <div class="tip">0 = arena principal · ignora o nível pedido pela barreira · L abre/fecha</div>`;
  document.body.appendChild(root);
  const $ = id => document.getElementById(id);
  let open = false, shownZone = -1, shownLast = -1;

  const allowed = () => !NET.client || NET.admin;
  function go(zi) {
    if (!playing()) return;
    adminTeleport(player, zi);
    setTimeout(render, 100);
  }
  // botões: principal + arenas até 3 depois da mais funda que você alcança pelo nível (no mínimo até a 7)
  function render() {
    if (!open || !player) return;
    const here = zoneIdAt(player.x);
    let reach = 0; while (reach < 200 && zoneById(reach + 1).req <= player.level) reach++;
    const last = Math.max(7, here + 3, reach + 3);
    const key = last * 1e6 + player.level;
    if (here === shownZone && key === shownLast) return;
    shownZone = here; shownLast = key;
    $('admNow').innerHTML = `Você está na <b>${here ? zoneById(here).name : 'Arena principal'}</b> · nível ${player.level}`;
    let h = '';
    for (let i = 0; i <= last; i++) {
      const Z = zoneById(i);
      h += `<button data-z="${i}" class="${i === here ? 'here' : ''}" title="${i ? Z.name + ' · nível ' + Z.req + '+ · ' + Z.xp + '× XP' : 'Arena principal'}">${i ? i : 'Princ.'}</button>`;
    }
    $('admGrid').innerHTML = h;
    $('admGrid').querySelectorAll('[data-z]').forEach(b => b.onclick = () => { b.blur(); go(+b.dataset.z); });
  }
  function show() {
    if (!playing()) return;
    if (!allowed()) { msg('O painel ADM é só para o host e os ADMs.', '#e8cf5c'); return; }
    open = true; shownZone = shownLast = -1; root.classList.remove('hidden'); render();
  }
  function hide() { open = false; root.classList.add('hidden'); if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur(); }
  $('admClose').onclick = hide;
  $('admGo').onclick = () => { const v = $('admZone').value; if (v !== '') { go(+v); $('admZone').blur(); } };
  $('admZone').addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') $('admGo').click();
    else if (e.key === 'Escape' || e.code === 'KeyL') { e.preventDefault(); hide(); }
  });
  // cliques no painel não atiram
  root.addEventListener('mousedown', e => e.stopPropagation());
  // fecha sozinho ao morrer / sair, ou se perder o ADM; atualiza a arena atual
  setInterval(() => { if (open && (!playing() || !allowed())) hide(); else render(); }, 300);
  window.Admin = { toggle: () => (open ? hide() : show()), isOpen: () => open, go };
})();
