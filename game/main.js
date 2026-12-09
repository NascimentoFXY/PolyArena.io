'use strict';
/* game/main.js — Início: bots ligados/desligados e laço principal (simulate / frame)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Início ----------
for (let i = 0; i < MATCH.maxShapes; i++) spawnShape();
for (const s of shapes) s.fade = 1;
// Bots: liga/desliga (lembrado entre sessões). Desligar remove os bots da arena na hora.
let BOTS_ON = ENGINE && LOADED_MATCH && typeof LOADED_MATCH.bots === 'boolean' ? LOADED_MATCH.bots : localStorage.getItem('polytank-bots') !== '0';
// Quantidade de bots (menu inicial). Na engine vai para as configurações da partida (dados-salvos.js);
// no jogo publicado fica só neste navegador (a partida é congelada, mas o jogador escolhe quantos bots quer).
const BOT_COUNT_KEY = 'polytank-botcount', BOT_COUNT_MAX = 80;
if (!ENGINE && localStorage.getItem(BOT_COUNT_KEY) !== null) {
  const n = Math.round(+localStorage.getItem(BOT_COUNT_KEY));
  if (Number.isFinite(n)) MATCH.botCount = Math.min(BOT_COUNT_MAX, Math.max(0, n));
}
function setBotCount(n) {
  n = Math.round(+n); if (!Number.isFinite(n)) return;
  MATCH.botCount = Math.min(BOT_COUNT_MAX, Math.max(0, n));
  if (ENGINE) saveMatch(); else localStorage.setItem(BOT_COUNT_KEY, String(MATCH.botCount));
  syncBots();
}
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
  showBotCount();
}
function showBotCount() {   // deixa o campo do menu igual ao valor em uso (ex.: depois do "Configurar partida")
  const f = document.getElementById('botCount');
  if (f) { if (document.activeElement !== f) f.value = MATCH.botCount; f.disabled = !BOTS_ON; }
}
if (BOTS_ON) for (let i = 0; i < MATCH.botCount; i++) makeBot(Math.pow(Math.random(), 2) * 20000);
spawnDominators();   // Dominação: os 4 dominadores dos cantos
{
  const box = document.getElementById('botsOn');
  if (box) { box.checked = BOTS_ON; box.onchange = () => setBots(box.checked); }
  const f = document.getElementById('botCount');
  if (f) { f.onchange = () => { setBotCount(f.value); f.value = MATCH.botCount; }; f.addEventListener('keydown', e => e.stopPropagation()); }
  showBotCount();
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
