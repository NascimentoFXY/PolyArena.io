'use strict';
/* game/state.js — Configuração da partida (MATCH), estado do jogo (listas, câmera), perfis dos bots e spawn
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

const MATCH_KEY = 'polytank-match-v1';
const MATCH = { maxShapes: 480, spawnRate: 20, botCount: 14, mode: 'normal', levelGrowth: LEVEL_GROWTH_DEFAULT, enemiesOn: true };   // enemiesOn: false = arenas sem inimigos   // levelGrowth: bônus composto por nível (veja levelBonus em core.js)   // spawnRate = formas por segundo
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
  if (!NET.client && Array.isArray(m.enemies)) compact(shapes, s => !s.E);   // inimigos no mapa renascem com o modelo novo
  MATCH.enemiesOn = m.enemiesOn !== false;
  if (!MATCH.enemiesOn && !NET.client) compact(shapes, s => !s.E);   // inimigos desligados: some com os que estão no mapa
  // (o antigo levelBoost, que era linear, é ignorado: 0,05 linear viraria um composto exagerado)
  const g0 = MATCH.levelGrowth;
  MATCH.levelGrowth = Math.min(0.05, Math.max(0, Number.isFinite(+m.levelGrowth) && m.levelGrowth !== null && m.levelGrowth !== '' ? +m.levelGrowth : LEVEL_GROWTH_DEFAULT));
  if (MATCH.levelGrowth !== g0) { refreshZones(); if (!NET.client) compact(shapes, s => !s.E); }   // arenas recalculadas; inimigos renascem com a força nova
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
function matchData() { return { mode: MATCH.mode, maxShapes: MATCH.maxShapes, spawnRate: MATCH.spawnRate, botCount: MATCH.botCount, levelGrowth: MATCH.levelGrowth, enemiesOn: MATCH.enemiesOn, enemies: JSON.parse(JSON.stringify(ENEMY_T)), shapes: SHAPE_T.map(t => ({ ...t })) }; }
// os inimigos não vão junto: ficam em dados-inimigos.js (saveEnemies)
function saveMatch() { const d = { ...matchData(), bots: BOTS_ON }; delete d.enemies; persist('match', MATCH_KEY, d); }
const ENEMIES_KEY = 'polytank-enemies-v1';
function saveEnemies(keepTime) { persist('enemies', ENEMIES_KEY, { enemies: JSON.parse(JSON.stringify(ENEMY_T)) }, keepTime); }

// ---------- Estado ----------
let nextId = 1, tick = 0, spawnAcc = 0;
const tanks = [], bullets = [], shapes = [], dying = [], respawnQueue = [], msgs = [];
let player = null, playerStart = 0, lastPlayerScore = 0;
// Modo online (preenchido por net.js): host roda a simulação; cliente só desenha o que recebe
const NET = { host: false, client: false, lb: [], hexes: [] };
const LOCAL_MATCH = ENGINE ? readLocal(MATCH_KEY) : null;   // jogo publicado: partida congelada do arquivo
const LOADED_MATCH = newest(LOCAL_MATCH, FILE_SAVE.match);
applyMatch(LOADED_MATCH && { ...LOADED_MATCH, enemies: undefined });
SAVE_AT.match = (LOADED_MATCH && LOADED_MATCH.savedAt) || 0;
adoptFile(MATCH_KEY, LOCAL_MATCH, FILE_SAVE.match, LOADED_MATCH);
// ---------- Inimigos: TODOS ficam em dados-inimigos.js (window.POLYTANK_ENEMIES) ----------
// Não há inimigo "padrão" no código. Como nos tanques: o navegador guarda uma cópia e vale a mais recente.
// Saves antigos (inimigos dentro das configurações da partida) são lidos uma vez e passam para o arquivo novo.
const oldEnemies = o => o && Array.isArray(o.enemies) ? { enemies: o.enemies, savedAt: o.savedAt || 0 } : null;
const ENEMIES_FILE = (window.POLYTANK_ENEMIES && typeof window.POLYTANK_ENEMIES === 'object') ? window.POLYTANK_ENEMIES : oldEnemies(FILE_SAVE.match);
const LOCAL_ENEMIES = ENGINE ? readLocal(ENEMIES_KEY) || oldEnemies(LOCAL_MATCH) : null;
const LOADED_ENEMIES = newest(LOCAL_ENEMIES, ENEMIES_FILE);
ENEMY_T.length = 0;
for (const o of (LOADED_ENEMIES && Array.isArray(LOADED_ENEMIES.enemies) ? LOADED_ENEMIES.enemies : [])) ENEMY_T.push(normalizeEnemy(o));
SAVE_AT.enemies = (LOADED_ENEMIES && LOADED_ENEMIES.savedAt) || 0;
if (readLocal(ENEMIES_KEY)) adoptFile(ENEMIES_KEY, LOCAL_ENEMIES, ENEMIES_FILE, LOADED_ENEMIES);
// dados-inimigos.js ainda não existe (ou o navegador tem uma versão mais nova): manda para o arquivo, sem mudar a data
if (LOADED_ENEMIES && LOADED_ENEMIES !== window.POLYTANK_ENEMIES) saveEnemies(LOADED_ENEMIES.savedAt || 1);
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

// Nada nasce em cima de um jogador: tanques, formas e inimigos novos ficam a pelo menos SPAWN_CLEAR
// (além dos raios) de qualquer tanque controlado por gente (o jogador local e os do online).
const SPAWN_CLEAR = 250;
function nearHuman(x, y, r = 0, zi = null, gap = SPAWN_CLEAR) {
  for (const t of tanks) {
    if (t.isBot || t.dead || (zi !== null && zoneOf(t) !== zi)) continue;
    if (Math.hypot(t.x - x, t.y - y) < (t.r || 0) + r + gap) return true;
  }
  return false;
}
function randomSpawn(zi = 0) {
  const Z = ZONES[zi];
  let best = null, bestD = -1;
  for (let k = 0; k < 40; k++) {
    const x = rand(Z.x + 200, Z.x + Z.size - 200), y = rand(Z.y + 200, Z.y + Z.size - 200);
    if (!zi && inNest(x, y)) continue;
    if (PORTALS.some(P => Math.hypot(P.x - x, P.y - y) < P.r + 300)) continue;
    let d = Infinity; for (const t of tanks) if (!t.dead) d = Math.min(d, Math.hypot(t.x - x, t.y - y));
    if (d > 900) return { x, y };
    if (d > bestD && !nearHuman(x, y, 60, zi)) { best = { x, y }; bestD = d; }   // sem lugar ideal: o mais longe de todos
  }
  if (best) return best;
  for (let k = 0; k < 40; k++) {   // arena lotada: ao menos longe dos jogadores
    const x = rand(Z.x + 200, Z.x + Z.size - 200), y = rand(Z.y + 200, Z.y + Z.size - 200);
    if (!nearHuman(x, y, 60, zi)) return { x, y };
  }
  return { x: rand(Z.x + 200, Z.x + 1200), y: rand(Z.y + 200, Z.y + Z.size - 200) };
}
