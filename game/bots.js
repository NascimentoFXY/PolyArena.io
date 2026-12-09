'use strict';
/* game/bots.js — IA dos bots
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- IA dos bots ----------
// cano principal (o primeiro que não é drone): define o alcance e a velocidade dos tiros do bot
function mainGun(cls) { const g = withGuns(cls).guns; return g.find(b => b.type === 'bullet') || g.find(b => b.type === 'trap') || g[0] || null; }
// Desvio: soma um "empurrão" para o lado de cada projétil inimigo que vai passar perto nos próximos ~50 ticks
function botDodge(t, k) {
  let dx = 0, dy = 0;
  for (const b of bullets) {
    if (b.team === t.team || b.type !== 'bullet') continue;
    const rx = t.x - b.x, ry = t.y - b.y; if (rx * rx + ry * ry > 600 * 600) continue;
    const v2 = b.vx * b.vx + b.vy * b.vy; if (v2 < 1) continue;
    const tc = (rx * b.vx + ry * b.vy) / v2; if (tc < 0 || tc > 50) continue;
    const cx = rx - b.vx * tc, cy = ry - b.vy * tc, cd = Math.hypot(cx, cy), hitR = t.r + b.r + 12;
    if (cd > hitR) continue;
    let nx, ny; if (cd > 1) { nx = cx / cd; ny = cy / cd; } else { const v = Math.sqrt(v2); nx = -b.vy / v; ny = b.vx / v; }
    const w = (1 - tc / 50) * (1.2 - cd / hitR * 0.5) * Math.min(3, Math.max(0.5, b.dmg / 6));
    dx += nx * w; dy += ny * w;
  }
  return [dx * k, dy * k];
}
function botUpdate(t) {
  const ai = t.ai, cls = C[t.cls], Z = zoneAt(t.x);
  const P = PERSONAS[t.persona] || PERSONAS.casual;
  if (t.points > 0 && tick % 20 === t.id % 20) botAllocate(t);
  if (tick % 60 === t.id % 60 && canUpgrade(t)) t.setClass(pick(upgradeOptions(t)));
  else if (tick % 60 === (t.id + 30) % 60 && hullOptions(t).length) t.setHull(pick(hullOptions(t)));
  if (ai.target && (ai.target.dead || ai.target.hp <= 0)) ai.target = null;
  const view = VIEW_W * 0.47 * cls.fov * (1 + (fovMul(t.level) - 1) * 0.8);   // ~ metade da largura que um jogador vê
  const gun = mainGun(cls);
  const D = BOT_DIFF[BOT_DIFFICULTY] || BOT_DIFF.normal;
  if ((tick + t.id) % 3 === 0) { const k = P.dodge * (0.5 + ai.skill * 0.5) * D.dodge; [ai.dodgeX, ai.dodgeY] = k > 0.05 ? botDodge(t, k) : [0, 0]; }

  if (--ai.think <= 0) {
    ai.think = 8 + (Math.random() * 10 | 0);
    // distância ideal de luta: uma boa parte do alcance real do cano principal (drones e armadilhas lutam mais perto)
    if (gun && gun.type === 'bullet') ai.pref = Math.max(260, Math.min(view * 0.7, t.bSpeed * BULLET_SPEED_MUL * gun.speed * BULLET_LIFE * gun.life * 0.5)) * (t.persona === 'tryhard' ? 0.85 : 1);
    else ai.pref = gun && gun.type === 'trap' ? 260 : 420;
    if (tick >= ai.moodT) { ai.moodT = tick + 150 + (Math.random() * 120 | 0); ai.mood = Math.random() < P.fight; }
    const myS = t.score + 300, hpF = t.hp / t.maxHp;
    let bestT = null, bestS = -1e9, thD = 1e9, nearD = 1e9, near = null; ai.threat = null;
    const zi = zoneOf(t);
    for (const o of tanks) {
      if (o === t || o.dead || o.team === t.team || levelShield(o, t) || o.alpha < 0.35 || o.prot > 0 || zoneOf(o) !== zi) continue;   // não enxergam através da barreira
      const d = Math.hypot(o.x - t.x, o.y - t.y); if (d > view) continue;
      if (d < nearD) { nearD = d; near = o; }
      const ratio = (o.score + 300) / myS, ohp = o.hp / o.maxHp;
      const grudge = ai.grudge === o && tick - ai.grudgeT < P.grudge;
      if (ratio > P.fear && d < 700 && d < thD) { thD = d; ai.threat = o; }
      if (!grudge) {                                  // fora do "range" de pontos: deixa em paz
        if (!P.range || !ai.mood) continue;
        if (ratio < P.range[0] || ratio > P.range[1] || d > P.leash) continue;
        if (P.needHurt && ohp > P.needHurt) continue;
      }
      const sc = -d * 0.5 - Math.abs(Math.log(ratio)) * 120 + (1 - ohp) * P.finisher + (grudge ? 500 : 0) + (o === ai.target ? 150 : 0);
      if (sc > bestS) { bestS = sc; bestT = o; }
    }
    ai.threatD = thD;
    let chosen = bestT;
    // Dominação: bots fortes o bastante vão atrás dos dominadores que não são do time deles
    if (!chosen && MODE().dom && t.level >= 20 && ai.mood) {
      let bd = 3200;
      for (const d of tanks) if (d.dom && d.team !== t.team) { const dd = Math.hypot(d.x - t.x, d.y - t.y); if (dd < bd) { bd = dd; chosen = d; } }
    }
    if (!chosen) {
      let bs = null, bss = -1e9;
      for (const s of shapes) {
        if ((s.boss && t.level < 30) || zoneOf(s) !== zi) continue;
        const d = Math.hypot(s.x - t.x, s.y - t.y); if (d > 1100) continue;
        // farmers evitam formas perto de quem os assusta
        if (ai.threat && Math.hypot(s.x - ai.threat.x, s.y - ai.threat.y) < 500) continue;
        const sc = Math.log(Math.max(1, s.xp)) * 140 - d * 0.8 + (s === ai.target ? 120 : 0);
        if (sc > bss) { bss = sc; bs = s; }
      }
      chosen = bs;
    }
    ai.target = chosen;
    // foge de quem é bem mais forte, ou de qualquer um por perto quando está com pouca vida
    if (ai.threat && thD < 650 && !(chosen && chosen === ai.threat)) ai.flee = true;
    else if (hpF < P.fleeHp && near && nearD < 550) { ai.flee = true; ai.threat = near; }
    else ai.flee = false;
    if (Math.random() < 0.06) ai.strafe *= -1;
  }

  let mx = 0, my = 0, aimT = ai.target;
  if (ai.flee && ai.threat && !ai.threat.dead) {
    const dx = t.x - ai.threat.x, dy = t.y - ai.threat.y, d = Math.hypot(dx, dy) || 1;
    mx = dx / d; my = dy / d; aimT = ai.threat;
  } else if (ai.target) {
    const tg = ai.target, dx = tg.x - t.x, dy = tg.y - t.y, d = Math.hypot(dx, dy) || 1;
    // ferido contra alguém mais inteiro: luta de mais longe (kiting) em vez de trocar tiro de perto
    const hurtGap = tg.kind === 'tank' && t.hp / t.maxHp < 0.5 && tg.hp / tg.maxHp > t.hp / t.maxHp ? 1.35 : 1;
    const pd = ai.ram ? 0 : tg.kind === 'tank' ? ai.pref * hurtGap : 160 + tg.r;
    if (d > pd + 50) { mx = dx / d; my = dy / d; } else if (d < pd - 50) { mx = -dx / d; my = -dy / d; }
    if (tg.kind === 'tank' && !ai.ram) { mx += -dy / d * ai.strafe * P.strafe; my += dx / d * ai.strafe * P.strafe; }
  } else {
    if (Math.hypot(ai.wx - t.x, ai.wy - t.y) < 200 || Math.random() < 0.003) { ai.wx = rand(Z.x + 400, Z.x + Z.size - 400); ai.wy = rand(Z.y + 400, Z.y + Z.size - 400); }
    mx = ai.wx - t.x; my = ai.wy - t.y;
  }
  { const mm = Math.hypot(mx, my); if (mm > 1) { mx /= mm; my /= mm; } }
  mx += ai.dodgeX * 2; my += ai.dodgeY * 2;   // desvio de projéteis por cima do resto
  { const [bx, by] = baseAvoid(t); mx += bx; my += by; }   // não entra na base do outro time
  const m = 250;
  if (t.x < Z.x + m) mx += 1.5; if (t.x > Z.x + Z.size - m) mx -= 1.5; if (t.y < Z.y + m) my += 1.5; if (t.y > Z.y + Z.size - m) my -= 1.5;
  t.ix = mx; t.iy = my;

  if (aimT && !aimT.dead) {
    const bs = Math.max(2, t.bSpeed * (gun ? gun.speed : 1) * (gun && gun.type === 'drone' ? 0.45 : BULLET_SPEED_MUL));
    let ax = aimT.x, ay = aimT.y;
    const d = Math.hypot(ax - t.x, ay - t.y), tt = d / bs;
    ax += (aimT.vx || 0) * tt * ai.lead * D.lead; ay += (aimT.vy || 0) * tt * ai.lead * D.lead;
    // erro de mira: oscila devagar (cada bot no seu ritmo); maior nas dificuldades mais fáceis
    const wobble = Math.sin(tick * 0.05 + t.id) * 0.12 * (1 - ai.skill)
      + D.err * (Math.sin(tick * 0.023 + t.id * 1.7) + 0.5 * Math.sin(tick * 0.071 + t.id * 0.9));
    const want = Math.atan2(ay - t.y, ax - t.x) + wobble;
    if (!cls.spin) t.angle += angDiff(t.angle, want) * D.turn;
    const ex = t.x + Math.cos(want) * d, ey = t.y + Math.sin(want) * d;   // aponta para onde mira (com o erro), não para o alvo exato
    t.aimX = ex; t.aimY = ey;
    t.fire = d < view * 0.9 * D.range && (cls.spin || Math.abs(angDiff(t.angle, want)) < 0.5);
  } else { t.fire = false; if (!cls.spin) t.angle += 0.01; }
}
