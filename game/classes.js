'use strict';
/* game/classes.js — Classes de tanque: canos (B), formato das classes e árvore de evolução
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Classes de tanque ----------
// a: ângulo, x: deslocamento lateral, len/w: comprimento/largura (em raios)
// w0/w1: largura no começo (junto do corpo) e no fim (ponta), multiplicando 'w'. Cada formato tem o seu padrão:
const BARREL_W = { rect: [1, 1], flare: [0.7, 1.3], drone: [0.55, 1.25], trap: [1, 1.55] };
const widthN = (v, d) => { v = v === null || v === '' ? NaN : +v; return Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : d; };
const B = o => {
  const b = Object.assign({ a: 0, x: 0, len: 1.9, w: 0.84, delay: 0, reload: 1, dmg: 1, pen: 1, speed: 1, size: 1, spread: 0.06, recoil: 1, type: 'bullet', shape: 'rect', life: 1, rep: 1, stagger: false, fuse: 0, fwd: 0, mx: 0, my: 0, msize: 0 }, o);
  const d = BARREL_W[b.shape] || BARREL_W.rect;
  b.w0 = widthN(b.w0, d[0]); b.w1 = widthN(b.w1, d[1]);
  return b;
};
const C = {};
// Os tanques NÃO ficam no código: todos (inclusive os que vêm com o jogo) estão em dados-tanques.js,
// carregados em game/saves.js. O editor (tecla E) grava as mudanças lá.

// ---------- Formato editável das classes ----------
// Cada classe: { id, name, level (nível de desbloqueio), parents (de quais tanques evolui),
//   barrels, fov, maxDrones, invis, spin, mult[8] (multiplicadores dos atributos base, na ordem de STATS) }
// 'up' (para quais tanques evolui) é calculado a partir de 'parents' por rebuildTree().
const DECOS = ['ascended', 'celestial', 'divine', 'angelical', 'ethereal', 'primordial', 'cosmic', 'infinite'];   // enfeites visuais (aura/halo/estrelas…)
function normalizeClass(c, id) {
  const m = Array.isArray(c.mult) ? c.mult : [];
  return withGuns({
    id, name: String(c.name || id).slice(0, 24), level: Math.max(1, Math.floor(+c.level || 1)),
    parents: Array.isArray(c.parents) ? [...new Set(c.parents.filter(p => typeof p === 'string' && p !== id))].sort() : [],
    barrels: (Array.isArray(c.barrels) ? c.barrels : []).map(b => B(b)),
    size: Math.min(6, Math.max(0.2, +c.size || 1)),
    fov: +c.fov > 0 ? +c.fov : 1, maxDrones: Math.max(0, Math.floor(+c.maxDrones || 0)),
    invis: !!c.invis, spin: !!c.spin, deco: DECOS.includes(c.deco) ? c.deco : '',
    lifesteal: Math.min(1, Math.max(0, +c.lifesteal || 0)),   // fração do dano causado que volta como vida (tanques de cura)
    mult: Array.from({ length: 8 }, (_, i) => Number.isFinite(+m[i]) && m[i] !== null && m[i] !== '' ? Math.max(0, +m[i]) : 1),
    up: [],
  });
}
// Canos com espelhamento radial (rep > 1) viram várias cópias girando em volta do tanque.
// 'barrels' guarda o que o editor edita; 'guns' (calculado, não salvo) é o que o jogo usa.
function expandBarrels(barrels) {
  const out = [];
  for (const b of barrels) {
    const n = Math.max(1, Math.min(32, Math.floor(+b.rep || 1)));
    for (let k = 0; k < n; k++) {
      const g = { ...b, a: b.a + k * TAU / n, };
      if (n > 1 && b.stagger) g.delay = ((b.delay || 0) + k / n) % 1;
      out.push(g);
    }
  }
  return out;
}
function withGuns(c) { if (!c.guns) Object.defineProperty(c, 'guns', { value: expandBarrels(c.barrels), writable: true, configurable: true, enumerable: false }); return c; }
const STORE_KEY = 'polytank-tanks-v1';
const SETTINGS = { uncapped: false };
function rebuildTree() {
  const ids = Object.keys(C);
  for (const id of ids) C[id].up = [];
  for (const id of ids) for (const p of C[id].parents) if (C[p]) C[p].up.push(id);
}
function applyClasses(obj) {
  for (const k of Object.keys(C)) delete C[k];
  for (const id of Object.keys(obj)) C[id] = normalizeClass(obj[id], id);
  // segurança: sem o Recruta (tanque inicial) o jogo não abre — só acontece se dados-tanques.js faltar/estiver quebrado
  if (!C.recruta) C.recruta = normalizeClass({ name: 'Recruta', level: 1, barrels: [{}] }, 'recruta');
  rebuildTree();
}
