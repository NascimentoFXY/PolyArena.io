'use strict';
/* game/menu.js — Menus (início e morte)
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Menus ----------
const $menu = document.getElementById('menu'), $lastDeath = document.getElementById('lastDeath');
const $nick = document.getElementById('nick');
$nick.value = localStorage.getItem('polytank-nick') || '';
function startGame(bonus) {
  const name = $nick.value.trim().slice(0, 16);
  localStorage.setItem('polytank-nick', name);
  player = new Tank(name, false);
  if (teamsOn()) { assignTeam(player, lastPlayerTeam); lastPlayerTeam = player.team; }   // renasce no mesmo time
  STAT_AUTO.length = 0; SQ.wait = false; SQ.next = 0;
  if (bonus > 0) { player.addScore(bonus); player.hp = player.maxHp; }
  tanks.push(player);
  playerStart = tick;
  $menu.classList.add('hidden');
  cvs.focus();
}
// Jogar (o modo e a dificuldade dos bots são escolhidos no próprio menu; veja game/modes.js).
// Depois de morrer, jogar de novo no mesmo modo renasce com parte do nível (DEATH_CFG); trocar de modo começa do zero.
document.getElementById('play').onclick = () => startGame(lastPlayerScore > 0 ? respawnScore(lastPlayerScore) : 0);
$nick.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('play').click(); });
// Morreu: volta direto para o menu inicial, com um resumo da partida
function onPlayerDeath() {
  const p = player; lastPlayerScore = p.score;
  const secs = Math.floor((tick - playerStart) / 60);
  $lastDeath.innerHTML =
    `💥 Destruído por <b>${escapeHtml(p.killerName || '???')}</b> · nível <b>${p.level}</b> (${escapeHtml(C[p.cls] ? C[p.cls].name : '')}) · ` +
    `<b>${fmt(p.score)}</b> pontos · ${p.kills} abates · ${Math.floor(secs / 60)}m ${secs % 60}s<br>` +
    `<span style="opacity:.8">Jogando de novo neste modo você renasce no nível <b>${respawnLevel(p.score)}</b></span>`;
  setTimeout(() => { if (!playing()) { $menu.classList.remove('hidden'); if (!TOUCH.on) $nick.focus(); } }, 900);
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
