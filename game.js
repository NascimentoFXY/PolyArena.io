'use strict';
/* =========================================================
   POLYTANK ARENA — jogo de tanques em arena (JS puro, canvas)
   ========================================================= */

// ---------- Versão do jogo ----------
// MAIOR.MENOR.CORREÇÃO — ao publicar uma atualização, suba:
//   CORREÇÃO (1.0.0 → 1.0.1) para consertos e ajustes pequenos;
//   MENOR    (1.0.1 → 1.1.0) para novidades (tanques, inimigos, recursos);
//   MAIOR    (1.1.0 → 2.0.0) para mudanças grandes que quebram saves ou o online entre versões.
const GAME_VERSION = '1.1.0';
{ const el = document.getElementById('version'); if (el) el.textContent = 'v' + GAME_VERSION; }

// ---------- Canvas ----------
const cvs = document.getElementById('game');
let ctx = cvs.getContext('2d'); // 'let' para o editor poder desenhar na prévia
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cvs.width = W * DPR; cvs.height = H * DPR;
  cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
}
addEventListener('resize', resize); resize();

// ---------- Constantes ----------
const WORLD = 10000, NEST = 1200, STEP = 1000 / 60;
// RECOIL_K: força do recuo | RECOIL_RAMP: fração do impulso pendente aplicada por tick (suaviza o início)
// RECOIL_DRAG: quanto da velocidade de recuo se mantém a cada tick (inércia/deslizamento)
// KNOCK_K: força do empurrão que um projétil dá no alvo atingido
// MOVE_DRAG: quanto da velocidade de movimento se mantém a cada tick (mais alto = mais inércia; a velocidade máxima não muda)
// O recuo entra devagar (RAMP baixo) e decai devagar (DRAG alto): empurra e desliza em vez de dar um tranco
const RECOIL_K = 0.045, RECOIL_RAMP = 0.06, RECOIL_DRAG = 0.955, KNOCK_K = 0.07, MOVE_DRAG = 0.95;
// Tiro × tanque (configure aqui):
//   TANK_KNOCK_K — empurrão que um tiro dá no tanque, UMA vez por tiro (deslocamento ≈ 6 px num tiro comum com 0.35)
//   BULLET_PUSHED_K — quanto o tanque empurra o tiro de volta enquanto ele o atravessa (desvia e freia; 0 = nada)
//   BULLET_DRAG_IN_TANK — freio do tiro por tick dentro de um tanque (1 = não freia)
const TANK_KNOCK_K = 0.35, BULLET_PUSHED_K = 0.06, BULLET_DRAG_IN_TANK = 0.95;
// o tanque fica mais pesado (mais inércia) conforme sobe de nível: 0,95 no nível 1 → ~0,962 no 150 → ~0,973 no 1500
// ---- Crescimento do tanque (configure aqui) ----
// GROWTH_MAX_LEVEL: nível em que o tanque para de crescer (tamanho, visão e lentidão)
// GROWTH_PER_LEVEL: quanto o raio cresce por nível (0.02 = +2% do tamanho inicial por nível; no nível 90 fica 2,78×)
// FOV_PER_LEVEL: quanto a visão (zoom da câmera) aumenta por nível, para o tanque não tomar a tela
const GROWTH_MAX_LEVEL = 300, GROWTH_PER_LEVEL = 0.01, FOV_PER_LEVEL = 0.0125;
const growthLevel = lv => Math.min(lv || 1, GROWTH_MAX_LEVEL);
const moveDragFor = lv => MOVE_DRAG + 0.025 * (1 - 1 / (1 + Math.max(0, (lv || 1) - 1) / 150));
// Penetração: a forma tira src.res × PEN_RES_K de "vida" do projétil por tick enquanto ele está dentro dela.
// Com isso o projétil atravessa formas fracas (e mais delas quanto mais Penetração), causando dano a cada tick.
const PEN_RES_K = 0.375;
const DRONE_DRAG = 0.955;   // atrito dos drones por tick (mais perto de 1 = mais inércia)
const BASE_MAX_LEVEL = 45, UNCAPPED_MAX_LEVEL = 3000;
let MAX_LEVEL = BASE_MAX_LEVEL;
const STAT_MAX = 7;
// Modo "Sem limites" (Configurar partida): atributos sem teto, pontos sem teto e nível até UNCAPPED_MAX_LEVEL
const unlimited = () => MATCH.mode === 'unlimited';
function statCap() { return unlimited() ? Infinity : STAT_MAX; }
function levelCap() { return SETTINGS.uncapped || unlimited() ? UNCAPPED_MAX_LEVEL : BASE_MAX_LEVEL; }
const STATS = [
  ['Regeneração', '#e8a55c'],
  ['Vida Máxima', '#e8607a'],
  ['Dano de Corpo', '#b072ec'],
  ['Vel. do Projétil', '#5c9ee8'],
  ['Penetração', '#e8cf5c'],
  ['Dano do Projétil', '#ec6a5a'],
  ['Recarga', '#62dc95'],
  ['Velocidade', '#5cd6e8'],
];
const COL = { bg: '#1c2230', grid: '#252d3d', out: '#141923', nest: '#231f33', barrel: '#a2abb8', player: '#3db4e6', enemy: '#ee6b5a' };
const PI = Math.PI, TAU = PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const shadeCache = {};
function shade(hex, f) {
  const k = hex + f; if (shadeCache[k]) return shadeCache[k];
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return shadeCache[k] = `rgb(${r | 0},${g | 0},${b | 0})`;
}
function fmt(n) {
  n = Math.floor(n);
  return n >= 1e15 ? n.toExponential(2).replace('e+', 'e') : n >= 1e12 ? (n / 1e12).toFixed(1) + 'T' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B'
    : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : '' + n;
}
function angDiff(a, b) { let d = b - a; while (d > PI) d -= TAU; while (d < -PI) d += TAU; return d; }
function compact(arr, keep) { let j = 0; for (let i = 0; i < arr.length; i++) { if (keep(arr[i])) arr[j++] = arr[i]; } arr.length = j; }
const inNest = (x, y) => Math.abs(x - WORLD / 2) < NEST && Math.abs(y - WORLD / 2) < NEST;

// ---------- Arenas de nível (infinitas, à direita da arena principal) ----------
// Cada arena encosta na anterior, separada por uma BARREIRA: só atravessa quem tem o nível pedido
// (voltar para a esquerda é sempre livre). Cada arena é maior, com formas mais duras e que dão mais XP,
// e tem INIMIGOS (não são tanques; veja ENEMY_T / editor de inimigos), que ficam mais fortes a cada arena.
// As arenas são criadas sob demanda (zoneById), então não há fim.
// ---- Arenas (configure aqui) ---- i = número da arena (1 = primeira à direita da principal)
const ARENA_CFG = {
  req: i => 15 + 15 * i,                                   // nível para atravessar a barreira (30, 45, 60, 75…)
  size: i => WORLD * Math.min(2, 1 + 0.1 * i),             // lado da arena (cresce até 2× a principal)
  // XP: cada arena dá xpGrowth × o XP da anterior (1.30 = +30%): principal 1× · Arena 1 = 1,3× · Arena 2 ≈ 1,69× · Arena 5 ≈ 3,7× · Arena 10 ≈ 13,8×
  xpGrowth: 1.30,
  xp: i => +Math.pow(ARENA_CFG.xpGrowth, i).toFixed(2),    // XP das formas (×)
  hp: i => +(1 + 0.6 * i + 0.08 * i * i).toFixed(2),       // vida das formas (×)
  shapes: 0.6,                                             // densidade de formas (× a da arena principal)
  bots: i => 3,                                            // tanques-bot na arena
  // ---- inimigos: multiplicadores sobre os valores do editor de inimigos (que são os da Arena 1) ----
  enemyHp: i => 1 + 0.5 * (i - 1) + 0.06 * (i - 1) ** 2,   // vida
  enemyDmg: i => 1 + 0.35 * (i - 1) + 0.04 * (i - 1) ** 2, // dano: ao encostar e dos tiros
  enemySize: i => Math.min(2.5, 1 + 0.08 * (i - 1)),       // tamanho (Arena 6 = 1,4×; para em 2,5×)
  enemySpeed: i => Math.min(1.4, 1 + 0.03 * (i - 1)),      // velocidade de movimento
  enemyXp: i => +Math.pow(ARENA_CFG.xpGrowth, i).toFixed(2), // XP ao destruir (mesmo crescimento das formas: +30% por arena)
  enemyAggro: i => Math.min(2.5, 1 + 0.1 * (i - 1)),       // distância em que notam um tanque (arenas fundas = mais atentos)
  enemies: i => Math.round(20 + 8 * i),                    // inimigos espalhados pela arena ao mesmo tempo
  // raros ficam mais comuns: o peso usado no sorteio é w ^ rarePow (1 = igual ao editor; quanto menor, mais os pesos
  // se aproximam). Ex.: peso 30 contra 1,5 → 20× mais comum na Arena 1, ~8× na Arena 6, ~3× na Arena 10
  rarePow: i => Math.max(0.3, 1 - 0.07 * (i - 1)),
  // ---- hordas: NÃO aparecem do nada. Quando você atrai inimigos demais (muitos perseguindo você ao mesmo tempo),
  // os outros inimigos em volta ouvem a confusão e vêm juntos, formando uma horda que te segue enquanto for grande ----
  chaseKeep: 1.8,                                          // inimigo que te notou só desiste quando você abre 1,8× a distância em que ele nota
  hordeTrigger: i => Math.max(3, 5 - Math.floor((i - 1) / 3)), // perseguidores para virar horda (5 nas Arenas 1–3, 4 nas 4–6, 3 a partir da 7)
  hordeCall: i => 1400 + 150 * i,                          // distância (de você) de onde os outros inimigos vêm se juntar
  hordeMax: i => 8 + 6 * i,                                // tamanho máximo da horda (perseguidores + chamados)
  hordeKeep: 20,                                           // segundos que a horda continua te caçando depois de diminuir
};
const ARENA_COLORS = ['#22262f', '#1f2a2a', '#2a2330', '#2a2622', '#1f2433', '#2b2027', '#22291f', '#262236'];
const ARENA_ACCENT = ['#9fe7b5', '#5ad1e0', '#b07cff', '#f2c84b', '#4fb3ff', '#ff7a9a', '#8de05a', '#ff9a3c'];
const ZONES = [];
// multiplicadores dos inimigos na arena i
const enemyWeight = (E, i) => E.w > 0 && E.from <= i ? Math.pow(E.w, ARENA_CFG.rarePow(Math.max(1, i))) : 0;   // peso real no sorteio da arena i
const enemyMul = i => ({ hp: ARENA_CFG.enemyHp(i), dmg: ARENA_CFG.enemyDmg(i), size: ARENA_CFG.enemySize(i), speed: ARENA_CFG.enemySpeed(i), xp: ARENA_CFG.enemyXp(i), aggro: ARENA_CFG.enemyAggro(i) });
function makeZone(i) {
  if (i === 0) return { id: 0, name: 'Arena principal', req: 1, xp: 1, hp: 1, e: enemyMul(1), x: 0, y: 0, size: WORLD, color: COL.bg, grid: COL.grid, portal: '#9fe7b5',
    lastHuman: -1e9, populated: false, nextBot: 0, top: 0 };
  const P = ZONES[i - 1], size = Math.round(ARENA_CFG.size(i)), req = Math.round(ARENA_CFG.req(i)), c = ARENA_COLORS[(i - 1) % ARENA_COLORS.length];
  return { id: i, name: 'Arena ' + i, req, xp: ARENA_CFG.xp(i), hp: ARENA_CFG.hp(i), e: enemyMul(i), enemies: ARENA_CFG.enemies(i),
    hordeTrigger: ARENA_CFG.hordeTrigger(i), hordeCall: ARENA_CFG.hordeCall(i), hordeMax: ARENA_CFG.hordeMax(i),
    x: P.x + P.size, y: WORLD / 2 - size / 2, size, color: c, grid: shade(c, 0.12), portal: ARENA_ACCENT[(i - 1) % ARENA_ACCENT.length],
    bots: [req, req + 15], botCount: ARENA_CFG.bots(i), lastHuman: -1e9, populated: false, nextBot: 0, top: 0 };
}
// arena i (criada na hora se ainda não existe)
function zoneById(i) { i = Math.max(0, Math.min(2000, i | 0)); while (ZONES.length <= i) ZONES.push(makeZone(ZONES.length)); return ZONES[i]; }
zoneById(1);
function zoneIdAt(x) {
  if (x < WORLD) return 0;
  while (x >= ZONES[ZONES.length - 1].x + ZONES[ZONES.length - 1].size && ZONES.length < 2000) zoneById(ZONES.length);
  let lo = 1, hi = ZONES.length - 1;   // busca binária pela arena que contém x
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ZONES[m].x <= x) lo = m; else hi = m - 1; }
  return lo;
}
const zoneAt = x => ZONES[zoneIdAt(x)];
// mantém o tanque dentro da arena: atravessa a barreira da direita com nível suficiente e volta pela esquerda.
// Devolve a arena bloqueada que ele tentou atravessar (para o aviso), ou null.
function confine(t, zi) {
  const Z = ZONES[zi], L = Z.x, R = Z.x + Z.size;
  let blocked = null;
  if (t.x > R) {
    const N = zoneById(zi + 1);
    if (t.isBot || t.level < N.req || t.y < N.y || t.y > N.y + N.size) { t.x = R; t.vx = -Math.abs(t.vx) * 0.3; t.kvx = t.rpx = 0; if (!t.isBot && t.level < N.req) blocked = N; }
  } else if (t.x < L) {
    const P = zi > 0 ? ZONES[zi - 1] : null;
    if (!P || t.isBot || t.y < P.y || t.y > P.y + P.size) { t.x = L; t.vx = Math.abs(t.vx) * 0.3; t.kvx = t.rpx = 0; }
  }
  const Z2 = zoneAt(t.x), T = Z2.y, Bm = Z2.y + Z2.size;
  if (t.y < T) { t.y = T; t.vy = Math.abs(t.vy) * 0.3; t.kvy = t.rpy = 0; } if (t.y > Bm) { t.y = Bm; t.vy = -Math.abs(t.vy) * 0.3; t.kvy = t.rpy = 0; }
  return blocked;
}
// (portais antigos: não há mais nenhum, as arenas são atravessadas pela barreira)
const PORTAL_R = 110, PORTAL_CHARGE = 40, PORTALS = [];
// ---------- Níveis ----------
// ---- Curva de XP (configure aqui) ----
// Cada nível custa 'growth' × o custo do nível anterior. Com growth 1.10, cada nível pede 10% a mais de XP
// que o anterior (o nível 2 custa 'first', o 3 custa first×1,1, o 4 first×1,21...).
// 'growth' pode ser um número ou uma função do nível (ex.: l => l < 60 ? 1.10 : 1.06, para suavizar o fim).
// 'maxCost' limita o custo de UM nível (Infinity = sem limite).
// Referência com first 40 e growth 1.10 (XP total): nv 15 ≈ 1,1 mil · nv 30 ≈ 5,9 mil · nv 45 ≈ 26 mil ·
//   nv 60 ≈ 110 mil · nv 90 ≈ 1,9 milhão · nv 120 ≈ 34 milhões.
const LEVEL_CFG = {
  first: 40,       // XP para ir do nível 1 ao 2
  growth: 1.10,    // multiplicador do custo de um nível para o seguinte
  maxCost: Infinity,
};
// tabela com o XP total de cada nível (calculada uma vez; recalcule com rebuildLevelTable() se mudar LEVEL_CFG)
let LEVEL_TOTAL = null;
function rebuildLevelTable() {
  const n = UNCAPPED_MAX_LEVEL + 2, T = new Float64Array(n);
  let cost = LEVEL_CFG.first;
  for (let l = 2; l < n; l++) {
    T[l] = T[l - 1] + Math.round(Math.min(cost, LEVEL_CFG.maxCost));
    const g = typeof LEVEL_CFG.growth === 'function' ? LEVEL_CFG.growth(l) : LEVEL_CFG.growth;
    cost *= Math.max(1, +g || 1);
  }
  LEVEL_TOTAL = T;
}
function scoreForLevel(l) {
  if (l <= 1) return 0;
  if (!LEVEL_TOTAL) rebuildLevelTable();
  return LEVEL_TOTAL[Math.min(l, LEVEL_TOTAL.length - 1)];
}
// busca binária: com níveis até 3000, contar um por um a cada ponto ganho ficaria caro
function levelForScore(s) {
  let lo = 1, hi = MAX_LEVEL;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s >= scoreForLevel(mid)) lo = mid; else hi = mid - 1; }
  return lo;
}
// 1 ponto por nível até o 28, depois 1 a cada 3 níveis (limitado ao total que os atributos comportam)
function pointsForLevel(l) { const p = Math.min(l, 28) - 1 + (l > 28 ? Math.floor(l / 3) - 9 : 0); return unlimited() ? p : Math.min(p, STAT_MAX * 8); }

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
  if (kind === 'turret') Object.assign(q, { aim: AIMS.includes(p.aim) ? p.aim : p.aim === 'fixed' ? 'mouse' : 'auto', gun: p.gun === 'trap' ? 'trap' : 'bullet', n: Math.round(clampN(p.n, 1, 5, 1)),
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
// ---------- Dados salvos ----------
// Tudo é salvo em dois lugares: no navegador (localStorage) e no arquivo dados-salvos.js da pasta do jogo
// (gravado pelo server.py). Ao abrir, vale o mais recente dos dois — assim os tanques continuam
// lá mesmo abrindo o index.html direto, com o servidor desligado, ou em outro navegador.
const FILE_SAVE = (window.POLYTANK_SAVE && typeof window.POLYTANK_SAVE === 'object') ? window.POLYTANK_SAVE : {};
const DISK = { send: null, pending: {} };   // net.js liga DISK.send quando o servidor está conectado
function readLocal(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
function newest(local, file) {
  if (!file || typeof file !== 'object') return local;
  if (!local || typeof local !== 'object') return file;
  return (file.savedAt || 0) >= (local.savedAt || 0) ? file : local;
}
// keepTime: regravar sem mudar a data (ex.: atualização automática do formato) — senão um save velho
// "rejuvenesce" e passa na frente de um mais novo que está em outro lugar (outro endereço/navegador)
// data (savedAt) da versão em uso de cada tipo — net.js compara com a do servidor para decidir quem manda em quem
const SAVE_AT = { tanks: 0, match: 0 };
// o arquivo é mais novo que o save deste navegador: o navegador passa a ter a do arquivo
// (a versão substituída fica guardada em "<chave>-anterior", por segurança)
function adoptFile(key, local, file, loaded) {
  if (loaded !== file || !file || typeof file !== 'object') return;
  try {
    const cur = localStorage.getItem(key), js = JSON.stringify(file);
    if (cur === js) return;
    if (cur) localStorage.setItem(key + '-anterior', cur);
    localStorage.setItem(key, js);
  } catch (e) { }
}
function persist(kind, key, data, keepTime) {
  data.savedAt = keepTime || Date.now();
  SAVE_AT[kind] = data.savedAt;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { }
  DISK.pending[kind] = data;
  if (DISK.send) DISK.send();
}
// versão do conjunto de tanques padrão: saves mais antigos recebem os tanques adicionados depois
const CLASS_SET_VERSION = 2, CLASSES_ADDED_IN = { 2: HIGH_IDS };
let MIGRATED_CLASSES = -1;
function saveClasses(keepTime) {
  persist('tanks', STORE_KEY, JSON.parse(JSON.stringify({ version: CLASS_SET_VERSION, uncapped: SETTINGS.uncapped, classes: C, bodies: BODIES }, (k, v) => k === 'up' ? undefined : v)), keepTime);
}
const LOCAL_TANKS = readLocal(STORE_KEY);   // como estava neste navegador ao abrir (antes de qualquer regravação)
const LOADED_TANKS = newest(LOCAL_TANKS, FILE_SAVE.tanks);
SAVE_AT.tanks = (LOADED_TANKS && LOADED_TANKS.savedAt) || 0;
adoptFile(STORE_KEY, LOCAL_TANKS, FILE_SAVE.tanks, LOADED_TANKS);
try {
  const saved = LOADED_TANKS;
  if (saved && saved.classes) {
    applyClasses(saved.classes); SETTINGS.uncapped = !!saved.uncapped;
    // tanques novos do jogo chegam em saves antigos sem mexer no que o jogador já fez
    let added = 0;
    for (const [ver, ids] of Object.entries(CLASSES_ADDED_IN)) {
      if ((saved.version || 1) >= +ver) continue;
      for (const id of ids) if (!C[id] && DEFAULT_CLASSES[id]) { C[id] = normalizeClass(DEFAULT_CLASSES[id], id); added++; }
    }
    rebuildTree();
    if ((saved.version || 1) < CLASS_SET_VERSION) MIGRATED_CLASSES = added;
  } else rebuildTree();
} catch (e) { rebuildTree(); }
try { if (LOADED_TANKS && LOADED_TANKS.bodies && typeof LOADED_TANKS.bodies === 'object') applyBodies(LOADED_TANKS.bodies); } catch (e) { applyBodies(DEFAULT_BODIES); }
MAX_LEVEL = SETTINGS.uncapped ? UNCAPPED_MAX_LEVEL : BASE_MAX_LEVEL;
if (MIGRATED_CLASSES >= 0) saveClasses(LOADED_TANKS.savedAt || 1);   // grava já com os tanques novos (e a versão nova), mantendo a data original

// Aplica a opção de limite de nível a todos os tanques
function applySettings() {
  MAX_LEVEL = levelCap();
  for (const t of tanks) {
    if (!t.stats || !t.recalc) continue;
    const cap = statCap(); for (let i = 0; i < 8; i++) if (t.stats[i] > cap) t.stats[i] = cap;
    t.level = levelForScore(t.score);
    while (t.points < 0) { const i = t.stats.indexOf(Math.max(...t.stats)); t.stats[i]--; }
    t.recalc();
  }
}
// Depois de editar classes: corrige tanques cuja classe sumiu e recalcula atributos
function refreshTanks() {
  for (const t of tanks) {
    if (!BODIES[t.hull]) { t.hull = 'base'; t.hullPath = ['base']; }
    if (!C[t.cls]) t.setClass('recruta');
    else { t.cd = []; t.kick = []; t.hcd = []; t.hkick = []; t.tAim = []; t.recalc(); }
  }
}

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
const DEFAULT_ENEMIES = [
  { name: 'Ferrão', color: '#ff7a59', sides: 3, r: 26, hp: 320, touch: 2.6, res: 8, speed: 4.4, behavior: 'ram', aggro: 950, turn: 0.15, xp: 450, w: 30, from: 1, spikes: true, core: false, barrels: [] },
  { name: 'Atirador', color: '#4fb3ff', sides: 4, r: 30, hp: 450, touch: 0.8, res: 10, speed: 2.6, behavior: 'shooter', aggro: 1050, pref: 520, xp: 600, w: 30, from: 1,
    barrels: [EB({ len: 1.7, w: 0.62, reload: 1.1 })] },
  { name: 'Torre', color: '#b0b7c3', sides: 6, r: 46, hp: 1800, touch: 1.5, res: 14, speed: 0, behavior: 'turret', aggro: 1150, turn: 0.05, xp: 1500, w: 10, from: 1,
    barrels: [EB({ x: -0.32, len: 1.55, w: 0.5, reload: 1.4, delay: 0 }), EB({ x: 0.32, len: 1.55, w: 0.5, reload: 1.4, delay: 0.5 })] },
  { name: 'Guardião', color: '#e0559f', sides: 5, r: 56, hp: 2600, touch: 3, res: 16, speed: 1.6, behavior: 'guard', aggro: 900, pref: 350, leash: 900, turn: 0.03, xp: 3200, w: 10, from: 1,
    barrels: [EB({ len: 1.25, w: 0.48, reload: 1.7, rep: 5, stagger: true })] },
  { name: 'Vespa', color: '#f2c84b', sides: 0, r: 19, hp: 200, touch: 0.6, res: 6, speed: 3.8, behavior: 'shooter', aggro: 1000, pref: 380, turn: 0.2, xp: 350, w: 20, from: 2,
    barrels: [EB({ len: 1.5, w: 0.5, reload: 0.45, dmg: 0.45, pen: 0.6 })] },
  { name: 'Minador', color: '#8de05a', sides: 7, r: 40, hp: 1300, touch: 1.5, res: 12, speed: 1.9, behavior: 'guard', aggro: 800, pref: 250, leash: 700, xp: 1300, w: 10, from: 2,
    barrels: [EB({ type: 'trap', a: PI, len: 1.3, w: 0.7, reload: 2, dmg: 1.4, pen: 1.5, rep: 3 })] },
  { name: 'Titã', color: '#b07cff', sides: 8, r: 96, hp: 14000, touch: 7, res: 30, speed: 1.7, behavior: 'ram', aggro: 1100, turn: 0.03, xp: 24000, w: 1.5, from: 3, spikes: true,
    barrels: [EB({ len: 1.05, w: 0.36, reload: 2.2, dmg: 1.2, rep: 8, stagger: true })] },
  // com elementos de corpo (parts): hangar de drones, aura, torretas, cura e lançador
  { name: 'Colmeia', color: '#f2a93b', sides: 6, r: 44, hp: 1600, touch: 1.2, res: 12, speed: 1.4, behavior: 'shooter', aggro: 1100, pref: 650, xp: 1800, w: 8, from: 2, barrels: [],
    parts: [{ kind: 'hangar', x: 0.45, size: 0.3, drones: 2, rot: 0, rep: 3, reload: 2, dmg: 0.8 }, { kind: 'heal', size: 0.3, power: 0.6 }] },
  { name: 'Brasa', color: '#ff5a4f', sides: 0, r: 34, hp: 1100, touch: 2, res: 12, speed: 3.2, behavior: 'ram', aggro: 900, turn: 0.1, xp: 1200, w: 8, from: 3, spikes: false, core: false, barrels: [],
    parts: [{ kind: 'aura', size: 0.5, power: 2.2, range: 2.6 }] },
  { name: 'Matriz', color: '#5ad1e0', sides: 8, r: 70, hp: 6000, touch: 3, res: 20, speed: 1.1, behavior: 'guard', aggro: 1200, pref: 500, leash: 1100, turn: 0.03, xp: 9000, w: 2, from: 4, barrels: [],
    parts: [{ kind: 'launcher', size: 0.5, len: 1.25, w: 0.9, spawn: ['Ferrão', 'Vespa'], reload: 3.5, max: 4, xp: 0.2, speed: 10 },
      { kind: 'turret', x: 0.62, size: 0.24, len: 0.9, w: 0.3, rep: 4, rot: 0.785, reload: 1.6, dmg: 0.8 }] },
].map(normalizeEnemy);
for (const e of DEFAULT_ENEMIES) ENEMY_T.push(e);
const isEnemy = s => s && s.en !== undefined && s.en >= 0;
// cria um inimigo na arena zi (raridade + primeira arena em que aparece)
// force = { ei, x, y, vx, vy, xpMul, gen } → inimigo lançado por um lançador (tipo escolhido, na boca do lançador)
function spawnEnemy(zi, at = null, hunt = null, force = null) {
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
    bDmg: 4 * M.dmg * E.dmg, bPen: 6 * Math.sqrt(M.dmg) * E.pen, bSpeed: 7 * E.bspeed, reloadT: 30 * E.reload, cd: [], kick: [], rpx: 0, rpy: 0, prot: 0, lastShot: 0, droneCount: 0,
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
        if (t.dead || t.hp <= 0) continue;
        const dx = t.x - ax, dy = t.y - ay, rr = R + t.r;
        if (dx * dx + dy * dy < rr * rr) hurt(t, dmg, s);
      }
      for (const b of bullets) {
        if (b.dead || b.team === 0 || b.type === 'bullet') continue;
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
  const o = s.tgt; if (o && o.kind === 'tank' && !o.dead && o.hp > 0 && E.behavior !== 'wander' && Math.hypot(o.x - s.x, o.y - s.y) < ag * ARENA_CFG.chaseKeep) return o;
  for (const t of tanks) {
    if (t.dead || t.hp <= 0 || t.alpha < 0.3) continue;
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
    const lead = Math.min(40, d / Math.max(1, s.bSpeed)) * 0.7;   // mira adiantada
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

const MATCH_KEY = 'polytank-match-v1';
const MATCH = { maxShapes: 480, spawnRate: 20, botCount: 14, mode: 'normal', levelBoost: 0.02 };   // levelBoost: +x dos atributos base por nível   // spawnRate = formas por segundo
function normalizeShape(o) {
  const n = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return {
    name: String(o.name || 'Forma').slice(0, 24), sides: Math.round(n(o.sides, 4, 3, 12)), r: n(o.r, 20, 5, 300),
    hp: n(o.hp, 10, 1, 1e6), xp: n(o.xp, 10, 0, 1e7), res: n(o.res, 8, 0, 1000), touch: n(o.touch, 0.2, 0, 100),
    color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#f1c453', w: n(o.w, 0, 0, 1e4), wn: n(o.wn, 0, 0, 1e4),
    max: Math.round(n(o.max, 0, 0, 5000)), boss: !!o.boss,
  };
}
function applyMatch(m) {
  m = m || {};
  const list = Array.isArray(m.shapes) && m.shapes.length ? m.shapes : DEFAULT_SHAPES;
  SHAPE_T.length = 0; for (const o of list) SHAPE_T.push(normalizeShape(o));
  MATCH.maxShapes = Math.round(Math.min(5000, Math.max(0, +m.maxShapes >= 0 ? +m.maxShapes : 480)));
  MATCH.spawnRate = Math.min(600, Math.max(0, Number.isFinite(+m.spawnRate) ? +m.spawnRate : 20));
  MATCH.mode = m.mode === 'unlimited' ? 'unlimited' : 'normal';
  MATCH.botCount = Math.round(Math.min(80, Math.max(0, Number.isFinite(+m.botCount) ? +m.botCount : 14)));
  if (Array.isArray(m.enemies)) { ENEMY_T.length = 0; for (const o of m.enemies) ENEMY_T.push(normalizeEnemy(o)); }
  else if (!ENEMY_T.length || m.enemies === null) { ENEMY_T.length = 0; for (const o of DEFAULT_ENEMIES) ENEMY_T.push(normalizeEnemy(o)); }
  if (!NET.client && Array.isArray(m.enemies)) compact(shapes, s => !s.E);   // inimigos no mapa renascem com o modelo novo
  MATCH.levelBoost = Math.min(1, Math.max(0, Number.isFinite(+m.levelBoost) && m.levelBoost !== null && m.levelBoost !== '' ? +m.levelBoost : 0.02));
  if (!NET.client) for (const t of tanks) t.recalc();
  // formas já no mapa passam a seguir o tipo novo (ou somem, se o tipo foi apagado)
  if (!NET.client) compact(shapes, s => {
    const T = SHAPE_T[s.ti]; if (!T) return false;
    const frac = s.hp / s.maxHp, Z = ZONES[s.z || 0];
    Object.assign(s, { r: T.r, maxHp: T.hp * Z.hp, hp: Math.max(1, T.hp * Z.hp * frac), xp: T.xp * Z.xp, res: T.res, touch: T.touch, sides: T.sides,
      color: T.color, name: T.name, boss: T.boss, mass: T.r * T.r * (T.boss ? 12 : 2) });
    return true;
  });
  if (NET.client) MAX_LEVEL = levelCap(); else applySettings();   // modo pode ter mudado o teto de nível/atributos
}
function matchData() { return { mode: MATCH.mode, maxShapes: MATCH.maxShapes, spawnRate: MATCH.spawnRate, botCount: MATCH.botCount, levelBoost: MATCH.levelBoost, enemies: JSON.parse(JSON.stringify(ENEMY_T)), shapes: SHAPE_T.map(t => ({ ...t })) }; }
function saveMatch() { persist('match', MATCH_KEY, { ...matchData(), bots: BOTS_ON }); }

// ---------- Estado ----------
let nextId = 1, tick = 0, spawnAcc = 0;
const tanks = [], bullets = [], shapes = [], dying = [], respawnQueue = [], msgs = [];
let player = null, playerStart = 0, lastPlayerScore = 0;
// Modo online (preenchido por net.js): host roda a simulação; cliente só desenha o que recebe
const NET = { host: false, client: false, lb: [], hexes: [] };
const LOCAL_MATCH = readLocal(MATCH_KEY);
const LOADED_MATCH = newest(LOCAL_MATCH, FILE_SAVE.match);
applyMatch(LOADED_MATCH);
SAVE_AT.match = (LOADED_MATCH && LOADED_MATCH.savedAt) || 0;
adoptFile(MATCH_KEY, LOCAL_MATCH, FILE_SAVE.match, LOADED_MATCH);
// O navegador guarda os saves separados por ENDEREÇO (index.html aberto direto, http://localhost:8080…).
// Ao abrir vale o mais recente entre o deste endereço e o arquivo dados-salvos.js; com o servidor ligado,
// net.js mantém os dois iguais sozinho (o mais novo sempre vence, nos dois sentidos).
const cam = { x: WORLD / 2, y: WORLD / 2, s: 1 };
const BOT_NAMES = ['Capivara', 'Zé Canhão', 'Pão de Queijo', 'Mestre', 'Noob', 'Tatu', 'Bala', 'Rex', 'Coxinha', 'Trovão', 'Fofo', 'Sombra', 'Pipoca', 'Boss', 'Luna', 'Vortex', 'Kiko', 'Tubarão', 'Paçoca', 'Ômega', 'Jaguar', 'Mandioca', 'Bigode', 'Faísca', 'Cometa', 'Pudim', 'Gigante', 'Ninjinha', 'Brigadeiro', 'Titã', ''];
const PROFILES = {
  canhao: [1, 2, 0, 3, 6, 7, 7, 3],
  tanque: [3, 3, 1, 2, 5, 6, 5, 4],
  ram: [6, 7, 7, 0, 0, 0, 0, 6],
  veloz: [2, 2, 1, 4, 4, 5, 5, 7],
};
// Personalidades dos bots.
// range: só ataca tanques cuja pontuação fique entre range[0]× e range[1]× a dele (null = não caça ninguém)
// fear: foge de quem tem mais que fear× a pontuação dele · fleeHp: foge com a vida abaixo disso
// fight: chance de estar "a fim de briga" (sorteada a cada ~3 s) · leash: até que distância persegue
// finisher: quanto prefere alvos com pouca vida · needHurt: só ataca quem está com a vida abaixo disso
// grudge: por quantos ticks revida em quem atirou nele (mesmo fora do range)
const PERSONAS = {
  tryhard: { label: 'Tryhard', weight: 15, builds: ['canhao', 'veloz'], skill: [0.75, 1], lead: [0.8, 1], range: [0.45, 4], fear: 6, fleeHp: 0.22, fight: 0.95, leash: 1100, finisher: 250, grudge: 600, strafe: 1, dodge: 1, xpMul: 2.2 },
  casual: { label: 'Casual', weight: 35, builds: ['canhao', 'tanque', 'veloz'], skill: [0.3, 0.65], lead: [0.3, 0.7], range: [0.6, 1.7], fear: 2.5, fleeHp: 0.35, fight: 0.4, leash: 650, finisher: 120, grudge: 360, strafe: 0.5, dodge: 0.45, xpMul: 1.6 },
  farmer: { label: 'Farmer', weight: 25, builds: ['canhao', 'tanque'], skill: [0.4, 0.8], lead: [0.4, 0.8], range: null, fear: 1.3, fleeHp: 0.5, fight: 0, leash: 500, finisher: 0, grudge: 240, strafe: 0.6, dodge: 0.65, xpMul: 2.6 },
  oportunista: { label: 'Oportunista', weight: 15, builds: ['veloz', 'canhao'], skill: [0.55, 0.9], lead: [0.5, 0.9], range: [0.3, 1.4], fear: 2, fleeHp: 0.4, fight: 0.8, leash: 900, finisher: 500, needHurt: 0.6, grudge: 400, strafe: 0.8, dodge: 0.8, xpMul: 1.8 },
  ariete: { label: 'Aríete', weight: 10, builds: ['ram'], skill: [0.4, 0.8], lead: [0.3, 0.6], range: [0.4, 2.5], fear: 4, fleeHp: 0.3, fight: 0.75, leash: 800, finisher: 150, grudge: 500, strafe: 0, ram: true, dodge: 0.3, xpMul: 1.7 },
};
// dodge: o quanto desvia de projéteis vindo na direção dele · xpMul: multiplicador de XP das formas (bots evoluem mais rápido)
// maior pontuação de um jogador humano em cada zona (atualizado em zoneMaintain): usada para os bots não ficarem para trás
// O bônus só vale enquanto o bot está atrás do melhor jogador humano da mesma arena: os bots acompanham
// quem está jogando, mas não disparam na frente (sem jogador na arena = XP normal).
function botXpMul(t) {
  const top = zoneAt(t.x).top;
  if (t.score >= top) return 1;
  let m = (PERSONAS[t.persona] || PERSONAS.casual).xpMul;
  // quanto mais longe do melhor jogador, mais rápido o bot recupera o atraso (até 3× a mais)
  if (top > t.score * 1.5) m *= Math.min(3, 1 + Math.log2(top / Math.max(50, t.score)) * 0.35);
  return m;
}
// pontuação de um bot que (re)nasce na arena principal: parte são novatos, parte acompanha o melhor jogador
function botSpawnScore() {
  const top = Math.min(ZONES[0].top, scoreForLevel(85));
  if (top < 3000 || Math.random() < 0.35) return Math.pow(Math.random(), 2.5) * 8000;
  return top * (0.25 + Math.pow(Math.random(), 0.8) * 0.85);
}
function zoneBotScore(Z) { return scoreForLevel(Math.min(MAX_LEVEL, Math.round(Z.bots[0] + Math.pow(Math.random(), 1.6) * (Z.bots[1] - Z.bots[0])))); }
function pickPersona() {
  const ids = Object.keys(PERSONAS), tot = ids.reduce((a, k) => a + PERSONAS[k].weight, 0);
  let r = Math.random() * tot;
  for (const k of ids) { r -= PERSONAS[k].weight; if (r <= 0) return k; }
  return 'casual';
}

function randomSpawn(zi = 0) {
  const Z = ZONES[zi];
  for (let k = 0; k < 30; k++) {
    const x = rand(Z.x + 200, Z.x + Z.size - 200), y = rand(Z.y + 200, Z.y + Z.size - 200);
    if (!zi && inNest(x, y)) continue;
    if (PORTALS.some(P => Math.hypot(P.x - x, P.y - y) < P.r + 300)) continue;
    if (tanks.every(t => Math.hypot(t.x - x, t.y - y) > 900)) return { x, y };
  }
  return { x: rand(Z.x + 200, Z.x + 1200), y: rand(Z.y + 200, Z.y + Z.size - 200) };
}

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
  }
  get points() { return pointsForLevel(this.level) - this.stats.reduce((a, b) => a + b, 0); }
  recalc() {
    // corpo multiplica os atributos do tanque; cada nível dá +levelBoost dos atributos base (menos regeneração, recarga e as duas velocidades)
    const boost = 1 + MATCH.levelBoost * (this.level - 1), s = this.stats, c = C[this.cls], H = hullOf(this);
    const M = c.mult.map((v, i) => v * H.mult[i] * (i === 0 || i === 3 || i === 6 || i === 7 ? 1 : boost));
    const lv = growthLevel(this.level);   // tamanho/visão/lentidão param de crescer em GROWTH_MAX_LEVEL
    this.r = 22 * (1 + (lv - 1) * GROWTH_PER_LEVEL) * (c.size || 1) * H.size;
    this.maxDr = (c.maxDrones || 0) + H.drones;
    const oldMax = this.maxHp || 1;
    this.maxHp = Math.max(1, (50 + (this.level - 1) * 2 + 20 * s[1]) * M[1]);
    if (this.hp !== undefined) this.hp = Math.min(this.maxHp, this.hp * this.maxHp / oldMax);
    this.body = (0.4 + 0.3 * s[2]) * M[2];   // dano de contato por tick
    // acima de 7 (modo Sem limites), velocidades crescem pela metade: projéteis rápidos demais atravessariam os alvos sem colidir
    const soft = v => v <= STAT_MAX ? v : STAT_MAX + (v - STAT_MAX) * 0.5;
    this.bSpeed = 8 * (1 + 0.09 * soft(s[3])) * M[3];
    this.bPen = 8 * (1 + 0.45 * s[4]) * M[4];  // "vida" do projétil: quanto tempo ele sobrevive dentro do alvo
    this.bDmg = 6 * (1 + 0.25 * s[5]) * M[5];  // dano por tick enquanto o projétil está dentro do alvo
    this.reloadT = 36 / (1 + 0.15 * s[6]) / Math.max(0.05, M[6]);
    this.maxSpeed = 4.4 * (1 + 0.07 * soft(s[7])) * M[7] * Math.max(0.45, 1 - (lv - 1) * 0.0045);
    this.regen = (0.00008 + 0.00012 * s[0]) * M[0];
    this.lifesteal = c.lifesteal || 0;
    this.mass = this.r * this.r;
    this.moveDrag = moveDragFor(this.level);
  }
  addScore(v) {
    this.score += v;
    const nl = levelForScore(this.score);
    if (nl > this.level) {
      const before = upgradeOptions(this).length, hb = hullOptions(this).length;
      this.level = nl; this.recalc();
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
  let x, y;
  if (nest) { x = WORLD / 2 + rand(-NEST, NEST); y = WORLD / 2 + rand(-NEST, NEST); }
  else do { x = rand(Z.x + 60, Z.x + Z.size - 60); y = rand(Z.y + 60, Z.y + Z.size - 60); } while (!zi && inNest(x, y));
  const T = SHAPE_T[ti];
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
  const spd = t.bSpeed * b.speed * (drone ? 0.45 : 1);
  const bl = {
    id: nextId++, kind: 'bullet', type: b.type, owner: t, team: t.team, x: tipx, y: tipy,
    vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: br, dmg: t.bDmg * b.dmg,
    hp: t.bPen * b.pen * (drone ? 1.5 : 1), life: drone ? (fuse > 0 ? fuse * 60 * rand(0.9, 1.1) : Infinity) : 85 * b.life, acc: b.speed, fuse: fuse > 0,
    angle: ang, mass: br * br, color: t.color, dead: false, flash: 0, think: 0, tgt: null
  };
  bl.maxHp = bl.hp;
  bullets.push(bl);
  // recuo: impulso contrário ao tiro, proporcional à velocidade do projétil (aplicado aos poucos em tankUpdate)
  if (!drone) { const rec = b.recoil * spd * RECOIL_K; t.rpx -= c * rec; t.rpy -= s * rec; }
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
// Torretas do corpo: miram sozinhas (inimigo mais perto; sem inimigo, a forma mais perto), seguem a mira ou giram
function hullTarget(t, range) {
  let best = null, bd = range * range;
  for (const o of tanks) {
    if (o === t || o.dead || o.hp <= 0 || o.team === t.team || o.alpha < 0.3) continue;
    const dx = o.x - t.x, dy = o.y - t.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = o; }
  }
  if (best) return best;
  bd = range * range * 0.6;
  for (const o of shapes) {
    if (o.dead || o.hp <= 0) continue;
    const dx = o.x - t.x, dy = o.y - t.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = o; }
  }
  return best;
}
// cada cópia de elemento tem a própria mira (t.tAim[i]); auto = mira no alvo a partir da própria posição
// parada (sem alvo, prévias): ângulo do elemento em relação à frente do tanque
const idleAim = (sl, ang) => ang + sl.rot;
function updateHull(t) {
  const h = hullOf(t), slots = h.slots; if (!slots.length) return;
  if (!Array.isArray(t.tAim) || t.tAim.length !== slots.length) t.tAim = slots.map(sl => idleAim(sl, t.angle));
  let tgt = null;
  if (h.autoAim) {
    if (t.hTgt && (t.hTgt.dead || t.hTgt.hp <= 0)) t.hTgt = null;
    if (--t.hThink <= 0) { t.hThink = 8; t.hTgt = hullTarget(t, 560 * (C[t.cls].fov || 1) + t.r * 4); }
    tgt = t.hTgt;
  }
  const c = Math.cos(t.angle), s = Math.sin(t.angle), manual = t.fire || t.autoFire, live = t.prot <= 0;
  const ox = [], oy = [], fire = [];
  slots.forEach((sl, i) => {
    ox[i] = t.x + (sl.x * c - sl.y * s) * t.r; oy[i] = t.y + (sl.x * s + sl.y * c) * t.r;
    let want = idleAim(sl, t.angle), snap = true, f = false;
    if (sl.kind === 'turret') {
      if (sl.aim === 'auto') { snap = false; if (tgt) { want = Math.atan2(tgt.y - oy[i], tgt.x - ox[i]) + (sl.center ? sl.off : 0); f = live; } else want = t.tAim[i]; }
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
// ---------- Entrada ----------
const keys = {};
const mouse = { x: 0, y: 0, down: false, right: false };
let uiButtons = [];
// Controles de toque (preenchido por mobile.js). on = o jogador está usando a tela de toque
const TOUCH = { on: false, mx: 0, my: 0, aiming: false, ax: 1, ay: 0, amag: 0, repel: false, statsOpen: true, menuOpen: false };
// A interface (placar, atributos, evoluções…) é desenhada em escala menor em telas pequenas
let UI_U = 1;
function uiScale() { return Math.max(0.55, Math.min(1, W / 1000, H / 600)); }
function playing() { return player && !player.dead; }
// Tecla O: autodestruição (o host continua hospedando; só o tanque dele morre)
function selfDestruct(t = player) {
  if (NET.client && t === player) { NET.send({ t: 'die' }); return; }
  if (!t || t.dead) return;
  t.prot = 0; t.killer = null; t.killerName = 'Autodestruição'; t.hp = -1e9; t.selfKill = true;   // bem negativo: a regeneração do tick não salva
}
// Tecla K: sobe de nível na hora (para testar evoluções). Online, só o host e os ADMs.
function gainLevels(t, n) {
  if (NET.client && t === player) {
    if (!NET.admin) { msg('Só o host ou um ADM pode usar o ganho de XP.', '#e8cf5c'); return; }
    NET.send({ t: 'xp', n }); return;
  }
  if (!t || t.dead) return;
  const target = Math.min(MAX_LEVEL, t.level + n);
  if (target <= t.level) { notify(t, 'Nível máximo alcançado.', '#e8cf5c'); return; }
  t.addScore(scoreForLevel(target) - t.score + 1);
}
// Painel ADM (tecla L): teleporta para qualquer arena (0 = principal), sem precisar do nível. Online, só o host e os ADMs.
function adminTeleport(t, zi) {
  zi = Math.max(0, Math.min(2000, Math.floor(+zi) || 0));
  if (NET.client && t === player) {
    if (!NET.admin) { msg('Só o host ou um ADM pode teleportar.', '#e8cf5c'); return; }
    NET.send({ t: 'tp', z: zi }); return;
  }
  if (!t || t.dead) return;
  const Z = zoneById(zi);
  teleport(t, { to: zi, from: zoneIdAt(t.x) });
  notify(t, 'Teleportado: ' + (zi ? Z.name : 'Arena principal'), '#e8cf5c');
}

// ---- Atributos automáticos (M + número) ----
// M+N liga o atributo N no modo automático: todo ponto ganho vai para ele, até você desligar (M+N de novo)
// ou ele chegar ao máximo. Com vários ligados, os pontos se revezam entre eles, na ordem em que foram ligados.
// M+0 desliga todos. Vale até o fim da partida (o próximo tanque começa sem nenhum).
const STAT_AUTO = [];                        // índices dos atributos ligados, na ordem em que foram ligados
const SQ = { wait: false, sum: 0, t: 0, next: 0 };   // next = vez de quem no revezamento · online: espera o host confirmar
function toggleAutoStat(i) {
  if (!player || player.dead) return;
  const k = STAT_AUTO.indexOf(i);
  if (k >= 0) { STAT_AUTO.splice(k, 1); msg(`Automático desligado: ${STATS[i][0]}`, '#9fb3d1'); return; }
  if (player.stats[i] >= statCap()) { msg(`${STATS[i][0]} já está no máximo`, '#e8cf5c'); return; }
  STAT_AUTO.push(i);
  msg(`Automático ligado: ${STATS[i][0]} (M+${i + 1} desliga · M+0 desliga todos)`, STATS[i][1]);
}
// próximo atributo do revezamento que ainda pode subir (ou -1)
function nextAutoStat(p) {
  const cap = statCap();
  for (let k = 0; k < STAT_AUTO.length; k++) {
    const j = (SQ.next + k) % STAT_AUTO.length, i = STAT_AUTO[j];
    if (p.stats[i] < cap) { SQ.next = (j + 1) % STAT_AUTO.length; return i; }
  }
  return -1;
}
function statQueueStep(p) {
  if (!STAT_AUTO.length || !p || p.dead) return;
  if (NET.client) {
    const sum = p.stats.reduce((a, b) => a + b, 0);
    if (SQ.wait && sum <= SQ.sum && tick - SQ.t < 30) return;   // esperando o host aplicar o último
    SQ.wait = false;
    if (p.points <= 0) return;
    const i = nextAutoStat(p); if (i < 0) return;
    Object.assign(SQ, { wait: true, sum, t: tick }); p.upgradeStat(i);
    return;
  }
  while (p.points > 0) { const i = nextAutoStat(p); if (i < 0 || !p.upgradeStat(i)) break; }
}

addEventListener('keydown', e => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || paused) return;
  if (e.code === 'KeyT' && window.Editor) { Editor.open(); return; }
  if (e.code === 'KeyP' && window.Match) { Match.open(); return; }
  if (e.code === 'KeyG' && window.Generator) { Generator.open(); return; }
  if (e.code === 'KeyI' && window.EnemyEditor) { EnemyEditor.open(); return; }
  keys[e.code] = true;
  if (!playing()) return;
  if (e.code === 'KeyO' && !e.repeat) selfDestruct();
  if (e.code === 'KeyL' && !e.repeat && window.Admin) Admin.toggle();
  if (e.code === 'KeyK') gainLevels(player, e.shiftKey ? 5 : 1);
  if (e.code === 'KeyE') { player.autoFire = !player.autoFire; msg('Tiro automático: ' + (player.autoFire ? 'ON' : 'OFF')); }
  if (e.code === 'KeyC') { player.autoSpin = !player.autoSpin; msg('Giro automático: ' + (player.autoSpin ? 'ON' : 'OFF')); }
  const m = e.code.match(/^(Digit|Numpad)([0-8])$/);
  if (m && keys.KeyM) {   // M + número: liga/desliga o automático do atributo · M + 0: desliga todos
    if (e.repeat) return;
    if (m[2] === '0') { STAT_AUTO.length = 0; msg('Atributos automáticos desligados'); }
    else toggleAutoStat(+m[2] - 1);
  } else if (m && m[2] !== '0') player.upgradeStat(+m[2] - 1);
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = mouse.right = false; });
cvs.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
cvs.addEventListener('mousedown', e => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (e.button === 0) {
    const ux = mouse.x / UI_U, uy = mouse.y / UI_U;
    for (const b of uiButtons) if (ux >= b.x && ux <= b.x + b.w && uy >= b.y && uy <= b.y + b.h) { if (b.fn) b.fn(); return; }
    mouse.down = true;
  } else if (e.button === 2) mouse.right = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.right = false; });
cvs.addEventListener('contextmenu', e => e.preventDefault());

function playerInput(t) {
  if (TOUCH.on) {   // celular: joystick esquerdo move, joystick direito mira e atira
    t.ix = TOUCH.mx; t.iy = TOUCH.my;
    const reach = 120 + 380 * TOUCH.amag;        // quanto mais longe o dedo, mais longe o ponto de mira (drones vão até lá)
    t.aimX = t.x + TOUCH.ax * reach; t.aimY = t.y + TOUCH.ay * reach;
    if (!t.autoSpin && !C[t.cls].spin) t.angle = Math.atan2(TOUCH.ay, TOUCH.ax);
    t.fire = TOUCH.aiming && TOUCH.amag > 0.2;
    t.repel = TOUCH.repel;
    return;
  }
  t.ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  t.iy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const wx = cam.x + (mouse.x - W / 2) / cam.s, wy = cam.y + (mouse.y - H / 2) / cam.s;
  t.aimX = wx; t.aimY = wy;
  if (!t.autoSpin && !C[t.cls].spin) t.angle = Math.atan2(wy - t.y, wx - t.x);
  t.fire = mouse.down || !!keys.Space;
  t.repel = mouse.right;
}

// Jogador remoto (online): usa os comandos que chegaram pela rede
function remoteInput(t) {
  const n = t.net; if (!n) { t.ix = t.iy = 0; t.fire = false; return; }
  t.ix = +n.ix || 0; t.iy = +n.iy || 0;
  t.aimX = +n.ax || t.x; t.aimY = +n.ay || t.y;
  t.autoFire = !!n.af; t.autoSpin = !!n.as;
  if (!t.autoSpin && !C[t.cls].spin) t.angle = Number.isFinite(n.a) ? n.a : Math.atan2(t.aimY - t.y, t.aimX - t.x);
  t.fire = !!n.f; t.repel = !!n.r;
}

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
  const view = 850 * cls.fov * (1 + growthLevel(t.level) * FOV_PER_LEVEL * 0.8);
  const gun = mainGun(cls);
  if ((tick + t.id) % 3 === 0) { const k = P.dodge * (0.5 + ai.skill * 0.5); [ai.dodgeX, ai.dodgeY] = k > 0.05 ? botDodge(t, k) : [0, 0]; }

  if (--ai.think <= 0) {
    ai.think = 8 + (Math.random() * 10 | 0);
    // distância ideal de luta: uma boa parte do alcance real do cano principal (drones e armadilhas lutam mais perto)
    if (gun && gun.type === 'bullet') ai.pref = Math.max(260, Math.min(view * 0.7, t.bSpeed * gun.speed * 85 * gun.life * 0.5)) * (t.persona === 'tryhard' ? 0.85 : 1);
    else ai.pref = gun && gun.type === 'trap' ? 260 : 420;
    if (tick >= ai.moodT) { ai.moodT = tick + 150 + (Math.random() * 120 | 0); ai.mood = Math.random() < P.fight; }
    const myS = t.score + 300, hpF = t.hp / t.maxHp;
    let bestT = null, bestS = -1e9, thD = 1e9, nearD = 1e9, near = null; ai.threat = null;
    for (const o of tanks) {
      if (o === t || o.dead || o.alpha < 0.35 || o.prot > 0) continue;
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
    if (!chosen) {
      let bs = null, bss = -1e9;
      for (const s of shapes) {
        if (s.boss && t.level < 30) continue;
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
  const m = 250;
  if (t.x < Z.x + m) mx += 1.5; if (t.x > Z.x + Z.size - m) mx -= 1.5; if (t.y < Z.y + m) my += 1.5; if (t.y > Z.y + Z.size - m) my -= 1.5;
  t.ix = mx; t.iy = my;

  if (aimT && !aimT.dead) {
    const bs = Math.max(2, t.bSpeed * (gun ? gun.speed : 1) * (gun && gun.type === 'drone' ? 0.45 : 1));
    let ax = aimT.x, ay = aimT.y;
    const d = Math.hypot(ax - t.x, ay - t.y), tt = d / bs;
    ax += (aimT.vx || 0) * tt * ai.lead; ay += (aimT.vy || 0) * tt * ai.lead;
    const wobble = Math.sin(tick * 0.05 + t.id) * 0.12 * (1 - ai.skill);
    const want = Math.atan2(ay - t.y, ax - t.x) + wobble;
    if (!cls.spin) t.angle += angDiff(t.angle, want) * 0.3;
    t.aimX = ax; t.aimY = ay;
    t.fire = d < view * 0.9 && (cls.spin || Math.abs(angDiff(t.angle, want)) < 0.5);
  } else { t.fire = false; if (!cls.spin) t.angle += 0.01; }
}

// ---------- Atualização ----------
function tankUpdate(t) {
  const cls = C[t.cls];
  if (cls.spin || t.autoSpin) t.angle += 0.035;
  const m = Math.hypot(t.ix, t.iy); let ix = 0, iy = 0; if (m > 0.01) { ix = t.ix / m; iy = t.iy / m; }
  const drag = t.moveDrag || MOVE_DRAG, acc = t.maxSpeed * (1 - drag);   // mesma velocidade máxima; só a aceleração/frenagem fica mais lenta
  t.vx = t.vx * drag + ix * acc; t.vy = t.vy * drag + iy * acc;
  // recuo/empurrão com inércia: o impulso pendente entra aos poucos e a velocidade de recuo decai devagar
  t.kvx += t.rpx * RECOIL_RAMP; t.kvy += t.rpy * RECOIL_RAMP;
  t.rpx *= 1 - RECOIL_RAMP; t.rpy *= 1 - RECOIL_RAMP;
  t.kvx *= RECOIL_DRAG; t.kvy *= RECOIL_DRAG;
  const zi = zoneIdAt(t.x);
  t.x += t.vx + t.kvx; t.y += t.vy + t.kvy;
  const blocked = confine(t, zi);
  if (blocked && tick - (t.portalMsg || -1e9) > 150) {
    t.portalMsg = tick;
    notify(t, MAX_LEVEL < blocked.req ? `Barreira da ${blocked.name}: precisa do nível ${blocked.req} (ligue o modo Sem limites ou "Sem limite de nível")`
      : `Barreira da ${blocked.name}: precisa do nível ${blocked.req} (você está no ${t.level})`, '#ee6b5a');
  }
  const nz = zoneIdAt(t.x);
  if (nz !== t.zid) {   // mudou de arena (sem aviso na tela)
    if (t.zid !== undefined && !t.isBot) ZONES[nz].lastHuman = tick;
    t.zid = nz;
  }
  updateGuns(t);
  updateHull(t);
  if (cls.invis) {
    const active = Math.hypot(t.vx + t.kvx, t.vy + t.kvy) > 0.8 || tick - t.lastShot < 3;
    t.alpha = active ? Math.min(1, t.alpha + 0.08) : Math.max(0, t.alpha - 0.012);
  } else t.alpha = 1;
  if (t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.maxHp * t.regen * (tick - t.lastHurt > 1800 ? 4 : 1));
  if (t.prot > 0) t.prot--;
  if (t.flash > 0) t.flash--;
}

function bulletUpdate(b) {
  if (b.flash > 0) b.flash--;
  if (b.type === 'bullet') { b.x += b.vx; b.y += b.vy; }
  else if (b.type === 'trap') { b.vx *= 0.94; b.vy *= 0.94; b.x += b.vx; b.y += b.vy; b.angle += 0.01; }
  else {
    const o = b.owner;
    if (o.dead) { b.dead = true; return; }
    let tx, ty;
    if (o.fire || o.autoFire) { tx = o.aimX; ty = o.aimY; }
    else {
      if (o.E) b.tgt = null;   // drone de inimigo sem alvo: fica rodeando o dono
      else if (--b.think <= 0) {
        b.think = 15; b.tgt = null; let bd = 520;
        for (const s of shapes) { const d = Math.hypot(s.x - o.x, s.y - o.y); if (d < bd && !s.boss) { bd = d; b.tgt = s; } }
      }
      if (b.tgt && !b.tgt.dead && b.tgt.hp > 0) { tx = b.tgt.x; ty = b.tgt.y; }
      else { const a = tick * 0.025 + b.id; tx = o.x + Math.cos(a) * o.r * 3; ty = o.y + Math.sin(a) * o.r * 3; }
    }
    let dx = tx - b.x, dy = ty - b.y;
    if (o.repel) { dx = -(o.aimX - b.x); dy = -(o.aimY - b.y); }
    // inércia: aceleração menor e atrito menor = mesma velocidade máxima, mas o drone faz curvas
    // abertas, passa um pouco do alvo e volta, em vez de mudar de direção na hora
    const d = Math.hypot(dx, dy) || 1, a = (1 - DRONE_DRAG) * 0.6 * o.bSpeed * b.acc;
    b.vx = b.vx * DRONE_DRAG + dx / d * a; b.vy = b.vy * DRONE_DRAG + dy / d * a;
    const want = Math.atan2(b.vy, b.vx);
    if (Math.hypot(b.vx, b.vy) > 0.3) b.angle += angDiff(b.angle, want) * 0.2;
    b.x += b.vx; b.y += b.vy;
  }
  if (--b.life <= 0) { if (b.fuse && !b.dead) explode(b); b.dead = true; }
  const Z = zoneAt(b.x);
  if (b.x < Z.x - 200 || b.y < Z.y - 200 || b.x > Z.x + Z.size + 200 || b.y > Z.y + Z.size + 200) b.dead = true;
}
// Explosão de um drone com autodestruição: dano em área (mais forte no centro) e um empurrão
const fx = [], FX_T = 20;
function explode(b) {
  const R = b.r * 4 + 36, dmg = b.dmg * 6;
  fx.push({ x: b.x, y: b.y, r: R, t: 0, color: b.color });
  if (NET.fxNew) NET.fxNew.push([Math.round(b.x), Math.round(b.y), Math.round(R), b.owner ? b.owner.id : 0]);
  const hit = o => {
    if (o.dead || o.team === b.team || o.hp <= 0) return;
    const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy);
    if (d > R + o.r) return;
    hurt(o, dmg * (1 - 0.5 * Math.min(1, d / R)), b);
    const f = 3 * Math.min(1, b.mass / o.mass * 4), nx = d > 0 ? dx / d : 1, ny = d > 0 ? dy / d : 0;
    if (o.kind === 'tank') { if (o.prot <= 0) { o.kvx += nx * f; o.kvy += ny * f; } } else { o.vx += nx * f * 2; o.vy += ny * f * 2; }
  };
  for (const o of tanks) hit(o);
  for (const o of shapes) hit(o);
}

function shapeUpdate(s) {
  if (s.fade < 1) s.fade += 0.05;
  if (s.flash > 0) s.flash--;
  if (s.E) enemyUpdate(s);
  s.vx *= 0.92; s.vy *= 0.92;
  if (s.E) { s.x += s.vx; s.y += s.vy; } else { s.x += s.vx + Math.cos(s.drift) * 0.12; s.y += s.vy + Math.sin(s.drift) * 0.12; }
  s.drift += 0.002; s.angle += s.spin;
  const Z = ZONES[s.z || 0];
  if (s.x < Z.x + s.r) s.x = Z.x + s.r; if (s.x > Z.x + Z.size - s.r) s.x = Z.x + Z.size - s.r;
  if (s.y < Z.y + s.r) s.y = Z.y + s.r; if (s.y > Z.y + Z.size - s.r) s.y = Z.y + Z.size - s.r;
}

// ---------- Colisões ----------
const GRID = 128, grid = new Map();
// Dano por tick que 'src' causa em 'dst' enquanto estão encostados (dano contínuo).
// Um projétil causa dano a cada tick dentro do alvo e perde 'vida' (penetração) no mesmo ritmo:
// mais penetração = sobrevive mais ticks dentro do alvo = mais dano total.
function dmgFrom(src, dst) {
  if (src.kind === 'tank') return dst.kind === 'bullet' ? 8 + src.body * 3 : dst.kind === 'shape' ? src.body * 2.5 : src.body;
  if (src.kind === 'shape') return dst.kind === 'tank' ? src.touch : src.res * (dst.type === 'drone' ? 1 : PEN_RES_K); // drones ficam como antes
  if (dst.kind !== 'bullet') return src.dmg * Math.min(1, src.hp / dmgFrom(dst, src)); // último tick proporcional ao que sobrou
  return src.dmg;
}
// Empurrão que um projétil dá no alvo: proporcional ao "momento" do projétil (massa × velocidade)
function knockback(bl, tgt, nx, ny) {
  if (tgt.kind === 'bullet') return;
  const sp = Math.hypot(bl.vx, bl.vy);
  let dx = nx, dy = ny; // sem velocidade (armadilha parada): empurra pela normal do contato
  if (sp > 0.5) { dx = bl.vx / sp; dy = bl.vy / sp; }
  if (tgt.kind === 'tank') {   // tanques: como as formas (o tiro atravessa e empurra um pouco), com força fixa
    if (tgt.prot > 0) return;
    // deslocamento total ≈ TANK_KNOCK_K × massa do tiro × velocidade ÷ massa do tanque × 10 (entra suave pela inércia)
    const f = TANK_KNOCK_K * bl.mass * Math.min(Math.max(sp, 2), 30) / tgt.mass * (1 - (tgt.moveDrag || MOVE_DRAG)) / 0.1;
    tgt.vx += dx * f; tgt.vy += dy * f; return;
  }
  const f = KNOCK_K * bl.mass * Math.max(sp, 2) / tgt.mass;
  tgt.vx += dx * f; tgt.vy += dy * f;
}
function hurt(e, amount, src) {
  if (amount <= 0) return;
  if (e.kind === 'tank' && (e.prot > 0 || e.selfKill)) return;
  const k = src.kind === 'tank' ? src : src.kind === 'bullet' ? src.owner : null;
  // roubo de vida: parte do dano que acerta tanques e formas volta para quem causou
  if (k && k !== e && k.lifesteal > 0 && !k.dead && e.kind !== 'bullet' && e.hp > 0) k.hp = Math.min(k.maxHp, k.hp + Math.min(amount, e.hp) * k.lifesteal);
  e.hp -= amount; e.flash = 4;
  if (e.kind === 'tank') e.lastHurt = tick;
  e.killer = k;
  if (e.ai && k && k !== e && k.kind === 'tank') { e.ai.grudge = k; e.ai.grudgeT = tick; }   // bot lembra de quem atirou nele
  e.killerName = k && k.kind === 'tank' ? (k.name || 'um tanque sem nome') : 'um ' + ((k && k.name) || src.name || 'polígono');
}
const isPlainBullet = e => e.kind === 'bullet' && e.type === 'bullet';
function push(a, b, nx, ny, ov, k) {
  const tot = a.mass + b.mass;
  if (!isPlainBullet(a)) { const f = ov * k * b.mass / tot; a.vx -= nx * f; a.vy -= ny * f; }
  if (!isPlainBullet(b)) { const f = ov * k * a.mass / tot; b.vx += nx * f; b.vy += ny * f; }
}
function firstTouch(bl, o) { if (!bl.hit) bl.hit = new Set(); if (bl.hit.has(o.id)) return false; bl.hit.add(o.id); return true; }
function collide(a, b) {
  if (a.dead || b.dead) return;
  const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, ov = rr - d;
  if (a.team === b.team) {
    if (a.kind === 'shape' || (a.type === 'drone' && b.type === 'drone')) push(a, b, nx, ny, ov, 0.05);
    return;
  }
  const da = dmgFrom(b, a), db = dmgFrom(a, b);
  hurt(a, da, b); hurt(b, db, a);
  // o empurrão acontece uma vez por contato (o dano continua a cada tick enquanto atravessa)
  if (a.kind === 'bullet' && firstTouch(a, b)) knockback(a, b, nx, ny);
  if (b.kind === 'bullet' && firstTouch(b, a)) knockback(b, a, -nx, -ny);
  if (isPlainBullet(a) && isPlainBullet(b)) return;
  // tiro/drone atravessando um tanque: o tanque NÃO é empurrado tick a tick (só o empurrão único do knockback);
  // em troca o tanque empurra o tiro para fora (desvia) e o freia um pouco. Armadilhas continuam sendo obstáculo.
  const bt = a.kind === 'bullet' && b.kind === 'tank' ? [a, b, -1] : b.kind === 'bullet' && a.kind === 'tank' ? [b, a, 1] : null;
  if (bt && bt[0].type !== 'trap') {
    const [bl, tk, s] = bt, k = BULLET_PUSHED_K * ov * tk.mass / (tk.mass + bl.mass);
    bl.vx += s * nx * k; bl.vy += s * ny * k;   // s: aponta do tanque para o tiro
    if (bl.type === 'bullet') { bl.vx *= BULLET_DRAG_IN_TANK; bl.vy *= BULLET_DRAG_IN_TANK; }
    return;
  }
  push(a, b, nx, ny, ov, a.kind === 'tank' && b.kind === 'tank' ? 0.3 : 0.18);
}
function doCollisions() {
  grid.clear();
  const all = tanks.concat(shapes, bullets);
  for (const e of all) {
    const x0 = Math.floor((e.x - e.r) / GRID), x1 = Math.floor((e.x + e.r) / GRID);
    const y0 = Math.floor((e.y - e.r) / GRID), y1 = Math.floor((e.y + e.r) / GRID);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const k = cx * 4096 + cy; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(e);
    }
    e._s = 0;
  }
  for (const a of all) {
    const x0 = Math.floor((a.x - a.r) / GRID), x1 = Math.floor((a.x + a.r) / GRID);
    const y0 = Math.floor((a.y - a.r) / GRID), y1 = Math.floor((a.y + a.r) / GRID);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const c = grid.get(cx * 4096 + cy); if (!c) continue;
      for (const b of c) {
        if (b.id <= a.id || b._s === a.id) continue;
        b._s = a.id; collide(a, b);
      }
    }
  }
}

// Aura do corpo: dano contínuo em tudo que é inimigo dentro do raio (menos projéteis comuns) e cura própria
let auraStamp = 0;
function auraPass() {
  for (const t of tanks) {
    const h = BODIES[t.hull]; if (!h || t.dead || t.hp <= 0) continue;
    if (h.heal > 0 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.maxHp * h.heal * 0.0004);
    if (!h.auras.length) continue;
    const c = Math.cos(t.angle), s = Math.sin(t.angle);
    for (const a of h.auras) {
      const ax = t.x + (a.x * c - a.y * s) * t.r, ay = t.y + (a.x * s + a.y * c) * t.r;
      const R = t.r * a.range, dmg = a.power * t.bDmg * 0.03, st = ++auraStamp;
      const x0 = Math.floor((ax - R) / GRID), x1 = Math.floor((ax + R) / GRID), y0 = Math.floor((ay - R) / GRID), y1 = Math.floor((ay + R) / GRID);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const cell = grid.get(cx * 4096 + cy); if (!cell) continue;
        for (const e of cell) {
          if (e._au === st || e === t || e.dead || e.hp <= 0 || e.team === t.team || isPlainBullet(e)) continue;
          e._au = st;
          const dx = e.x - ax, dy = e.y - ay, rr = R + e.r;
          if (dx * dx + dy * dy < rr * rr) hurt(e, dmg, t);
        }
      }
    }
  }
}
// ---------- Mortes ----------
function killTank(t) {
  t.dead = true; dying.push({ e: t, t: 0 });
  const k = t.killer, Z = zoneAt(t.x);
  if (k && !k.dead && k.kind === 'tank') {
    k.addScore(t.score * 0.5); k.kills++;
    notify(k, 'Você destruiu ' + (t.name || 'um tanque sem nome') + '!', '#ee6b5a');
  }
  for (const b of bullets) if (b.owner === t && b.type === 'drone') b.dead = true;
  if (t === player) onPlayerDeath();
  else if (t.remote) { if (NET.onRemoteDeath) NET.onRemoteDeath(t); }
  else if (t.isBot && t.z) Z.nextBot = tick + 300 + (Math.random() * 300 | 0);   // bots das arenas renascem lá mesmo
  else if (t.isBot && BOTS_ON && tanks.filter(x => x.isBot && !x.z && x !== t && x.hp > 0).length + respawnQueue.length < MATCH.botCount)
    respawnQueue.push(tick + 180 + (Math.random() * 300 | 0));
}
function cleanup() {
  compact(shapes, s => {
    if (s.hp > 0) return true;
    s.dead = true;
    if (s.killer && !s.killer.dead && s.killer.addScore) s.killer.addScore(s.xp * (s.killer.isBot ? botXpMul(s.killer) : 1));
    dying.push({ e: s, t: 0 }); return false;
  });
  compact(bullets, b => {
    if (!b.dead && b.hp > 0) return true;
    b.dead = true; dying.push({ e: b, t: 0 }); return false;
  });
  compact(tanks, t => { if (t.hp > 0) return true; killTank(t); return false; });
  compact(dying, d => ++d.t < 12);
  compact(respawnQueue, when => { if (tick >= when) { makeBot(botSpawnScore()); return false; } return true; });
}

function update() {
  if (NET.client) { NET.clientStep(); return; }
  tick++;
  const zc = ZONES.map(() => 0), ec = ZONES.map(() => 0);   // formas e inimigos por arena
  for (const s of shapes) { const z = s.z || 0; if (s.E) ec[z] = (ec[z] || 0) + 1; else zc[z] = (zc[z] || 0) + 1; }
  spawnAcc += MATCH.spawnRate / 60;
  while (spawnAcc >= 1) { spawnAcc--; if (zc[0] < MATCH.maxShapes) { spawnShape(0); zc[0]++; } else { spawnAcc = 0; break; } }
  if (zc[0] > MATCH.maxShapes + 50 && tick % 30 === 0) { const s = shapes.find(s => !s.z && !s.killer && !s.E); if (s) { s.dead = true; compact(shapes, x => x !== s); } }
  zoneMaintain(zc, ec);
  for (const t of tanks) t.droneCount = 0;
  for (const s of shapes) if (s.E) s.droneCount = 0;
  for (const b of bullets) if (b.type === 'drone' && !b.dead) b.owner.droneCount++;
  for (const t of tanks) { if (t.isBot) botUpdate(t); else if (t.remote) remoteInput(t); else playerInput(t); tankUpdate(t); if (!t.isBot) portalCheck(t); }
  for (const s of shapes) shapeUpdate(s);
  for (const b of bullets) bulletUpdate(b);
  doCollisions();
  auraPass();
  enemyAuras();
  statQueueStep(player);
  cleanup();
  for (const m of msgs) m.t--;
  compact(msgs, m => m.t > 0);
  for (const f of fx) f.t++;
  compact(fx, f => f.t < FX_T);
  if (NET.host) NET.hostStep();
}

// ---------- Portais e arenas de nível alto ----------
// Arenas só ganham bots e formas enquanto há (ou houve nos últimos 30 s) um jogador humano lá dentro.
function zoneMaintain(zc, ec) {
  if (tick % 30) return;
  const humans = ZONES.map(() => 0); for (const Z of ZONES) Z.top = 0;
  for (const t of tanks) if (!t.isBot && !t.dead) {
    const z = zoneIdAt(t.x), Z = ZONES[z]; humans[z] = (humans[z] || 0) + 1; Z.top = Math.max(Z.top, t.score);
    if (t.x > Z.x + Z.size - 2500) zoneById(z + 1).lastHuman = tick;   // perto da barreira: a próxima arena já fica povoada (dá para ver do outro lado)
  }
  for (let i = 1; i < ZONES.length; i++) {
    const Z = ZONES[i];
    if (humans[i]) Z.lastHuman = tick;
    if (tick - Z.lastHuman > 1800) { if (Z.populated) clearZone(i); continue; }
    // formas: mesma densidade da principal × ARENA_CFG.shapes (a arena é maior, então tem mais formas)
    const maxShapes = Math.min(1500, Math.round(MATCH.maxShapes * (Z.size / WORLD) ** 2 * ARENA_CFG.shapes)), nz = zc[i] || 0, ne = ec[i] || 0;
    if (!Z.populated) {   // primeira visita: enche a arena de uma vez
      Z.populated = true; Z.nextBot = 0;
      for (let k = nz; k < maxShapes; k++) spawnShape(i);
      for (let k = ne; k < Z.enemies; k++) spawnEnemy(i);
      for (const s of shapes) if (s.z === i) s.fade = 1;
    } else {
      for (let k = 0; k < 5 && nz + k < maxShapes; k++) spawnShape(i);
      if (ne < Z.enemies && tick % 60 === 0) spawnEnemy(i);   // inimigos mortos voltam aos poucos
    }
    // hordas por atração: quem atrai inimigos demais puxa também os outros que estão em volta
    if (humans[i]) for (const t of tanks) {
      if (t.isBot || t.dead || t.hp <= 0 || zoneIdAt(t.x) !== i) continue;
      const chasers = [], near = [], R2 = Z.hordeCall * Z.hordeCall;
      for (const s of shapes) {
        if (!s.E || s.z !== i || s.hp <= 0) continue;
        if (s.tgt === t || s.angry === t) chasers.push(s);
        else if (s.spd > 0 && s.E.behavior !== 'turret' && s.E.behavior !== 'guard') {
          const dx = s.x - t.x, dy = s.y - t.y, d = dx * dx + dy * dy; if (d < R2) near.push([d, s]);
        }
      }
      if (chasers.length < Z.hordeTrigger) continue;
      // a horda se mantém: perseguidores continuam presos em você, e os mais próximos em volta entram até o máximo
      near.sort((a, b) => a[0] - b[0]);
      const join = near.slice(0, Math.max(0, Z.hordeMax - chasers.length)).map(n => n[1]);
      for (const s of [...chasers, ...join]) { s.horde = true; s.angry = t; s.angryT = Math.max(s.angryT, tick + ARENA_CFG.hordeKeep * 60 - 600); s.tgt = t; }
      if (join.length && tick - (t.hordeMsg || -1e9) > 600) {
        t.hordeMsg = tick;
        const n = chasers.length + join.length;
        notify(t, n >= 12 ? `Você atraiu inimigos demais: uma horda de ${n} está atrás de você!` : `Barulho demais! ${join.length} inimigos se juntaram à caçada`, '#ff9a3c');
      }
    }
    const want = BOTS_ON ? Z.botCount : 0;
    let have = tanks.filter(t => t.isBot && t.z === i).length;
    while (have < want && tick >= Z.nextBot) { makeBot(zoneBotScore(Z), i); have++; if (Z.nextBot) Z.nextBot = tick + 120; }
  }
}
function clearZone(i) {
  ZONES[i].populated = false;
  for (const t of tanks) if (t.isBot && t.z === i) { t.dead = true; for (const b of bullets) if (b.owner === t) b.dead = true; }
  for (const b of bullets) if (b.owner && b.owner.E && b.owner.z === i) b.dead = true;
  compact(tanks, t => !(t.isBot && t.dead));
  compact(shapes, s => s.z !== i);
}
function portalCheck(t) {
  if (t.dead) return;
  for (const P of PORTALS) {
    const dx = t.x - P.x, dy = t.y - P.y, d = Math.hypot(dx, dy);
    if (d > P.r + t.r * 0.3) continue;
    const Z = ZONES[P.to];
    if (t.level < Z.req) {   // nível baixo: o portal empurra para fora
      const nx = d > 0 ? dx / d : 1, ny = d > 0 ? dy / d : 0;
      t.x = P.x + nx * (P.r + t.r * 0.3 + 1); t.y = P.y + ny * (P.r + t.r * 0.3 + 1);
      t.kvx += nx * 3; t.kvy += ny * 3;
      if (tick - (t.portalMsg || -1e9) > 150) {
        t.portalMsg = tick;
        notify(t, MAX_LEVEL < Z.req ? `${Z.name}: precisa do nível ${Z.req} (ligue "Sem limite de nível" no editor ou o modo Sem limites)`
          : `${Z.name}: precisa do nível ${Z.req} (você está no ${t.level})`, '#e8cf5c');
      }
      return;
    }
    // precisa ficar ~0,7 s dentro do portal: um empurrão no meio da luta não teleporta ninguém
    if (t.portalIn !== P) { t.portalIn = P; t.portalT = 0; }
    if (++t.portalT >= PORTAL_CHARGE) { t.portalIn = null; teleport(t, P); }
    return;
  }
  t.portalIn = null;
}
function teleport(t, P) {
  let p;
  const back = P.to === 0 && (PORTALS.find(q => q.to === P.from) || PORTALS[0]);
  if (back) {   // volta para perto do portal daquela arena, na arena principal
    const ang = Math.atan2(WORLD / 2 - back.y, WORLD / 2 - back.x);
    p = { x: back.x + Math.cos(ang) * (back.r + 140), y: back.y + Math.sin(ang) * (back.r + 140) };
  } else p = randomSpawn(P.to);   // sem portais (arenas com barreira): um lugar livre da arena
  t.x = p.x; t.y = p.y; t.vx = t.vy = t.kvx = t.kvy = t.rpx = t.rpy = 0; t.prot = Math.max(t.prot, 180);
  for (const b of bullets) if (b.owner === t && b.type === 'drone') b.dead = true;
  if (P.to) ZONES[P.to].lastHuman = tick;
}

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
  return tanks.filter(t => zoneIdAt(t.x) === z).sort((a, b) => b.score - a.score).slice(0, 10).map(t => ({ id: t.id, name: t.name, score: t.score, x: t.x, y: t.y }));
}
function bigHexes(z = zoneIdAt(cam.x)) { return NET.client ? NET.hexes.map(([x, y, c]) => ({ x, y, color: c })) : shapes.filter(s => s.boss && (s.z || 0) === z); }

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
      ctx.beginPath(); ctx.arc(0, 0, S, 0, TAU); ctx.fillStyle = team; ctx.fill(); ctx.strokeStyle = shade(color, -0.38); ctx.stroke();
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
function drawEnemyBody(E, r, color, flash, kick, lw = Math.max(2.5, r * 0.08), ang = 0, tAim = null, hkick = null) {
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
  if (e.kind === 'tank' && e.alpha < 0.5) return;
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
  if (focus) fov = (1 + (growthLevel(focus.level) - 1) * FOV_PER_LEVEL) * C[focus.cls].fov;
  else if (!player || !player.dead) {
    if (!attractTarget || attractTarget.dead) attractTarget = tanks.slice().sort((a, b) => b.score - a.score)[0];
    focus = attractTarget;
  }
  if (focus) { cam.x = focus.x; cam.y = focus.y; }
  // no celular (inclusive em pé) a área visível é a mesma de um monitor; no PC, como antes
  const ts = (TOUCH.on ? Math.sqrt(W * H / (1800 * 1000)) : Math.max(W / 1800, H / 1000)) / fov;
  cam.s += (ts - cam.s) * 0.08;
  const s = cam.s, vw = W / 2 / s, vh = H / 2 / s;
  const x0 = cam.x - vw, x1 = cam.x + vw, y0 = cam.y - vh, y1 = cam.y + vh;
  const inView = e => e.x + e.r * 2 > x0 && e.x - e.r * 2 < x1 && e.y + e.r * 2 > y0 && e.y - e.r * 2 < y1;

  ctx.fillStyle = COL.out; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-cam.x, -cam.y);
  zoneIdAt(x1 + 10);   // garante que as arenas visíveis já existem
  for (const Z of ZONES) {   // chão e grade de cada arena visível
    const zx0 = Math.max(Z.x, x0), zx1 = Math.min(Z.x + Z.size, x1), zy0 = Math.max(Z.y, y0), zy1 = Math.min(Z.y + Z.size, y1);
    if (zx0 >= zx1 || zy0 >= zy1) continue;
    ctx.fillStyle = Z.color; ctx.fillRect(Z.x, Z.y, Z.size, Z.size);
    if (!Z.id) { ctx.fillStyle = COL.nest; ctx.fillRect(WORLD / 2 - NEST, WORLD / 2 - NEST, NEST * 2, NEST * 2); }
    ctx.strokeStyle = Z.grid; ctx.lineWidth = 1.5; ctx.beginPath();
    const g = 44;
    for (let x = Math.ceil(zx0 / g) * g; x <= zx1; x += g) { ctx.moveTo(x, zy0); ctx.lineTo(x, zy1); }
    for (let y = Math.ceil(zy0 / g) * g; y <= zy1; y += g) { ctx.moveTo(zx0, y); ctx.lineTo(zx1, y); }
    ctx.stroke();
    if (Z.id) { ctx.strokeStyle = Z.portal; ctx.globalAlpha = 0.35; ctx.lineWidth = 8; ctx.strokeRect(Z.x, Z.y, Z.size, Z.size); ctx.globalAlpha = 1; }
  }
  for (const Z of ZONES) {   // barreira na entrada de cada arena de nível
    if (!Z.id || Z.x < x0 - 300 || Z.x > x1 + 300) continue;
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
    rrect(x + 2, y + 2, Math.max(16, (w - 4) * t.score / top), 16, 8); ctx.fillStyle = player && t.id === player.id ? COL.player : COL.enemy; ctx.fill();
    text(`${t.name || 'Tanque sem nome'} - ${fmt(t.score)}`, x + w / 2, y + 10, 12);
    y += 23;
  }
}

function drawMinimap() {
  const Z = zoneAt(cam.x), size = 160, x = W - size - 16, y = H - size - 16, k = size / Z.size;
  const mx = v => x + (v - Z.x) * k, my = v => y + (v - Z.y) * k;
  ctx.fillStyle = '#0b0e15b8'; ctx.fillRect(x, y, size, size);
  if (!Z.id) { ctx.fillStyle = '#2a2440'; ctx.fillRect(mx(WORLD / 2 - NEST), my(WORLD / 2 - NEST), NEST * 2 * k, NEST * 2 * k); }
  ctx.strokeStyle = Z.id ? Z.portal : '#3a4660'; ctx.lineWidth = 2; ctx.strokeRect(x, y, size, size);
  if (Z.id) text(Z.name, x + size / 2, y - 12, 13, Z.portal);
  { const N = zoneById(Z.id + 1), lock = !playing() || player.level < N.req, a = Math.max(0, (N.y - Z.y) * k), b = Math.min(size, (N.y + N.size - Z.y) * k);   // barreira para a próxima arena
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

// ---------- Menus ----------
const $menu = document.getElementById('menu'), $death = document.getElementById('death');
const $nick = document.getElementById('nick');
$nick.value = localStorage.getItem('polytank-nick') || '';
function startGame(bonus) {
  const name = $nick.value.trim().slice(0, 16);
  localStorage.setItem('polytank-nick', name);
  player = new Tank(name, false);
  STAT_AUTO.length = 0; SQ.wait = false; SQ.next = 0;
  if (bonus > 0) { player.addScore(bonus); player.hp = player.maxHp; }
  tanks.push(player);
  playerStart = tick;
  $menu.classList.add('hidden'); $death.classList.add('hidden');
  cvs.focus();
}
document.getElementById('play').onclick = () => startGame(0);
$nick.addEventListener('keydown', e => { if (e.key === 'Enter') startGame(0); });
document.getElementById('again').onclick = () => startGame(Math.min(lastPlayerScore * 0.5, scoreForLevel(22)));
function onPlayerDeath() {
  const p = player; lastPlayerScore = p.score;
  const secs = Math.floor((tick - playerStart) / 60);
  document.getElementById('deathStats').innerHTML =
    `Destruído por: <b>${escapeHtml(p.killerName || '???')}</b><br>` +
    `Pontuação: <b>${fmt(p.score)}</b><br>Nível: <b>${p.level}</b> — ${C[p.cls].name}${BODIES[p.hull] && p.hull !== 'base' ? ' + ' + BODIES[p.hull].name : ''}<br>` +
    `Abates: <b>${p.kills}</b><br>Tempo vivo: <b>${Math.floor(secs / 60)}m ${secs % 60}s</b>`;
  setTimeout(() => $death.classList.remove('hidden'), 900);
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- Início ----------
for (let i = 0; i < MATCH.maxShapes; i++) spawnShape();
for (const s of shapes) s.fade = 1;
// Bots: liga/desliga (lembrado entre sessões). Desligar remove os bots da arena na hora.
let BOTS_ON = LOADED_MATCH && typeof LOADED_MATCH.bots === 'boolean' ? LOADED_MATCH.bots : localStorage.getItem('polytank-bots') !== '0';
function setBots(on) {
  BOTS_ON = !!on;
  localStorage.setItem('polytank-bots', BOTS_ON ? '1' : '0');
  saveMatch();
  syncBots();
}
// deixa o número de bots (vivos + esperando para renascer) igual ao configurado
function syncBots() {
  const want = BOTS_ON ? MATCH.botCount : 0;
  let have = tanks.filter(t => t.isBot && !t.z && !t.dead).length + respawnQueue.length;
  while (have > want && respawnQueue.length) { respawnQueue.pop(); have--; }
  if (have > want) {
    const extra = tanks.filter(t => t.isBot && !t.z && !t.dead).sort((a, b) => a.score - b.score).slice(0, have - want);
    for (const t of extra) { t.dead = true; for (const b of bullets) if (b.owner === t) b.dead = true; }
    compact(tanks, t => !(t.isBot && t.dead));
    have = want;
  }
  for (; have < want; have++) makeBot(Math.pow(Math.random(), 2) * 20000);
  if (!BOTS_ON) for (let i = 1; i < ZONES.length; i++) if (ZONES[i].populated) { clearZone(i); ZONES[i].lastHuman = tick; }
}
if (BOTS_ON) for (let i = 0; i < MATCH.botCount; i++) makeBot(Math.pow(Math.random(), 2) * 20000);
{
  const box = document.getElementById('botsOn');
  if (box) { box.checked = BOTS_ON; box.onchange = () => setBots(box.checked); }
}

let last = performance.now(), acc = 0, paused = false; // paused: editor aberto
function simulate(now) {
  acc += Math.min(250, now - last); last = now;
  if (paused) acc = 0;
  while (acc >= STEP) { update(); acc -= STEP; }
}
function frame(now) {
  simulate(now);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
