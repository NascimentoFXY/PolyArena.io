'use strict';
/* game/menu.js — Menus (início e morte)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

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
document.getElementById('again').onclick = () => startGame(respawnScore(lastPlayerScore));   // renasce com metade do nível (DEATH_CFG)
function onPlayerDeath() {
  const p = player; lastPlayerScore = p.score;
  const secs = Math.floor((tick - playerStart) / 60);
  document.getElementById('deathStats').innerHTML =
    `Destruído por: <b>${escapeHtml(p.killerName || '???')}</b><br>` +
    `Pontuação: <b>${fmt(p.score)}</b><br>Nível: <b>${p.level}</b> — ${C[p.cls].name}${BODIES[p.hull] && p.hull !== 'base' ? ' + ' + BODIES[p.hull].name : ''}<br>` +
    `Abates: <b>${p.kills}</b><br>Renasce no nível: <b>${respawnLevel(p.score)}</b><br>Tempo vivo: <b>${Math.floor(secs / 60)}m ${secs % 60}s</b>`;
  setTimeout(() => $death.classList.remove('hidden'), 900);
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
