'use strict';
/* =========================================================
   CONTROLES DE CELULAR (toque)
   - Metade esquerda da tela: joystick de movimento (aparece onde o dedo encosta).
   - Metade direita: joystick de mira; arrastar mira e atira, soltar para de atirar.
   - Botões no topo: tiro automático, giro, repelir drones e um menu (tela cheia, editor, partida, +nível, autodestruição).
   Usa as globais do jogo (pasta game/): TOUCH, uiButtons, UI_U, W, H, DPR, ctx, player, playing, C, NET, msg, rrect, text,
   gainLevels, selfDestruct. O modo toque liga no primeiro toque na tela e desliga se o mouse voltar a ser usado.
   ========================================================= */
(() => {
  const R = 64;                        // raio do joystick (px de tela)
  const sticks = { move: null, aim: null };   // { id, ox, oy, x, y }
  const holds = new Map();             // id do toque -> botão "segurar" (repelir)
  let lastTouch = 0;

  function setTouchMode(on) {
    if (TOUCH.on === on) return;
    TOUCH.on = on;
    document.body.classList.toggle('touch', on);
    if (!on) { sticks.move = sticks.aim = null; TOUCH.mx = TOUCH.my = 0; TOUCH.aiming = false; TOUCH.repel = false; }
  }
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');   // menu já em modo celular

  // ---------- toques no canvas ----------
  const cvs = document.getElementById('game');
  const hitButton = (x, y) => {
    const ux = x / UI_U, uy = y / UI_U;
    for (let i = uiButtons.length - 1; i >= 0; i--) {
      const b = uiButtons[i];
      if (ux >= b.x && ux <= b.x + b.w && uy >= b.y && uy <= b.y + b.h) return b;
    }
    return null;
  };
  function vec(s) {
    let dx = s.x - s.ox, dy = s.y - s.oy; const d = Math.hypot(dx, dy);
    if (d > R) {                       // o centro acompanha o dedo quando ele passa do raio
      s.ox = s.x - dx / d * R; s.oy = s.y - dy / d * R; dx = dx / d * R; dy = dy / d * R;
    }
    return { x: dx / R, y: dy / R, m: Math.min(1, d / R) };
  }
  function updateFromSticks() {
    if (sticks.move) { const v = vec(sticks.move); const dz = v.m < 0.15 ? 0 : 1; TOUCH.mx = v.x * dz; TOUCH.my = v.y * dz; }
    else { TOUCH.mx = 0; TOUCH.my = 0; }
    if (sticks.aim) {
      const v = vec(sticks.aim);
      if (v.m > 0.05) { const m = Math.hypot(v.x, v.y) || 1; TOUCH.ax = v.x / m; TOUCH.ay = v.y / m; }
      TOUCH.amag = v.m; TOUCH.aiming = true;
    } else TOUCH.aiming = false;
  }
  cvs.addEventListener('touchstart', e => {
    e.preventDefault();
    lastTouch = performance.now();
    setTouchMode(true);
    for (const t of e.changedTouches) {
      const x = t.clientX, y = t.clientY;
      const b = hitButton(x, y);
      if (b) {
        if (b.hold) { holds.set(t.identifier, b); b.hold(true); }
        else if (b.fn) b.fn();
        continue;
      }
      if (!playing()) continue;
      const s = { id: t.identifier, ox: x, oy: y, x, y };
      if (x < W / 2) { if (!sticks.move) sticks.move = s; }
      else if (!sticks.aim) sticks.aim = s;
    }
    updateFromSticks();
  }, { passive: false });
  cvs.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) for (const k of ['move', 'aim']) {
      const s = sticks[k]; if (s && s.id === t.identifier) { s.x = t.clientX; s.y = t.clientY; }
    }
    updateFromSticks();
  }, { passive: false });
  const end = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      for (const k of ['move', 'aim']) if (sticks[k] && sticks[k].id === t.identifier) sticks[k] = null;
      const b = holds.get(t.identifier); if (b) { b.hold(false); holds.delete(t.identifier); }
    }
    updateFromSticks();
  };
  cvs.addEventListener('touchend', end, { passive: false });
  cvs.addEventListener('touchcancel', end, { passive: false });
  // mouse de verdade de novo (ex.: notebook com tela de toque): volta ao modo PC
  cvs.addEventListener('mousemove', () => { if (TOUCH.on && performance.now() - lastTouch > 1500) setTouchMode(false); });

  // ---------- botões (desenhados na escala da interface) ----------
  function button(x, y, w, h, label, on, opts = {}) {
    rrect(x, y, w, h, 12);
    ctx.fillStyle = on ? '#3db4e6' : '#0b0e15c8'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = on ? '#8fd8f5' : '#3a4660'; ctx.stroke();
    text(label, x + w / 2, y + h / 2, opts.size || 14, on ? '#0b1520' : '#fff');
    uiButtons.push({ x, y, w, h, fn: opts.fn, hold: opts.hold });
  }
  function fullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : Promise.reject()).then(() => {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => { });
    }).catch(() => msg('Este navegador não deixou entrar em tela cheia.', '#e8cf5c'));
  }
  TOUCH.drawButtons = () => {
    if (!TOUCH.on || !playing()) return;
    const p = player, bw = 92, bh = 44, gap = 8;
    const drones = (C[p.cls].guns || C[p.cls].barrels).some(b => b.type === 'drone');
    const items = [
      ['Auto-tiro', p.autoFire, { fn: () => { p.autoFire = !p.autoFire; msg('Tiro automático: ' + (p.autoFire ? 'ON' : 'OFF')); } }],
      ['Giro', p.autoSpin, { fn: () => { p.autoSpin = !p.autoSpin; msg('Giro automático: ' + (p.autoSpin ? 'ON' : 'OFF')); } }],
    ];
    if (drones) items.push(['Repelir', TOUCH.repel, { hold: on => { TOUCH.repel = on; } }]);
    items.push(['☰ Menu', TOUCH.menuOpen, { fn: () => { TOUCH.menuOpen = !TOUCH.menuOpen; }, size: 15 }]);
    // centraliza no espaço à esquerda do placar quando a tela é estreita (celular em pé)
    const rowW = items.length * (bw + gap) - gap, cx = W / 2 + rowW / 2 > W - 250 ? (W - 250) / 2 : W / 2;
    let x = Math.max(8, cx - rowW / 2);
    for (const [label, on, o] of items) { button(x, 10, bw, bh, label, on, o); x += bw + gap; }
    if (TOUCH.menuOpen) {
      const canEdit = !NET.client || NET.admin, extra = [
        [document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia', fullscreen],
      ];
      if (canEdit && window.Editor) extra.push(['Editor de tanques', () => { TOUCH.menuOpen = false; Editor.open(); }]);
      if (!NET.client && window.Match) extra.push(['Configurar partida', () => { TOUCH.menuOpen = false; Match.open(); }]);
      if (!NET.client && window.EnemyEditor) extra.push(['Editor de inimigos', () => { TOUCH.menuOpen = false; EnemyEditor.open(); }]);
      if (canEdit && window.Generator) extra.push(['Gerador de tanques', () => { TOUCH.menuOpen = false; Generator.open(); }]);
      if (canEdit) extra.push(['+1 nível', () => gainLevels(player, 1)]);
      extra.push(['Autodestruição', () => { TOUCH.menuOpen = false; selfDestruct(); }]);
      const mw = 200, mx = Math.max(8, Math.min(cx - mw / 2, W - 250 - mw - 8)); let my = 10 + bh + 8;
      rrect(mx - 8, my - 6, mw + 16, extra.length * (bh + 6) + 6, 14); ctx.fillStyle = '#0b0e15e0'; ctx.fill();
      for (const [label, fn] of extra) { button(mx, my, mw, bh, label, false, { fn }); my += bh + 6; }
    }
  };

  // ---------- joysticks (em pixels reais) ----------
  TOUCH.draw = () => {
    if (!TOUCH.on || !playing()) return;
    for (const k of ['move', 'aim']) {
      const s = sticks[k];
      if (!s) {   // dica discreta de onde tocar
        ctx.globalAlpha = 0.18; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(k === 'move' ? W * 0.2 : W * 0.8, H * 0.62, R, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; continue;
      }
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#0b0e15';
      ctx.beginPath(); ctx.arc(s.ox, s.oy, R, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.4; ctx.stroke();
      const v = { x: s.x - s.ox, y: s.y - s.oy }, d = Math.hypot(v.x, v.y), f = d > R ? R / d : 1;
      ctx.globalAlpha = 0.75; ctx.fillStyle = k === 'move' ? '#62dc95' : '#ee6b5a';
      ctx.beginPath(); ctx.arc(s.ox + v.x * f, s.oy + v.y * f, R * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  // evita zoom por gesto/duplo toque no iOS
  document.addEventListener('gesturestart', e => e.preventDefault());
})();
