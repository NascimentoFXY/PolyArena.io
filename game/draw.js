'use strict';
/* game/draw.js — Desenho no canvas: tanques, corpos, inimigos, formas, portais, render()
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Desenho ----------
function polyPath(n, r) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = i * TAU / n; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath();
}
function starPath(r1, r2) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6, r = i % 2 ? r2 : r1; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath();
}
function barrelPath(b, r, kick) {
  if (b.fwd) { ctx.save(); ctx.translate(b.fwd * r, 0); barrelPath({ ...b, fwd: 0 }, r, kick); ctx.restore(); return; }   // cano afastado do centro
  const L = b.len * r * (1 - (kick || 0) * 0.1), hw = b.w * r / 2, o = b.x * r;
  const d = BARREL_W[b.shape] || BARREL_W.rect, a0 = hw * widthN(b.w0, d[0]), a1 = hw * widthN(b.w1, d[1]);   // meia-largura no começo e no fim
  ctx.beginPath();
  if (b.shape === 'trap') { const mm = L * 0.62; ctx.moveTo(0, o - a0); ctx.lineTo(mm, o - a0); ctx.lineTo(L, o - a1); ctx.lineTo(L, o + a1); ctx.lineTo(mm, o + a0); ctx.lineTo(0, o + a0); }
  else { ctx.moveTo(0, o - a0); ctx.lineTo(L, o - a1); ctx.lineTo(L, o + a1); ctx.lineTo(0, o + a0); }
  ctx.closePath();
}
function starNPath(n, r1, r2) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = i * PI / n, r = i % 2 ? r2 : r1; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath();
}
const ARMOR = '#8b93a1';
// formas cosméticas (contexto já girado para a frente do tanque)
function drawDecos(h, r, layer, lw, color, flash) {
  for (const d of h.decoSlots) {
    if (d.layer !== layer) continue;
    const S = d.size * r, base = d.color === 'team' ? color : DECO_COLORS[d.color] || '#3a3f4a', fill = flash ? shade(base, 0.45) : base;
    ctx.save(); ctx.translate(d.x * r, d.y * r); ctx.rotate(d.rot + (d.spin ? tick * d.spin : 0));
    ctx.lineJoin = 'round'; ctx.lineWidth = lw * 0.8; ctx.strokeStyle = shade(base, -0.4);
    if (d.shape === 'ring') {
      ctx.beginPath(); ctx.arc(0, 0, S, 0, TAU); ctx.lineWidth = Math.max(lw, S * 0.22); ctx.strokeStyle = fill; ctx.stroke();
      ctx.restore(); continue;
    }
    if (d.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, S, 0, TAU); }
    else if (d.shape === 'poly') { ctx.beginPath(); for (let i = 0; i < d.sides; i++) { const a = i * TAU / d.sides; ctx.lineTo(Math.cos(a) * S * d.stretch, Math.sin(a) * S); } ctx.closePath(); }
    else if (d.shape === 'star') starNPath(d.sides, S, S * 0.5);
    else if (d.shape === 'rect') { ctx.beginPath(); ctx.rect(-S * d.stretch, -S, S * d.stretch * 2, S * 2); }
    else { ctx.beginPath(); ctx.moveTo(S * d.stretch, 0); ctx.lineTo(0, S * 0.55); ctx.lineTo(-S * 0.35, 0); ctx.lineTo(0, -S * 0.55); ctx.closePath(); }   // lâmina
    ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
// atrás do tanque: campos de aura, brilho de cura, blindagem e formas de baixo
function drawHullBack(h, r, ang, lw, color, flash) {
  const t = tick, c = Math.cos(ang), s = Math.sin(ang);
  for (const a of h.auras) {
    const R = r * a.range, pulse = 0.5 + 0.5 * Math.sin(t * 0.08 + a.k);
    ctx.save(); ctx.translate((a.x * c - a.y * s) * r, (a.x * s + a.y * c) * r);
    const g = ctx.createRadialGradient(0, 0, r * a.size, 0, 0, R);
    g.addColorStop(0, 'rgba(255,90,60,0.05)'); g.addColorStop(0.85, `rgba(255,90,60,${0.1 + 0.06 * pulse})`); g.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.rotate(t * 0.01); ctx.setLineDash([R * 0.18, R * 0.12]); ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.strokeStyle = `rgba(255,120,90,${0.3 + 0.2 * pulse})`; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke(); ctx.restore();
  }
  if (h.heal > 0) {
    const R = r * (1.5 + 0.12 * Math.sin(t * 0.06));
    const g = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, R);
    g.addColorStop(0, 'rgba(110,255,160,0.25)'); g.addColorStop(1, 'rgba(110,255,160,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
  }
  if (h.armorSides >= 3) {
    ctx.save(); ctx.rotate(h.armorSpin ? t * h.armorSpin : ang);
    const R = r * h.armorSize;
    if (h.armorStar) starNPath(h.armorSides, R, r * Math.max(0.9, h.armorSize * 0.58)); else polyPath(h.armorSides, R);
    ctx.fillStyle = ARMOR; ctx.fill(); ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.strokeStyle = shade(ARMOR, -0.45); ctx.stroke();
    ctx.restore();
  }
  if (h.decoSlots.length) { ctx.save(); ctx.rotate(ang); drawDecos(h, r, 'under', lw, color, flash); ctx.restore(); }
}
// mira de cada cópia de elemento para o desenho (sem estado: prévias e ícones)
const aimAt = (tAim, i, sl, ang) => Array.isArray(tAim) && tAim[i] !== undefined ? tAim[i] : idleAim(sl, typeof tAim === 'number' ? tAim : ang);
// por cima do tanque (contexto já girado para 'ang'): formas de cima e elementos
function drawHullTop(h, r, ang, tAim, color, hkick, lw, flash) {
  const t = tick;
  if (h.decoSlots.length) drawDecos(h, r, 'over', lw, color, flash);
  const dark = '#3a3f4a', darkE = '#22262e', team = flash ? shade(color, 0.45) : color, bar = flash ? shade(COL.barrel, 0.45) : COL.barrel;
  ctx.lineJoin = 'round';
  h.slots.forEach((sl, i) => {
    const S = sl.size * r;
    ctx.save(); ctx.translate(sl.x * r, sl.y * r); ctx.lineWidth = lw * 0.85;
    if (sl.kind === 'turret') {
      ctx.save(); ctx.rotate(aimAt(tAim, i, sl, ang) - ang);
      ctx.fillStyle = bar; ctx.strokeStyle = shade(COL.barrel, -0.38);
      for (let k = 0; k < sl.n; k++) {
        const gi = h.guns.findIndex(g => g.si === i) + k;
        barrelPath({ x: (k - (sl.n - 1) / 2) * sl.w * 0.95, len: sl.len, w: sl.w, w0: sl.w0, w1: sl.w1, shape: sl.gun === 'trap' ? 'trap' : 'rect', fwd: 0 }, r, hkick && hkick[gi]); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      // base: cor do time ou a escolhida no editor (sl.base, mesma paleta das formas cosméticas)
      const bc = sl.base && sl.base !== 'team' && DECO_COLORS[sl.base] ? DECO_COLORS[sl.base] : color;
      ctx.beginPath(); ctx.arc(0, 0, S, 0, TAU); ctx.fillStyle = flash ? shade(bc, 0.45) : bc; ctx.fill(); ctx.strokeStyle = shade(bc, -0.38); ctx.stroke();
    } else if (sl.kind === 'hangar') {
      // escotilha: quadrado (ou trapézio, com larguras diferentes atrás/na frente), virada para 'rot'
      ctx.rotate(sl.rot); const S2 = S * 0.82, b0 = S2 * (sl.w0 ?? 1), b1 = S2 * (sl.w1 ?? 1);
      ctx.beginPath(); ctx.moveTo(-S2, -b0); ctx.lineTo(S2, -b1); ctx.lineTo(S2, b1); ctx.lineTo(-S2, b0); ctx.closePath();
      ctx.fillStyle = bar; ctx.fill(); ctx.strokeStyle = shade(COL.barrel, -0.38); ctx.stroke();
    } else if (sl.kind === 'launcher') {   // lançador: boca que abre para fora + base hexagonal
      ctx.save(); ctx.rotate(aimAt(tAim, i, sl, ang) - ang);
      const L = sl.len * r, w0 = sl.w * r * 0.5 * (sl.w0 ?? 0.64), w1 = sl.w * r * 0.5 * (sl.w1 ?? 1.1);
      ctx.beginPath(); ctx.moveTo(0, -w0); ctx.lineTo(L, -w1); ctx.lineTo(L, w1); ctx.lineTo(0, w0); ctx.closePath();
      ctx.fillStyle = bar; ctx.fill(); ctx.strokeStyle = shade(COL.barrel, -0.38); ctx.stroke();
      ctx.beginPath(); ctx.rect(L - w1 * 0.25, -w1 * 0.8, w1 * 0.25, w1 * 1.6); ctx.fillStyle = dark; ctx.fill();
      ctx.restore();
      polyPath(6, S); ctx.fillStyle = team; ctx.fill(); ctx.strokeStyle = shade(color, -0.38); ctx.stroke();
      polyPath(6, S * 0.5); ctx.fillStyle = dark; ctx.fill();
    } else {
      const col = sl.kind === 'aura' ? '#ff5a4f' : '#5ee08a', p = 0.5 + 0.5 * Math.sin(t * 0.1 + sl.k);
      ctx.beginPath(); ctx.arc(0, 0, S, 0, TAU); ctx.fillStyle = dark; ctx.fill(); ctx.strokeStyle = darkE; ctx.stroke();
      if (sl.kind === 'aura') { ctx.beginPath(); ctx.arc(0, 0, S * (0.58 + 0.06 * p), 0, TAU); ctx.fillStyle = col; ctx.fill(); }
      else {
        const a = S * (0.62 + 0.05 * p), w = a * 0.36; ctx.fillStyle = col;
        ctx.beginPath(); ctx.rect(-w, -a, w * 2, a * 2); ctx.rect(-a, -w, a * 2, w * 2); ctx.fill();
      }
    }
    ctx.restore();
  });
}
function drawTank(x, y, ang, r, clsId, color, alpha, flash, kick, lw = 3.5, hullId = '', tAim = ang, hkick = null) {
  const c = C[clsId], h = hullId ? BODIES[hullId] : null;
  if (c.deco) { ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha; drawDeco(c.deco, r, ang, false, color); ctx.restore(); }
  if (h) { ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha; drawHullBack(h, r, ang, lw, color, flash); ctx.restore(); }
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = alpha;
  ctx.lineWidth = lw; ctx.lineJoin = 'round';
  ctx.fillStyle = flash ? shade(COL.barrel, 0.45) : COL.barrel; ctx.strokeStyle = shade(COL.barrel, -0.38);
  const guns = withGuns(c).guns;
  for (let i = 0; i < guns.length; i++) {
    const b = guns[i];
    ctx.save(); ctx.rotate(b.a); barrelPath(b, r, kick && kick[i]); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  if (h && h.sides >= 3) polyPath(h.sides, r * (1 + 0.5 / h.sides)); else { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); }
  ctx.fillStyle = flash ? shade(color, 0.45) : color; ctx.fill();
  ctx.strokeStyle = shade(color, -0.38); ctx.stroke();
  if (h) drawHullTop(h, r, ang, tAim, color, hkick, lw, flash);
  ctx.restore();
  if (c.lifesteal > 0) {   // tanques de cura: cruz verde no corpo
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha * 0.95;
    const a = r * 0.42, w = r * 0.15;
    ctx.fillStyle = '#7dffa8'; ctx.strokeStyle = '#1d6b3c'; ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath(); ctx.rect(-w, -a, w * 2, a * 2); ctx.rect(-a, -w, a * 2, w * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-w, -a); ctx.lineTo(w, -a); ctx.lineTo(w, -w); ctx.lineTo(a, -w); ctx.lineTo(a, w); ctx.lineTo(w, w); ctx.lineTo(w, a);
    ctx.lineTo(-w, a); ctx.lineTo(-w, w); ctx.lineTo(-a, w); ctx.lineTo(-a, -w); ctx.lineTo(-w, -w); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
  if (c.deco) { ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha; drawDeco(c.deco, r, ang, true, color); ctx.restore(); }
}
// Enfeites dos tanques de nível alto. back = atrás do tanque (aura); front = por cima (halo, brilhos)
function drawDeco(d, r, ang, front, color) {
  const t = tick, a0 = ctx.globalAlpha;
  const glow = (col, rad) => {
    const g = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, rad);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.fill();
  };
  const star = (x, y, s) => {   // estrela de 4 pontas
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, q = i % 2 ? s * 0.32 : s; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    ctx.closePath(); ctx.fill();
  };
  ctx.lineCap = 'round';
  if (!front) {
    if (d === 'celestial') glow('rgba(110,200,255,0.42)', r * 2.3);
    if (d === 'divine') glow('rgba(255,205,90,0.45)', r * 2.4);
    if (d === 'angelical') glow('rgba(255,250,225,0.5)', r * 2.6);
    if (d === 'ethereal') glow('rgba(180,140,255,0.5)', r * 2.6 + Math.sin(t * 0.05) * r * 0.15);
    if (d === 'primordial') glow('rgba(255,110,50,0.5)', r * 2.5 + Math.sin(t * 0.13) * r * 0.1);
    if (d === 'cosmic') {   // nebulosa de duas cores
      glow('rgba(240,120,255,0.42)', r * 2.9);
      ctx.save(); ctx.rotate(t * 0.004); ctx.translate(r * 0.5, 0); glow('rgba(90,170,255,0.35)', r * 2.2); ctx.restore();
    }
    if (d === 'infinite') glow(`hsla(${(t * 1.5) % 360},100%,75%,0.5)`, r * 3);
    ctx.globalAlpha = a0; return;
  }
  if (d === 'ascended') {          // anel prateado tracejado girando
    ctx.rotate(t * 0.01);
    ctx.setLineDash([r * 0.35, r * 0.22]); ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.strokeStyle = 'rgba(225,232,245,0.75)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.38, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  } else if (d === 'celestial') {  // estrelas orbitando
    ctx.fillStyle = 'rgba(200,240,255,0.95)';
    for (let i = 0; i < 4; i++) { const a = t * 0.025 + i * PI / 2; star(Math.cos(a) * r * 1.55, Math.sin(a) * r * 1.55, r * (0.22 + 0.06 * Math.sin(t * 0.1 + i))); }
    ctx.lineWidth = Math.max(1.5, r * 0.05); ctx.strokeStyle = 'rgba(150,215,255,0.55)';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.55, 0, TAU); ctx.stroke();
  } else if (d === 'divine') {     // halo dourado com raios
    ctx.rotate(t * 0.008);
    ctx.strokeStyle = 'rgba(255,214,102,0.9)'; ctx.lineWidth = Math.max(2.5, r * 0.11);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.32, 0, TAU); ctx.stroke();
    ctx.lineWidth = Math.max(2, r * 0.07);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12, l = r * (i % 2 ? 0.22 : 0.38);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45); ctx.lineTo(Math.cos(a) * (r * 1.45 + l), Math.sin(a) * (r * 1.45 + l)); ctx.stroke();
    }
  } else if (d === 'ethereal') {   // dois anéis violeta girando ao contrário + espíritos com rastro
    ctx.lineWidth = Math.max(2, r * 0.07);
    for (const [k, rr] of [[1, 1.35], [-1, 1.6]]) {
      ctx.save(); ctx.rotate(t * 0.012 * k); ctx.setLineDash([r * 0.5, r * 0.3]);
      ctx.strokeStyle = 'rgba(200,170,255,0.8)'; ctx.beginPath(); ctx.arc(0, 0, r * rr, 0, TAU); ctx.stroke(); ctx.restore();
    }
    ctx.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const a = t * 0.03 + i * TAU / 3, R = r * 1.85;
      ctx.strokeStyle = 'rgba(220,200,255,0.55)'; ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.beginPath(); ctx.arc(0, 0, R, a - 0.6, a); ctx.stroke();
      ctx.fillStyle = 'rgba(245,235,255,0.95)'; ctx.beginPath(); ctx.arc(Math.cos(a) * R, Math.sin(a) * R, r * 0.14, 0, TAU); ctx.fill();
    }
  } else if (d === 'primordial') { // coroa de chamas girando
    ctx.rotate(-t * 0.015);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12, fl = r * (0.38 + 0.16 * Math.sin(t * 0.2 + i * 1.7)), R0 = r * 1.25, hw = 0.13;
      ctx.fillStyle = i % 2 ? 'rgba(255,90,40,0.9)' : 'rgba(255,190,70,0.95)';
      ctx.beginPath(); ctx.moveTo(Math.cos(a - hw) * R0, Math.sin(a - hw) * R0);
      ctx.lineTo(Math.cos(a) * (R0 + fl), Math.sin(a) * (R0 + fl)); ctx.lineTo(Math.cos(a + hw) * R0, Math.sin(a + hw) * R0); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,150,60,0.85)'; ctx.lineWidth = Math.max(2.5, r * 0.09);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, TAU); ctx.stroke();
  } else if (d === 'cosmic') {     // órbitas com planetas
    const orb = [[1.45, 0.022, 0.16, '#9ad0ff'], [1.8, -0.014, 0.2, '#ffb36b'], [2.15, 0.009, 0.13, '#f08cff']];
    for (const [R, sp, pr, col] of orb) {
      ctx.strokeStyle = 'rgba(220,200,255,0.35)'; ctx.lineWidth = Math.max(1, r * 0.035);
      ctx.beginPath(); ctx.arc(0, 0, r * R, 0, TAU); ctx.stroke();
      const a = t * sp + R * 3;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(Math.cos(a) * r * R, Math.sin(a) * r * R, r * pr, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 7; i++) { const a = i * 2.4 + t * 0.003, R = r * (1.3 + (i * 0.37) % 1.1); star(Math.cos(a) * R, Math.sin(a) * R, r * (0.06 + 0.05 * Math.abs(Math.sin(t * 0.08 + i)))); }
  } else if (d === 'infinite') {   // anel arco-íris girando + brilhos
    ctx.lineWidth = Math.max(3, r * 0.13);
    for (let i = 0; i < 12; i++) {
      ctx.strokeStyle = `hsl(${(t * 2 + i * 30) % 360},100%,72%)`;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.35, i * TAU / 12 + t * 0.01, (i + 1) * TAU / 12 + t * 0.01 + 0.02); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < 8; i++) { const a = -t * 0.018 + i * TAU / 8, R = r * (1.75 + 0.12 * Math.sin(t * 0.07 + i)); star(Math.cos(a) * R, Math.sin(a) * R, r * 0.15); }
  } else if (d === 'angelical') {  // halo branco-dourado + orbes de luz
    ctx.strokeStyle = 'rgba(255,236,160,0.95)'; ctx.lineWidth = Math.max(3, r * 0.13);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,250,220,0.95)';
    for (let i = 0; i < 6; i++) { const a = -t * 0.02 + i * TAU / 6; star(Math.cos(a) * r * 1.62, Math.sin(a) * r * 1.62, r * 0.17); }
  }
  ctx.globalAlpha = a0;
}
// inimigo (contexto já no centro dele, girado para onde ele olha): espinhos, canos, corpo e miolo
const ENEMY_LW_MAX = 4.5;   // contorno máximo dos inimigos (antes crescia com o tamanho do corpo)
function drawEnemyBody(E, r, color, flash, kick, lw = Math.min(ENEMY_LW_MAX, Math.max(2.5, r * 0.08)), ang = 0, tAim = null, hkick = null) {
  const H = E.H && E.H.slots.length ? E.H : null;
  if (H) { ctx.save(); drawHullBack(H, r, 0, lw, color, flash); ctx.restore(); }
  ctx.lineJoin = 'round'; ctx.lineWidth = lw;
  if (E.spikes) {
    ctx.save(); ctx.rotate(tick * 0.04);
    starNPath(E.sides >= 3 ? E.sides * 2 : 12, r * 1.3, r * 0.92); ctx.fillStyle = flash ? shade(ARMOR, 0.4) : ARMOR; ctx.fill(); ctx.strokeStyle = shade(ARMOR, -0.45); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = flash ? shade(COL.barrel, 0.45) : COL.barrel; ctx.strokeStyle = shade(COL.barrel, -0.38);
  const guns = E.guns || [];
  for (let i = 0; i < guns.length; i++) { const b = guns[i]; ctx.save(); ctx.rotate(b.a); barrelPath(b, r, kick && kick[i]); ctx.fill(); ctx.stroke(); ctx.restore(); }
  if (E.sides >= 3) polyPath(E.sides, r); else { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); }
  ctx.fillStyle = flash ? shade(color, 0.4) : color; ctx.fill(); ctx.strokeStyle = shade(color, -0.38); ctx.stroke();
  if (E.core) {
    if (E.sides >= 3) polyPath(E.sides, r * 0.45); else { ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU); }
    ctx.fillStyle = shade(color, -0.32); ctx.fill();
  }
  if (H) drawHullTop(H, r, ang, tAim || ang, color, hkick, lw * 0.9, flash);
}
function drawEntity(e, alpha = 1, sc = 1) {
  if (e.kind === 'shape' && e.E) {
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.angle); ctx.scale(sc, sc);
    ctx.globalAlpha = alpha * Math.min(1, e.fade);
    drawEnemyBody(e.E, e.r, e.color, e.flash > 0, e.kick, undefined, e.angle, e.tAim, e.hkick);
    ctx.restore();
  } else if (e.kind === 'shape') {
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.angle); ctx.scale(sc, sc);
    ctx.globalAlpha = alpha * Math.min(1, e.fade);
    polyPath(e.sides, e.r);
    ctx.fillStyle = e.flash > 0 ? shade(e.color, 0.4) : e.color; ctx.fill();
    ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = shade(e.color, -0.38); ctx.stroke();
    ctx.restore();
  } else if (e.kind === 'bullet') {
    ctx.save(); ctx.translate(e.x, e.y); ctx.scale(sc, sc); ctx.globalAlpha = alpha;
    ctx.fillStyle = e.flash > 0 ? shade(e.color, 0.4) : e.color; ctx.strokeStyle = shade(e.color, -0.38);
    ctx.lineWidth = 3; ctx.lineJoin = 'round';
    if (e.type === 'drone') { ctx.rotate(e.angle); polyPath(3, e.r * 1.25); }
    else if (e.type === 'trap') { ctx.rotate(e.angle); starPath(e.r * 1.4, e.r * 0.6); }
    else { ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); }
    ctx.fill(); ctx.stroke(); ctx.restore();
  } else {
    let a = e.alpha; if (e === player) a = Math.max(a, 0.25);
    if (e.prot > 0 && tick % 24 < 12) a *= 0.55;
    drawTank(e.x, e.y, e.angle, e.r * sc, e.cls, e.color, alpha * a, e.flash > 0, e.kick, 3.5, e.hull || '', e.tAim === undefined ? e.angle : e.tAim, e.hkick);
  }
}
function hpBar(e) {
  if (e.hp >= e.maxHp || e.hp <= 0) return;
  // (tanque invisível também mostra a barra quando está ferido: com a vida cheia ela some, como em todos)
  const w = Math.max(40, e.r * 2), x = e.x - w / 2, y = e.y + e.r + 12;
  ctx.fillStyle = '#0b0e15'; ctx.fillRect(x - 2, y - 2, w + 4, 9);
  ctx.fillStyle = '#86e06a'; ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), 5);
}
function text(str, x, y, size, color = '#fff', align = 'center') {
  ctx.font = `bold ${size}px "Segoe UI",Ubuntu,sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 4); ctx.strokeStyle = '#111722'; ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

function drawPortal(P) {
  const Z = ZONES[P.to], col = Z.portal, t = tick, r = P.r;
  const locked = P.to && playing() && player.level < Z.req;
  ctx.save(); ctx.translate(P.x, P.y);
  const g = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2);
  g.addColorStop(0, col + '70'); g.addColorStop(1, col + '00');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2, 0, TAU); ctx.fill();
  ctx.fillStyle = '#0b0e15'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.lineCap = 'round'; ctx.strokeStyle = col;
  for (let i = 0; i < 4; i++) {   // redemoinho
    const a = t * (0.03 + i * 0.008) * (i % 2 ? -1 : 1) + i * 1.7;
    ctx.globalAlpha = locked ? 0.35 : 0.9; ctx.lineWidth = 7 - i;
    ctx.beginPath(); ctx.arc(0, 0, r * (0.3 + i * 0.17), a, a + PI * 1.25); ctx.stroke();
  }
  ctx.globalAlpha = locked ? 0.5 : 1; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  if (playing() && player.portalIn === P) {   // carregando a viagem
    ctx.globalAlpha = 1; ctx.lineWidth = 12; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, r + 14, -PI / 2, -PI / 2 + TAU * player.portalT / PORTAL_CHARGE); ctx.stroke();
  }
  ctx.restore();
  text(P.to ? Z.name : 'Voltar à Arena principal', P.x, P.y - r - 52, 32, col);
  if (P.to) text(locked ? `Bloqueado · nível ${Z.req}+` : `Nível ${Z.req}+ · ${Z.xp}× XP`, P.x, P.y - r - 20, 20, locked ? '#ee6b5a' : '#dfe6f2');
}
function drawFx(f) {
  const k = f.t / FX_T, R = f.r * (0.35 + 0.65 * Math.sqrt(k));
  ctx.save(); ctx.translate(f.x, f.y);
  ctx.globalAlpha = (1 - k) * 0.45; ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1 - k; ctx.lineWidth = 6 * (1 - k) + 1; ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
  ctx.restore();
}
let attractTarget = null;
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // câmera
  let focus = player && !player.dead ? player : null, fov = 1.3;
  if (focus) fov = fovMul(focus.level) * C[focus.cls].fov;   // GROWTH_CFG (core.js)
  else if (!player || !player.dead) {
    if (!attractTarget || attractTarget.dead) attractTarget = tanks.slice().sort((a, b) => b.score - a.score)[0];
    focus = attractTarget;
  }
  if (focus) { cam.x = focus.x; cam.y = focus.y; }
  // no celular (inclusive em pé) a área visível é a mesma de um monitor; no PC, como antes
  const ts = (TOUCH.on ? Math.sqrt(W * H / (VIEW_W * VIEW_H)) : Math.max(W / VIEW_W, H / VIEW_H)) / fov;
  cam.s += (ts - cam.s) * 0.08;
  const s = cam.s, vw = W / 2 / s, vh = H / 2 / s;
  const x0 = cam.x - vw, x1 = cam.x + vw, y0 = cam.y - vh, y1 = cam.y + vh;
  // só aparece o que está na mesma arena de quem olha: as outras ficam escuras, atrás da barreira
  const vz = focus ? (focus.zid !== undefined ? focus.zid : zoneIdAt(focus.x)) : -1, sameZ = e => vz < 0 || zoneOf(e) === vz;
  const inView = e => e.x + e.r * 2 > x0 && e.x - e.r * 2 < x1 && e.y + e.r * 2 > y0 && e.y - e.r * 2 < y1 && sameZ(e);

  ctx.fillStyle = COL.out; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-cam.x, -cam.y);
  zoneIdAt(x1 + 10);   // garante que as arenas visíveis já existem
  for (const Z of ZONES) {   // chão e grade de cada arena visível
    const zx0 = Math.max(Z.x, x0), zx1 = Math.min(Z.x + Z.size, x1), zy0 = Math.max(Z.y, y0), zy1 = Math.min(Z.y + Z.size, y1);
    if (zx0 >= zx1 || zy0 >= zy1) continue;
    if (vz >= 0 && Z.id !== vz) { ctx.fillStyle = COL.out; ctx.fillRect(Z.x, Z.y, Z.size, Z.size); continue; }   // outra arena: invisível
    ctx.fillStyle = Z.color; ctx.fillRect(Z.x, Z.y, Z.size, Z.size);
    if (!Z.id) { ctx.fillStyle = COL.nest; ctx.fillRect(WORLD / 2 - NEST, WORLD / 2 - NEST, NEST * 2, NEST * 2); }
    ctx.strokeStyle = Z.grid; ctx.lineWidth = 1.5; ctx.beginPath();
    const g = GRID_SIZE;
    for (let x = Math.ceil(zx0 / g) * g; x <= zx1; x += g) { ctx.moveTo(x, zy0); ctx.lineTo(x, zy1); }
    for (let y = Math.ceil(zy0 / g) * g; y <= zy1; y += g) { ctx.moveTo(zx0, y); ctx.lineTo(zx1, y); }
    ctx.stroke();
    if (Z.id) { ctx.strokeStyle = Z.portal; ctx.globalAlpha = 0.35; ctx.lineWidth = 8; ctx.strokeRect(Z.x, Z.y, Z.size, Z.size); ctx.globalAlpha = 1; }
  }
  if (vz <= 0) drawBases();   // bases dos times (arena principal)
  for (const Z of ZONES) {   // barreira na entrada de cada arena de nível (sem arenas no modo: só a borda do mapa)
    if (!Z.id || !MODE().arenas || Z.x < x0 - 300 || Z.x > x1 + 300) continue;
    const P = ZONES[Z.id - 1], yA = Math.max(P.y, y0 - 100), yB = Math.min(P.y + P.size, y1 + 100); if (yA >= yB) continue;
    const lock = !playing() || player.level < Z.req, col = lock ? '#ee6b5a' : Z.portal;
    ctx.save();
    ctx.globalAlpha = lock ? 0.22 + 0.08 * Math.sin(tick * 0.06) : 0.12; ctx.fillStyle = col; ctx.fillRect(Z.x - 45, yA, 90, yB - yA);
    ctx.globalAlpha = 0.9; ctx.strokeStyle = col; ctx.lineWidth = 10; if (!lock) ctx.setLineDash([70, 50]);
    ctx.beginPath(); ctx.moveTo(Z.x, yA); ctx.lineTo(Z.x, yB); ctx.stroke(); ctx.restore();
    for (let y = Math.ceil((yA - 700) / 1600) * 1600 + 700; y < yB; y += 1600) {
      text(lock ? `🔒 ${Z.name}` : `${Z.name} →`, Z.x - 80, y - 34, 46, col, 'right');
      text(lock ? `precisa do nível ${Z.req}` : `nível ${Z.req}+ · ${Z.xp}× XP`, Z.x - 80, y + 20, 30, lock ? '#ffd2cc' : '#dfe6f2', 'right');
    }
  }
  for (const P of PORTALS) if (P.x + P.r * 3 > x0 && P.x - P.r * 3 < x1 && P.y + P.r * 3 > y0 && P.y - P.r * 3 < y1) drawPortal(P);

  for (const e of shapes) if (inView(e)) drawEntity(e);
  for (const d of dying) if (d.e.kind === 'shape' && inView(d.e)) drawEntity(d.e, 1 - d.t / 12, 1 + d.t / 24);
  for (const b of bullets) if (b.type === 'trap' && inView(b)) drawEntity(b);
  for (const b of bullets) if (b.type === 'bullet' && inView(b)) drawEntity(b);
  for (const d of dying) if (d.e.kind === 'bullet' && inView(d.e)) drawEntity(d.e, 1 - d.t / 12, 1 + d.t / 24);
  for (const t of tanks) if (inView(t)) drawEntity(t);
  for (const d of dying) if (d.e.kind === 'tank' && inView(d.e)) drawEntity(d.e, 1 - d.t / 12, 1 + d.t / 24);
  for (const b of bullets) if (b.type === 'drone' && inView(b)) drawEntity(b);
  for (const f of fx) if (inView(f)) drawFx(f);
  for (const e of shapes) if (inView(e)) hpBar(e);
  for (const t of tanks) if (inView(t)) {
    hpBar(t);
    if (t !== player && t.alpha > 0.4) {
      text(t.name || 'Tanque sem nome', t.x, t.y - t.r - 26, 17);
      text(fmt(t.score), t.x, t.y - t.r - 10, 11, '#d8dee9');
    }
  }
  ctx.restore();
  drawUI();
}
