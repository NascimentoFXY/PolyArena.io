'use strict';
/* game/saves.js — Dados salvos: localStorage + dados-salvos.js, carregamento dos tanques e configurações
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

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
