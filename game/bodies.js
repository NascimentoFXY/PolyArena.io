'use strict';
/* game/bodies.js — Corpos (hull): elementos (torreta, hangar, aura, cura), enfeites e formato dos corpos
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Corpos ----------
// Uma segunda árvore de evolução, independente da do tanque: qualquer tanque combina com qualquer corpo.
// Um corpo é: formato + blindagem/espinhos + ELEMENTOS posicionados à mão + FORMAS cosméticas.
//  parts — elementos (quantos quiser, cada um numa posição do corpo):
//    kind: turret (torreta automática) · hangar (solta drones) · aura (torreta de dano em área) · heal (núcleo de cura)
//    x, y (posição, em raios do tanque; x+ = frente) · size (tamanho da base) · rot (ângulo) · rep (cópias em volta do centro)
//    torreta: aim (auto/mouse/spin) · gun (bullet/trap) · n (canos lado a lado) · len · w · reload · dmg · pen · speed
//    hangar: drones (drones extras) · reload · dmg   ·   aura: power · range   ·   cura: power
//  decos — formas só visuais: shape (circle/ring/poly/star/rect/blade) · x · y · size · sides · stretch · rot · spin · color · layer (over/under) · rep
//  sides (formato do corpo; 0 = círculo) · armor* (blindagem atrás: lados, estrela, tamanho, giro) · size · mult[8] (multiplica os atributos do tanque)
const BODIES = {};
const PART_KINDS = ['turret', 'hangar', 'aura', 'heal'], AIMS = ['auto', 'mouse', 'spin'];
const DECO_SHAPES = ['circle', 'ring', 'poly', 'star', 'rect', 'blade'], DECO_LAYERS = ['over', 'under'];
const DECO_COLORS = { team: '', dark: '#3a3f4a', metal: '#8b93a1', light: '#e6ebf2', barrel: '#a2abb8', red: '#ff5a4f', orange: '#ff9a3c', gold: '#f2c84b', green: '#5ee08a', blue: '#4fb3ff', purple: '#b07cff', black: '#1b1e25' };
const clampN = (v, a, b, d) => { v = +v; return v !== null && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const PART_SIZE = { turret: 0.45, hangar: 0.5, aura: 0.5, heal: 0.45, launcher: 0.55 };
// largura no começo/fim padrão de cada elemento (torreta: dos canos · hangar: trás/frente da escotilha · lançador: da boca)
function partW(kind, gun) {
  if (kind === 'turret') return gun === 'trap' ? BARREL_W.trap : BARREL_W.rect;
  if (kind === 'hangar') return [1, 1];
  if (kind === 'launcher') return [0.64, 1.1];
  return null;
}
function normalizePart(p) {
  p = p && typeof p === 'object' ? p : {};
  const kind = PART_KINDS.includes(p.kind) || p.kind === 'launcher' ? p.kind : 'turret';
  const q = { kind, x: clampN(p.x, -4, 4, 0), y: clampN(p.y, -4, 4, 0), size: clampN(p.size, 0.1, 2, PART_SIZE[kind]), rot: clampN(p.rot, -7, 7, 0), rep: Math.round(clampN(p.rep, 1, 16, 1)) };
  const wd = partW(kind, p.gun === 'trap' ? 'trap' : 'bullet');
  if (wd) { q.w0 = widthN(p.w0, wd[0]); q.w1 = widthN(p.w1, wd[1]); }
  if (kind === 'turret') Object.assign(q, { base: p.base in DECO_COLORS ? p.base : 'team', aim: AIMS.includes(p.aim) ? p.aim : p.aim === 'fixed' ? 'mouse' : 'auto', gun: p.gun === 'trap' ? 'trap' : 'bullet', n: Math.round(clampN(p.n, 1, 5, 1)),
    len: clampN(p.len, 0.3, 4, 1.1), w: clampN(p.w, 0.1, 2, 0.42), reload: clampN(p.reload, 0.1, 20, 1.4), dmg: clampN(p.dmg, 0, 20, 0.55), pen: clampN(p.pen, 0, 20, 0.9), speed: clampN(p.speed, 0.1, 6, 1) });
  else if (kind === 'hangar') Object.assign(q, { drones: Math.round(clampN(p.drones, 0, 40, 3)), reload: clampN(p.reload, 0.1, 20, 2.4), dmg: clampN(p.dmg, 0, 20, 0.6) });
  else if (kind === 'aura') Object.assign(q, { power: clampN(p.power, 0, 20, 1), range: clampN(p.range, 0.5, 8, 2.2) });
  // lançador (só inimigos): dispara inimigos já existentes, escolhidos pelo nome
  else if (kind === 'launcher') Object.assign(q, { aim: AIMS.includes(p.aim) ? p.aim : 'auto', spawn: (Array.isArray(p.spawn) ? p.spawn : []).filter(s => typeof s === 'string').slice(0, 12).map(s => s.slice(0, 24)),
    reload: clampN(p.reload, 0.3, 60, 4), max: Math.round(clampN(p.max, 1, 30, 3)), xp: clampN(p.xp, 0, 1, 0.25), speed: clampN(p.speed, 0, 40, 9),
    len: clampN(p.len, 0.3, 4, 1.2), w: clampN(p.w, 0.2, 2, 0.8) });
  else q.power = clampN(p.power, 0, 20, 1);
  return q;
}
function normalizeDeco(d) {
  d = d && typeof d === 'object' ? d : {};
  return { shape: DECO_SHAPES.includes(d.shape) ? d.shape : 'circle', x: clampN(d.x, -4, 4, 0), y: clampN(d.y, -4, 4, 0), size: clampN(d.size, 0.03, 3, 0.3),
    sides: Math.round(clampN(d.sides, 3, 16, 6)), stretch: clampN(d.stretch, 0.1, 6, 1), rot: clampN(d.rot, -7, 7, 0), spin: clampN(d.spin, -0.3, 0.3, 0),
    color: d.color in DECO_COLORS ? d.color : 'dark', layer: DECO_LAYERS.includes(d.layer) ? d.layer : 'over', rep: Math.round(clampN(d.rep, 1, 24, 1)) };
}
// cópias radiais: cada cópia gira a posição (e o ângulo) em volta do centro do corpo
function expandRadial(list) {
  const out = [];
  list.forEach((p, pi) => {
    for (let k = 0; k < p.rep; k++) {
      const t = k * TAU / p.rep, c = Math.cos(t), s = Math.sin(t);
      out.push({ ...p, pi, k, off: t, x: p.x * c - p.y * s, y: p.x * s + p.y * c, rot: p.rot + t, delay: k / p.rep, center: Math.abs(p.x) < 1e-6 && Math.abs(p.y) < 1e-6 });
    }
  });
  return out;
}
// canos que os elementos disparam (si = índice da cópia do elemento)
function slotGuns(slots) {
  const g = [];
  slots.forEach((s, si) => {
    if (s.kind === 'turret') {
      for (let k = 0; k < s.n; k++) g.push(B({ si, type: s.gun, shape: s.gun === 'trap' ? 'trap' : 'rect', x: (k - (s.n - 1) / 2) * s.w * 0.95, len: s.len, w: s.w, w0: s.w0, w1: s.w1,
        reload: s.reload, dmg: s.dmg, pen: s.pen, speed: s.speed * (s.gun === 'trap' ? 2 : 1), life: s.gun === 'trap' ? 12 : 1, recoil: 0, spread: 0.03, delay: (s.delay + k / s.n / Math.max(1, s.rep)) % 1 }));
    } else if (s.kind === 'hangar' && s.drones > 0) g.push(B({ si, type: 'drone', shape: 'drone', len: 0, w: Math.max(0.45, s.size * 1.2), reload: s.reload, dmg: s.dmg, pen: 1, recoil: 0, delay: s.delay }));
  });
  return g;
}
// formato antigo (canos + aura/heal soltos) → elementos
function legacyParts(c) {
  const parts = [], old = Array.isArray(c.barrels) ? c.barrels : [], nd = old.filter(b => b && b.type === 'drone').length;
  for (const b of old) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'drone') parts.push({ kind: 'hangar', x: +b.mx || -0.4, y: +b.my || 0, rot: +b.a || 0, rep: b.rep, drones: Math.ceil((+c.maxDrones || 3) / Math.max(1, nd)), reload: b.reload, dmg: b.dmg });
    else parts.push({ kind: 'turret', x: +b.mx || 0, y: +b.my || 0, size: +b.msize || 0.45, rot: +b.a || 0, rep: b.rep, aim: c.aim, gun: b.type, len: b.len, w: b.w, reload: b.reload, dmg: b.dmg, pen: b.pen, speed: b.speed });
  }
  if (+c.aura > 0) parts.push({ kind: 'aura', power: +c.aura, range: +c.auraR || 2.2 });
  if (+c.heal > 0) parts.push({ kind: 'heal', power: +c.heal });
  return parts;
}
function normalizeBody(c, id) {
  const m = Array.isArray(c.mult) ? c.mult : [];
  const h = {
    id, name: String(c.name || id).slice(0, 24), level: Math.max(1, Math.floor(+c.level || 1)),
    parents: Array.isArray(c.parents) ? [...new Set(c.parents.filter(p => typeof p === 'string' && p !== id))].sort() : [],
    size: clampN(c.size, 0.3, 4, 1), sides: Math.round(clampN(c.sides, 0, 16, 0)),
    armorSides: Math.round(clampN(c.armorSides, 0, 24, 0)), armorStar: !!c.armorStar, armorSize: clampN(c.armorSize, 1, 3, 1.3), armorSpin: clampN(c.armorSpin, -0.3, 0.3, 0),
    parts: (Array.isArray(c.parts) ? c.parts : legacyParts(c)).slice(0, 40).map(normalizePart),
    decos: (Array.isArray(c.decos) ? c.decos : []).slice(0, 60).map(normalizeDeco),
    mult: Array.from({ length: 8 }, (_, i) => Number.isFinite(+m[i]) && m[i] !== null && m[i] !== '' ? Math.max(0, +m[i]) : 1),
    up: [],
  };
  const slots = expandRadial(h.parts);
  const hide = (k, v) => Object.defineProperty(h, k, { value: v, writable: true, configurable: true, enumerable: false });
  hide('slots', slots); hide('guns', slotGuns(slots)); hide('decoSlots', expandRadial(h.decos));
  hide('auras', slots.filter(s => s.kind === 'aura' && s.power > 0));
  hide('heal', slots.reduce((a, s) => a + (s.kind === 'heal' ? s.power : 0), 0));
  hide('drones', slots.reduce((a, s) => a + (s.kind === 'hangar' ? s.drones : 0), 0));
  hide('autoAim', slots.some(s => s.kind === 'turret' && s.aim === 'auto'));
  hide('launchers', slots.filter(s => s.kind === 'launcher'));
  return h;
}
const NOHULL = normalizeBody({ name: 'Base' }, '');
const hullOf = t => BODIES[t.hull] || NOHULL;
function rebuildBodies() {
  const ids = Object.keys(BODIES);
  for (const id of ids) BODIES[id].up = [];
  for (const id of ids) for (const p of BODIES[id].parents) if (BODIES[p]) BODIES[p].up.push(id);
}
// Os corpos NÃO ficam no código: todos estão em dados-tanques.js (carregados em game/saves.js).
function applyBodies(obj) {
  for (const k of Object.keys(BODIES)) delete BODIES[k];
  for (const id of Object.keys(obj || {})) if (obj[id] && typeof obj[id] === 'object') BODIES[id] = normalizeBody(obj[id], id);
  if (!BODIES.base) BODIES.base = normalizeBody({ name: 'Base', level: 1 }, 'base');   // segurança: o corpo inicial precisa existir
  rebuildBodies();
}
const exportBodies = () => JSON.parse(JSON.stringify(BODIES, (k, v) => k === 'up' ? undefined : v));
