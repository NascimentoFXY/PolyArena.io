'use strict';
/* game/arenas.js — Arenas de nível (ARENA_CFG), zonas e curva de XP / níveis
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Arenas de nível (infinitas, à direita da arena principal) ----------
// Cada arena encosta na anterior, separada por uma BARREIRA: só atravessa quem tem o nível pedido
// (voltar para a esquerda é sempre livre). Cada arena é maior, com formas mais duras e que dão mais XP,
// e tem INIMIGOS (não são tanques; veja ENEMY_T / editor de inimigos), que ficam mais fortes a cada arena.
// As arenas são criadas sob demanda (zoneById), então não há fim.
// ---- Arenas (configure aqui) ---- i = número da arena (1 = primeira à direita da principal)
const ARENA_CFG = {
  // ---- RITMO: uma arena a cada 'levelsPerArena' níveis (100, 200, 300…) ----
  levelsPerArena: 100,
  req: i => ARENA_CFG.levelsPerArena * i,                  // nível para atravessar a barreira
  // conteúdo (tamanho da arena, raros, hordas,
  // tamanho/velocidade/atenção dos inimigos) equivale ao da antiga arena 3·i: Arena 1 = antiga 3 · Arena 5 = antiga 15
  oldIdx: i => 3 * i,
  // ---- FORÇA: os inimigos (e as formas) de uma arena são 'enemyPower' vezes o bônus de nível do tanque no nível
  // de desbloqueio dela (levelBonus em core.js: composto, ajustável em "Configurar partida").
  // Com +0,7%/nível o tanque dobra a cada 100 níveis: chega na arena seguinte com a força dos inimigos da anterior.
  // Arena 1 (nv 100): 2 × 2 = 4× · Arena 2 (200): 8× · Arena 5 (500): 64× · Arena 10 (1000): 2048×
  enemyPower: 3,
  power: i => ARENA_CFG.enemyPower * levelBonus(ARENA_CFG.req(i)),
  size: i => WORLD * Math.min(2, 1 + 0.1 * ARENA_CFG.oldIdx(i)),   // lado da arena (cresce até 2× a principal)
  // ---- XP: cada arena cobre 100 níveis, que custam muito XP (100→200 ≈ 9,9 milhões; 500→600 ≈ 346 milhões).
  // O XP acompanha o XP que falta até a próxima arena, para cada arena levar mais ou menos o mesmo tempo.
  // Calibrado pela antiga Arena 1 (~5 min, 16,7 mil XP, inimigos 1× contra um tanque de bônus 2,45×):
  // aqui os inimigos têm 2× o bônus do tanque, então morrem ~4,9× mais devagar — o XP compensa isso.
  // xpScale: aumente para arenas mais rápidas (2 = metade do tempo), diminua para mais lentas.
  xpScale: 0.1,
  xpNeed: i => Math.max(1, scoreForLevel(ARENA_CFG.req(i + 1)) - scoreForLevel(ARENA_CFG.req(i))),
  xpMul: i => ARENA_CFG.xpScale * 0.15 * ARENA_CFG.xpNeed(i) / 16678 * 2.45 * ARENA_CFG.enemyPower,
  xp: i => ARENA_CFG.xpMul(i),                             // XP das formas (×)
  hp: i => ARENA_CFG.power(i),                             // vida das formas (×)
  shapes: 0.6,                                             // densidade de formas (× a da arena principal)
  bots: i => 10,                                           // tanques-bot na arena
  // ---- inimigos: multiplicadores sobre os valores do editor de inimigos ----
  enemyHp: i => ARENA_CFG.power(i),                        // vida
  enemyDmg: i => ARENA_CFG.power(i),                       // dano dos tiros (e das auras)
  enemyPen: i => ARENA_CFG.power(i),                       // penetração dos tiros (acompanha o corpo do tanque)
  enemySize: i => Math.min(2.5, 1 + 0.08 * (ARENA_CFG.oldIdx(i) - 1)),   // tamanho (Arena 1 = 1,16× · 2 = 1,4×; para em 2,5×)
  enemySpeed: i => Math.min(1.4, 1 + 0.03 * (ARENA_CFG.oldIdx(i) - 1)),  // velocidade de movimento
  enemyBSpeed: i => Math.min(1.8, 1 + 0.04 * (ARENA_CFG.oldIdx(i) - 1)), // velocidade dos tiros e drones (Arena 1 = 1,08× · 5 = 1,56×; para em 1,8×: mais rápido atravessaria os alvos)
  enemyBody: i => ARENA_CFG.power(i),                      // dano de corpo: dano ao encostar no tanque (separado do dano dos tiros)
  enemyXp: i => +ARENA_CFG.xpMul(i).toFixed(3),            // XP ao destruir
  enemyAggro: i => Math.min(2.5, 1 + 0.1 * (ARENA_CFG.oldIdx(i) - 1)),   // distância em que notam um tanque
  enemies: i => 120,                    // inimigos espalhados pela arena ao mesmo tempo
  safeEntry: 0.2,                       // faixa da entrada (à esquerda) onde inimigos não nascem: 0,2 = o primeiro 1/5 da arena
  rarePow: i => Math.max(0.3, 1 - 0.07 * (ARENA_CFG.oldIdx(i) - 1)),
  // ---- hordas: NÃO aparecem do nada. Quando você atrai inimigos demais (muitos perseguindo você ao mesmo tempo),
  // os outros inimigos em volta ouvem a confusão e vêm juntos, formando uma horda que te segue enquanto for grande ----
  chaseKeep: 1.8,                                          // inimigo que te notou só desiste quando você abre 1,8× a distância em que ele nota
  hordeTrigger: i => Math.max(3, 5 - Math.floor((ARENA_CFG.oldIdx(i) - 1) / 3)), // perseguidores para virar horda (5 nas Arenas 1–3, 4 nas 4–6, 3 a partir da 7)
  hordeCall: i => 1400 + 150 * ARENA_CFG.oldIdx(i),                          // distância (de você) de onde os outros inimigos vêm se juntar
  hordeMax: i => 8 + 6 * ARENA_CFG.oldIdx(i),                                // tamanho máximo da horda (perseguidores + chamados)
  hordeKeep: 20,                                           // segundos que a horda continua te caçando depois de diminuir
};
const ARENA_COLORS = ['#22262f', '#1f2a2a', '#2a2330', '#2a2622', '#1f2433', '#2b2027', '#22291f', '#262236'];
const ARENA_ACCENT = ['#9fe7b5', '#5ad1e0', '#b07cff', '#f2c84b', '#4fb3ff', '#ff7a9a', '#8de05a', '#ff9a3c'];
const ZONES = [];
// multiplicadores dos inimigos na arena i
// 'from' ("Aparece a partir da arena" no editor) é o número da arena de verdade: from 2 = só da Arena 2 em diante
const enemyWeight = (E, i) => E.w > 0 && E.from <= Math.max(1, i) ? Math.pow(E.w, ARENA_CFG.rarePow(Math.max(1, i))) : 0;   // peso real no sorteio da arena i
const enemyMul = i => ({ hp: ARENA_CFG.enemyHp(i), dmg: ARENA_CFG.enemyDmg(i), pen: ARENA_CFG.enemyPen(i), size: ARENA_CFG.enemySize(i), speed: ARENA_CFG.enemySpeed(i), xp: ARENA_CFG.enemyXp(i), aggro: ARENA_CFG.enemyAggro(i),
  bspeed: ARENA_CFG.enemyBSpeed(i), body: ARENA_CFG.enemyBody(i) });
function makeZone(i) {
  if (i === 0) return { id: 0, name: 'Arena principal', req: 1, xp: 1, hp: 1, e: enemyMul(1), x: 0, y: 0, size: WORLD, color: COL.bg, grid: COL.grid, portal: '#9fe7b5',
    lastHuman: -1e9, populated: false, nextBot: 0, top: 0 };
  const P = ZONES[i - 1], size = Math.round(ARENA_CFG.size(i)), req = Math.round(ARENA_CFG.req(i)), c = ARENA_COLORS[(i - 1) % ARENA_COLORS.length];
  return { id: i, name: 'Arena ' + i, req, xp: +ARENA_CFG.xp(i).toFixed(1), hp: ARENA_CFG.hp(i), e: enemyMul(i), enemies: ARENA_CFG.enemies(i),
    hordeTrigger: ARENA_CFG.hordeTrigger(i), hordeCall: ARENA_CFG.hordeCall(i), hordeMax: ARENA_CFG.hordeMax(i),
    x: P.x + P.size, y: WORLD / 2 - size / 2, size, color: c, grid: shade(c, 0.12), portal: ARENA_ACCENT[(i - 1) % ARENA_ACCENT.length],
    bots: [req, req + Math.round(ARENA_CFG.levelsPerArena / 2)], botCount: ARENA_CFG.bots(i), lastHuman: -1e9, populated: false, nextBot: 0, top: 0 };
}
// arena i (criada na hora se ainda não existe)
// recalcula força/XP das arenas já criadas (ex.: o bônus por nível mudou em "Configurar partida")
function refreshZones() {
  for (const Z of ZONES) if (Z.id > 0) { Z.e = enemyMul(Z.id); Z.hp = ARENA_CFG.hp(Z.id); Z.xp = +ARENA_CFG.xp(Z.id).toFixed(1); }
}
function zoneById(i) { i = Math.max(0, Math.min(2000, i | 0)); while (ZONES.length <= i) ZONES.push(makeZone(ZONES.length)); return ZONES[i]; }
function zoneIdAt(x) {
  if (x < WORLD) return 0;
  while (x >= ZONES[ZONES.length - 1].x + ZONES[ZONES.length - 1].size && ZONES.length < 2000) zoneById(ZONES.length);
  let lo = 1, hi = ZONES.length - 1;   // busca binária pela arena que contém x
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ZONES[m].x <= x) lo = m; else hi = m - 1; }
  return lo;
}
const zoneAt = x => ZONES[zoneIdAt(x)];
// a barreira separa tudo: ninguém vê, mira ou acerta o que está em outra arena
const zoneOf = e => e.kind === 'shape' && e.z !== undefined ? e.z : zoneIdAt(e.x);
// mantém o tanque dentro da arena: atravessa a barreira da direita com nível suficiente e volta pela esquerda.
// Devolve a arena bloqueada que ele tentou atravessar (para o aviso), ou null.
// Parede sem quique: o tanque para nela (só perde a velocidade que ia contra a parede).
// Bloqueado à direita, fica em R − 0,5: x = R já é o começo da próxima arena (zoneIdAt), e no tick seguinte ele estaria lá dentro.
function confine(t, zi) {
  const Z = ZONES[zi], L = Z.x, R = Z.x + Z.size;
  let blocked = null;
  if (t.x > R) {
    const N = zoneById(zi + 1);
    if (t.isBot || !MODE().arenas || t.level < N.req || t.y < N.y || t.y > N.y + N.size) { t.x = R - 0.5; t.vx = Math.min(0, t.vx); t.kvx = Math.min(0, t.kvx); t.rpx = Math.min(0, t.rpx); if (!t.isBot && t.level < N.req) blocked = N; }
  } else if (t.x < L) {
    const P = zi > 0 ? ZONES[zi - 1] : null;
    if (!P || t.isBot || t.y < P.y || t.y > P.y + P.size) { t.x = L; t.vx = Math.max(0, t.vx); t.kvx = Math.max(0, t.kvx); t.rpx = Math.max(0, t.rpx); }
  }
  const Z2 = zoneAt(t.x), T = Z2.y, Bm = Z2.y + Z2.size;
  if (t.y < T) { t.y = T; t.vy = Math.max(0, t.vy); t.kvy = Math.max(0, t.kvy); t.rpy = Math.max(0, t.rpy); }
  if (t.y > Bm) { t.y = Bm; t.vy = Math.min(0, t.vy); t.kvy = Math.min(0, t.kvy); t.rpy = Math.min(0, t.rpy); }
  return blocked;
}
// (portais antigos: não há mais nenhum, as arenas são atravessadas pela barreira)
const PORTAL_R = 110, PORTAL_CHARGE = 40, PORTALS = [];
// ---------- Níveis ----------
// ---- Curva de XP (configure aqui) ----
// cost(l) = XP para ir do nível l ao l+1. Curva progressiva em três partes:
//  1) níveis 1–31: base · l^pow · growth^(l−1) — começa barato (4 XP do 1 ao 2, 9 do 2 ao 3) e acelera;
//  2) a partir do nível 'capLevel' (31) o fator growth^… para de crescer: o custo segue subindo, mas devagar,
//     para os níveis finais não ficarem exponenciais demais (XP total: nv 15 ≈ 800 · nv 30 ≈ 6,9 mil · nv 45 = 23.536);
//  3) do nível 'expFrom' (45) ao 'tailFrom' (120): exponencial, cada nível custa ×'expGrowth' (1,05) o anterior;
//  4) a partir do nível 'tailFrom' (120) o custo cresce como um polinômio (l² e l³), seguindo de onde a exponencial parou.
//     XP total: nv 60 ≈ 53 mil · nv 90 ≈ 240 mil · nv 120 ≈ 1,06 milhão · nv 200 ≈ 10 milhões · nv 300 ≈ 48 milhões.
// 'maxCost' limita o custo de UM nível (Infinity = sem limite).
const LEVEL_CFG = {
  base: 4, pow: 1.033, growth: 1.0654, capLevel: 31,
  expFrom: 45, expGrowth: 1.05,
  tailFrom: 120, tail: l => 50 * l + 2 * l ** 2 + 0.03 * l ** 3,
  early: l => Math.round(LEVEL_CFG.base * l ** LEVEL_CFG.pow * LEVEL_CFG.growth ** (Math.min(l, LEVEL_CFG.capLevel) - 1)),
  exp: l => LEVEL_CFG.early(LEVEL_CFG.expFrom) * LEVEL_CFG.expGrowth ** (l - LEVEL_CFG.expFrom),
  cost: l => l < LEVEL_CFG.expFrom ? LEVEL_CFG.early(l)
    : l < LEVEL_CFG.tailFrom ? LEVEL_CFG.exp(l)
    : LEVEL_CFG.exp(LEVEL_CFG.tailFrom) * LEVEL_CFG.tail(l) / LEVEL_CFG.tail(LEVEL_CFG.tailFrom),
  maxCost: Infinity,
};
// ---- Morte (configure aqui) ----
// Ao renascer o tanque volta com uma parte do nível que tinha (arredondado para baixo), com o XP no piso
// daquele nível e os pontos de atributo correspondentes para distribuir de novo.
const DEATH_CFG = {
  keep: 0.5,          // fração do nível mantida (0,5 = metade)
  minLevel: 1,        // nunca renasce abaixo disto
  maxLevel: Infinity, // nem acima disto (ex.: 45 para não pular arenas ao renascer)
};
function respawnLevel(lastScore) {
  const L = levelForScore(lastScore || 0);
  return Math.max(1, DEATH_CFG.minLevel, Math.min(DEATH_CFG.maxLevel, Math.floor(L * DEATH_CFG.keep)));
}
const respawnScore = lastScore => scoreForLevel(respawnLevel(lastScore));
// tabela com o XP total de cada nível (calculada uma vez; recalcule com rebuildLevelTable() se mudar LEVEL_CFG)
let LEVEL_TOTAL = null;
function rebuildLevelTable() {
  const n = UNCAPPED_MAX_LEVEL + 2, T = new Float64Array(n);
  for (let l = 2; l < n; l++) T[l] = T[l - 1] + Math.round(Math.min(Math.max(1, LEVEL_CFG.cost(l - 1)), LEVEL_CFG.maxCost));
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
zoneById(1);   // no fim do arquivo: o XP das arenas usa a curva de níveis (LEVEL_CFG) definida acima
