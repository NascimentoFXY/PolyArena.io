'use strict';
/* game/main.js — Início: bots ligados/desligados e laço principal (simulate / frame)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Início ----------
for (let i = 0; i < MATCH.maxShapes; i++) spawnShape();
for (const s of shapes) s.fade = 1;
// Bots: liga/desliga (lembrado entre sessões). Desligar remove os bots da arena na hora.
let BOTS_ON = ENGINE && LOADED_MATCH && typeof LOADED_MATCH.bots === 'boolean' ? LOADED_MATCH.bots : localStorage.getItem('polytank-bots') !== '0';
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
