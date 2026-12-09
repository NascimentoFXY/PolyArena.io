'use strict';
/* game/core.js — Versão do jogo, canvas, constantes gerais (recuo, empurrão dos tiros, crescimento), atributos, cores e utilidades
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

/* =========================================================
   POLYTANK ARENA — jogo de tanques em arena (JS puro, canvas)
   ========================================================= */

// ---------- Versão do jogo ----------
// MAIOR.MENOR.CORREÇÃO — ao publicar uma atualização, suba:
//   CORREÇÃO (1.0.0 → 1.0.1) para consertos e ajustes pequenos;
//   MENOR    (1.0.1 → 1.1.0) para novidades (tanques, inimigos, recursos);
//   MAIOR    (1.1.0 → 2.0.0) para mudanças grandes que quebram saves ou o online entre versões.
const GAME_VERSION = '1.4.1';
// ENGINE = versão de criação (editores, ADM, saves no computador). O jogo publicado (pasta jogo/, gerada por
// ferramentas/gerar.py) define window.POLYTANK_GAME = true: sem editores/ADM, e tanques/inimigos/formas vêm
// congelados dos arquivos dados-*.js.
const ENGINE = !window.POLYTANK_GAME;
{ const el = document.getElementById('version'); if (el) el.textContent = 'v' + GAME_VERSION + (ENGINE ? ' · Engine' : ''); }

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
const WORLD = 5000, NEST = 1200, STEP = 1000 / 60;
// Valores medidos em gravações a 60 fps do jogo de referência (tanque base, nível 1, sem pontos; raio do tanque = 22):
//   velocidade máxima ≈ 0,2 raio/tick · atrito do movimento ≈ 0,97/tick (90% da velocidade em ~75 ticks; desliza ~5,5 raios)
//   tiro: 0,207 raio/tick (×1,86 com 7 pontos) · recarga 36 ticks (19,3 com 7 pontos) · vive ≥ 139 ticks
//   recuo: atirando sem parar o tanque anda ~0,012 raio/tick, quase igual com recarga 0 ou 7 (cada tiro empurra menos
//   quando a recarga é mais rápida) · Penetração 7: pentágono e tanque base morrem com 4 tiros (sem pontos: 22 e ~20)
// RECOIL_K: impulso de um tiro com recarga base (36 ticks); com recarga mais rápida cada tiro empurra proporcionalmente menos
// RECOIL_RAMP: fração do impulso pendente aplicada por tick (suaviza o início)
// RECOIL_DRAG: quanto da velocidade de recuo se mantém a cada tick (igual ao atrito do movimento)
// MOVE_DRAG: quanto da velocidade de movimento se mantém a cada tick (mais alto = mais inércia; a velocidade máxima não muda)
// BULLET_SPEED_MUL: velocidade dos projéteis e armadilhas (de tanques, bots e inimigos) em relação ao valor do atributo
//   (0,57: tiro base = 4,57 por tick). Drones não mudam.
// BULLET_LIFE: ticks de vida de um projétil (× 'life' do cano); o alcance é velocidade × vida
// BULLET_VS_TANK: fração do dano que projéteis e drones de TANQUES causam em tanques (tanque base morre com ~20 tiros base)
// TANK_HIT_TICK: o jogo de referência troca dano 25 vezes por segundo e o nosso 60. Entre tiro de tanque e tanque, o dano e o
//   desgaste por tick são multiplicados por 25/60: o tiro fica mais ticks dentro do tanque (penetra mais fundo) e o dano
//   total é o mesmo (tanque base: ~20 tiros base; 4 com Penetração 7)
const BULLET_SPEED_MUL = 0.57, BULLET_LIFE = 140, BULLET_VS_TANK = 0.605, TANK_HIT_TICK = 25 / 60;
// ---- Atributos por ponto (escala linear como no jogo de referência; valores base calibrados pelos vídeos) ----
// Vida: 50 + 2/nível + 20/ponto · Regeneração: 0,1% + 0,4%/ponto da vida máx. por segundo
// Dano de corpo: 5 + 1/ponto (× BODY_VS conforme o alvo) · Dano do tiro: +3/7 (≈43%) por ponto · Penetração: +75% por ponto
// Velocidade do tiro: +12% por ponto · Recarga: 15 − pontos "ticks de referência" (36 ticks → 19,2 com 7 pontos)
// Movimento: +7% por ponto
// BODY_VS: dano de corpo contra cada tipo de alvo (formas 4/6 do dano em tanques; tiros perdem 1,84 × corpo por tick)
// BULLET_VS_BULLET: fração do dano entre tiros. Na referência é 25% com tiro de 2 de vida e 7 de dano (dura ~1,14 tick de
//   referência); com a nossa vida/dano base (8 e 4,75) a mesma duração dá 0,6: dois tiros base se anulam, Penetração atravessa
// Hiper-regeneração: sem levar dano por HYPER_REGEN_AFTER ticks (30 s), regenera mais HYPER_REGEN da vida máx. por segundo
const BODY_VS = { tank: 1, shape: 4 / 6, bullet: 1.84 }, BULLET_VS_BULLET = 0.6, HYPER_REGEN_AFTER = 1800, HYPER_REGEN = 0.12;
// ---- Câmera (configure aqui) ----
// VIEW_W × VIEW_H: área do mundo visível no nível 1 (antes 1800 × 1000). Menor = tudo maior na tela.
// Com 900 × 500 o tanque inicial ocupa o dobro da tela de antes. A visão cresce com o nível (GROWTH_CFG) e a classe (fov).
// GRID_SIZE: lado de cada quadrado da grade do chão (o tanque inicial tem 44 de diâmetro = 2 quadrados)
const VIEW_W = 1500, VIEW_H = 1200, GRID_SIZE = 22;
const RECOIL_K = 0.285, RECOIL_RAMP = 0.06, RECOIL_DRAG = 0.97, MOVE_DRAG = 0.97;
// ---- Empurrão que os TIROS dão nos alvos (configure aqui) ----
// Vale para projéteis, drones e armadilhas. 0 = não empurra · 1 = força original · 0.5 = metade · 2 = o dobro
// (inclui o tranco quando o tiro bate e o empurrão enquanto ele atravessa o alvo)
const BULLET_PUSH = {
  tank: 0.8,  // tanques (jogadores e bots): ~1,7 de deslocamento por tiro base (um pouco)
  shape: 0.06,   // formas (quadrados, triângulos, pentágonos…)
  enemy: 0.08,   // inimigos das arenas
};
// força original de cada parte do empurrão (multiplicada pelos valores acima)
const SOFT_POS_K = 0.12, SOFT_VEL_K = 0.35;   // contato sem ricochete: desfaz 12% da sobreposição por tick (~26% por tick de 25 Hz) e absorve 35% da velocidade de choque por tick (os corpos afundam um pouco e se separam aos poucos)
const KNOCK_K = 0.07, TANK_KNOCK_K = 0.2, OVERLAP_PUSH_K = 0.18;
const bulletPushOf = e => e.kind === 'tank' ? BULLET_PUSH.tank : e.E ? BULLET_PUSH.enemy : BULLET_PUSH.shape;
// Tiro dentro de um tanque ou forma "quer escapar": o alvo empurra o tiro para fora, mais forte quanto mais fundo ele está.
//   BULLET_ESCAPE — força do empurrão por tipo de alvo (0 = o tiro atravessa reto)
//   BULLET_ESCAPE_ALONG — parte do empurrão que freia o tiro (a parte de lado desvia por inteiro; o tiro nunca volta para trás)
//   BULLET_DRAG_IN_TANK — freio do tiro por tick dentro de um tanque (1 = não freia)
//   BULLET_RETURN — depois de sair do alvo, o tiro gira de volta à direção do disparo (e recupera a velocidade) aos poucos:
//     fração por tick (0,07 ≈ 90% de volta em ~30 ticks; 0 = segue desviado). Nunca anda para trás em relação ao disparo.
const BULLET_ESCAPE = { tank: 0.05, shape: 0.05 }, BULLET_ESCAPE_ALONG = 0.5, BULLET_DRAG_IN_TANK = 0.97, BULLET_RETURN = 0.07, BULLET_MAX_DEFLECT = Math.PI / 4;   // desvio máximo: 45° da direção do disparo
// o tanque fica mais pesado (mais inércia) conforme sobe de nível: 0,95 no nível 1 → ~0,962 no 150 → ~0,973 no 1500
// ---- Crescimento do tanque e da câmera (configure aqui) ----
// Duas faixas: do nível 1 até 'until' (45) e acima dele (até 'maxLevel', onde tudo para de crescer).
// size*: quanto o raio cresce por nível (0.01 = +1% do tamanho inicial por nível) · fov*: quanto a visão (câmera) abre por nível
//   nível 45 = 1,44× o tamanho do nível 1; acima, com sizeHigh 0.002: nível 100 = 1,55× · 500 = 2,35×
const GROWTH_CFG = {
  until: 45, sizeLow: 0.01, fovLow: 0.004,   // até o nível 45: +1% de tamanho por nível
  sizeHigh: 0.001, fovHigh: 0.0008,           // acima do 45 (configurável)
  maxLevel: 1000,                             // para de crescer aqui (tamanho, visão e lentidão)
};
const GROWTH_MAX_LEVEL = GROWTH_CFG.maxLevel;
const growthLevel = lv => Math.min(lv || 1, GROWTH_MAX_LEVEL);
// soma por faixa: níveis até 'until' contam com o valor Low, os de cima com o High
const growthSum = (lv, low, high) => { const L = growthLevel(lv) - 1, U = GROWTH_CFG.until - 1; return Math.min(L, U) * low + Math.max(0, L - U) * high; };
const sizeMul = lv => 1 + growthSum(lv, GROWTH_CFG.sizeLow, GROWTH_CFG.sizeHigh);   // tamanho do tanque × (nível 1 = 1)
const fovMul = lv => 1 + growthSum(lv, GROWTH_CFG.fovLow, GROWTH_CFG.fovHigh);      // visão da câmera × (nível 1 = 1)
const moveDragFor = lv => MOVE_DRAG + 0.025 * (1 - 1 / (1 + Math.max(0, (lv || 1) - 1) / 150));
// Penetração: a forma tira res × K de "vida" do projétil por tick enquanto ele está dentro dela.
// O último tick dentro da forma causa dano proporcional ao que sobrou do projétil.
// PEN_RES_K_SHAPE (polígonos): com o tiro base (dano 4,75 e 8 de vida, tanque sem pontos e multiplicadores 1):
//   quadrado = 2 tiros · triângulo = 5 · pentágono = 22. Com Penetração o tiro sobra e atravessa.
// PEN_RES_K (inimigos das arenas): mais baixo; ajustado junto com o dano base para o tempo das arenas não mudar.
const PEN_RES_K = 0.3, PEN_RES_K_SHAPE = 0.58;
const DRONE_DRAG = 0.955;   // atrito dos drones por tick (mais perto de 1 = mais inércia)
// Bônus de nível COMPOSTO: cada nível multiplica os atributos base (vida, dano de corpo, penetração, dano) por (1 + crescimento).
// 0,007 (+0,7%/nível) ≈ dobra a cada 100 níveis: nv 100 = 2× · 200 = 4× · 500 = 32× · 1000 = 1024×.
// Ajustável em "Configurar partida" (MATCH.levelGrowth); este é o padrão.
const LEVEL_GROWTH_DEFAULT = 0.007;
const levelGrowth = () => typeof MATCH !== 'undefined' && Number.isFinite(MATCH.levelGrowth) ? MATCH.levelGrowth : LEVEL_GROWTH_DEFAULT;
const levelBonus = (lv, g = levelGrowth()) => Math.min(1e15, Math.pow(1 + g, Math.max(0, (lv || 1) - 1)));
const BASE_MAX_LEVEL = 120, UNCAPPED_MAX_LEVEL = 10000;
let MAX_LEVEL = BASE_MAX_LEVEL;
const STAT_MAX = 7;
// Modo "Sem limites" (Configurar partida): atributos sem teto, pontos sem teto e nível até UNCAPPED_MAX_LEVEL
const unlimited = () => MATCH.mode === 'unlimited';
function statCap() { return unlimited() ? Infinity : STAT_MAX; }
// ---------- Modos de jogo (escolhidos ao entrar na partida; veja game/modes.js) ----------
// cap: nível máximo · arenas: as arenas de nível (à direita) ficam abertas · teams: 2 times (Azul × Vermelho)
// invite: dá para convidar jogadores para o seu time · dom: Dominação (4 dominadores nos cantos do mapa)
// levelGap: tanques com essa diferença de nível (ou mais) não se machucam — o forte não mata o fraco (0 = desligado)
const GAME_MODES = {
  padrao: { name: 'Padrão', desc: 'Todos contra todos, até o nível 45. Sem arenas.', cap: 45 },
  arena: { name: 'Modo Arena', desc: 'Todos contra todos, até o nível 10000, com as arenas de nível.', cap: UNCAPPED_MAX_LEVEL, arenas: true, levelGap: 50 },
  arena_times: { name: 'Arena com Times', desc: 'Azul × Vermelho, até o nível 10000, com as arenas. Convide jogadores para o seu time (Y).', cap: UNCAPPED_MAX_LEVEL, arenas: true, teams: true, invite: true, levelGap: 50 },
  padrao_times: { name: 'Padrão com Times', desc: 'Azul × Vermelho, até o nível 45. Cada time nasce na sua base.', cap: 45, teams: true },
  dominacao: { name: 'Dominação com Times', desc: 'Azul × Vermelho, até o nível 45. Vence quem dominar as 4 torretas dos cantos do mapa.', cap: 45, teams: true, dom: true },
};
let GAME_MODE = GAME_MODES[localStorage.getItem('polytank-mode')] ? localStorage.getItem('polytank-mode') : 'padrao';
const MODE = () => GAME_MODES[GAME_MODE] || GAME_MODES.padrao;
function levelCap() { return MODE().cap; }
// times (números negativos: nunca coincidem com o id de um tanque, que é o "time" de cada um no todos contra todos)
const TEAM_BLUE = -1, TEAM_RED = -2, TEAM_NEUTRAL = -3;
const TEAMS = { [TEAM_BLUE]: { name: 'Azul', color: '#3db4e6' }, [TEAM_RED]: { name: 'Vermelho', color: '#ee6b5a' }, [TEAM_NEUTRAL]: { name: 'Neutro', color: '#a3abb8' } };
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
