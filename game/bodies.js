'use strict';
/* game/bodies.js — Corpos (hull): elementos (torreta, hangar, aura, cura), enfeites e corpos padrão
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
// atalhos para os corpos padrão
const TU = o => ({ kind: 'turret', ...o }), HG = o => ({ kind: 'hangar', ...o }), AU = o => ({ kind: 'aura', ...o }), HL = o => ({ kind: 'heal', ...o });
const DC = (shape, o) => ({ shape, ...o });
function body(id, name, level, parents, o = {}) { BODIES[id] = normalizeBody(Object.assign({ name, level, parents }, o), id); }
body('base', 'Base', 1, []);
// --- nível 15: um elemento por corpo
body('blindado', 'Blindado', 15, ['base'], { sides: 6, size: 1.08, mult: [1, 1.35, 1.1, 1, 1, 1, 1, 0.9],
  decos: [DC('poly', { sides: 6, size: 0.6, color: 'metal' }), DC('circle', { x: 0.72, size: 0.07, rep: 6, rot: 0 })] });
body('espinhos', 'Espinhos', 15, ['base'], { armorSides: 6, armorSize: 1.35, armorSpin: 0.03, mult: [1, 1.1, 1.6, 1, 1, 0.9, 1, 1.05],
  decos: [DC('star', { sides: 6, size: 0.42, color: 'metal', spin: -0.03 })] });
body('sentinela', 'Sentinela', 15, ['base'], { parts: [TU({})] });
body('fornalha', 'Fornalha', 15, ['base'], { parts: [AU({ power: 1, range: 2.2 })] });
body('seiva', 'Seiva', 15, ['base'], { parts: [HL({ power: 1 })], mult: [1.3, 1, 1, 1, 1, 1, 1, 1] });
body('ninho', 'Ninho', 15, ['base'], { parts: [HG({ x: -0.35, drones: 3, rot: PI })] });
// --- nível 30: dois elementos, ou um elemento mais forte
body('bastiao', 'Bastião', 30, ['blindado'], { sides: 8, size: 1.15, mult: [1.2, 1.75, 1.15, 1, 1, 1, 1, 0.85],
  decos: [DC('poly', { sides: 8, size: 0.66, color: 'metal', rot: PI / 8 }), DC('rect', { x: 0.62, size: 0.12, stretch: 1.6, color: 'dark', rep: 4, rot: 0 }), DC('circle', { size: 0.22, color: 'dark' })] });
body('ourico_c', 'Ouriço', 30, ['espinhos'], { armorSides: 8, armorStar: true, armorSize: 1.6, armorSpin: 0.045, mult: [1, 1.2, 2.2, 1, 1, 0.85, 1, 1.05],
  decos: [DC('ring', { size: 0.55, color: 'metal' }), DC('star', { sides: 8, size: 0.32, color: 'dark', spin: -0.05 })] });
body('torreao', 'Torreão', 30, ['sentinela'], { parts: [TU({ y: 0.5, size: 0.38, w: 0.34, rep: 2 })] });
body('arsenal', 'Arsenal', 30, ['sentinela', 'blindado'], { sides: 6, size: 1.06, parts: [TU({ size: 0.5, n: 2, w: 0.36, len: 1.25, dmg: 0.6 })], mult: [1, 1.2, 1, 1, 1, 1, 1, 0.95],
  decos: [DC('circle', { x: 0.75, size: 0.07, rep: 6, rot: PI / 6, color: 'metal' })] });
body('braseiro', 'Braseiro', 30, ['fornalha'], { parts: [AU({ power: 1.6, range: 2.8, size: 0.55 })], decos: [DC('star', { sides: 5, size: 0.72, color: 'orange', layer: 'under', spin: 0.02, stretch: 1 })] });
body('oasis', 'Oásis', 30, ['seiva'], { parts: [HL({ power: 1.8, size: 0.5 })], mult: [1.5, 1.1, 1, 1, 1, 1, 1, 1], decos: [DC('blade', { x: 0.7, size: 0.22, stretch: 2, color: 'green', rep: 4, layer: 'under' })] });
body('colonia', 'Colônia', 30, ['ninho'], { parts: [HG({ x: -0.38, y: 0.42, size: 0.36, drones: 3, rot: PI - 0.6 }), HG({ x: -0.38, y: -0.42, size: 0.36, drones: 3, rot: PI + 0.6 })] });
// --- nível 45: vários elementos, combinando tipos
body('cidadela_c', 'Cidadela', 45, ['bastiao'], { sides: 8, armorSides: 8, armorSize: 1.22, size: 1.2, mult: [1.3, 2.2, 1.4, 1, 1, 1, 1, 0.8],
  parts: [TU({ size: 0.4, w: 0.36 })], decos: [DC('ring', { size: 0.7, color: 'metal' }), DC('rect', { x: 0.82, size: 0.1, stretch: 1.4, color: 'dark', rep: 8, rot: 0 })] });
body('serra', 'Serra', 45, ['ourico_c'], { armorSides: 12, armorStar: true, armorSize: 1.75, armorSpin: 0.09, mult: [1, 1.3, 3, 1, 1, 0.8, 1, 1.05],
  decos: [DC('star', { sides: 12, size: 0.5, color: 'metal', spin: -0.09 }), DC('circle', { size: 0.2, color: 'dark' })] });
body('bateria', 'Bateria', 45, ['torreao'], { parts: [TU({ x: 0.58, size: 0.32, len: 0.85, w: 0.3, rep: 3 }), TU({ size: 0.3, len: 0.95, w: 0.3, aim: 'mouse' })] });
body('fortim_m', 'Fortim Móvel', 45, ['arsenal', 'bastiao'], { sides: 6, armorSides: 6, armorSize: 1.2, size: 1.12, mult: [1.1, 1.5, 1.1, 1, 1, 1, 1, 0.9],
  parts: [TU({ x: 0.2, y: 0.5, size: 0.34, w: 0.32, rep: 1 }), TU({ x: 0.2, y: -0.5, size: 0.34, w: 0.32 }), HG({ x: -0.5, size: 0.38, drones: 2, rot: PI })] });
body('inferno', 'Inferno', 45, ['braseiro'], { parts: [AU({ power: 1.8, range: 3, size: 0.5 }), AU({ x: 0.75, size: 0.24, power: 0.45, range: 1.3, rep: 3 })],
  decos: [DC('star', { sides: 6, size: 0.8, color: 'red', layer: 'under', spin: 0.03 })] });
body('forja_c', 'Forja', 45, ['braseiro', 'ourico_c'], { armorSides: 6, armorStar: true, armorSize: 1.6, armorSpin: 0.03, mult: [1, 1.15, 1.8, 1, 1, 0.9, 1, 1],
  parts: [AU({ power: 1.4, range: 2.4 }), TU({ x: -0.55, size: 0.3, w: 0.28, len: 0.9, rot: PI, rep: 1 })] });
body('primavera', 'Primavera', 45, ['oasis'], { parts: [HL({ power: 2.2, size: 0.5 }), HL({ x: 0.68, size: 0.2, power: 0.15, rep: 4, rot: PI / 4 })], mult: [1.8, 1.2, 1, 1, 1, 1, 1, 1],
  decos: [DC('blade', { x: 0.82, size: 0.26, stretch: 2.2, color: 'green', rep: 8, layer: 'under' })] });
body('porta_enxame', 'Porta-Enxame', 45, ['colonia'], { parts: [HG({ x: 0.42, y: 0.42, size: 0.34, drones: 3, rep: 4, rot: PI / 4 }), TU({ size: 0.3, len: 0.9, w: 0.3 })],
  decos: [DC('poly', { sides: 4, size: 0.5, color: 'dark', rot: PI / 4 })] });
// --- nível 90 (precisa de "Sem limite de nível")
body('colosso_c', 'Colosso de Aço', 90, ['cidadela_c', 'fortim_m'], { sides: 8, armorSides: 8, armorStar: true, armorSize: 1.65, armorSpin: 0.02, size: 1.25, mult: [1.4, 2.8, 1.8, 1, 1, 1, 1, 0.78],
  parts: [TU({ size: 0.46, n: 3, w: 0.26, len: 1.2, dmg: 0.5 }), TU({ x: 0.55, y: 0.55, size: 0.26, len: 0.8, w: 0.26, rep: 4 })],
  decos: [DC('ring', { size: 0.86, color: 'metal' })] });
body('vulcao', 'Vulcão', 90, ['inferno', 'forja_c', 'serra'], { armorSides: 10, armorStar: true, armorSize: 1.85, armorSpin: 0.06, mult: [1, 1.4, 3, 1, 1, 0.85, 1, 1],
  parts: [AU({ power: 2.4, range: 3.6, size: 0.55 }), AU({ x: 0.72, size: 0.22, power: 0.5, range: 1.4, rep: 4 })],
  decos: [DC('star', { sides: 10, size: 0.95, color: 'red', layer: 'under', spin: -0.04 })] });
body('fortaleza_v', 'Fortaleza Voadora', 90, ['bateria', 'porta_enxame'], {
  parts: [TU({ x: 0.45, y: 0.5, size: 0.3, len: 0.9, w: 0.3 }), TU({ x: 0.45, y: -0.5, size: 0.3, len: 0.9, w: 0.3 }), HG({ x: -0.5, y: 0.45, size: 0.34, drones: 4, rot: PI - 0.5 }), HG({ x: -0.5, y: -0.45, size: 0.34, drones: 4, rot: PI + 0.5 }), AU({ size: 0.34, power: 0.8, range: 2 })] });
body('arvore', 'Árvore da Vida', 90, ['primavera'], { parts: [HL({ power: 3.4, size: 0.55 }), AU({ x: 0.7, size: 0.2, power: 0.35, range: 1.4, rep: 6 })], mult: [2.2, 1.4, 1, 1, 1, 1, 1, 1],
  decos: [DC('blade', { x: 0.95, size: 0.32, stretch: 2.4, color: 'green', rep: 12, layer: 'under', spin: 0.004 })] });
const DEFAULT_BODIES = JSON.parse(JSON.stringify(BODIES));
rebuildBodies();
function applyBodies(obj) {
  for (const k of Object.keys(BODIES)) delete BODIES[k];
  for (const id of Object.keys(obj || {})) if (obj[id] && typeof obj[id] === 'object') BODIES[id] = normalizeBody(!Array.isArray(obj[id].parts) && DEFAULT_BODIES[id] ? DEFAULT_BODIES[id] : obj[id], id);   // corpo padrão no formato antigo → versão nova
  if (!BODIES.base) BODIES.base = normalizeBody(DEFAULT_BODIES.base, 'base');
  rebuildBodies();
}
const exportBodies = () => JSON.parse(JSON.stringify(BODIES, (k, v) => k === 'up' ? undefined : v));
