'use strict';
/* game/zones.js — Portais, manutenção das arenas de nível alto e teleporte
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Portais e arenas de nível alto ----------
// Arenas só ganham bots e formas enquanto há (ou houve nos últimos 30 s) um jogador humano lá dentro.
function zoneMaintain(zc, ec) {
  if (tick % 30) return;
  if (!MODE().arenas) return;   // modo sem arenas: elas ficam vazias
  const humans = ZONES.map(() => 0); for (const Z of ZONES) Z.top = 0;
  for (const t of tanks) if (!t.isBot && !t.dead) {
    const z = zoneIdAt(t.x), Z = ZONES[z]; humans[z] = (humans[z] || 0) + 1; Z.top = Math.max(Z.top, t.score);
    if (t.x > Z.x + Z.size - 2500) zoneById(z + 1).lastHuman = tick;   // perto da barreira: a próxima arena já fica povoada (dá para ver do outro lado)
  }
  for (let i = 1; i < ZONES.length; i++) {
    const Z = ZONES[i];
    if (humans[i]) Z.lastHuman = tick;
    if (tick - Z.lastHuman > 1800) { if (Z.populated) clearZone(i); continue; }
    // formas: mesma densidade da principal × ARENA_CFG.shapes (a arena é maior, então tem mais formas)
    const maxShapes = Math.min(1500, Math.round(MATCH.maxShapes * (Z.size / WORLD) ** 2 * ARENA_CFG.shapes)), nz = zc[i] || 0, ne = ec[i] || 0;
    if (!Z.populated) {   // primeira visita: enche a arena de uma vez
      Z.populated = true; Z.nextBot = 0;
      for (let k = nz; k < maxShapes; k++) spawnShape(i);
      for (let k = ne; k < Z.enemies; k++) spawnEnemy(i);
      for (const s of shapes) if (s.z === i) s.fade = 1;
    } else {
      for (let k = 0; k < 5 && nz + k < maxShapes; k++) spawnShape(i);
      if (ne < Z.enemies && tick % 60 === 0) spawnEnemy(i);   // inimigos mortos voltam aos poucos
    }
    // hordas por atração: quem atrai inimigos demais puxa também os outros que estão em volta
    if (humans[i]) for (const t of tanks) {
      if (t.isBot || t.dead || t.hp <= 0 || zoneIdAt(t.x) !== i) continue;
      const chasers = [], near = [], R2 = Z.hordeCall * Z.hordeCall;
      for (const s of shapes) {
        if (!s.E || s.z !== i || s.hp <= 0) continue;
        if (s.tgt === t || s.angry === t) chasers.push(s);
        else if (s.spd > 0 && s.E.behavior !== 'turret' && s.E.behavior !== 'guard') {
          const dx = s.x - t.x, dy = s.y - t.y, d = dx * dx + dy * dy; if (d < R2) near.push([d, s]);
        }
      }
      if (chasers.length < Z.hordeTrigger) continue;
      // a horda se mantém: perseguidores continuam presos em você, e os mais próximos em volta entram até o máximo
      near.sort((a, b) => a[0] - b[0]);
      const join = near.slice(0, Math.max(0, Z.hordeMax - chasers.length)).map(n => n[1]);
      for (const s of [...chasers, ...join]) { s.horde = true; s.angry = t; s.angryT = Math.max(s.angryT, tick + ARENA_CFG.hordeKeep * 60 - 600); s.tgt = t; }
      if (join.length && tick - (t.hordeMsg || -1e9) > 600) {
        t.hordeMsg = tick;
        const n = chasers.length + join.length;
        notify(t, n >= 12 ? `Você atraiu inimigos demais: uma horda de ${n} está atrás de você!` : `Barulho demais! ${join.length} inimigos se juntaram à caçada`, '#ff9a3c');
      }
    }
    const want = BOTS_ON ? Z.botCount : 0;
    let have = tanks.filter(t => t.isBot && t.z === i).length;
    while (have < want && tick >= Z.nextBot) { makeBot(zoneBotScore(Z), i); have++; if (Z.nextBot) Z.nextBot = tick + 120; }
  }
}
function clearZone(i) {
  ZONES[i].populated = false;
  for (const t of tanks) if (t.isBot && t.z === i) { t.dead = true; for (const b of bullets) if (b.owner === t) b.dead = true; }
  for (const b of bullets) if (b.owner && b.owner.E && b.owner.z === i) b.dead = true;
  compact(tanks, t => !(t.isBot && t.dead));
  compact(shapes, s => s.z !== i);
}
function portalCheck(t) {
  if (t.dead) return;
  for (const P of PORTALS) {
    const dx = t.x - P.x, dy = t.y - P.y, d = Math.hypot(dx, dy);
    if (d > P.r + t.r * 0.3) continue;
    const Z = ZONES[P.to];
    if (t.level < Z.req) {   // nível baixo: o portal empurra para fora
      const nx = d > 0 ? dx / d : 1, ny = d > 0 ? dy / d : 0;
      t.x = P.x + nx * (P.r + t.r * 0.3 + 1); t.y = P.y + ny * (P.r + t.r * 0.3 + 1);
      t.kvx += nx * 3; t.kvy += ny * 3;
      if (tick - (t.portalMsg || -1e9) > 150) {
        t.portalMsg = tick;
        notify(t, MAX_LEVEL < Z.req ? `${Z.name}: precisa do nível ${Z.req} (ligue "Sem limite de nível" no editor ou o modo Sem limites)`
          : `${Z.name}: precisa do nível ${Z.req} (você está no ${t.level})`, '#e8cf5c');
      }
      return;
    }
    // precisa ficar ~0,7 s dentro do portal: um empurrão no meio da luta não teleporta ninguém
    if (t.portalIn !== P) { t.portalIn = P; t.portalT = 0; }
    if (++t.portalT >= PORTAL_CHARGE) { t.portalIn = null; teleport(t, P); }
    return;
  }
  t.portalIn = null;
}
function teleport(t, P) {
  let p;
  const back = P.to === 0 && (PORTALS.find(q => q.to === P.from) || PORTALS[0]);
  if (back) {   // volta para perto do portal daquela arena, na arena principal
    const ang = Math.atan2(WORLD / 2 - back.y, WORLD / 2 - back.x);
    p = { x: back.x + Math.cos(ang) * (back.r + 140), y: back.y + Math.sin(ang) * (back.r + 140) };
  } else p = randomSpawn(P.to);   // sem portais (arenas com barreira): um lugar livre da arena
  t.x = p.x; t.y = p.y; t.vx = t.vy = t.kvx = t.kvy = t.rpx = t.rpy = 0; t.prot = Math.max(t.prot, 180); t.zid = zoneIdAt(t.x);
  for (const b of bullets) if (b.owner === t && b.type === 'drone') b.dead = true;
  if (P.to) ZONES[P.to].lastHuman = tick;
}
