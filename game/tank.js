'use strict';
/* game/tank.js — Classe Tank, criação de bots, spawn de formas, tiro, canos e elementos do corpo
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Tanque ----------
class Tank {
  constructor(name, isBot) {
    this.id = nextId++; this.kind = 'tank'; this.team = this.id;
    this.name = name; this.isBot = isBot;
    this.color = isBot ? COL.enemy : COL.player;
    const p = randomSpawn(); this.x = p.x; this.y = p.y;
    this.vx = 0; this.vy = 0; this.rpx = 0; this.rpy = 0; this.kvx = 0; this.kvy = 0; this.ix = 0; this.iy = 0; this.angle = Math.random() * TAU;
    this.score = 0; this.level = 1; this.stats = [0, 0, 0, 0, 0, 0, 0, 0]; this.cls = 'recruta';
    this.cd = []; this.kick = []; this.alpha = 1; this.flash = 0; this.prot = 240;
    this.fire = false; this.autoFire = false; this.autoSpin = false; this.repel = false;
    this.aimX = this.x; this.aimY = this.y; this.droneCount = 0; this.dead = false;
    this.lastHurt = -9999; this.lastShot = -9999; this.killer = null; this.killerName = '';
    this.skipKey = ''; this.path = ['recruta']; this.kills = 0;
    this.hull = 'base'; this.hullPath = ['base']; this.hullSkip = ''; this.hcd = []; this.hkick = []; this.tAim = []; this.hTgt = null; this.hThink = 0;
    this.recalc(); this.hp = this.maxHp;
    if (teamsOn()) assignTeam(this, null);   // modos com times: entra no time com menos gente, na base dele
  }
  // bonusPts: pontos extras dados pelo ADM ("Maximizar todos"), para os atributos não ficarem com pontos negativos
  get points() { return pointsForLevel(this.level) + (this.bonusPts || 0) - this.stats.reduce((a, b) => a + b, 0); }
  recalc() {
    // corpo multiplica os atributos do tanque; cada nível multiplica os atributos base por (1 + levelGrowth) — composto (menos regeneração, recarga e as duas velocidades)
    // admMul: multiplicadores individuais do painel ADM (só deste tanque, até ele morrer)
    const boost = levelBonus(this.level), s = this.stats, c = C[this.cls], H = hullOf(this), A = this.admMul;
    const M = c.mult.map((v, i) => v * H.mult[i] * (A ? A[i] : 1) * (i === 0 || i === 3 || i === 6 || i === 7 ? 1 : boost));
    const lv = growthLevel(this.level);   // tamanho/visão/lentidão param de crescer em GROWTH_MAX_LEVEL
    this.r = 22 * sizeMul(this.level) * (c.size || 1) * H.size;   // GROWTH_CFG (core.js): +1%/nível até o 45, configurável acima
    this.maxDr = (c.maxDrones || 0) + H.drones;
    const oldMax = this.maxHp || 1;
    this.maxHp = Math.max(1, (50 + (this.level - 1) * 2 + 20 * s[1]) * M[1]);
    if (this.hp !== undefined) this.hp = Math.min(this.maxHp, this.hp * this.maxHp / oldMax);
    this.body = (5 + s[2]) * M[2];   // dano de corpo: dano por tick em quem encosta (tanque base = 5; × BODY_VS por alvo)
    // acima de 7 (modo Sem limites), velocidades crescem pela metade: projéteis rápidos demais atravessariam os alvos sem colidir
    const soft = v => v <= STAT_MAX ? v : STAT_MAX + (v - STAT_MAX) * 0.5;
    this.bSpeed = 8 * (1 + 0.12 * soft(s[3])) * M[3];
    this.bPen = 8 * (1 + 0.75 * s[4]) * M[4];  // "vida" do projétil: quanto tempo ele sobrevive dentro do alvo
    this.bDmg = 4.75 * (1 + 3 / 7 * s[5]) * M[5];  // dano por tick enquanto o projétil está dentro do alvo
    // recarga: −1/15 do intervalo base por ponto até 7 (36 → 19,2 ticks); acima de 7 (Sem limites) continua caindo devagar
    this.reloadT = (s[6] <= 7 ? 36 * (15 - s[6]) / 15 : 19.2 / (1 + 0.125 * (s[6] - 7))) / Math.max(0.05, M[6]);
    this.maxSpeed = 4.4 * (1 + 0.07 * soft(s[7])) * M[7] * Math.max(0.45, 1 - (lv - 1) * 0.0045);
    this.regen = (0.001 + 0.004 * s[0]) / 60 * M[0];   // fração da vida máx. por tick
    this.lifesteal = c.lifesteal || 0;
    this.mass = this.r * this.r;
    this.moveDrag = moveDragFor(this.level);
  }
  addScore(v) {
    this.score += v;
    const nl = levelForScore(this.score);
    if (nl > this.level) {
      const before = upgradeOptions(this).length, hb = hullOptions(this).length;
      this.level = nl;
      // pontos extras do ADM só cobrem o que falta: subir de nível não vira ponto de graça
      if (this.bonusPts) this.bonusPts = Math.max(0, this.stats.reduce((a, b) => a + b, 0) - pointsForLevel(nl));
      this.recalc();
      notify(this, 'Nível ' + nl + '!', '#62dc95');
      if (upgradeOptions(this).length > before) notify(this, 'Nova evolução disponível!', '#e8cf5c');
      if (hullOptions(this).length > hb) notify(this, 'Novo corpo disponível!', '#9ff0c0');
    }
  }
  upgradeStat(i) {
    if (this.points > 0 && this.stats[i] < statCap()) { this.stats[i]++; this.recalc(); return true; }
    return false;
  }
  setClass(id) {
    this.cls = id; this.cd = []; this.kick = [];
    if (!this.path.includes(id)) this.path.push(id);
    for (const b of bullets) if (b.owner === this && b.type === 'drone') b.dead = true;
    this.recalc();
  }
  setHull(id) {
    if (!BODIES[id]) return;
    this.hull = id; this.hcd = []; this.hkick = []; this.hTgt = null; this.tAim = [];
    if (!this.hullPath.includes(id)) this.hullPath.push(id);
    this.recalc();
  }
}
// Corpos disponíveis: filhos do corpo atual já liberados pelo nível e ainda não usados nesta vida
function hullOptions(t) {
  const h = BODIES[t.hull]; if (!h) return [];
  return h.up.filter(id => BODIES[id] && BODIES[id].level <= t.level && !t.hullPath.includes(id));
}
// Evoluções disponíveis: filhos já desbloqueados pelo nível e ainda não usados nesta vida (evita ciclos)
function upgradeOptions(t) {
  const c = C[t.cls]; if (!c) return [];
  return c.up.filter(id => C[id] && C[id].level <= t.level && !t.path.includes(id));
}
function canUpgrade(t) { return upgradeOptions(t).length > 0; }

function makeBot(score, zi = 0) {
  const t = new Tank(pick(BOT_NAMES), true);
  t.z = zi;
  if (zi) { const p = randomSpawn(zi); t.x = t.aimX = p.x; t.y = t.aimY = p.y; }
  const Z = ZONES[zi];
  // nas arenas de nível alto não há farmers: todo mundo ali chegou lá brigando
  let persona = pickPersona(); if (zi && persona === 'farmer') persona = pick(['tryhard', 'oportunista', 'casual']);
  const P = PERSONAS[persona], prof = pick(P.builds);
  t.persona = persona;
  t.ai = {
    think: 0, target: null, threat: null, threatD: 1e9, flee: false, strafe: Math.random() < 0.5 ? 1 : -1,
    wx: rand(Z.x + 400, Z.x + Z.size - 400), wy: rand(Z.y + 400, Z.y + Z.size - 400), profile: prof, ram: !!P.ram || prof === 'ram',
    skill: Math.min(1, rand(P.skill[0], P.skill[1]) + (zi ? 0.15 : 0)), lead: rand(P.lead[0], P.lead[1]), pref: rand(300, 450),
    grudge: null, grudgeT: -1e9, mood: Math.random() < P.fight, moodT: 0, dodgeX: 0, dodgeY: 0
  };
  if (score > 0) {
    t.addScore(score);
    while (t.points > 0) botAllocate(t);
    for (let g = 0; g < 30 && canUpgrade(t); g++) t.setClass(pick(upgradeOptions(t)));
    for (let g = 0; g < 30 && hullOptions(t).length; g++) t.setHull(pick(hullOptions(t)));
    t.hp = t.maxHp;
  }
  tanks.push(t);
  return t;
}
function botAllocate(t) {
  const w = PROFILES[t.ai.profile];
  const cap = statCap();
  let total = 0; for (let i = 0; i < 8; i++) if (t.stats[i] < cap) total += w[i];
  if (total <= 0) { const free = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => t.stats[i] < cap); if (free.length) t.upgradeStat(pick(free)); return; }
  let r = Math.random() * total;
  for (let i = 0; i < 8; i++) { if (t.stats[i] >= cap) continue; r -= w[i]; if (r <= 0) { t.upgradeStat(i); return; } }
}

// ---------- Formas: spawn ----------
function spawnShape(zi = 0) {
  // sorteia o tipo pelos pesos (campo ou ninho), respeitando o máximo de cada tipo (por zona)
  const count = SHAPE_T.map(() => 0); for (const s of shapes) if ((s.z || 0) === zi && count[s.ti] !== undefined) count[s.ti]++;
  const ok = (T, i) => !T.max || count[i] < T.max;
  const Z = ZONES[zi];
  // nas arenas de nível alto não há ninho: as formas do campo e do ninho aparecem misturadas
  const wOf = T => zi ? T.w + T.wn : T.w;
  const fieldW = SHAPE_T.reduce((a, T, i) => a + (ok(T, i) ? wOf(T) : 0), 0);
  const nestW = zi ? 0 : SHAPE_T.reduce((a, T, i) => a + (ok(T, i) ? T.wn : 0), 0);
  if (fieldW <= 0 && nestW <= 0) return;
  const nest = nestW > 0 && (fieldW <= 0 || Math.random() < 0.12);
  let r = Math.random() * (nest ? nestW : fieldW), ti = -1;
  for (let i = 0; i < SHAPE_T.length; i++) { const T = SHAPE_T[i]; if (!ok(T, i)) continue; r -= nest ? T.wn : wOf(T); if (r <= 0) { ti = i; break; } }
  if (ti < 0) return;
  let x, y, k = 0;
  const T = SHAPE_T[ti];
  do {   // nunca em cima de um jogador (tenta outro lugar; se não achar, esta forma fica para depois)
    if (++k > 12) return;
    if (nest) { x = WORLD / 2 + rand(-NEST, NEST); y = WORLD / 2 + rand(-NEST, NEST); }
    else do { x = rand(Z.x + 60, Z.x + Z.size - 60); y = rand(Z.y + 60, Z.y + Z.size - 60); } while (!zi && inNest(x, y));
  } while (nearHuman(x, y, T.r, zi));
  shapes.push({
    id: nextId++, kind: 'shape', team: 0, ti, z: zi, x, y, vx: 0, vy: 0, r: T.r, hp: T.hp * Z.hp, maxHp: T.hp * Z.hp, xp: T.xp * Z.xp, res: T.res, touch: T.touch,
    sides: T.sides, color: T.color, name: T.name, boss: T.boss, angle: rand(0, TAU), spin: rand(-0.008, 0.008), drift: rand(0, TAU),
    mass: T.r * T.r * (T.boss ? 12 : 2), flash: 0, dead: false, fade: 0
  });
}

// ---------- Tiro ----------
function shoot(t, b, i, ox = t.x, oy = t.y, base = t.angle + b.a, kick = t.kick) {
  const c = Math.cos(base), s = Math.sin(base), r = t.r, L = (b.fwd || 0) + b.len;
  const ang = base + (Math.random() - 0.5) * b.spread;
  const tipx = ox + c * L * r - s * b.x * r, tipy = oy + s * L * r + c * b.x * r;
  const br = b.w * r * 0.5 * b.size * (b.shape === 'trap' ? 0.85 : 1);
  const drone = b.type === 'drone';
  const fuse = drone ? Math.max(0, +b.fuse || 0) : 0;   // drone com autodestruição (segundos)
  const spd = t.bSpeed * b.speed * (drone ? 0.45 : BULLET_SPEED_MUL);
  const bl = {
    id: nextId++, kind: 'bullet', type: b.type, owner: t, team: t.team, x: tipx, y: tipy,
    vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: br, dmg: t.bDmg * b.dmg,
    hp: t.bPen * b.pen * (drone ? 1.5 : 1), life: drone ? (fuse > 0 ? fuse * 60 * rand(0.9, 1.1) : Infinity) : (t.E ? 85 : BULLET_LIFE) * b.life, acc: b.speed, fuse: fuse > 0,
    angle: ang, mass: br * br, color: t.color, dead: false, flash: 0, think: 0, tgt: null
  };
  bl.z = zoneOf(t);   // arena do disparo: o tiro some ao bater na barreira
  bl.maxHp = bl.hp; bl.v0x = bl.vx; bl.v0y = bl.vy;   // trajeto do disparo (o tiro volta a ele depois de ser desviado)
  bullets.push(bl);
  // recuo: impulso contrário ao tiro (aplicado aos poucos em tankUpdate)
  // recuo: com recarga rápida cada tiro empurra menos (o empurrão por segundo fica parecido)
  if (!drone) { const rec = b.recoil * RECOIL_K * Math.min(3, (t.reloadT || 36) * (b.reload || 1) / 36); t.rpx -= c * rec; t.rpy -= s * rec; }
  kick[i] = 1; t.lastShot = tick;
  if (drone) t.droneCount++;
  else if (t.prot > 0) t.prot = 0;
}

function updateGuns(t) {
  const cls = C[t.cls], R = t.reloadT;
  const guns = withGuns(cls).guns;
  if (t.cd.length !== guns.length) t.cd = guns.map(b => b.delay * R * b.reload);
  const firing = t.fire || t.autoFire;
  guns.forEach((b, i) => {
    const rel = R * b.reload;
    if (b.type === 'drone') {
      if (t.cd[i] > 0) t.cd[i]--;
      else if (t.droneCount < t.maxDr) { shoot(t, b, i); t.cd[i] = rel; }
      return;
    }
    if (firing) { t.cd[i]--; if (t.cd[i] <= 0) { shoot(t, b, i); t.cd[i] += rel; } }
    else t.cd[i] = Math.max(t.cd[i] - 1, b.delay * rel);
  });
  for (let i = 0; i < t.kick.length; i++) if (t.kick[i]) t.kick[i] *= 0.8;
}
// Torretas do corpo: miram sozinhas, seguem a mira ou giram.
// Automáticas: o tanque escolhe até TURRET_TARGETS alvos (os tanques inimigos mais perto; sem tanque, as formas
// mais perto) e CADA torreta mira o desses alvos que está mais perto DELA — torretas de lados diferentes
// atiram em alvos diferentes ao mesmo tempo.
const TURRET_TARGETS = 5;
function hullTargets(t, range) {
  const zi = zoneOf(t), near = (list, r2, skip) => {
    const out = [];
    for (const o of list) {
      if (o.dead || o.hp <= 0 || zoneOf(o) !== zi || skip(o)) continue;
      const dx = o.x - t.x, dy = o.y - t.y, d = dx * dx + dy * dy;
      if (d < r2) out.push([d, o]);
    }
    return out.sort((a, b) => a[0] - b[0]).slice(0, TURRET_TARGETS).map(it => it[1]);
  };
  const foes = near(tanks, range * range, o => o === t || o.team === t.team || o.alpha < 0.3 || levelShield(o, t));
  return foes.length ? foes : near(shapes, range * range * 0.6, () => false);
}
// cada cópia de elemento tem a própria mira (t.tAim[i]); auto = mira no alvo a partir da própria posição
// parada (sem alvo, prévias): ângulo do elemento em relação à frente do tanque
const idleAim = (sl, ang) => ang + sl.rot;
function updateHull(t) {
  const h = hullOf(t), slots = h.slots; if (!slots.length) return;
  if (!Array.isArray(t.tAim) || t.tAim.length !== slots.length) t.tAim = slots.map(sl => idleAim(sl, t.angle));
  let tgts = [];
  if (h.autoAim && !t.turretsOff) {
    if (!Array.isArray(t.hTgt)) t.hTgt = [];
    t.hTgt = t.hTgt.filter(o => !o.dead && o.hp > 0);
    if (--t.hThink <= 0) { t.hThink = 8; t.hTgt = hullTargets(t, 560 * (C[t.cls].fov || 1) + t.r * 4); }
    tgts = t.hTgt;
  }
  const c = Math.cos(t.angle), s = Math.sin(t.angle), manual = t.fire || t.autoFire, live = t.prot <= 0;
  const ox = [], oy = [], fire = [];
  slots.forEach((sl, i) => {
    ox[i] = t.x + (sl.x * c - sl.y * s) * t.r; oy[i] = t.y + (sl.x * s + sl.y * c) * t.r;
    let want = idleAim(sl, t.angle), snap = true, f = false;
    if (sl.kind === 'turret') {
      if (sl.aim === 'auto' && t.turretsOff) { snap = false; want = t.angle; }   // Shift+E: torretas automáticas desligadas (apontam para a frente, sem atirar)
      else if (sl.aim === 'auto') {
        snap = false;
        let tgt = null, bd = Infinity;   // o alvo mais perto desta torreta
        for (const o of tgts) { const d = (o.x - ox[i]) ** 2 + (o.y - oy[i]) ** 2; if (d < bd) { bd = d; tgt = o; } }
        if (tgt) { want = Math.atan2(tgt.y - oy[i], tgt.x - ox[i]) + (sl.center ? sl.off : 0); f = live; } else want = t.tAim[i];
      }
      else if (sl.aim === 'spin') { snap = false; want = t.tAim[i] + 0.06; f = live; }
      else { snap = false; f = manual; }   // segue a mira do tanque (com o ângulo do elemento)
    }
    t.tAim[i] = snap ? want : t.tAim[i] + Math.max(-0.2, Math.min(0.2, angDiff(t.tAim[i], want)));
    fire[i] = f;
  });
  const guns = h.guns; if (!guns.length) return;
  const R = t.reloadT;
  if (t.hcd.length !== guns.length) t.hcd = guns.map(b => b.delay * R * b.reload);
  guns.forEach((b, i) => {
    const rel = R * b.reload, si = b.si, base = t.tAim[si] + b.a;
    if (b.type === 'drone') {
      if (t.hcd[i] > 0) t.hcd[i]--;
      else if (t.droneCount < t.maxDr) { shoot(t, b, i, ox[si], oy[si], base, t.hkick); t.hcd[i] = rel; }
      return;
    }
    if (fire[si]) { t.hcd[i]--; if (t.hcd[i] <= 0) { shoot(t, b, i, ox[si], oy[si], base, t.hkick); t.hcd[i] += rel; } }
    else t.hcd[i] = Math.max(t.hcd[i] - 1, b.delay * rel);
  });
  for (let i = 0; i < t.hkick.length; i++) if (t.hkick[i]) t.hkick[i] *= 0.8;
}
