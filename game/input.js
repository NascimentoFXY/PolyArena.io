'use strict';
/* game/input.js — Entrada (teclado, mouse), ações de ADM, atributos automáticos
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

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
// Outras ferramentas do painel ADM. m.op:
//   'max' — todos os atributos no máximo (dá os pontos que faltarem)
//   'lvl' — sobe m.n níveis de uma vez (até o nível máximo da partida)
//   'mul' — multiplicadores individuais dos 8 atributos (m.mul; 1 = normal), só deste tanque até ele morrer
function adminAction(t, m) {
  if (NET.client && t === player) {
    if (!NET.admin) { msg('Só o host ou um ADM pode usar o painel ADM.', '#e8cf5c'); return; }
    NET.send({ ...m, t: 'admin' }); return;
  }
  if (!t || t.dead || !m) return;
  const sum = () => t.stats.reduce((a, b) => a + b, 0);
  if (m.op === 'max') {
    const cap = statCap(), top = Number.isFinite(cap) ? cap : Math.max(STAT_MAX, ...t.stats);
    for (let i = 0; i < 8; i++) t.stats[i] = Math.max(t.stats[i], top);
    t.bonusPts = Math.max(0, sum() - pointsForLevel(t.level));
    t.recalc(); t.hp = t.maxHp;
    notify(t, 'ADM: todos os atributos no máximo', '#e8cf5c');
  } else if (m.op === 'lvl') {
    const n = Math.floor(+m.n) || 0; if (n <= 0) return;
    const target = Math.min(MAX_LEVEL, t.level + n);
    if (target <= t.level) { notify(t, `Já está no nível máximo (${MAX_LEVEL}). Ligue "Sem limite de nível" no editor para passar dele.`, '#e8cf5c'); return; }
    const from = t.level;
    t.addScore(scoreForLevel(target) - t.score + 1);
    notify(t, `ADM: +${t.level - from} níveis → nível ${t.level}`, '#e8cf5c');
  } else if (m.op === 'god') {
    t.god = m.on === undefined ? !t.god : !!m.on;
    if (t.god) t.hp = t.maxHp;
    notify(t, t.god ? 'ADM: modo deus LIGADO (não leva dano)' : 'ADM: modo deus desligado', '#e8cf5c');
  } else if (m.op === 'mul') {
    const a = Array.isArray(m.mul) ? m.mul : [];
    t.admMul = Array.from({ length: 8 }, (_, i) => { const v = +a[i]; return Number.isFinite(v) ? Math.min(1000, Math.max(0, v)) : 1; });
    if (t.admMul.every(v => v === 1)) t.admMul = null;
    t.recalc();
    notify(t, t.admMul ? 'ADM: multiplicadores aplicados' : 'ADM: multiplicadores de volta a 1×', '#e8cf5c');
  }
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
  if (e.code === 'KeyK' && ENGINE) gainLevels(player, e.shiftKey ? 5 : 1);   // só na engine (teste)
  if (e.code === 'KeyE' && e.shiftKey) { player.turretsOff = !player.turretsOff; msg('Torretas automáticas: ' + (player.turretsOff ? 'OFF' : 'ON')); }
  else if (e.code === 'KeyE') { player.autoFire = !player.autoFire; msg('Tiro automático: ' + (player.autoFire ? 'ON' : 'OFF')); }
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
  t.autoFire = !!n.af; t.autoSpin = !!n.as; t.turretsOff = !!n.to;
  if (!t.autoSpin && !C[t.cls].spin) t.angle = Number.isFinite(n.a) ? n.a : Math.atan2(t.aimY - t.y, t.aimX - t.x);
  t.fire = !!n.f; t.repel = !!n.r;
}
