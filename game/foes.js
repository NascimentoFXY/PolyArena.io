'use strict';
/* game/foes.js — Formas e inimigos das arenas (tipos padrão, spawn e IA dos inimigos)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Formas ----------
// w = peso de aparecer no campo, wn = peso no ninho (centro), max = quantas podem existir ao mesmo tempo (0 = sem limite)
// boss = forma "chefe": pesada, marcada no minimapa, ignorada por drones e por bots fracos
const DEFAULT_SHAPES = [
  { name: 'Quadrado', sides: 4, r: 18, hp: 10, xp: 10, res: 8, touch: 0.2, color: '#f1c453', w: 100, wn: 0, max: 0, boss: false },
  { name: 'Triângulo', sides: 3, r: 20, hp: 30, xp: 25, res: 9, touch: 0.3, color: '#6bd88a', w: 45, wn: 25, max: 0, boss: false },
  { name: 'Pentágono', sides: 5, r: 32, hp: 100, xp: 130, res: 14, touch: 0.5, color: '#8f78f0', w: 12, wn: 100, max: 0, boss: false },
  { name: 'Hexágono Colossal', sides: 6, r: 90, hp: 3000, xp: 3000, res: 30, touch: 1, color: '#e0559f', w: 0, wn: 4, max: 2, boss: true },
];
const SHAPE_T = [];
// Configuração da partida (tela "Configurar partida"; salva no navegador do host)
// ---------- Inimigos das arenas ----------
// Não são tanques: são "guardiões" que vivem nas arenas de nível e mantêm a dificuldade.
// São os mesmos em todas as arenas, só que maiores e mais fortes a cada uma (ARENA_CFG.enemy*).
// RARIDADE: 'w' é o peso no sorteio (chance = w ÷ soma dos w dos inimigos que já aparecem naquela arena). Mude aqui ou no editor.
// Por dentro são formas (kind 'shape', time 0): levam dano, dão XP e colidem como formas, mas se movem e atiram.
// Campos (valores da arena 1): name · color · sides (0 = círculo) · r (tamanho) · hp · touch (dano ao encostar, por tick)
//   res (resistência a projéteis) · speed (px/tick; 0 = parado) · behavior · aggro (distância em que nota um tanque)
//   pref (distância que o atirador mantém) · leash (o quanto o guarda se afasta de casa) · turn (giro por tick)
//   reload (×; maior = mais lento) · dmg / pen / bspeed (força dos tiros) · xp · w (raridade) · from (primeira arena)
//   spikes (espinhos em volta) · core (miolo escuro) · barrels (canos, como os dos tanques: a, len, w, x, type, reload, dmg, pen, speed, rep)
const ENEMY_BEHAVIORS = [['ram', 'Investe (bate com o corpo)'], ['shooter', 'Atirador (mantém distância)'], ['guard', 'Guarda (defende a área onde nasceu)'],
  ['turret', 'Torre (parado, só mira e atira)'], ['wander', 'Passivo (só reage quando leva tiro)']];
const ENEMY_T = [];
function normalizeEnemy(o) {
  o = o && typeof o === 'object' ? o : {};
  const n = (v, d, lo, hi) => { v = +v; return v !== null && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const e = {
    name: String(o.name || 'Inimigo').slice(0, 24), color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#e0559f',
    sides: Math.round(n(o.sides, 5, 0, 12)), r: n(o.r, 34, 8, 400), hp: n(o.hp, 500, 1, 1e8), touch: n(o.touch, 1, 0, 1000), res: n(o.res, 10, 0, 1000),
    speed: n(o.speed, 2.5, 0, 12), behavior: ENEMY_BEHAVIORS.some(b => b[0] === o.behavior) ? o.behavior : 'shooter',
    aggro: n(o.aggro, 900, 100, 5000), pref: n(o.pref, 450, 0, 3000), leash: n(o.leash, 900, 100, 6000), turn: n(o.turn, 0.08, 0.005, 1),
    reload: n(o.reload, 1, 0.1, 20), dmg: n(o.dmg, 1, 0, 100), pen: n(o.pen, 1, 0, 100), bspeed: n(o.bspeed, 1, 0.1, 5),
    xp: n(o.xp, 500, 0, 1e9), w: n(o.w, 10, 0, 1000), from: Math.round(n(o.from, 1, 1, 9999)),
    spikes: !!o.spikes, core: o.core === undefined ? true : !!o.core,
    maxDrones: Math.round(n(o.maxDrones, 4, 0, 60)),   // limite de drones dos canos do tipo drone
    barrels: (Array.isArray(o.barrels) ? o.barrels : []).slice(0, 24).map(b => {
      const type = b && (b.type === 'trap' || b.type === 'drone') ? b.type : 'bullet';
      return B({ ...b, recoil: 0, type, shape: type === 'trap' ? 'trap' : type === 'drone' ? 'drone' : (b && b.shape === 'flare' ? 'flare' : 'rect'), life: type === 'trap' ? 12 : (b && +b.life) || 1 });
    }),
    // elementos do corpo (como os corpos dos tanques): turret · hangar (drones) · aura · heal · launcher (lança outros inimigos)
    parts: (Array.isArray(o.parts) ? o.parts : []).slice(0, 30).map(normalizePart),
  };
  const hide = (k, v) => Object.defineProperty(e, k, { value: v, writable: true, configurable: true, enumerable: false });
  hide('guns', expandBarrels(e.barrels));
  hide('H', normalizeBody({ parts: e.parts }, ''));
  hide('maxDr', (e.guns.some(g => g.type === 'drone') ? e.maxDrones : 0) + e.H.drones);
  return e;
}
const EB = o => ({ len: 1.6, w: 0.6, reload: 1, dmg: 1, pen: 1, speed: 1, ...o });
// Inimigos padrão = os inimigos criados para o jogo, já balanceados (valores da Arena 1; ARENA_CFG.enemy* fortalece a cada arena).
// Balanceamento: todos na mesma escala (vida, dano e XP medidos contra um tanque de nível ~37); os raros (peso w baixo)
// são mais duros e dão mais XP. XP ≈ vida × perigo. Tempos e perigo medidos por arena: veja ARENA_CFG em game/arenas.js.
// Para usar estes valores no lugar dos salvos: Editor de inimigos (I) → "Restaurar inimigos padrão" → Aplicar.
const DEFAULT_ENEMIES = [
  {"name":"Ferrão","color":"#e771fe","sides":3,"r":26,"hp":900,"touch":1.4,"res":8,"speed":4.4,"behavior":"ram","aggro":950,"pref":450,"leash":900,"turn":0.15,"reload":1,"dmg":1,"pen":1,"bspeed":1,"xp":1200,"w":30,"from":1,"spikes":false,"core":false,"maxDrones":4,"barrels":[],"parts":[]},
  {"name":"Ferrão II","color":"#e771fe","sides":3,"r":30,"hp":1200,"touch":1.4,"res":8,"speed":6,"behavior":"ram","aggro":950,"pref":450,"leash":900,"turn":0.15,"reload":1,"dmg":1,"pen":1,"bspeed":1,"xp":1600,"w":20,"from":10,"spikes":false,"core":true,"maxDrones":4,"barrels":[],"parts":[]},
  {"name":"Ferrão III","color":"#e771fe","sides":3,"r":70,"hp":7600,"touch":1.0,"res":8,"speed":4,"behavior":"ram","aggro":950,"pref":450,"leash":900,"turn":0.15,"reload":1,"dmg":1,"pen":2,"bspeed":1,"xp":11000,"w":0.6,"from":10,"spikes":false,"core":true,"maxDrones":4,"barrels":[],"parts":[{"kind":"launcher","x":0,"y":0,"size":0.4,"rot":1.0471975511965976,"rep":3,"w0":0.64,"w1":1.1,"aim":"auto","spawn":["Ferrão","Ferrão II"],"reload":4,"max":3,"xp":0.25,"speed":9,"len":0.75,"w":0.7},{"kind":"turret","x":0.55,"y":0,"size":0.2,"rot":0,"rep":3,"w0":1,"w1":1,"aim":"auto","gun":"bullet","n":1,"len":0.5,"w":0.22,"reload":1.4,"dmg":0.55,"pen":0.9,"speed":1}]},
  {"name":"Atirador","color":"#4fb3ff","sides":4,"r":30,"hp":1000,"touch":0.8,"res":10,"speed":2.6,"behavior":"shooter","aggro":1050,"pref":520,"leash":900,"turn":0.08,"reload":1,"dmg":4.6,"pen":6.9,"bspeed":1,"xp":1300,"w":30,"from":1,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":0,"x":0,"len":1.7,"w":0.62,"delay":0,"reload":1.1,"dmg":1,"pen":1,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"bullet","shape":"rect","life":1,"rep":1,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1}],"parts":[]},
  {"name":"Torre","color":"#b0b7c3","sides":6,"r":46,"hp":2300,"touch":1.5,"res":14,"speed":0,"behavior":"turret","aggro":1150,"pref":450,"leash":900,"turn":0.05,"reload":1,"dmg":2.2,"pen":6.9,"bspeed":1,"xp":3100,"w":10,"from":1,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":0,"x":-0.32,"len":1.55,"w":0.5,"delay":0,"reload":1.4,"dmg":1,"pen":1,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"bullet","shape":"rect","life":1,"rep":1,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1},{"a":0,"x":0.32,"len":1.55,"w":0.5,"delay":0.5,"reload":1.4,"dmg":1,"pen":1,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"bullet","shape":"rect","life":1,"rep":1,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1}],"parts":[]},
  {"name":"Guardião","color":"#e0559f","sides":5,"r":56,"hp":2400,"touch":3.0,"res":16,"speed":1.6,"behavior":"guard","aggro":900,"pref":350,"leash":900,"turn":0.03,"reload":1,"dmg":2.4,"pen":6.9,"bspeed":1,"xp":3200,"w":10,"from":1,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":0,"x":0,"len":1.25,"w":0.48,"delay":0,"reload":1.7,"dmg":1,"pen":1,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"bullet","shape":"rect","life":1,"rep":5,"stagger":true,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1}],"parts":[]},
  {"name":"Minador","color":"#8de05a","sides":7,"r":40,"hp":2000,"touch":1.3,"res":12,"speed":1.9,"behavior":"ram","aggro":800,"pref":250,"leash":700,"turn":0.08,"reload":1,"dmg":1,"pen":1,"bspeed":1,"xp":2700,"w":10,"from":2,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":3.141592653589793,"x":0,"len":1.3,"w":0.7,"delay":0,"reload":2,"dmg":1.4,"pen":1.5,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"trap","shape":"trap","life":12,"rep":3,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1.55}],"parts":[]},
  {"name":"Minador II","color":"#8de05a","sides":7,"r":60,"hp":4700,"touch":1.1,"res":12,"speed":1.9,"behavior":"ram","aggro":800,"pref":250,"leash":700,"turn":0.08,"reload":1,"dmg":1,"pen":2,"bspeed":1,"xp":6600,"w":3,"from":10,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":3.141592653589793,"x":0,"len":1.3,"w":0.7,"delay":0,"reload":2,"dmg":1.4,"pen":1.5,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"trap","shape":"trap","life":12,"rep":5,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1.55}],"parts":[]},
  {"name":"Minador III","color":"#8de05a","sides":7,"r":70,"hp":7200,"touch":0.61,"res":12,"speed":1.9,"behavior":"ram","aggro":800,"pref":250,"leash":700,"turn":0.08,"reload":1,"dmg":1,"pen":3,"bspeed":2,"xp":11000,"w":0.3,"from":10,"spikes":false,"core":true,"maxDrones":4,"barrels":[{"a":3.141592653589793,"x":0,"len":1.3,"w":0.7,"delay":0,"reload":0.5,"dmg":1.4,"pen":1.5,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"trap","shape":"trap","life":12,"rep":8,"stagger":false,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1.55}],"parts":[]},
  {"name":"Titã","color":"#b07cff","sides":8,"r":96,"hp":2700,"touch":0.98,"res":30,"speed":1.7,"behavior":"ram","aggro":1100,"pref":450,"leash":900,"turn":0.03,"reload":1,"dmg":1,"pen":3,"bspeed":1,"xp":3900,"w":1.5,"from":3,"spikes":true,"core":true,"maxDrones":4,"barrels":[{"a":0,"x":0,"len":1.05,"w":0.36,"delay":0,"reload":2.2,"dmg":1.2,"pen":1,"speed":1,"size":1,"spread":0.06,"recoil":0,"type":"bullet","shape":"rect","life":1,"rep":8,"stagger":true,"fuse":0,"fwd":0,"mx":0,"my":0,"msize":0,"w0":1,"w1":1}],"parts":[]},
  {"name":"Colmeia","color":"#f2a93b","sides":6,"r":44,"hp":2400,"touch":0.97,"res":12,"speed":1.4,"behavior":"shooter","aggro":1100,"pref":650,"leash":900,"turn":0.08,"reload":0.8,"dmg":1.6,"pen":7.0,"bspeed":1,"xp":3200,"w":8,"from":2,"spikes":false,"core":true,"maxDrones":4,"barrels":[],"parts":[{"kind":"hangar","x":0.45,"y":0,"size":0.3,"rot":0,"rep":3,"w0":1,"w1":1,"drones":2,"reload":2,"dmg":0.8},{"kind":"heal","x":0,"y":0,"size":0.3,"rot":0,"rep":1,"power":0.6}]},
  {"name":"Brasa","color":"#ff5a4f","sides":0,"r":34,"hp":1900,"touch":0.49,"res":12,"speed":3.2,"behavior":"ram","aggro":900,"pref":450,"leash":900,"turn":0.1,"reload":1,"dmg":1,"pen":1,"bspeed":1,"xp":2600,"w":8,"from":3,"spikes":false,"core":false,"maxDrones":4,"barrels":[],"parts":[{"kind":"aura","x":0,"y":0,"size":0.5,"rot":0,"rep":1,"power":4,"range":2.6}]},
  {"name":"Matriz","color":"#5ad1e0","sides":8,"r":70,"hp":3700,"touch":2.8,"res":20,"speed":1.1,"behavior":"guard","aggro":1200,"pref":500,"leash":1100,"turn":0.03,"reload":1,"dmg":0.92,"pen":7.7,"bspeed":1,"xp":5500,"w":2,"from":4,"spikes":false,"core":true,"maxDrones":4,"barrels":[],"parts":[{"kind":"launcher","x":0,"y":0,"size":0.5,"rot":0,"rep":1,"w0":0.64,"w1":1.1,"aim":"auto","spawn":["Vespa","Ferrão II"],"reload":3.5,"max":4,"xp":0.2,"speed":10,"len":1.25,"w":0.9},{"kind":"turret","x":0.62,"y":0,"size":0.24,"rot":0.785,"rep":4,"w0":1,"w1":1,"aim":"auto","gun":"bullet","n":1,"len":0.9,"w":0.3,"reload":1.6,"dmg":0.8,"pen":0.9,"speed":1}]},
].map(normalizeEnemy);
for (const e of DEFAULT_ENEMIES) ENEMY_T.push(e);
const isEnemy = s => s && s.en !== undefined && s.en >= 0;
// cria um inimigo na arena zi (raridade + primeira arena em que aparece)
// force = { ei, x, y, vx, vy, xpMul, gen } → inimigo lançado por um lançador (tipo escolhido, na boca do lançador)
function spawnEnemy(zi, at = null, hunt = null, force = null) {
  if (!MATCH.enemiesOn) return null;   // inimigos desligados em "Configurar partida"
  const Z = ZONES[zi];
  let pick;
  if (force) { const E = ENEMY_T[force.ei]; if (!E) return null; pick = [E, force.ei]; }
  else {
    let list = ENEMY_T.map((E, i) => [E, i, enemyWeight(E, zi)]).filter(it => it[2] > 0);
    if (hunt) { const mob = list.filter(([E]) => E.speed > 0 && (E.behavior === 'ram' || E.behavior === 'shooter')); if (mob.length) list = mob; }   // horda: só quem anda e caça
    const tot = list.reduce((a, it) => a + it[2], 0); if (tot <= 0) return null;
    let roll = Math.random() * tot; pick = list[0];   // sorteio por peso (w ^ rarePow da arena)
    for (const it of list) { roll -= it[2]; if (roll <= 0) { pick = it; break; } }
  }
  const [E, ei] = pick, M = Z.e, r = E.r * M.size;
  let x, y;
  if (force) { x = Math.max(Z.x + r, Math.min(Z.x + Z.size - r, force.x)); y = Math.max(Z.y + r, Math.min(Z.y + Z.size - r, force.y)); }
  else if (at) { x = Math.max(Z.x + r, Math.min(Z.x + Z.size - r, at.x + rand(-260, 260))); y = Math.max(Z.y + r, Math.min(Z.y + Z.size - r, at.y + rand(-260, 260))); }
  else for (let k = 0; k < 20; k++) {
    x = rand(Z.x + 300, Z.x + Z.size - 300); y = rand(Z.y + 300, Z.y + Z.size - 300);
    if (tanks.every(t => t.isBot || Math.hypot(t.x - x, t.y - y) > 1100)) break;
  }
  const s = {
    id: nextId++, kind: 'shape', team: 0, ti: -1, en: ei, E, z: zi, x, y, hx: x, hy: y, vx: force ? force.vx : 0, vy: force ? force.vy : 0, r, hp: E.hp * M.hp, maxHp: E.hp * M.hp,
    xp: E.xp * M.xp * (force ? force.xpMul : 1), gen: force ? force.gen : 0, res: E.res * Math.sqrt(M.hp), touch: E.touch * M.dmg, sides: E.sides, color: E.color, name: E.name, boss: r >= 80,
    angle: rand(0, TAU), spin: 0, drift: 0, mass: r * r * 3, flash: 0, dead: false, fade: 0,
    spd: E.speed * M.speed, aggro: E.aggro * M.aggro, horde: !!hunt, angry: hunt, angryT: hunt ? tick + 1e6 : 0,
    // o que o shoot() precisa (o inimigo atira como um tanque)
    bDmg: 4 * M.dmg * E.dmg, bPen: 6 * M.pen * E.pen, bSpeed: 5.25 / BULLET_SPEED_MUL * E.bspeed,   // tiro dos inimigos: 5,25 por tick (como no balanceamento das arenas)
    reloadT: 30 * E.reload, cd: [], kick: [], rpx: 0, rpy: 0, prot: 0, lastShot: 0, droneCount: 0,
    think: 0, tgt: null, strafe: Math.random() < 0.5 ? 1 : -1, wx: x, wy: y,
    maxDr: E.maxDr, hcd: [], hkick: [], tAim: null, lcd: [], kids: [], fire: false, aimX: x, aimY: y,
  };
  shapes.push(s);
  return s;
}
// elementos do corpo do inimigo: torretas miram sozinhas no alvo dele, hangares soltam drones, auras ferem tanques
// em volta, cura recupera vida e lançadores disparam inimigos escolhidos (no máximo 'max' vivos por lançador)
function enemyHull(s, tg, fire) {
  const H = s.E.H, slots = H.slots; if (!slots.length) return;
  if (!s.tAim || s.tAim.length !== slots.length) s.tAim = slots.map(sl => idleAim(sl, s.angle));
  const c = Math.cos(s.angle), sn = Math.sin(s.angle), ox = [], oy = [], fr = [];
  slots.forEach((sl, i) => {
    ox[i] = s.x + (sl.x * c - sl.y * sn) * s.r; oy[i] = s.y + (sl.x * sn + sl.y * c) * s.r;
    let want = idleAim(sl, s.angle), f = false;
    if (sl.kind === 'turret' || sl.kind === 'launcher') {
      if (sl.aim === 'spin') { want = s.tAim[i] + 0.06; f = fire; }
      else if (sl.aim === 'mouse' || !tg) { f = fire; }   // segue a frente do inimigo (+ ângulo do elemento)
      else { want = Math.atan2(tg.y - oy[i], tg.x - ox[i]) + (sl.center ? sl.off : 0); f = fire; }
      s.tAim[i] += Math.max(-0.15, Math.min(0.15, angDiff(s.tAim[i], want)));
    } else s.tAim[i] = want;
    fr[i] = f;
  });
  const guns = H.guns, R = s.reloadT;
  if (s.hcd.length !== guns.length) s.hcd = guns.map(b => b.delay * R * b.reload);
  for (let i = 0; i < guns.length; i++) {
    const b = guns[i], rel = R * b.reload, si = b.si, base = s.tAim[si] + b.a;
    if (b.type === 'drone') { if (s.hcd[i] > 0) s.hcd[i]--; else if (s.droneCount < s.maxDr) { shoot(s, b, i, ox[si], oy[si], base, s.hkick); s.hcd[i] = rel; } continue; }
    if (fr[si]) { s.hcd[i]--; if (s.hcd[i] <= 0) { shoot(s, b, i, ox[si], oy[si], base, s.hkick); s.hcd[i] += rel; } }
    else s.hcd[i] = Math.max(s.hcd[i] - 1, b.delay * rel);
  }
  for (let i = 0; i < s.hkick.length; i++) if (s.hkick[i]) s.hkick[i] *= 0.8;
  if (H.heal > 0 && s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * H.heal * 0.0004);
  // lançadores
  if (!H.launchers.length) return;
  if (s.kids.length) compact(s.kids, k => !k.dead && k.hp > 0);
  slots.forEach((sl, i) => {
    if (sl.kind !== 'launcher') return;
    s.lcd[i] = (s.lcd[i] || sl.reload * 60 * (0.3 + Math.random() * 0.7)) - 1;
    if (s.lcd[i] > 0 || !fr[i] || !tg || s.gen >= 2) return;   // filhos de filhos não lançam mais (evita cascata infinita)
    s.lcd[i] = sl.reload * 60;
    if (s.kids.filter(k => k.lsi === i).length >= sl.max * 1) return;
    const names = sl.spawn.length ? sl.spawn : [];
    const opts = names.map(n => ENEMY_T.findIndex(E => E.name === n)).filter(k => k >= 0 && ENEMY_T[k] !== s.E);
    if (!opts.length) return;
    const a = s.tAim[i], L = (sl.len + 0.2) * s.r;
    const k = spawnEnemy(s.z, null, tg, { ei: opts[Math.random() * opts.length | 0], x: ox[i] + Math.cos(a) * L, y: oy[i] + Math.sin(a) * L,
      vx: Math.cos(a) * sl.speed + s.vx, vy: Math.sin(a) * sl.speed + s.vy, xpMul: sl.xp, gen: s.gen + 1 });
    if (k) { k.lsi = i; k.fade = 0.4; s.kids.push(k); }
  });
}
// auras dos inimigos: mesmo cálculo das auras dos corpos dos tanques, só contra tanques e drones/armadilhas
function enemyAuras() {
  for (const s of shapes) {
    if (!s.E || !s.E.H.auras.length || s.hp <= 0) continue;
    const c = Math.cos(s.angle), sn = Math.sin(s.angle);
    for (const a of s.E.H.auras) {
      const ax = s.x + (a.x * c - a.y * sn) * s.r, ay = s.y + (a.x * sn + a.y * c) * s.r, R = s.r * a.range, dmg = a.power * s.bDmg * 0.03;
      for (const t of tanks) {
        if (t.dead || t.hp <= 0 || zoneOf(t) !== s.z) continue;
        const dx = t.x - ax, dy = t.y - ay, rr = R + t.r;
        if (dx * dx + dy * dy < rr * rr) hurt(t, dmg, s);
      }
      for (const b of bullets) {
        if (b.dead || b.team === 0 || b.type === 'bullet' || zoneOf(b) !== s.z) continue;
        const dx = b.x - ax, dy = b.y - ay, rr = R + b.r;
        if (dx * dx + dy * dy < rr * rr) hurt(b, dmg, s);
      }
    }
  }
}
function enemyTarget(s) {
  const E = s.E, ag = s.aggro * (s.horde ? 3 : 1); let best = null, bd = ag * ag;
  if (s.angry && !s.angry.dead && s.angry.hp > 0 && zoneIdAt(s.angry.x) === s.z) return s.angry;   // quem atirou nele
  // atraído: depois de notar um tanque, continua seguindo até ele abrir ARENA_CFG.chaseKeep × a distância de notar
  const o = s.tgt; if (o && o.kind === 'tank' && !o.dead && o.hp > 0 && E.behavior !== 'wander' && zoneOf(o) === s.z && Math.hypot(o.x - s.x, o.y - s.y) < ag * ARENA_CFG.chaseKeep) return o;
  for (const t of tanks) {
    if (t.dead || t.hp <= 0 || t.alpha < 0.3 || zoneOf(t) !== s.z) continue;   // não enxergam através da barreira
    const dx = t.x - s.x, dy = t.y - s.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = t; }
  }
  return E.behavior === 'wander' ? null : best;
}
function enemyUpdate(s) {
  const E = s.E; if (!E) return;
  if (s.killer && s.killer.kind === 'tank' && s.hp < s.maxHp && (!s.angry || tick - s.angryT > 300)) { s.angry = s.killer; s.angryT = tick; }
  if (s.angry && tick - s.angryT > 600) { s.angry = null; s.horde = false; }   // a horda se desfaz depois de ARENA_CFG.hordeKeep
  if (--s.think <= 0) { s.think = 12; s.tgt = enemyTarget(s); }
  const t = s.tgt && !s.tgt.dead && s.tgt.hp > 0 ? s.tgt : null;
  let mx = 0, my = 0, aim = s.angle, fire = false;
  const home = Math.hypot(s.hx - s.x, s.hy - s.y);
  if (t) {
    const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const lead = Math.min(40, d / Math.max(1, s.bSpeed * BULLET_SPEED_MUL)) * 0.7;   // mira adiantada
    aim = Math.atan2(t.y + (t.vy + (t.kvy || 0)) * lead - s.y, t.x + (t.vx + (t.kvx || 0)) * lead - s.x);
    fire = d < s.aggro * 1.3;
    if (E.behavior === 'ram') { mx = ux; my = uy; aim = Math.atan2(dy, dx); }
    else if (E.behavior === 'guard' && home > E.leash) { mx = (s.hx - s.x) / home; my = (s.hy - s.y) / home; if (home > E.leash * 1.6) s.tgt = s.angry = null; }
    else if (E.behavior !== 'turret') {
      if (d > E.pref * 1.15) { mx = ux; my = uy; }
      else if (d < E.pref * 0.8) { mx = -ux; my = -uy; }
      else { mx = -uy * s.strafe * 0.7; my = ux * s.strafe * 0.7; if (Math.random() < 0.004) s.strafe *= -1; }
    }
  } else if (s.spd > 0) {   // sem alvo: passeia (o guarda perto de casa)
    const cx = E.behavior === 'guard' ? s.hx : s.wx, cy = E.behavior === 'guard' ? s.hy : s.wy;
    const dx = cx - s.x, dy = cy - s.y, d = Math.hypot(dx, dy);
    if (E.behavior !== 'guard' && d < 80) { const Z = ZONES[s.z]; s.wx = Math.max(Z.x + 300, Math.min(Z.x + Z.size - 300, s.x + rand(-1200, 1200))); s.wy = Math.max(Z.y + 300, Math.min(Z.y + Z.size - 300, s.y + rand(-1200, 1200))); }
    else if (d > 60) { mx = dx / d * 0.35; my = dy / d * 0.35; aim = Math.atan2(dy, dx); }
  } else aim = s.angle + 0.004;
  const acc = s.spd * 0.08;   // atrito de 0,92 por tick → velocidade final = spd
  s.vx += mx * acc; s.vy += my * acc;
  s.angle += Math.max(-E.turn, Math.min(E.turn, angDiff(s.angle, aim)));
  s.fire = fire && !!t; if (t) { s.aimX = t.x; s.aimY = t.y; }   // drones vão para o alvo
  enemyHull(s, t, fire);
  const guns = E.guns; if (!guns.length) return;
  if (s.cd.length !== guns.length) s.cd = guns.map(b => b.delay * s.reloadT * b.reload);
  for (let i = 0; i < guns.length; i++) {
    const b = guns[i], rel = s.reloadT * b.reload;
    if (b.type === 'drone') { if (s.cd[i] > 0) s.cd[i]--; else if (s.droneCount < s.maxDr) { shoot(s, b, i); s.cd[i] = rel; } continue; }
    if (fire) { s.cd[i]--; if (s.cd[i] <= 0) { shoot(s, b, i); s.cd[i] += rel; } }
    else s.cd[i] = Math.max(s.cd[i] - 1, b.delay * rel);
  }
  for (let i = 0; i < s.kick.length; i++) if (s.kick[i]) s.kick[i] *= 0.8;
}
