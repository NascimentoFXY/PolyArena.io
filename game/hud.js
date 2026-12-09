'use strict';
/* game/hud.js — Mensagens, placar e interface na tela (atributos, evoluções, minimapa)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Mensagens ----------
function msg(text, color = '#ffffff') { msgs.push({ text, color, t: 220 }); if (msgs.length > 4) msgs.shift(); }
// Mensagem para o dono do tanque (jogador local ou remoto)
function notify(t, text, color) {
  if (t === player) msg(text, color);
  else if (t && t.remote && NET.host && NET.toClient) NET.toClient(t.cid, { t: 'msg', text, color });
}
// Placar (no cliente online vem pronto do host)
// (por arena: cada arena tem o próprio placar)
function leaderboardList(z = zoneIdAt(cam.x)) {
  if (NET.client) return NET.lb;
  return tanks.filter(t => !t.dom && zoneIdAt(t.x) === z).sort((a, b) => b.score - a.score).slice(0, 10).map(t => ({ id: t.id, name: t.name, score: t.score, x: t.x, y: t.y, color: teamsOn() ? t.color : undefined }));
}
function bigHexes(z = zoneIdAt(cam.x)) { return NET.client ? NET.hexes.map(([x, y, c]) => ({ x, y, color: c })) : shapes.filter(s => s.boss && (s.z || 0) === z); }

// ---------- Interface ----------
function drawUI() {
  UI_U = uiScale();
  const W0 = W, H0 = H;
  W = W0 / UI_U; H = H0 / UI_U;               // desenha num "tamanho virtual" e escala
  ctx.setTransform(DPR * UI_U, 0, 0, DPR * UI_U, 0, 0);
  try { drawUIScaled(); } finally { W = W0; H = H0; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
  if (TOUCH.draw) TOUCH.draw();                // joysticks, em pixels reais da tela
}
function drawUIScaled() {
  uiButtons = [];
  // mensagens
  msgs.forEach((m, i) => { ctx.globalAlpha = Math.min(1, m.t / 30); text(m.text, W / 2, (TOUCH.on ? 84 : 40) + i * 30, 20, m.color); });
  ctx.globalAlpha = 1;
  drawLeaderboard();
  drawMinimap();
  drawModeUI();   // Dominação, time, faixa de vitória
  if (!playing()) return;
  const p = player;
  // barra inferior
  // centraliza no espaço livre entre o painel de atributos (esq.) e o minimapa (dir.)
  const freeL = 286, freeR = W - 192, cxm = (W / 2 - 210 < freeL || W / 2 + 210 > freeR) ? (freeL + freeR) / 2 : W / 2;
  const bw = Math.max(160, Math.min(420, freeR - freeL - 20)), bx = cxm - bw / 2, by = H - 40;
  const l0 = scoreForLevel(p.level), l1 = scoreForLevel(p.level + 1);
  const prog = p.level >= MAX_LEVEL ? 1 : (p.score - l0) / (l1 - l0);
  rrect(bx, by, bw, 22, 11); ctx.fillStyle = '#0b0e15cc'; ctx.fill();
  rrect(bx + 3, by + 3, Math.max(16, (bw - 6) * prog), 16, 8); ctx.fillStyle = '#e8cf5c'; ctx.fill();
  text(`Nível ${p.level} ${C[p.cls].name}` + (BODIES[p.hull] && p.hull !== 'base' ? ' · ' + BODIES[p.hull].name : ''), cxm, by + 11, 14);
  const top = Math.max(1, ...leaderboardList().map(t => t.score));
  const sw = bw * 0.7, sx = cxm - sw / 2, sy = by - 24;
  rrect(sx, sy, sw, 18, 9); ctx.fillStyle = '#0b0e15cc'; ctx.fill();
  rrect(sx + 3, sy + 3, Math.max(12, (sw - 6) * Math.min(1, p.score / top)), 12, 6); ctx.fillStyle = '#62dc95'; ctx.fill();
  text('Pontos: ' + fmt(p.score), cxm, sy + 9, 12);
  text(p.name || 'Tanque sem nome', cxm, sy - 22, 28);
  // indicadores
  let ind = []; if (p.autoFire) ind.push('Tiro automático'); if (p.autoSpin) ind.push('Giro automático');
  if (ind.length) text(ind.join(' · '), cxm, sy - 50, 13, '#9fb3d1');

  drawStats(p);
  drawHullOptions(p, drawEvolutions(p));
  if (TOUCH.drawButtons) TOUCH.drawButtons();   // por último: fica por cima (e tem prioridade no toque)
}

function drawStats(p) {
  const pts = p.points, rowH = TOUCH.on ? 30 : 24, w = 250, x = 16, y0 = H - 16 - STATS.length * (rowH + 4);
  // no celular o painel abre sozinho quando há pontos para gastar (ou quando o jogador toca em "Atributos")
  if (TOUCH.on && !(TOUCH.statsOpen === 'force' || (TOUCH.statsOpen && pts > 0))) {   // painel recolhido: só um botão
    const bh = 40, by = H - 16 - bh;
    rrect(x, by, 150, bh, 12); ctx.fillStyle = pts > 0 ? '#e8cf5c' : '#0b0e15d0'; ctx.fill();
    text('Atributos' + (pts > 0 ? '  x' + pts : ''), x + 75, by + bh / 2, 15, pts > 0 ? '#222' : '#fff');
    uiButtons.push({ x, y: by, w: 150, h: bh, fn: () => { TOUCH.statsOpen = 'force'; } });
    return;
  }
  const hover = TOUCH.on || (mouse.x / UI_U < x + w + 20 && mouse.y / UI_U > y0 - 30);
  ctx.globalAlpha = pts > 0 || hover ? 1 : 0.45;
  if (pts > 0) text('x' + pts, x + w + 10, y0 - 14, 20, '#e8cf5c', 'right');
  if (STAT_AUTO.length && p === player) {   // atributos automáticos (M + número)
    ctx.globalAlpha = 1;
    text(`Automático: ${STAT_AUTO.map(i => i + 1).join(' · ')}   (M+0 desliga)`, x, y0 - 14, 13, '#9ff0c0', 'left');
  }
  STATS.forEach(([name, color], i) => {
    const y = y0 + i * (rowH + 4);
    rrect(x, y, w, rowH, 12); ctx.fillStyle = '#0b0e15d0'; ctx.fill();
    const segW = (w - 40) / STAT_MAX;
    for (let k = 0; k < STAT_MAX; k++) {
      rrect(x + 4 + k * segW, y + 4, segW - 3, rowH - 8, 5);
      ctx.fillStyle = k < p.stats[i] ? color : '#2a3245'; ctx.fill();
    }
    text(`${name}  [${i + 1}]` + (p.stats[i] > STAT_MAX ? `  ${p.stats[i]}` : ''), x + (w - 36) / 2 + 4, y + rowH / 2, 12);
    const can = pts > 0 && p.stats[i] < statCap();
    const bx = x + w - 32, by = y + 2;
    rrect(bx, by, 28, rowH - 4, 9); ctx.fillStyle = can ? color : '#3a4258'; ctx.fill();
    text('+', bx + 14, by + (rowH - 4) / 2, 16, can ? '#fff' : '#77809a');
    if (p === player && STAT_AUTO.includes(i)) {   // marcado como automático
      const ga = ctx.globalAlpha; ctx.globalAlpha = 1;
      rrect(x - 3, y - 2, w + 6, rowH + 4, 13); ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
      text('AUTO', x + w + 6, y + rowH / 2, 11, color, 'left'); ctx.globalAlpha = ga;
    }
    // no toque, a linha inteira é o botão (alvo maior)
    if (TOUCH.on) uiButtons.push({ x, y, w, h: rowH, fn: () => p.upgradeStat(i) });
    else uiButtons.push({ x: bx, y: by, w: 28, h: rowH - 4, fn: () => p.upgradeStat(i) });
  });
  if (TOUCH.on) {   // botão para recolher o painel
    const cy = y0 - 34;
    rrect(x, cy, 96, 28, 10); ctx.fillStyle = '#0b0e15d0'; ctx.fill();
    text('Recolher ▾', x + 48, cy + 14, 13, '#9fb3d1');
    uiButtons.push({ x, y: cy, w: 96, h: 28, fn: () => { TOUCH.statsOpen = false; } });
  }
  ctx.globalAlpha = 1;
}

function drawEvolutions(p) {
  const opts = upgradeOptions(p);
  const top = TOUCH.on ? 60 : 0;   // no celular os botões de toque ficam no topo
  if (!opts.length || p.skipKey === opts.join()) return top;
  const size = opts.length > 6 ? 78 : 100, gap = 10, cols = opts.length > 6 ? 3 : 2, x0 = 16, y0 = 48 + top;
  text('Evolua seu tanque', x0, 24 + top, 18, '#e8cf5c', 'left');
  const tints = ['#3db4e6', '#62dc95', '#e8607a', '#e8cf5c'];
  opts.forEach((id, i) => {
    const x = x0 + (i % cols) * (size + gap), y = y0 + Math.floor(i / cols) * (size + gap);
    const mx = mouse.x / UI_U, my = mouse.y / UI_U, hov = !TOUCH.on && mx >= x && mx <= x + size && my >= y && my <= y + size;
    rrect(x, y, size, size, 10); ctx.fillStyle = tints[i % 4]; ctx.globalAlpha = hov ? 1 : 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 3; ctx.strokeStyle = '#0b0e15'; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
    drawTank(x + size / 2, y + size / 2 - 8, -PI / 4 + tick * 0.01, 17, id, COL.player, 1, false, null, 2.5);
    ctx.restore();
    text(C[id].name, x + size / 2, y + size - 12, 14);
    uiButtons.push({ x, y, w: size, h: size, fn: () => p.setClass(id) });
  });
  const rows = Math.ceil(opts.length / cols), ky = y0 + rows * (size + gap);
  rrect(x0, ky, size * 2 + gap, 26, 8); ctx.fillStyle = '#0b0e15c0'; ctx.fill();
  text('Ignorar por enquanto', x0 + size + gap / 2, ky + 13, 13, '#9fb3d1');
  uiButtons.push({ x: x0, y: ky, w: size * 2 + gap, h: 26, fn: () => { p.skipKey = opts.join(); } });
  return ky + 40;
}
// Corpos: mesmo esquema das evoluções, com o tanque atual do jogador vestindo cada corpo
function drawHullOptions(p, top) {
  const opts = hullOptions(p);
  if (!opts.length || p.hullSkip === opts.join()) return;
  const size = 78, gap = 10, cols = 3, x0 = 16, y0 = top + 48;
  text('Evolua seu corpo', x0, top + 24, 18, '#9ff0c0', 'left');
  const tints = ['#5fc9a8', '#c98be6', '#e8a05a', '#7aa7ef'];
  opts.forEach((id, i) => {
    const x = x0 + (i % cols) * (size + gap), y = y0 + Math.floor(i / cols) * (size + gap);
    const mx = mouse.x / UI_U, my = mouse.y / UI_U, hov = !TOUCH.on && mx >= x && mx <= x + size && my >= y && my <= y + size;
    rrect(x, y, size, size, 10); ctx.fillStyle = tints[i % 4]; ctx.globalAlpha = hov ? 1 : 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 3; ctx.strokeStyle = '#0b0e15'; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
    const a = -PI / 4 + tick * 0.01;
    drawTank(x + size / 2, y + size / 2 - 7, a, 13, p.cls, COL.player, 1, false, null, 2.2, id, a);
    ctx.restore();
    text(BODIES[id].name, x + size / 2, y + size - 11, 13);
    uiButtons.push({ x, y, w: size, h: size, fn: () => p.setHull(id) });
  });
  const rows = Math.ceil(opts.length / cols), ky = y0 + rows * (size + gap);
  rrect(x0, ky, size * 2 + gap, 26, 8); ctx.fillStyle = '#0b0e15c0'; ctx.fill();
  text('Ignorar por enquanto', x0 + size + gap / 2, ky + 13, 13, '#9fb3d1');
  uiButtons.push({ x: x0, y: ky, w: size * 2 + gap, h: 26, fn: () => { p.hullSkip = opts.join(); } });
}

function drawLeaderboard() {
  const list = TOUCH.on ? leaderboardList().slice(0, 5) : leaderboardList();
  const w = 220, x = W - w - 16; let y = 16;
  text('Placar', x + w / 2, y + 10, 20);
  y += 28;
  const top = Math.max(1, list[0] ? list[0].score : 1);
  for (const t of list) {
    rrect(x, y, w, 20, 10); ctx.fillStyle = '#0b0e15b0'; ctx.fill();
    rrect(x + 2, y + 2, Math.max(16, (w - 4) * t.score / top), 16, 8); ctx.fillStyle = t.color || (player && t.id === player.id ? COL.player : COL.enemy); ctx.fill();
    text(`${t.name || 'Tanque sem nome'} - ${fmt(t.score)}`, x + w / 2, y + 10, 12);
    y += 23;
  }
}

function drawMinimap() {
  const Z = zoneAt(cam.x), size = 160, x = W - size - 16, y = H - size - 16, k = size / Z.size;
  const mx = v => x + (v - Z.x) * k, my = v => y + (v - Z.y) * k;
  ctx.fillStyle = '#0b0e15b8'; ctx.fillRect(x, y, size, size);
  if (!Z.id) { ctx.fillStyle = '#2a2440'; ctx.fillRect(mx(WORLD / 2 - NEST), my(WORLD / 2 - NEST), NEST * 2 * k, NEST * 2 * k); }
  drawMinimapMode(mx, my, k);   // bases e dominadores
  ctx.strokeStyle = Z.id ? Z.portal : '#3a4660'; ctx.lineWidth = 2; ctx.strokeRect(x, y, size, size);
  if (Z.id) text(Z.name, x + size / 2, y - 12, 13, Z.portal);
  if (MODE().arenas) { const N = zoneById(Z.id + 1), lock = !playing() || player.level < N.req, a = Math.max(0, (N.y - Z.y) * k), b = Math.min(size, (N.y + N.size - Z.y) * k);   // barreira para a próxima arena
    ctx.strokeStyle = lock ? '#ee6b5a' : N.portal; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + size - 1, y + a); ctx.lineTo(x + size - 1, y + b); ctx.stroke(); }
  for (const P of PORTALS) {
    if (zoneIdAt(P.x) !== Z.id) continue;
    ctx.strokeStyle = ZONES[P.to].portal; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(mx(P.x), my(P.y), 4.5, 0, TAU); ctx.stroke();
  }
  for (const s of bigHexes()) { ctx.fillStyle = s.color || '#e0559f'; ctx.beginPath(); ctx.arc(mx(s.x), my(s.y), 3, 0, TAU); ctx.fill(); }
  const leader = leaderboardList()[0];
  if (leader && !(player && leader.id === player.id)) { ctx.fillStyle = '#e8cf5c'; ctx.beginPath(); ctx.arc(mx(leader.x), my(leader.y), 3, 0, TAU); ctx.fill(); }
  if (playing()) {
    ctx.save(); ctx.translate(mx(player.x), my(player.y)); ctx.rotate(player.angle);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
