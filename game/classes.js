'use strict';
/* game/classes.js — Classes de tanque: canos (B), árvore de evolução e tanques de nível alto (90–180)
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
function def(id, name, tier, barrels, opts = {}, up = []) {
  C[id] = Object.assign({ id, name, tier, barrels, up, fov: 1, speed: 1, maxDrones: 0, invis: false, spin: false, desc: '' }, opts);
}
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i));

def('recruta', 'Recruta', 0, [B({})], { desc: 'Tanque inicial' }, ['duo', 'lanca', 'metralha', 'vigia']);
// --- Nível 15
def('duo', 'Duo', 1, [B({ x: -0.5, w: 0.72, dmg: 0.7 }), B({ x: 0.5, w: 0.72, dmg: 0.7, delay: 0.5 })], {}, ['trio', 'cruz', 'duoduplo']);
def('lanca', 'Lança', 1, [B({ len: 2.4, reload: 1.5, speed: 1.5, dmg: 1.1, pen: 1.1, spread: 0.01, recoil: 2, life: 1.2 })], { fov: 1.18 }, ['arqueiro', 'fantasma', 'colmeia', 'armadilheiro']);
def('metralha', 'Metralha', 1, [B({ shape: 'flare', len: 1.85, w: 0.8, reload: 0.5, dmg: 0.55, spread: 0.3 })], {}, ['tempestade', 'canhoneiro', 'armadilheiro']);
def('vigia', 'Vigia', 1, [B({}), B({ a: PI, len: 1.6 })], {}, ['foguete', 'cruz', 'duoduplo']);
// --- Nível 30
def('trio', 'Trio', 2, [B({ a: 0.45, len: 1.75, dmg: 0.6, delay: 0.5 }), B({ a: -0.45, len: 1.75, dmg: 0.6, delay: 0.5 }), B({ len: 2.0, dmg: 0.8 })], {}, ['penta', 'leque']);
def('cruz', 'Cruz', 2, ring(4, i => B({ a: i * PI / 2, dmg: 0.6, delay: (i % 2) * 0.5 })), {}, ['octo', 'turbilhao']);
def('duoduplo', 'Duo Duplo', 2, [B({ x: -0.5, w: 0.72, dmg: 0.6 }), B({ x: 0.5, w: 0.72, dmg: 0.6, delay: 0.5 }), B({ a: PI, x: -0.5, w: 0.72, dmg: 0.6 }), B({ a: PI, x: 0.5, w: 0.72, dmg: 0.6, delay: 0.5 })], {}, ['hexa', 'turbilhao']);
def('arqueiro', 'Arqueiro', 2, [B({ len: 2.7, reload: 1.8, speed: 1.8, dmg: 1.2, pen: 1.2, spread: 0, recoil: 2.5, life: 1.3 })], { fov: 1.35 }, ['elite', 'cacador']);
def('fantasma', 'Fantasma', 2, [B({ len: 2.4, reload: 1.6, speed: 1.5, dmg: 1.1, pen: 1.1, spread: 0.01, recoil: 2, life: 1.2 })], { fov: 1.2, invis: true }, ['espectro', 'cacador']);
def('colmeia', 'Colmeia', 2, [B({ type: 'drone', shape: 'drone', a: PI / 2, len: 1.6, w: 0.8, reload: 2, dmg: 0.7, pen: 1.2 }), B({ type: 'drone', shape: 'drone', a: -PI / 2, len: 1.6, w: 0.8, reload: 2, dmg: 0.7, pen: 1.2, delay: 0.5 })], { fov: 1.1, maxDrones: 8 }, ['matriarca', 'enxame']);
def('armadilheiro', 'Armadilheiro', 2, [B({ type: 'trap', shape: 'trap', len: 1.5, w: 0.8, reload: 1.5, pen: 1.5, speed: 2, life: 12, recoil: 0.5 })], { fov: 1.1 }, ['fortaleza', 'muralha']);
def('tempestade', 'Tempestade', 2, [B({ shape: 'flare', len: 1.9, w: 0.9, reload: 0.45, dmg: 0.4, spread: 0.35, speed: 1.05 }), B({ shape: 'flare', len: 1.6, w: 0.7, reload: 0.45, dmg: 0.35, spread: 0.4, delay: 0.5 })], {}, ['furacao', 'leque']);
def('canhoneiro', 'Canhoneiro', 2, [B({ w: 1.6, len: 1.95, reload: 3.5, dmg: 2.4, pen: 1.3, speed: 0.75, recoil: 14, spread: 0 })], {}, ['aniquilador', 'muralha']);
def('foguete', 'Foguete', 2, [B({ a: PI + 0.55, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 4, delay: 0.5 }), B({ a: PI - 0.55, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 4, delay: 0.5 }), B({})], { speed: 1.05 }, ['cometa', 'lamina']);
// --- Nível 45
def('penta', 'Penta', 3, [B({ a: 0.8, len: 1.55, dmg: 0.4, delay: 0.66 }), B({ a: -0.8, len: 1.55, dmg: 0.4, delay: 0.66 }), B({ a: 0.4, len: 1.8, dmg: 0.5, delay: 0.33 }), B({ a: -0.4, len: 1.8, dmg: 0.5, delay: 0.33 }), B({ len: 2.05, dmg: 0.7 })]);
def('leque', 'Leque', 3, [...[3, 2, 1].flatMap(i => [B({ a: i * 0.35, len: 1.35, w: 0.55, dmg: 0.3, pen: 0.7, delay: i * 0.2, spread: 0.1 }), B({ a: -i * 0.35, len: 1.35, w: 0.55, dmg: 0.3, pen: 0.7, delay: i * 0.2, spread: 0.1 })]), B({ len: 2.0, dmg: 1.0 })]);
def('octo', 'Octo', 3, ring(8, i => B({ a: i * PI / 4, dmg: 0.5, delay: (i % 2) * 0.5 })));
def('turbilhao', 'Turbilhão', 3, ring(6, i => B({ a: i * PI / 3, dmg: 0.55, delay: (i % 2) * 0.5 })), { spin: true });
def('hexa', 'Hexa', 3, ring(3, k => [B({ a: k * TAU / 3, x: -0.5, w: 0.72, dmg: 0.5 }), B({ a: k * TAU / 3, x: 0.5, w: 0.72, dmg: 0.5, delay: 0.5 })]).flat());
def('elite', 'Elite', 3, [B({ len: 2.9, reload: 2.0, speed: 2.0, dmg: 1.4, pen: 1.4, spread: 0, recoil: 3, life: 1.4 })], { fov: 1.55 });
def('cacador', 'Caçador', 3, [B({ len: 2.6, w: 0.6, reload: 1.6, speed: 1.6, dmg: 0.85, spread: 0.01, life: 1.2 }), B({ len: 2.15, w: 0.92, reload: 1.6, speed: 1.6, dmg: 0.85, delay: 0.15, size: 0.65, spread: 0.01, life: 1.2 })], { fov: 1.3 });
def('espectro', 'Espectro', 3, [B({ len: 2.6, reload: 1.7, speed: 1.7, dmg: 1.3, pen: 1.3, spread: 0, recoil: 2.5, life: 1.3 })], { fov: 1.3, invis: true });
def('matriarca', 'Matriarca', 3, ring(4, i => B({ type: 'drone', shape: 'drone', a: PI / 4 + i * PI / 2, len: 1.55, w: 0.8, reload: 2.2, dmg: 0.7, pen: 1.2, delay: i * 0.25 })), { fov: 1.15, maxDrones: 12 });
def('enxame', 'Enxame', 3, [B({ type: 'drone', shape: 'drone', a: PI / 2, len: 1.5, w: 0.7, reload: 1.2, dmg: 0.55, size: 0.8, speed: 1.3 }), B({ type: 'drone', shape: 'drone', a: -PI / 2, len: 1.5, w: 0.7, reload: 1.2, dmg: 0.55, size: 0.8, speed: 1.3, delay: 0.5 }), B({ type: 'drone', shape: 'drone', a: PI, len: 1.5, w: 0.7, reload: 1.2, dmg: 0.55, size: 0.8, speed: 1.3, delay: 0.25 })], { fov: 1.15, maxDrones: 15 });
def('fortaleza', 'Fortaleza', 3, ring(3, i => B({ type: 'trap', shape: 'trap', a: i * TAU / 3, len: 1.5, w: 0.8, reload: 1.6, pen: 1.5, speed: 2, life: 12, recoil: 0.3, delay: i / 3 })), { fov: 1.15 });
def('muralha', 'Muralha', 3, [B({ type: 'trap', shape: 'trap', len: 1.6, w: 1.2, reload: 2.4, dmg: 1.8, pen: 2.5, speed: 2, life: 16, recoil: 0.5 })], { fov: 1.15 });
def('furacao', 'Furacão', 3, [B({ shape: 'flare', a: 0.3, len: 1.6, w: 0.7, reload: 0.4, dmg: 0.3, spread: 0.4, delay: 0.33 }), B({ shape: 'flare', a: -0.3, len: 1.6, w: 0.7, reload: 0.4, dmg: 0.3, spread: 0.4, delay: 0.66 }), B({ shape: 'flare', len: 1.95, w: 0.95, reload: 0.4, dmg: 0.4, spread: 0.35, speed: 1.05 })]);
def('aniquilador', 'Aniquilador', 3, [B({ w: 2.0, len: 2.0, reload: 4, dmg: 3.2, pen: 1.5, speed: 0.7, recoil: 20, spread: 0 })]);
def('cometa', 'Cometa', 3, [B({ a: PI + 0.6, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 5, delay: 0.5 }), B({ a: PI - 0.6, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 5, delay: 0.5 }), B({ a: PI, len: 1.45, w: 0.7, dmg: 0.3, pen: 0.6, recoil: 4 }), B({ dmg: 1.1 })], { speed: 1.12 });
def('lamina', 'Lâmina', 3, [B({ a: PI + 0.5, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 4, delay: 0.5 }), B({ a: PI - 0.5, len: 1.6, dmg: 0.3, pen: 0.6, recoil: 4, delay: 0.5 }), B({ x: -0.45, w: 0.7, dmg: 0.75 }), B({ x: 0.45, w: 0.7, dmg: 0.75, delay: 0.5 })], { speed: 1.06 });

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
(() => {
  const TIER_LEVEL = [1, 15, 30, 45], raw = { ...C }, par = {};
  for (const id in raw) par[id] = [];
  for (const id in raw) for (const ch of raw[id].up) par[ch].push(id);
  for (const id in raw) C[id] = normalizeClass({ ...raw[id], level: TIER_LEVEL[raw[id].tier], parents: par[id],
    mult: [1, 1, 1, 1, 1, 1, 1, raw[id].speed || 1] }, id);
})();
// ---------- Tanques de nível alto (90, 120, 150, 180) ----------
// Cinco linhas, cada uma com um estilo. Nomes: nível 90 = nome base; 120 = Celestial; 150 = Divine; 180 = Angelical.
// Força por nível vem de três coisas, somadas de forma moderada:
//   1) multiplicadores de atributos (vida, dano, penetração… ver HIGH_TIER),
//   2) tamanho maior (mais vida visual, mais pesado = menos empurrado, mas alvo maior e um pouco mais lento),
//   3) canos melhores que os do nível anterior.
// deco = enfeite visual por nível (aura/halo/asas), desenhado em drawTank.
const HIGH_TIER = {
  //        [regen, vida, corpo, vel.proj, penetr., dano, recarga, velocidade]   tamanho   enfeite
  90: { mult: [1.10, 1.15, 1.10, 1.04, 1.10, 1.12, 1.05, 1.00], size: 1.10, deco: 'ascended' },
  120: { mult: [1.20, 1.30, 1.20, 1.07, 1.20, 1.24, 1.10, 0.98], size: 1.20, deco: 'celestial' },
  150: { mult: [1.30, 1.45, 1.30, 1.10, 1.30, 1.36, 1.15, 0.96], size: 1.30, deco: 'divine' },
  180: { mult: [1.40, 1.60, 1.40, 1.12, 1.40, 1.48, 1.20, 0.95], size: 1.40, deco: 'angelical' },
};
const HIGH_IDS = [];
function high(id, name, level, parents, barrels, opts = {}) {
  const T = HIGH_TIER[level], extra = opts.mult || [];
  C[id] = normalizeClass({
    name, level, parents, barrels, fov: opts.fov || 1, maxDrones: opts.maxDrones || 0, invis: !!opts.invis, spin: !!opts.spin,
    size: T.size * (opts.size || 1), deco: T.deco,
    mult: T.mult.map((m, i) => +(m * (extra[i] || 1)).toFixed(3)),
  }, id);
  HIGH_IDS.push(id);
}
const D = (o) => B(Object.assign({ type: 'drone', shape: 'drone' }, o));
const TRAP = (o) => B(Object.assign({ type: 'trap', shape: 'trap', len: 1.5, w: 0.8, speed: 2, life: 12, recoil: 0.3 }, o));

// ===== Linha SERAPH — muitos canos: domina grupos e áreas (vem de Octo, Turbilhão, Hexa, Penta, Leque)
high('seraph', 'Seraph', 90, ['octo', 'turbilhao', 'hexa', 'penta', 'leque'], [
  B({ a: PI, len: 1.4, w: 0.6, dmg: 0.35, pen: 0.8, rep: 3, stagger: true }),             // 3 canos curtos cobrindo as costas
  B({ a: 0.75, len: 1.55, w: 0.6, dmg: 0.42, delay: 0.66 }), B({ a: -0.75, len: 1.55, w: 0.6, dmg: 0.42, delay: 0.66 }),
  B({ a: 0.38, len: 1.8, w: 0.7, dmg: 0.52, delay: 0.33 }), B({ a: -0.38, len: 1.8, w: 0.7, dmg: 0.52, delay: 0.33 }),
  B({ len: 2.15, w: 0.85, dmg: 0.78 }),
]);
high('seraph_c', 'Celestial Seraph', 120, ['seraph'], [
  B({ a: PI / 8, len: 1.45, w: 0.55, dmg: 0.4, pen: 0.9, rep: 8, delay: 0.5, stagger: true }),   // anel interno
  B({ len: 2.0, w: 0.72, dmg: 0.6, rep: 8, stagger: true }),                                    // anel externo de 8
]);
high('seraph_d', 'Divine Seraph', 150, ['seraph_c'], [
  B({ a: PI / 6, len: 1.35, w: 1.0, shape: 'flare', dmg: 0.62, pen: 1.1, reload: 1.2, rep: 6, delay: 0.5 }),
  B({ len: 2.05, w: 0.62, dmg: 0.55, rep: 12, stagger: true }),
], { spin: true });                          // gira sozinho e cobre tudo em volta
high('seraph_a', 'Angelical Seraph', 180, ['seraph_d'], [
  B({ a: PI - 0.55, len: 1.7, w: 0.6, dmg: 0.4, rep: 1, recoil: 1.5, delay: 0.5 }), B({ a: PI + 0.55, len: 1.7, w: 0.6, dmg: 0.4, recoil: 1.5, delay: 0.5 }),
  ...[0.75, 0.5, 0.25].flatMap((a, k) => [B({ a, len: 1.75 + k * 0.15, w: 0.62, dmg: 0.45 + k * 0.05, delay: 0.25 * (3 - k) }), B({ a: -a, len: 1.75 + k * 0.15, w: 0.62, dmg: 0.45 + k * 0.05, delay: 0.25 * (3 - k) })]),
  B({ len: 2.35, w: 0.95, dmg: 0.95, pen: 1.2 }),
]);

// ===== Linha ARBITER — atirador de longe: tiros raros, rápidos e penetrantes (vem de Elite, Espectro, Caçador)
high('arbiter', 'Arbiter', 90, ['elite', 'espectro', 'cacador'], [
  B({ len: 2.95, w: 0.5, reload: 1.8, speed: 1.9, dmg: 0.75, pen: 1.15, spread: 0, size: 0.7, life: 1.35, recoil: 1.5 }),
  B({ len: 2.55, w: 0.75, reload: 1.8, speed: 1.9, dmg: 0.75, pen: 1.15, spread: 0, size: 0.85, life: 1.35, recoil: 1.5, delay: 0.1 }),
  B({ len: 2.15, w: 1.0, reload: 1.8, speed: 1.9, dmg: 0.75, pen: 1.15, spread: 0, life: 1.35, recoil: 1.5, delay: 0.2 }),
], { fov: 1.55 });
high('arbiter_c', 'Celestial Arbiter', 120, ['arbiter'], [
  B({ x: -0.36, len: 3.0, w: 0.58, reload: 1.9, speed: 2.1, dmg: 1.3, pen: 1.55, spread: 0, life: 1.45, recoil: 2.5 }),
  B({ x: 0.36, len: 3.0, w: 0.58, reload: 1.9, speed: 2.1, dmg: 1.3, pen: 1.55, spread: 0, life: 1.45, recoil: 2.5, delay: 0.5 }),
], { fov: 1.7 });
high('arbiter_d', 'Divine Arbiter', 150, ['arbiter_c'], [
  B({ len: 3.45, w: 0.78, reload: 3.0, speed: 2.7, dmg: 3.0, pen: 3.0, spread: 0, life: 1.6, recoil: 6, size: 0.9 }),     // canhão de trilho
], { fov: 1.9 });
high('arbiter_a', 'Angelical Arbiter', 180, ['arbiter_d'], [
  B({ a: 2.6, len: 2.3, w: 0.5, reload: 1.6, speed: 2, dmg: 0.8, pen: 1.4, spread: 0, life: 1.3, recoil: 0.5 }),
  B({ a: -2.6, len: 2.3, w: 0.5, reload: 1.6, speed: 2, dmg: 0.8, pen: 1.4, spread: 0, life: 1.3, recoil: 0.5, delay: 0.5 }),
  B({ len: 3.6, w: 0.82, reload: 2.9, speed: 2.9, dmg: 3.3, pen: 3.4, spread: 0, life: 1.7, recoil: 6, size: 0.9 }),
], { fov: 2.0, invis: true });               // some quando fica parado: o anjo atirador

// ===== Linha CHOIR — drones (vem de Matriarca e Enxame)
high('choir', 'Choir', 90, ['matriarca', 'enxame'], [
  D({ a: PI / 4, len: 1.5, w: 0.82, reload: 1.9, dmg: 0.78, pen: 1.3, rep: 4, stagger: true }),
], { fov: 1.2, maxDrones: 16 });
high('choir_c', 'Celestial Choir', 120, ['choir'], [
  D({ len: 1.45, w: 0.75, reload: 1.7, dmg: 0.8, pen: 1.35, speed: 1.12, rep: 6, stagger: true }),
], { fov: 1.25, maxDrones: 21 });
high('choir_d', 'Divine Choir', 150, ['choir_c'], [
  D({ a: PI / 4, len: 1.7, w: 1.25, reload: 2.8, dmg: 1.3, pen: 1.8, size: 1.45, speed: 0.95, rep: 4, stagger: true }),   // poucos drones guardiões enormes
], { fov: 1.3, maxDrones: 12 });
high('choir_a', 'Angelical Choir', 180, ['choir_d'], [
  D({ a: PI / 8, len: 1.35, w: 0.7, reload: 1.6, dmg: 0.8, pen: 1.45, size: 0.9, speed: 1.22, rep: 8, stagger: true }),
  D({ len: 1.65, w: 1.1, reload: 3.0, dmg: 1.5, pen: 2.0, size: 1.35, rep: 2, stagger: true }),
], { fov: 1.35, maxDrones: 26 });

// ===== Linha BASTION — pesado: canhões enormes e armadilhas (vem de Aniquilador, Muralha, Fortaleza)
high('bastion', 'Bastion', 90, ['aniquilador', 'muralha', 'fortaleza'], [
  TRAP({ a: PI - 0.55, w: 0.85, reload: 2.2, dmg: 1.2, pen: 1.8 }), TRAP({ a: PI + 0.55, w: 0.85, reload: 2.2, dmg: 1.2, pen: 1.8, delay: 0.5 }),
  B({ w: 2.05, len: 2.05, reload: 4, dmg: 3.4, pen: 1.65, speed: 0.72, recoil: 18, spread: 0 }),
], { mult: [1, 1.05, 1.1, 1, 1, 1, 1, 0.97] });
high('bastion_c', 'Celestial Bastion', 120, ['bastion'], [
  TRAP({ a: PI / 4, len: 1.6, w: 1.1, reload: 2.6, dmg: 1.35, pen: 2.1, life: 17, rep: 4, stagger: true }),
  B({ w: 1.45, len: 2.0, reload: 3.2, dmg: 2.2, pen: 1.5, speed: 0.85, recoil: 8, spread: 0 }),
], { fov: 1.15, mult: [1, 1.05, 1.1, 1, 1, 1, 1, 0.97] });
high('bastion_d', 'Divine Bastion', 150, ['bastion_c'], [
  TRAP({ a: PI - 0.45, len: 1.6, w: 1.15, reload: 2.4, dmg: 1.8, pen: 2.6, life: 17 }), TRAP({ a: PI + 0.45, len: 1.6, w: 1.15, reload: 2.4, dmg: 1.8, pen: 2.6, life: 17, delay: 0.5 }),
  B({ x: -0.6, w: 1.25, len: 2.1, reload: 3.2, dmg: 3.0, pen: 1.7, speed: 0.8, recoil: 11, spread: 0 }),
  B({ x: 0.6, w: 1.25, len: 2.1, reload: 3.2, dmg: 3.0, pen: 1.7, speed: 0.8, recoil: 11, spread: 0, delay: 0.5 }),
], { fov: 1.1, mult: [1, 1.05, 1.1, 1, 1, 1, 1, 0.97] });
high('bastion_a', 'Angelical Bastion', 180, ['bastion_d'], [
  TRAP({ a: PI, len: 1.55, w: 1.0, reload: 2.2, dmg: 1.7, pen: 2.6, life: 18, rep: 3, stagger: true }),
  B({ w: 2.4, len: 2.15, reload: 4.4, dmg: 5.0, pen: 2.2, speed: 0.7, recoil: 24, spread: 0 }),
], { fov: 1.15, mult: [1, 1.05, 1.1, 1, 1, 1, 1, 0.97] });

// ===== Linha VALKYRIE — velocidade: propulsores atrás e tiros de investida (vem de Cometa, Lâmina, Furacão)
high('valkyrie', 'Valkyrie', 90, ['cometa', 'lamina', 'furacao'], [
  B({ a: PI + 0.6, len: 1.6, dmg: 0.32, pen: 0.6, recoil: 5, delay: 0.5 }), B({ a: PI - 0.6, len: 1.6, dmg: 0.32, pen: 0.6, recoil: 5, delay: 0.5 }),
  B({ a: PI, len: 1.45, w: 0.7, dmg: 0.32, pen: 0.6, recoil: 4 }),
  B({ x: -0.42, w: 0.68, dmg: 0.82 }), B({ x: 0.42, w: 0.68, dmg: 0.82, delay: 0.5 }),
], { mult: [1, 1, 1, 1, 1, 1, 1, 1.1] });
high('valkyrie_c', 'Celestial Valkyrie', 120, ['valkyrie'], [
  B({ a: PI + 0.45, len: 1.55, w: 0.7, dmg: 0.3, pen: 0.6, recoil: 4.5, delay: 0.5, rep: 1 }), B({ a: PI - 0.45, len: 1.55, w: 0.7, dmg: 0.3, pen: 0.6, recoil: 4.5, delay: 0.5 }),
  B({ a: PI + 0.9, len: 1.4, w: 0.6, dmg: 0.3, pen: 0.6, recoil: 3.5 }), B({ a: PI - 0.9, len: 1.4, w: 0.6, dmg: 0.3, pen: 0.6, recoil: 3.5 }),
  B({ shape: 'flare', len: 1.95, w: 0.95, reload: 0.4, dmg: 0.7, pen: 1.1, spread: 0.18, speed: 1.1 }),   // metralhadora frontal
], { mult: [1, 1, 1, 1, 1, 1, 1, 1.13] });
high('valkyrie_d', 'Divine Valkyrie', 150, ['valkyrie_c'], [
  B({ a: PI + 0.55, len: 1.6, w: 0.75, dmg: 0.35, pen: 0.7, recoil: 6, delay: 0.5 }), B({ a: PI - 0.55, len: 1.6, w: 0.75, dmg: 0.35, pen: 0.7, recoil: 6, delay: 0.5 }),
  B({ a: 0.5, len: 1.7, w: 0.6, dmg: 0.6, delay: 0.25 }), B({ a: -0.5, len: 1.7, w: 0.6, dmg: 0.6, delay: 0.75 }),
  B({ len: 2.5, w: 0.8, reload: 1.4, speed: 1.55, dmg: 1.55, pen: 1.6, spread: 0.01, life: 1.2, recoil: 2 }),  // lança de luz
], { mult: [1, 1, 1, 1, 1, 1, 1, 1.15] });
high('valkyrie_a', 'Angelical Valkyrie', 180, ['valkyrie_d'], [
  B({ a: PI, len: 1.5, w: 0.7, dmg: 0.35, pen: 0.7, recoil: 4.5, rep: 1 }),
  B({ a: PI + 0.5, len: 1.65, w: 0.7, dmg: 0.35, pen: 0.7, recoil: 5.5, delay: 0.5 }), B({ a: PI - 0.5, len: 1.65, w: 0.7, dmg: 0.35, pen: 0.7, recoil: 5.5, delay: 0.5 }),
  B({ x: -0.5, len: 2.1, w: 0.62, dmg: 0.85, pen: 1.2 }), B({ x: 0.5, len: 2.1, w: 0.62, dmg: 0.85, pen: 1.2, delay: 0.5 }),
  B({ len: 2.6, w: 0.85, reload: 1.4, speed: 1.6, dmg: 1.7, pen: 1.75, spread: 0, life: 1.25, recoil: 2 }),
], { mult: [1, 1, 1, 1, 1, 1, 1, 1.17] });

const DEFAULT_CLASSES = JSON.parse(JSON.stringify(C));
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
  if (!C.recruta) C.recruta = normalizeClass(DEFAULT_CLASSES.recruta, 'recruta');
  rebuildTree();
}
