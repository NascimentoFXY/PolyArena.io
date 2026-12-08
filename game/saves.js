'use strict';
/* game/saves.js — Dados salvos: localStorage + dados-tanques.js (tanques) + dados-salvos.js (configurações)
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
const SAVE_AT = { tanks: 0, match: 0, enemies: 0 };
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
  if (!ENGINE && kind !== 'match') return;   // jogo publicado: tanques e inimigos são só os dos arquivos
  data.savedAt = keepTime || Date.now();
  SAVE_AT[kind] = data.savedAt;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { }
  DISK.pending[kind] = data;
  if (DISK.send) DISK.send();
}
// ---------- Tanques e corpos: TODOS ficam em dados-tanques.js ----------
// Não há tanque "padrão" no código: o jogo lê a lista inteira de dados-tanques.js (window.POLYTANK_TANKS),
// e o editor grava nela (pelo server.py). O navegador guarda uma cópia (localStorage) para quando o
// servidor está desligado; ao abrir, vale a mais recente das duas — e a do navegador volta para o arquivo.
// Saves antigos: se dados-tanques.js ainda não existe, os tanques vêm do dados-salvos.js (formato anterior).
const TANKS_FILE = (window.POLYTANK_TANKS && typeof window.POLYTANK_TANKS === 'object') ? window.POLYTANK_TANKS
  : (FILE_SAVE.tanks && typeof FILE_SAVE.tanks === 'object') ? FILE_SAVE.tanks : null;
function saveClasses(keepTime) {
  persist('tanks', STORE_KEY, JSON.parse(JSON.stringify({ uncapped: SETTINGS.uncapped, classes: C, bodies: BODIES }, (k, v) => k === 'up' ? undefined : v)), keepTime);
}
const LOCAL_TANKS = ENGINE ? readLocal(STORE_KEY) : null;   // como estava neste navegador ao abrir (antes de qualquer regravação)
const LOADED_TANKS = newest(LOCAL_TANKS, TANKS_FILE);
SAVE_AT.tanks = (LOADED_TANKS && LOADED_TANKS.savedAt) || 0;
adoptFile(STORE_KEY, LOCAL_TANKS, TANKS_FILE, LOADED_TANKS);
try { applyClasses((LOADED_TANKS && LOADED_TANKS.classes) || {}); SETTINGS.uncapped = !!(LOADED_TANKS && LOADED_TANKS.uncapped); } catch (e) { applyClasses({}); }
try { applyBodies((LOADED_TANKS && LOADED_TANKS.bodies) || {}); } catch (e) { applyBodies({}); }
MAX_LEVEL = SETTINGS.uncapped ? UNCAPPED_MAX_LEVEL : BASE_MAX_LEVEL;
// dados-tanques.js ainda não existe (ou o navegador tem uma versão mais nova): manda para o arquivo, sem mudar a data
if (LOADED_TANKS && (!window.POLYTANK_TANKS || LOADED_TANKS !== window.POLYTANK_TANKS)) saveClasses(LOADED_TANKS.savedAt || 1);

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
