'use strict';
/* game/modes.js — Modos de jogo: escolha ao entrar, times (bases), Dominação e convites de time
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html)
   Os modos em si (nível máximo, arenas, times…) estão em GAME_MODES, em game/core.js. */

// ---------- Times e bases ----------
// Nos modos com times a arena principal tem duas BASES: Azul na esquerda e Vermelho na direita (faixas de
// BASE_W de largura, altura inteira). Cada time nasce na sua; quem entra na base do outro time é destruído
// rapidamente pela proteção da base (BASE_DMG da vida por tick).
const BASE_W = 520, BASE_DMG = 0.025;
// (no Modo Arena com times as bases ficam em cima e embaixo: a barreira das arenas, à direita, fica livre para os dois times)
const BASES_LR = { [TEAM_BLUE]: { x0: 0, x1: BASE_W, y0: 0, y1: WORLD }, [TEAM_RED]: { x0: WORLD - BASE_W, x1: WORLD, y0: 0, y1: WORLD } };
const BASES_TB = { [TEAM_BLUE]: { x0: 0, x1: WORLD, y0: 0, y1: BASE_W }, [TEAM_RED]: { x0: 0, x1: WORLD, y0: WORLD - BASE_W, y1: WORLD } };
const basesNow = () => MODE().arenas ? BASES_TB : BASES_LR;
const teamsOn = () => !!MODE().teams;
const teamColor = team => (TEAMS[team] || TEAMS[TEAM_NEUTRAL]).color;
const teamName = team => (TEAMS[team] || TEAMS[TEAM_NEUTRAL]).name;
function baseAt(x, y) {   // (só na arena principal)
  const BS = basesNow();
  for (const k in BS) { const B = BS[k]; if (x >= B.x0 && x <= B.x1 && y >= B.y0 && y <= B.y1) return +k; }
  return null;
}
// time com menos tanques (bots e jogadores); empate = sorteio
function pickTeam() {
  let b = 0, r = 0;
  for (const t of tanks) if (!t.dom && !t.dead) { if (t.team === TEAM_BLUE) b++; else if (t.team === TEAM_RED) r++; }
  return b < r ? TEAM_BLUE : r < b ? TEAM_RED : (Math.random() < 0.5 ? TEAM_BLUE : TEAM_RED);
}
function placeInBase(t) {
  const B = basesNow()[t.team]; if (!B) return;
  for (let k = 0; k < 20; k++) {
    const x = rand(Math.max(250, B.x0 + 80), Math.min(WORLD - 250, B.x1 - 80)), y = rand(Math.max(250, B.y0 + 80), Math.min(WORLD - 250, B.y1 - 80));
    if (tanks.every(o => o === t || o.dead || Math.hypot(o.x - x, o.y - y) > o.r + t.r + 60) || k === 19) {
      t.x = t.aimX = x; t.y = t.aimY = y; t.vx = t.vy = t.kvx = t.kvy = 0; t.zid = undefined; return;
    }
  }
}
// põe o tanque num time (nos modos sem time não faz nada: cada um é o próprio time)
function assignTeam(t, team, place = true) {
  if (!teamsOn() || t.dom) return;
  t.team = team === TEAM_BLUE || team === TEAM_RED ? team : pickTeam();
  t.color = teamColor(t.team);
  if (place) placeInBase(t);
}
function setTankTeam(t, team) {   // troca de time no meio da partida (convite aceito)
  t.team = team; t.color = teamColor(team);
  for (const b of bullets) if (b.owner === t) b.dead = true;   // tiros e drones antigos (do time anterior) somem
  const b = zoneOf(t) === 0 ? baseAt(t.x, t.y) : null;
  if (b !== null && b !== team) placeInBase(t);   // estava na base do time antigo: vai para a do time novo
  t.prot = Math.max(t.prot, 120);
}
// proteção das bases (só no host / jogo local)
function basePass() {
  if (!teamsOn()) return;
  for (const t of tanks) {
    if (t.dead || t.hp <= 0 || t.dom || zoneOf(t) !== 0) continue;
    const b = baseAt(t.x, t.y);
    if (b === null || b === t.team) continue;
    t.hp -= t.maxHp * BASE_DMG; t.flash = 4; t.lastHurt = tick;
    t.killer = null; t.killerName = 'a proteção da base ' + (b === TEAM_BLUE ? 'azul' : 'vermelha');
    if (tick - (t.baseMsg || -1e9) > 90) { t.baseMsg = tick; notify(t, 'Base inimiga! Saia daqui!', '#ee6b5a'); }
  }
}
// bots: desviam da base do outro time (senão entram e morrem na proteção)
function baseAvoid(t) {
  if (!teamsOn() || zoneOf(t) !== 0) return [0, 0];
  const M = 350, BS = basesNow();
  let ax = 0, ay = 0;
  for (const k in BS) {
    if (+k === t.team) continue;
    const B = BS[k];
    // distância até o retângulo da base (0 = dentro): empurra para fora, mais forte quanto mais perto
    const cx = Math.max(B.x0, Math.min(B.x1, t.x)), cy = Math.max(B.y0, Math.min(B.y1, t.y));
    const dx = t.x - cx, dy = t.y - cy, d = Math.hypot(dx, dy);
    if (d >= M) continue;
    if (d > 0.01) { ax += dx / d * (M - d) / M * 3; ay += dy / d * (M - d) / M * 3; }
    else { const mx = (B.x0 + B.x1) / 2, my = (B.y0 + B.y1) / 2, ex = t.x - mx, ey = t.y - my, e = Math.hypot(ex, ey) || 1; ax += ex / e * 3; ay += ey / e * 3; }
  }
  return [ax, ay];
}

// ---------- Dominação ----------
// 4 dominadores (torretas grandes e paradas) nos cantos do mapa. Começam neutros e atiram em todos;
// quem destrói um conquista ele para o seu time (renasce com a cor do time e passa a atirar só nos outros).
// Um time com os 4 ao mesmo tempo vence: a rodada recomeça em DOM_END_SECS segundos.
// O dominador é o tanque 'dominador' de dados-tanques.js (dá para mudar no editor de tanques).
const DOM_INSET = 750, DOM_RANGE = 1100, DOM_REWARD_LEVEL = 30, DOM_END_SECS = 8, DOM_SIZE = 1.6;
const DOM_MUL = [2, 10, 1.5, 1, 1, 0.8, 1, 0];   // regeneração, vida, corpo, vel. tiro, penetração, dano, recarga, movimento
const DOM_SPOTS = [[DOM_INSET, DOM_INSET], [WORLD - DOM_INSET, DOM_INSET], [DOM_INSET, WORLD - DOM_INSET], [WORLD - DOM_INSET, WORLD - DOM_INSET]];
let DOM_END = null;   // { team, at } — fim da rodada (alguém dominou os 4)
const dominators = () => tanks.filter(t => t.dom);
function makeDominator(x, y) {
  const t = new Tank('Dominador', true);
  t.dom = true; t.z = -1; t.ai = null; t.prot = 0;
  t.hx = x; t.hy = y; t.x = t.aimX = x; t.y = t.aimY = y;
  t.team = TEAM_NEUTRAL; t.color = teamColor(TEAM_NEUTRAL);
  // tanque usado: 'dominador' (se você criar um com esse id no editor); senão o Aniquilador (canhão grande) ou o Recruta,
  // com muito mais vida (DOM_MUL: os mesmos multiplicadores do painel ADM, por atributo)
  const cls = C.dominador ? 'dominador' : C.aniquilador ? 'aniquilador' : 'recruta';
  t.cls = cls; t.path = [cls];
  if (cls !== 'dominador') t.admMul = DOM_MUL.slice();
  t.addScore = () => { };   // não sobe de nível com o que destrói
  const lv = Math.min(45, MAX_LEVEL);
  t.score = scoreForLevel(lv); t.level = lv; t.bonusPts = 200;
  t.stats = Array(8).fill(Math.min(STAT_MAX, statCap())); t.stats[7] = 0;
  t.recalc(); t.hp = t.maxHp;
  t.r *= DOM_SIZE; t.mass = t.r * t.r * 40;   // maior, e pesado: empurrões quase não o tiram do lugar
  tanks.push(t);
  return t;
}
function spawnDominators() {
  for (const t of dominators()) t.dead = true;
  compact(tanks, t => !t.dom);
  DOM_END = null;
  if (MODE().dom) for (const [x, y] of DOM_SPOTS) makeDominator(x, y);
}
// mira no inimigo mais perto (neutro: qualquer um) fora das bases e atira; fica preso no lugar
function domUpdate(t) {
  t.x = t.hx; t.y = t.hy; t.vx = t.vy = t.kvx = t.kvy = t.rpx = t.rpy = 0; t.ix = t.iy = 0;
  if (--t.think > 0 && t.tgt && !t.tgt.dead && t.tgt.hp > 0) { /* mantém o alvo */ }
  else {
    t.think = 10; t.tgt = null; let bd = DOM_RANGE * DOM_RANGE;
    for (const o of tanks) {
      if (o === t || o.dom || o.dead || o.hp <= 0 || o.team === t.team || o.alpha < 0.3 || o.prot > 0 || zoneOf(o) !== 0 || baseAt(o.x, o.y) !== null) continue;   // quem está numa base fica a salvo
      const dx = o.x - t.x, dy = o.y - t.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; t.tgt = o; }
    }
  }
  const g = t.tgt;
  if (g) {
    const want = Math.atan2(g.y - t.y, g.x - t.x);
    t.angle += angDiff(t.angle, want) * 0.15;
    t.aimX = g.x; t.aimY = g.y; t.fire = Math.abs(angDiff(t.angle, want)) < 0.4;
  } else { t.fire = false; t.angle += 0.004; }
}
// chamado quando a vida do dominador acaba (em vez de morrer): passa para o time de quem destruiu
function domCapture(t) {
  const k = t.killer && t.killer.kind === 'tank' ? t.killer : null;
  const team = k && (k.team === TEAM_BLUE || k.team === TEAM_RED) ? k.team : TEAM_NEUTRAL;
  if (k && !k.dom && k.addScore) { k.addScore(Math.max(0, scoreForLevel(DOM_REWARD_LEVEL) * 0.25)); k.kills++; }
  for (const b of bullets) if (b.owner === t) b.dead = true;
  t.team = team; t.color = teamColor(team); t.hp = t.maxHp; t.killer = null; t.prot = 90; t.tgt = null; t.flash = 6;
  announce(team === TEAM_NEUTRAL ? 'Um dominador voltou a ser neutro' : `O time ${teamName(team)} dominou um dominador!`, teamColor(team));
  const doms = dominators();
  if (!DOM_END && doms.length === 4 && team !== TEAM_NEUTRAL && doms.every(d => d.team === team)) {
    DOM_END = { team, at: tick + DOM_END_SECS * 60 };
    banner(`Vitória do time ${teamName(team)}!`, teamColor(team), DOM_END_SECS * 60);
  }
}
// rodada nova: todo mundo volta ao nível 1 na base do próprio time e os dominadores ficam neutros
function resetTankProgress(t) {
  Object.assign(t, { score: 0, level: 1, stats: [0, 0, 0, 0, 0, 0, 0, 0], cls: 'recruta', path: ['recruta'], hull: 'base', hullPath: ['base'],
    cd: [], kick: [], hcd: [], hkick: [], tAim: [], hTgt: null, bonusPts: 0, admMul: null, kills: 0, prot: 240 });
  t.recalc(); t.hp = t.maxHp;
  placeInBase(t);
}
function domRound() {
  if (!DOM_END || tick < DOM_END.at) return;
  DOM_END = null;
  bullets.length = 0;
  for (const t of tanks) if (!t.dom && !t.dead) resetTankProgress(t);
  spawnDominators();
  announce('Nova rodada!', '#e8cf5c');
}
// mensagem para todos (jogador local e, no online, os clientes)
function announce(text, color) {
  msg(text, color);
  if (NET.host && NET.toAll) NET.toAll({ t: 'msg', text, color });
}
// faixa grande no meio da tela (fim de rodada)
let BANNER = null;
function banner(text, color, ticks) {
  BANNER = { text, color, until: tick + ticks };
  if (NET.host && NET.toAll) NET.toAll({ t: 'banner', text, color, n: ticks });
}
// passo do modo, a cada tick (host / jogo local)
function modeStep() {
  basePass();
  if (MODE().dom) domRound();
  if (MODE().invite && tick % 60 === 0) for (const [id, iv] of INVITES) if (tick > iv.until) INVITES.delete(id);
}

// ---------- Convites de time (Arena com Times) ----------
// Quem convida chama alguém do OUTRO time; se ele aceitar, passa para o time de quem convidou.
// O host decide tudo: os clientes só pedem (net.js leva as mensagens).
const INVITES = new Map();   // id do convidado -> { fromId, team, name, until }
const humanTanks = () => tanks.filter(t => !t.isBot && !t.dom && !t.dead);
function inviteSend(from, toId) {
  if (!MODE().invite || !from || from.dead) return;
  const to = humanTanks().find(t => t.id === toId);
  if (!to || to === from) return;
  if (to.team === from.team) { notify(from, `${to.name || 'Esse jogador'} já é do seu time`, '#9fb3d1'); return; }
  INVITES.set(to.id, { fromId: from.id, team: from.team, name: from.name || 'Tanque sem nome', until: tick + 30 * 60 });
  if (to === player) showInvite(from.name || 'Tanque sem nome', from.id, from.team);
  else if (to.remote && NET.toClient) NET.toClient(to.cid, { t: 'invite', from: from.name || 'Tanque sem nome', fromId: from.id, team: from.team });
  notify(from, `Convite enviado para ${to.name || 'Tanque sem nome'}`, '#62dc95');
}
function inviteAnswer(to, fromId, ok) {
  const iv = to && INVITES.get(to.id);
  if (!iv || iv.fromId !== fromId) return;
  INVITES.delete(to.id);
  const from = tanks.find(t => t.id === fromId);
  if (!ok) { if (from) notify(from, `${to.name || 'Tanque sem nome'} recusou o convite`, '#ee6b5a'); return; }
  setTankTeam(to, iv.team);
  if (to === player) lastPlayerTeam = iv.team;
  announce(`${to.name || 'Tanque sem nome'} entrou no time ${teamName(iv.team)} (convite de ${iv.name})`, teamColor(iv.team));
}

// ---------- Escolha do modo e reinício do mundo ----------
let lastPlayerTeam = null;   // o jogador renasce no mesmo time
function resetWorld() {
  tanks.length = 0; bullets.length = 0; shapes.length = 0; dying.length = 0; respawnQueue.length = 0;
  player = null; lastPlayerTeam = null; INVITES.clear(); DOM_END = null; BANNER = null;
  for (let i = 1; i < ZONES.length; i++) { ZONES[i].populated = false; ZONES[i].lastHuman = -1e9; ZONES[i].nextBot = 0; }
  MAX_LEVEL = levelCap();
  for (let i = 0; i < MATCH.maxShapes; i++) spawnShape();
  for (const s of shapes) s.fade = 1;
  if (BOTS_ON) for (let i = 0; i < MATCH.botCount; i++) makeBot(Math.pow(Math.random(), 2) * 20000);
  spawnDominators();
}
function setGameMode(id) {
  if (!GAME_MODES[id]) return;
  const changed = id !== GAME_MODE;
  GAME_MODE = id; localStorage.setItem('polytank-mode', id);
  if (changed) { resetWorld(); lastPlayerScore = 0; const ld = document.getElementById('lastDeath'); if (ld) ld.innerHTML = ''; }   // outro modo: começa do zero
  else MAX_LEVEL = levelCap();
  showModeMenu();
}

// ---------- Proteção por diferença de nível (modos com levelGap) ----------
// Tanques (e os tiros deles) com MODE().levelGap níveis de diferença ou mais não se machucam:
// os tiros atravessam e os bots/torretas não miram. Valor por modo em GAME_MODES (core.js).
const tankOf = e => e.kind === 'tank' ? e : e.kind === 'bullet' && e.owner && e.owner.kind === 'tank' ? e.owner : null;
function levelShield(a, b) {
  const gap = MODE().levelGap; if (!(gap > 0)) return false;
  const ta = tankOf(a), tb = tankOf(b);
  return !!(ta && tb && ta !== tb && !ta.dom && !tb.dom && Math.abs(ta.level - tb.level) >= gap);
}

// ---------- Dificuldade dos bots ----------
// err: erro de mira (radianos, oscila) · lead: quanto prevê o movimento do alvo · turn: rapidez para virar o canhão
// dodge: desvio de tiros · range: até que fração da visão começa a atirar
const BOT_DIFF = {
  facil: { name: 'Fácil', err: 0.32, lead: 0.15, turn: 0.07, dodge: 0.2, range: 0.6 },
  normal: { name: 'Normal', err: 0.14, lead: 0.55, turn: 0.13, dodge: 0.55, range: 0.75 },
  dificil: { name: 'Difícil', err: 0.05, lead: 0.85, turn: 0.22, dodge: 0.9, range: 0.88 },
  impossivel: { name: 'Impossível', err: 0, lead: 1, turn: 0.3, dodge: 1.2, range: 0.9 },
};
let BOT_DIFFICULTY = BOT_DIFF[localStorage.getItem('polytank-botdiff')] ? localStorage.getItem('polytank-botdiff') : 'normal';

// ---------- Menu inicial: modo de jogo e dificuldade dos bots ----------
const MODE_ORDER = ['padrao', 'arena', 'arena_times', 'padrao_times', 'dominacao'];
const $modeSel = document.getElementById('modeSel'), $botDiff = document.getElementById('botDiff');
$modeSel.innerHTML = MODE_ORDER.map(id => `<option value="${id}">${GAME_MODES[id].name}</option>`).join('');
$botDiff.innerHTML = Object.keys(BOT_DIFF).map(id => `<option value="${id}">${BOT_DIFF[id].name}</option>`).join('');
$modeSel.onchange = () => setGameMode($modeSel.value);
$botDiff.onchange = () => { if (BOT_DIFF[$botDiff.value]) { BOT_DIFFICULTY = $botDiff.value; localStorage.setItem('polytank-botdiff', BOT_DIFFICULTY); } };
for (const el of [$modeSel, $botDiff]) el.addEventListener('keydown', e => e.stopPropagation());
function showModeMenu() {
  if (document.activeElement !== $modeSel) $modeSel.value = GAME_MODE;
  if (document.activeElement !== $botDiff) $botDiff.value = BOT_DIFFICULTY;
  // numa partida online o modo é o do host; no cliente a dificuldade também (quem simula os bots é o host)
  $modeSel.disabled = NET.host || NET.client; $botDiff.disabled = NET.client;
  document.getElementById('modeDesc').textContent = MODE().desc + (NET.host || NET.client ? ' (partida online: o modo não muda)' : '');
}
showModeMenu();

{
  const st = document.createElement('style');
  st.textContent = `
    #invitePop{position:fixed;left:50%;top:90px;transform:translateX(-50%);z-index:6;background:#0b0e15ee;color:#dfe6f2;
      border:2px solid #2f3a52;border-radius:12px;padding:12px 16px;font:15px "Segoe UI",sans-serif;text-align:center}
    #invitePop button{margin:8px 6px 0;font-size:15px;padding:6px 16px}
    #teamPanel{position:fixed;left:16px;top:70px;z-index:5;background:#0b0e15e6;color:#dfe6f2;border:2px solid #2f3a52;
      border-radius:12px;padding:10px 14px;font:14px "Segoe UI",sans-serif;min-width:240px;max-height:60vh;overflow:auto}
    #teamPanel .row{display:flex;align-items:center;gap:8px;margin:5px 0}
    #teamPanel .dot{width:12px;height:12px;border-radius:50%;flex:none}
    #teamPanel .nm{flex:1}
    #teamPanel button{font-size:13px;padding:3px 10px;margin:0}
    #teamBtn{position:fixed;left:16px;top:30px;z-index:5;font-size:14px;padding:5px 12px;display:none}`;
  document.head.appendChild(st);
}
// ---------- Painel de times e convites (tecla Y / botão "Times") ----------
// No host/jogo local a lista vem dos tanques; no cliente, do 'roster' que o host manda.
const teamBtn = document.createElement('button');
teamBtn.id = 'teamBtn'; teamBtn.className = 'alt'; teamBtn.textContent = '👥 Times (Y)';
document.body.appendChild(teamBtn);
const teamPanel = document.createElement('div'); teamPanel.id = 'teamPanel'; teamPanel.style.display = 'none';
document.body.appendChild(teamPanel);
function rosterList() {
  if (NET.client) return NET.roster || [];
  return humanTanks().map(t => ({ id: t.id, name: t.name, team: t.team }));
}
function renderTeamPanel() {
  if (teamPanel.style.display === 'none') return;
  const me = player, list = rosterList().filter(r => !me || r.id !== me.id);
  const esc = s => String(s || 'Tanque sem nome').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let h = `<b>Times</b> — você é do time <b style="color:${teamColor(me ? me.team : TEAM_BLUE)}">${me ? teamName(me.team) : '—'}</b>`;
  if (!list.length) h += `<div style="opacity:.8;margin-top:6px">Nenhum outro jogador na partida.<br>Convites funcionam numa partida online.</div>`;
  for (const r of list) {
    const other = me && r.team !== me.team;
    h += `<div class="row"><span class="dot" style="background:${teamColor(r.team)}"></span><span class="nm">${esc(r.name)}</span>` +
      (other ? `<button class="alt" data-inv="${r.id}">Convidar</button>` : '<small style="opacity:.7">seu time</small>') + `</div>`;
  }
  h += `<div style="margin-top:6px"><button class="alt" id="teamClose">Fechar</button></div>`;
  teamPanel.innerHTML = h;
  teamPanel.querySelectorAll('[data-inv]').forEach(b => b.onclick = () => {
    const id = +b.dataset.inv;
    if (NET.client) { if (NET.send) NET.send({ t: 'invite', to: id }); msg('Convite enviado', '#62dc95'); }
    else inviteSend(player, id);
  });
  document.getElementById('teamClose').onclick = toggleTeamPanel;
}
function toggleTeamPanel() {
  if (!MODE().invite) return;
  teamPanel.style.display = teamPanel.style.display === 'none' ? '' : 'none';
  renderTeamPanel();
}
teamBtn.onclick = toggleTeamPanel;
setInterval(() => {
  showModeMenu();   // (o host/cliente online trava o modo)
  teamBtn.style.display = MODE().invite && playing() ? 'block' : 'none';
  if (!MODE().invite || !playing()) teamPanel.style.display = 'none';
  renderTeamPanel();
}, 500);
addEventListener('keydown', e => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'KeyY' && !e.repeat && playing()) toggleTeamPanel();
});
// convite recebido
function showInvite(fromName, fromId, team) {
  let pop = document.getElementById('invitePop');
  if (!pop) { pop = document.createElement('div'); pop.id = 'invitePop'; document.body.appendChild(pop); }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  pop.innerHTML = `<b>${esc(fromName)}</b> convidou você para o time <b style="color:${teamColor(team)}">${teamName(team)}</b><br>` +
    `<button class="alt" id="invYes">Aceitar</button><button class="alt" id="invNo">Recusar</button>`;
  pop.style.display = '';
  const answer = ok => {
    pop.style.display = 'none'; clearTimeout(pop.timer);
    if (NET.client) { if (NET.send) NET.send({ t: 'inviteAns', from: fromId, ok: !!ok }); }
    else inviteAnswer(player, fromId, ok);
  };
  document.getElementById('invYes').onclick = () => answer(true);
  document.getElementById('invNo').onclick = () => answer(false);
  clearTimeout(pop.timer); pop.timer = setTimeout(() => { pop.style.display = 'none'; }, 30000);
}

// ---------- Desenho: bases, faixa de vitória e situação da Dominação ----------
function drawBases() {
  if (!teamsOn()) return;
  ctx.save();
  const BS = basesNow();
  for (const k in BS) {
    const B = BS[k];
    ctx.globalAlpha = 0.13; ctx.fillStyle = teamColor(+k); ctx.fillRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
    ctx.globalAlpha = 0.55; ctx.strokeStyle = teamColor(+k); ctx.lineWidth = 6; ctx.setLineDash([40, 30]);
    ctx.strokeRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
  }
  ctx.restore();
}
function domTeams() {   // times dos 4 dominadores (no cliente vem do host)
  if (NET.client) return NET.dom || [];
  return dominators().map(t => t.team);
}
function drawModeUI() {
  if (MODE().dom) {   // canto superior esquerdo: os 4 dominadores
    const list = domTeams(), x = 18, y = 18;
    text('Dominadores', x + 62, y + 6, 14, '#dfe6f2');
    list.forEach((tm, i) => { ctx.fillStyle = teamColor(tm); ctx.strokeStyle = '#0b0e15'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 14 + i * 32, y + 30, 11, 0, TAU); ctx.fill(); ctx.stroke(); });
  }
  if (teamsOn() && playing()) text('Time ' + teamName(player.team), W / 2, H - 140, 15, teamColor(player.team));
  if (BANNER && tick < BANNER.until) {
    ctx.fillStyle = '#0b0e15b8'; ctx.fillRect(0, H / 2 - 60, W, 120);
    text(BANNER.text, W / 2, H / 2 - 10, 46, BANNER.color);
    text('Nova rodada em ' + Math.ceil((BANNER.until - tick) / 60) + ' s', W / 2, H / 2 + 34, 18, '#dfe6f2');
  }
}
function drawMinimapMode(mx, my, k) {
  if (!teamsOn() || zoneAt(cam.x).id) return;
  const BS = basesNow();
  for (const kk in BS) { const B = BS[kk]; ctx.globalAlpha = 0.35; ctx.fillStyle = teamColor(+kk); ctx.fillRect(mx(B.x0), my(B.y0), (B.x1 - B.x0) * k, (B.y1 - B.y0) * k); }
  ctx.globalAlpha = 1;
  if (MODE().dom) domTeams().forEach((tm, i) => { const [x, y] = DOM_SPOTS[i]; ctx.fillStyle = teamColor(tm); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mx(x), my(y), 5, 0, TAU); ctx.fill(); ctx.stroke(); });
}
