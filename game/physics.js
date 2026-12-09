'use strict';
/* game/physics.js — Atualização por tick: movimento, tiros, colisões/empurrão, auras, mortes, update()
   (os arquivos da pasta game/ dividem as mesmas variáveis globais; a ordem de carregamento está no index.html) */

// ---------- Atualização ----------
function tankUpdate(t) {
  const cls = C[t.cls];
  if (cls.spin || t.autoSpin) t.angle += 0.035;
  const m = Math.hypot(t.ix, t.iy); let ix = 0, iy = 0; if (m > 0.01) { ix = t.ix / m; iy = t.iy / m; }
  const drag = t.moveDrag || MOVE_DRAG, acc = t.maxSpeed * (1 - drag);   // mesma velocidade máxima; só a aceleração/frenagem fica mais lenta
  t.vx = t.vx * drag + ix * acc; t.vy = t.vy * drag + iy * acc;
  // recuo/empurrão com inércia: o impulso pendente entra aos poucos e a velocidade de recuo decai devagar
  t.kvx += t.rpx * RECOIL_RAMP; t.kvy += t.rpy * RECOIL_RAMP;
  t.rpx *= 1 - RECOIL_RAMP; t.rpy *= 1 - RECOIL_RAMP;
  t.kvx *= RECOIL_DRAG; t.kvy *= RECOIL_DRAG;
  // arena em que o tanque estava (validada no tick anterior): se uma colisão o empurrou para o outro lado da barreira, o confine o traz de volta
  const zi = t.zid !== undefined ? t.zid : zoneIdAt(t.x);
  t.x += t.vx + t.kvx; t.y += t.vy + t.kvy;
  const blocked = confine(t, zi);
  if (blocked && tick - (t.portalMsg || -1e9) > 150) {
    t.portalMsg = tick;
    notify(t, MAX_LEVEL < blocked.req ? `Barreira da ${blocked.name}: precisa do nível ${blocked.req} (ligue o modo Sem limites ou "Sem limite de nível")`
      : `Barreira da ${blocked.name}: precisa do nível ${blocked.req} (você está no ${t.level})`, '#ee6b5a');
  }
  const nz = zoneIdAt(t.x);
  if (nz !== t.zid) {   // mudou de arena (sem aviso na tela)
    if (t.zid !== undefined && !t.isBot) ZONES[nz].lastHuman = tick;
    t.zid = nz;
  }
  updateGuns(t);
  updateHull(t);
  if (cls.invis) {
    const active = Math.hypot(t.vx + t.kvx, t.vy + t.kvy) > 0.8 || tick - t.lastShot < 3;
    t.alpha = active ? Math.min(1, t.alpha + 0.08) : Math.max(0, t.alpha - 0.012);
  } else t.alpha = 1;
  if (t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.maxHp * (t.regen + (tick - t.lastHurt > HYPER_REGEN_AFTER ? HYPER_REGEN / 60 : 0)));
  if (t.prot > 0) t.prot--;
  if (t.flash > 0) t.flash--;
}

function bulletUpdate(b) {
  if (b.flash > 0) b.flash--;
  if (b.type === 'bullet') {
    // desviado por um alvo e já fora dele: volta aos poucos ao trajeto do disparo
    // gira a direção (não mistura vetores: a velocidade não "murcha" no meio da curva) e recupera a velocidade, suave
    if (b.escT !== undefined && tick - b.escT > 1 && b.v0x !== undefined) {
      const a0 = Math.atan2(b.v0y, b.v0x), s0 = Math.hypot(b.v0x, b.v0y);
      let sp = Math.hypot(b.vx, b.vy), a = sp > 0.01 ? Math.atan2(b.vy, b.vx) : a0;
      const da = angDiff(a, a0);
      a += da * BULLET_RETURN; sp += (s0 - sp) * BULLET_RETURN;
      if (Math.abs(da) < 0.002 && Math.abs(s0 - sp) < 0.01) { b.vx = b.v0x; b.vy = b.v0y; b.escT = undefined; }
      else { b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; }
    }
    b.x += b.vx; b.y += b.vy;
  }
  else if (b.type === 'trap') { b.vx *= 0.94; b.vy *= 0.94; b.x += b.vx; b.y += b.vy; b.angle += 0.01; }
  else {
    const o = b.owner;
    if (o.dead) { b.dead = true; return; }
    let tx, ty;
    if (o.fire || o.autoFire) { tx = o.aimX; ty = o.aimY; }
    else {
      if (o.E) b.tgt = null;   // drone de inimigo sem alvo: fica rodeando o dono
      else if (--b.think <= 0) {
        b.think = 15; b.tgt = null; let bd = 520;
        for (const s of shapes) { const d = Math.hypot(s.x - o.x, s.y - o.y); if (d < bd && !s.boss) { bd = d; b.tgt = s; } }
      }
      if (b.tgt && !b.tgt.dead && b.tgt.hp > 0) { tx = b.tgt.x; ty = b.tgt.y; }
      else { const a = tick * 0.025 + b.id; tx = o.x + Math.cos(a) * o.r * 3; ty = o.y + Math.sin(a) * o.r * 3; }
    }
    let dx = tx - b.x, dy = ty - b.y;
    if (o.repel) { dx = -(o.aimX - b.x); dy = -(o.aimY - b.y); }
    // inércia: aceleração menor e atrito menor = mesma velocidade máxima, mas o drone faz curvas
    // abertas, passa um pouco do alvo e volta, em vez de mudar de direção na hora
    const d = Math.hypot(dx, dy) || 1, a = (1 - DRONE_DRAG) * 0.6 * o.bSpeed * b.acc;
    b.vx = b.vx * DRONE_DRAG + dx / d * a; b.vy = b.vy * DRONE_DRAG + dy / d * a;
    if (b.pvx || b.pvy) {   // empurrão de tiro pendente (DRONE_PUSH): entra aos poucos
      const e = DRONE_PUSH.ease; b.vx += b.pvx * e; b.vy += b.pvy * e; b.pvx *= 1 - e; b.pvy *= 1 - e;
      if (Math.abs(b.pvx) + Math.abs(b.pvy) < 0.01) b.pvx = b.pvy = 0;
    }
    const want = Math.atan2(b.vy, b.vx);
    if (Math.hypot(b.vx, b.vy) > 0.3) b.angle += angDiff(b.angle, want) * 0.2;
    b.x += b.vx; b.y += b.vy;
  }
  if (--b.life <= 0) b.dead = true;   // fim da vida (inclusive drone com autodestruição): some como um tiro normal
  // barreira: tiros e armadilhas somem ao bater nela; drones ficam presos na arena do dono
  if (b.type === 'drone') {
    const ZO = ZONES[zoneOf(b.owner)];
    if (b.x < ZO.x + b.r) { b.x = ZO.x + b.r; b.vx = Math.abs(b.vx) * 0.3; } else if (b.x > ZO.x + ZO.size - b.r) { b.x = ZO.x + ZO.size - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
  } else if (b.z !== undefined && zoneIdAt(b.x) !== b.z) { b.dead = true; return; }
  const Z = zoneAt(b.x);
  if (b.x < Z.x - 200 || b.y < Z.y - 200 || b.x > Z.x + Z.size + 200 || b.y > Z.y + Z.size + 200) b.dead = true;
}
// efeitos de explosão (desenho e online): drones com autodestruição não explodem mais, nada é criado aqui hoje
const fx = [], FX_T = 20;

function shapeUpdate(s) {
  if (s.fade < 1) s.fade += 0.05;
  if (s.flash > 0) s.flash--;
  if (s.E) enemyUpdate(s);
  s.vx *= 0.92; s.vy *= 0.92;
  if (s.E) { s.x += s.vx; s.y += s.vy; } else { s.x += s.vx + Math.cos(s.drift) * 0.12; s.y += s.vy + Math.sin(s.drift) * 0.12; }
  s.drift += 0.002; s.angle += s.spin;
  const Z = ZONES[s.z || 0];
  if (s.x < Z.x + s.r) s.x = Z.x + s.r; if (s.x > Z.x + Z.size - s.r) s.x = Z.x + Z.size - s.r;
  if (s.y < Z.y + s.r) s.y = Z.y + s.r; if (s.y > Z.y + Z.size - s.r) s.y = Z.y + Z.size - s.r;
}

// ---------- Colisões ----------
const GRID = 128, grid = new Map();
// Dano por tick que 'src' causa em 'dst' enquanto estão encostados (dano contínuo).
// Um projétil causa dano a cada tick dentro do alvo e perde 'vida' (penetração) no mesmo ritmo:
// mais penetração = sobrevive mais ticks dentro do alvo = mais dano total.
function dmgFrom(src, dst) {
  // tanque: dano de corpo × BODY_VS (tanques 1, formas 4/6) por tick de 25 Hz, convertido com TANK_HIT_TICK; em inimigos das arenas 0,2× (balanceamento das arenas);
  // projétil dentro do tanque perde 1,84 × corpo por tick (tanque base: 9,2); tiros de tanques × TANK_HIT_TICK (penetram mais fundo)
  if (src.kind === 'tank') return dst.kind === 'bullet' ? src.body * BODY_VS.bullet * (dst.owner && dst.owner.kind === 'tank' ? TANK_HIT_TICK : 1)
    : dst.E ? src.body * 0.2 : (dst.kind === 'shape' ? src.body * BODY_VS.shape : src.body * BODY_VS.tank) * TANK_HIT_TICK;   // valores do original (25 Hz) → por tick de 60 Hz
  // formas comuns gastam o tiro em ritmo de 25 Hz (× TANK_HIT_TICK); drones e inimigos das arenas ficam como antes
  if (src.kind === 'shape') return dst.kind === 'tank' ? src.touch : src.res * (dst.type === 'drone' ? 1 : src.E ? PEN_RES_K : PEN_RES_K_SHAPE * TANK_HIT_TICK);
  // contra formas, inimigos e tanques o último tick é proporcional ao que sobrou do projétil; tiro × tiro = BULLET_VS_BULLET do dano
  // dano e desgaste no mesmo ritmo (25 Hz): o nº de tiros para matar não muda, o tiro só fica mais tempo dentro (entra mais fundo)
  if (dst.kind === 'shape') return src.dmg * (dst.E || src.type === 'drone' ? 1 : TANK_HIT_TICK) * Math.min(1, src.hp / dmgFrom(dst, src));
  if (dst.kind === 'bullet') return src.dmg * BULLET_VS_BULLET * TANK_HIT_TICK;
  if (dst.kind === 'tank' && src.owner && src.owner.kind === 'tank') return src.dmg * BULLET_VS_TANK * TANK_HIT_TICK * Math.min(1, src.hp / dmgFrom(dst, src));
  return src.dmg;
}
// Empurrão que um projétil dá no alvo: proporcional ao "momento" do projétil (massa × velocidade)
function knockback(bl, tgt, nx, ny) {
  if (tgt.kind === 'bullet') return;
  const mul = bulletPushOf(tgt); if (!(mul > 0)) return;   // BULLET_PUSH: 0 = este tipo de alvo não é empurrado
  const sp = Math.hypot(bl.vx, bl.vy);
  let dx = nx, dy = ny; // sem velocidade (armadilha parada): empurra pela normal do contato
  if (sp > 0.5) { dx = bl.vx / sp; dy = bl.vy / sp; }
  if (tgt.kind === 'tank') {   // tanques: como as formas (o tiro atravessa e empurra um pouco), com força fixa
    if (tgt.prot > 0) return;
    // deslocamento total ≈ TANK_KNOCK_K × massa do tiro × velocidade ÷ massa do tanque × 10 (entra suave pela inércia)
    const f = mul * TANK_KNOCK_K * bl.mass * Math.min(Math.max(sp, 2), 30) / tgt.mass * (1 - (tgt.moveDrag || MOVE_DRAG)) / 0.1;
    tgt.vx += dx * f; tgt.vy += dy * f; return;
  }
  const f = mul * KNOCK_K * bl.mass * Math.max(sp, 2) / tgt.mass;
  tgt.vx += dx * f; tgt.vy += dy * f;
}
function hurt(e, amount, src) {
  if (amount <= 0) return;
  if (e.kind === 'tank' && (e.prot > 0 || e.selfKill || e.god)) return;   // god: modo deus do painel ADM
  const k = src.kind === 'tank' ? src : src.kind === 'bullet' ? src.owner : null;
  if (e.kind === 'tank' && k && levelShield(e, k)) return;   // auras etc.: proteção por diferença de nível
  // roubo de vida: parte do dano que acerta tanques e formas volta para quem causou
  if (k && k !== e && k.lifesteal > 0 && !k.dead && e.kind !== 'bullet' && e.hp > 0) k.hp = Math.min(k.maxHp, k.hp + Math.min(amount, e.hp) * k.lifesteal);
  e.hp -= amount; e.flash = 4;
  if (e.kind === 'tank') e.lastHurt = tick;
  e.killer = k;
  if (e.ai && k && k !== e && k.kind === 'tank') { e.ai.grudge = k; e.ai.grudgeT = tick; }   // bot lembra de quem atirou nele
  e.killerName = k && k.kind === 'tank' ? (k.name || 'um tanque sem nome') : 'um ' + ((k && k.name) || src.name || 'polígono');
}
const isPlainBullet = e => e.kind === 'bullet' && e.type === 'bullet';
// fa / fb: quanto 'a' e 'b' aceitam ser empurrados (1 = normal, 0 = não se mexem)
function push(a, b, nx, ny, ov, k, fa = 1, fb = 1) {
  const tot = a.mass + b.mass;
  if (fa > 0 && !isPlainBullet(a)) { const f = fa * ov * k * b.mass / tot; a.vx -= nx * f; a.vy -= ny * f; }
  if (fb > 0 && !isPlainBullet(b)) { const f = fb * ov * k * a.mass / tot; b.vx += nx * f; b.vy += ny * f; }
}
// Contato "macio" (corpo a corpo, formas, drones/armadilhas): sem ricochete. Desfaz a sobreposição aos poucos
// mexendo na posição e tira só a parte da velocidade que vai de encontro ao outro (choque inelástico, dividido pela massa).
// Quem bate perde parte do movimento e empurra o outro junto; ninguém é arremessado para trás.
function soften(a, b, nx, ny, ov, fa = 1, fb = 1) {
  const ia = fa > 0 && !isPlainBullet(a) ? fa / a.mass : 0, ib = fb > 0 && !isPlainBullet(b) ? fb / b.mass : 0, it = ia + ib;
  if (!(it > 0)) return;
  const c = ov * SOFT_POS_K / it;
  a.x -= nx * c * ia; a.y -= ny * c * ia; b.x += nx * c * ib; b.y += ny * c * ib;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;   // < 0: aproximando
  if (vn >= 0) return;
  const j = -vn * SOFT_VEL_K / it;
  a.vx -= nx * j * ia; a.vy -= ny * j * ia; b.vx += nx * j * ib; b.vy += ny * j * ib;
}
// O alvo empurra o tiro para fora pela normal (ox, oy: do alvo para o tiro), proporcional à profundidade.
// De lado o empurrão desvia por inteiro (de raspão o tiro escorrega e sai); para trás só freia (BULLET_ESCAPE_ALONG)
// e nunca inverte o tiro: pelo centro ele vai parando lá dentro enquanto gasta a penetração.
function bulletEscape(bl, body, ox, oy, ov, K) {
  if (!(K > 0)) return;
  bl.escT = tick;   // ainda dentro do alvo: só volta ao trajeto depois de sair
  const k = K * ov * body.mass / (body.mass + bl.mass);
  // armadilha: empurrada pela normal sem limite de ângulo — pode frear, parar e voltar de costas (e sai mesmo parada lá dentro)
  if (bl.type === 'trap') { bl.vx = bl.vx * TRAP_PUSH.drag + ox * k; bl.vy = bl.vy * TRAP_PUSH.drag + oy * k; return; }
  const sp = Math.hypot(bl.vx, bl.vy); if (sp < 0.05) return;   // tiro parado lá dentro: fica até gastar a penetração
  const ux = bl.vx / sp, uy = bl.vy / sp, along = ox * ux + oy * uy;
  const px = ox - along * ux, py = oy - along * uy;
  const fwd = Math.max(0, sp + along * k * (along < 0 ? BULLET_ESCAPE_ALONG : 1));   // velocidade na direção do voo, nunca negativa
  bl.vx = ux * fwd + px * k; bl.vy = uy * fwd + py * k;
  // desvio limitado a BULLET_MAX_DEFLECT (45°) da direção do disparo: o tiro nunca vira de lado nem volta
  if (bl.v0x !== undefined) {
    const s = Math.hypot(bl.vx, bl.vy); if (s < 0.01) return;
    const a0 = Math.atan2(bl.v0y, bl.v0x), d = angDiff(a0, Math.atan2(bl.vy, bl.vx));
    if (Math.abs(d) > BULLET_MAX_DEFLECT) { const a = a0 + Math.sign(d) * BULLET_MAX_DEFLECT; bl.vx = Math.cos(a) * s; bl.vy = Math.sin(a) * s; }
  }
}
// Armadilhas: funcionam como um projétil pesado. Entram no tanque/polígono/inimigo e gastam a penetração lá dentro
// (causando dano), mas o alvo quase não consegue desviá-las nem empurrá-las.
// TRAP_PUSH.bullet = quanto tiros as empurram (0 = nada) · TRAP_PUSH.escape = quanto o alvo desvia a armadilha para fora,
// em relação a um tiro comum (1 = igual a um tiro; menor = mais pesada, entra mais fundo)
// Empurrão no alvo (tanque, polígono, inimigo): suave e sem impulso — move o alvo um pouco por tick, sem acumular velocidade,
// então para assim que a armadilha sai e ninguém é ejetado. Força pela profundidade (SDF invertido):
// borda = TRAP_PUSH.edge × body · centro = body (px por tick), × TRAP_PUSH.on do tipo de alvo (0 = não é empurrado).
// drag: atrito da armadilha dentro de um alvo (por tick): ela freia lá dentro e é empurrada de volta, de costas, por onde entrou
const TRAP_PUSH = { bullet: 0, escape: 0.3, drag: 0.85, body: 1.2, edge: 0.15, on: { tank: 1, shape: 1, boss: 0.3, enemy: 0.5 } };
function trapPushBody(tr, body, ox, oy) {   // (ox, oy): direção da armadilha para o alvo
  const d = Math.hypot(body.x - tr.x, body.y - tr.y), R = tr.r + body.r;
  const depth = Math.max(0, Math.min(1, 1 - d / R));   // 0 na borda · 1 no centro
  const f = TRAP_PUSH.body * (TRAP_PUSH.edge + (1 - TRAP_PUSH.edge) * depth) * (body.kind === 'tank' ? TRAP_PUSH.on.tank : body.E ? TRAP_PUSH.on.enemy : body.boss ? TRAP_PUSH.on.boss : TRAP_PUSH.on.shape);
  if (!(f > 0)) return;
  body.x += ox * f; body.y += oy * f;
}
const isTrap = e => e.kind === 'bullet' && e.type === 'trap';
// Drones atingidos por tiros: um empurrão só (no primeiro contato), pequeno e suave.
// DRONE_PUSH.k = fração do "momento" do tiro passada ao drone (0 = nada) · DRONE_PUSH.max = velocidade máx. do empurrão (px/tick)
// DRONE_PUSH.ease = quanto do empurrão entra por tick (o resto entra nos ticks seguintes: sem tranco)
const DRONE_PUSH = { k: 0.25, max: 2.5, ease: 0.2 };
const isDrone = e => e.kind === 'bullet' && e.type === 'drone';
function droneHit(dr, bl) {
  if (!bl.dpush) bl.dpush = new Set(); if (bl.dpush.has(dr.id)) return; bl.dpush.add(dr.id);   // uma vez por par tiro/drone
  const sp = Math.hypot(bl.vx, bl.vy); if (sp < 0.5) return;
  const f = Math.min(DRONE_PUSH.max, DRONE_PUSH.k * sp * bl.mass / (bl.mass + dr.mass));
  dr.pvx = (dr.pvx || 0) + bl.vx / sp * f; dr.pvy = (dr.pvy || 0) + bl.vy / sp * f;
}
function firstTouch(bl, o) { if (!bl.hit) bl.hit = new Set(); if (bl.hit.has(o.id)) return false; bl.hit.add(o.id); return true; }
function collide(a, b) {
  if (a.dead || b.dead) return;
  const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, ov = rr - d;
  if (levelShield(a, b)) {   // nível muito diferente (modos arena): um não machuca o outro, tiros atravessam
    if (a.kind === 'tank' && b.kind === 'tank') soften(a, b, nx, ny, ov);
    return;
  }
  if (a.team === b.team) {
    if (a.kind === 'shape' || (a.type === 'drone' && b.type === 'drone')) push(a, b, nx, ny, ov, 0.05);
    return;
  }
  const da = dmgFrom(b, a), db = dmgFrom(a, b);
  hurt(a, da, b); hurt(b, db, a);
  // o empurrão acontece uma vez por contato (o dano continua a cada tick enquanto atravessa)
  if (a.kind === 'bullet' && !isTrap(a) && firstTouch(a, b)) knockback(a, b, nx, ny);   // armadilha: sem tranco (empurra suave, trapPushBody)
  if (b.kind === 'bullet' && !isTrap(b) && firstTouch(b, a)) knockback(b, a, -nx, -ny);
  if (isPlainBullet(a) && isPlainBullet(b)) return;
  // tiro/drone atravessando um tanque: o tanque NÃO é empurrado tick a tick (só o empurrão único do knockback);
  // em troca o tanque empurra o tiro para fora (desvia) e o freia um pouco. Armadilhas continuam sendo obstáculo.
  const bt = a.kind === 'bullet' && b.kind === 'tank' ? [a, b, -1] : b.kind === 'bullet' && a.kind === 'tank' ? [b, a, 1] : null;
  if (bt) {   // tiro, drone ou armadilha dentro de um tanque
    const [bl, tk, s] = bt;
    bulletEscape(bl, tk, s * nx, s * ny, ov, BULLET_ESCAPE.tank * (isTrap(bl) ? TRAP_PUSH.escape : 1));   // s: aponta do tanque para o tiro
    if (bl.type === 'bullet') { bl.vx *= BULLET_DRAG_IN_TANK; bl.vy *= BULLET_DRAG_IN_TANK; }
    if (isTrap(bl) && tk.prot <= 0) trapPushBody(bl, tk, -s * nx, -s * ny);   // armadilha empurra o tanque para fora, suave
    return;
  }
  // tiro (projétil/drone/armadilha) encostado num alvo: o alvo só é empurrado conforme BULLET_PUSH (o tiro segue normal)
  const ab = a.kind === 'bullet', bb = b.kind === 'bullet';
  if (ab !== bb) {
    const fa = ab ? 1 : bulletPushOf(a), fb = bb ? 1 : bulletPushOf(b);
    const proj = e => isPlainBullet(e) || isTrap(e);   // armadilha = projétil pesado
    if (proj(a) || proj(b)) {   // projétil numa forma: empurra a forma e é empurrado para fora dela (a armadilha, bem menos)
      if (isTrap(a)) trapPushBody(a, b, nx, ny); else if (isTrap(b)) trapPushBody(b, a, -nx, -ny);   // armadilha: empurrão suave pela profundidade
      else push(a, b, nx, ny, ov, OVERLAP_PUSH_K, fa, fb);
      const pa = proj(a), bl = pa ? a : b, k = BULLET_ESCAPE.shape * (isTrap(bl) ? TRAP_PUSH.escape : 1);
      if (pa) bulletEscape(a, b, -nx, -ny, ov, k); else bulletEscape(b, a, nx, ny, ov, k);
    }
    else soften(a, b, nx, ny, ov, fa, fb);   // drone encostado: sem quique
    return;
  }
  if (isDrone(a) && isPlainBullet(b)) { droneHit(a, b); return; }   // tiro × drone: empurrão pequeno e suave
  if (isDrone(b) && isPlainBullet(a)) { droneHit(b, a); return; }
  // tiro × armadilha: a armadilha é um obstáculo como um polígono (desvia e freia o tiro enquanto ele gasta a penetração), mas não se mexe
  if (isTrap(a) && isPlainBullet(b)) { bulletEscape(b, a, nx, ny, ov, BULLET_ESCAPE.shape); return; }
  if (isTrap(b) && isPlainBullet(a)) { bulletEscape(a, b, -nx, -ny, ov, BULLET_ESCAPE.shape); return; }
  if (ab && bb) { soften(a, b, nx, ny, ov, isTrap(a) ? TRAP_PUSH.bullet : 1, isTrap(b) ? TRAP_PUSH.bullet : 1); return; }   // tiro × tiro (armadilha não é empurrada)
  soften(a, b, nx, ny, ov);   // tanque × tanque, tanque × forma…
}
function doCollisions() {
  grid.clear();
  const all = tanks.concat(shapes, bullets);
  for (const e of all) {
    const x0 = Math.floor((e.x - e.r) / GRID), x1 = Math.floor((e.x + e.r) / GRID);
    const y0 = Math.floor((e.y - e.r) / GRID), y1 = Math.floor((e.y + e.r) / GRID);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const k = cx * 4096 + cy; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(e);
    }
    e._s = 0;
  }
  for (const a of all) {
    const x0 = Math.floor((a.x - a.r) / GRID), x1 = Math.floor((a.x + a.r) / GRID);
    const y0 = Math.floor((a.y - a.r) / GRID), y1 = Math.floor((a.y + a.r) / GRID);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const c = grid.get(cx * 4096 + cy); if (!c) continue;
      for (const b of c) {
        if (b.id <= a.id || b._s === a.id) continue;
        b._s = a.id; collide(a, b);
      }
    }
  }
}

// Aura do corpo: dano contínuo em tudo que é inimigo dentro do raio (menos projéteis comuns) e cura própria
let auraStamp = 0;
function auraPass() {
  for (const t of tanks) {
    const h = BODIES[t.hull]; if (!h || t.dead || t.hp <= 0) continue;
    if (h.heal > 0 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.maxHp * h.heal * 0.0004);
    if (!h.auras.length) continue;
    const c = Math.cos(t.angle), s = Math.sin(t.angle), tz = zoneOf(t);
    for (const a of h.auras) {
      const ax = t.x + (a.x * c - a.y * s) * t.r, ay = t.y + (a.x * s + a.y * c) * t.r;
      const R = t.r * a.range, dmg = a.power * t.bDmg * 0.03, st = ++auraStamp;
      const x0 = Math.floor((ax - R) / GRID), x1 = Math.floor((ax + R) / GRID), y0 = Math.floor((ay - R) / GRID), y1 = Math.floor((ay + R) / GRID);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const cell = grid.get(cx * 4096 + cy); if (!cell) continue;
        for (const e of cell) {
          if (e._au === st || e === t || e.dead || e.hp <= 0 || e.team === t.team || isPlainBullet(e) || zoneOf(e) !== tz) continue;
          e._au = st;
          const dx = e.x - ax, dy = e.y - ay, rr = R + e.r;
          if (dx * dx + dy * dy < rr * rr) hurt(e, dmg, t);
        }
      }
    }
  }
}
// ---------- Mortes ----------
function killTank(t) {
  t.dead = true; dying.push({ e: t, t: 0 });
  const k = t.killer, Z = zoneAt(t.x);
  if (k && !k.dead && k.kind === 'tank') {
    k.addScore(t.score * 0.5); k.kills++;
    notify(k, 'Você destruiu ' + (t.name || 'um tanque sem nome') + '!', '#ee6b5a');
  }
  for (const b of bullets) if (b.owner === t && b.type === 'drone') b.dead = true;
  if (t === player) onPlayerDeath();
  else if (t.remote) { if (NET.onRemoteDeath) NET.onRemoteDeath(t); }
  else if (t.isBot && t.z > 0) Z.nextBot = tick + 300 + (Math.random() * 300 | 0);   // bots das arenas renascem lá mesmo
  else if (t.isBot && BOTS_ON && tanks.filter(x => x.isBot && !x.z && x !== t && x.hp > 0).length + respawnQueue.length < MATCH.botCount)
    respawnQueue.push(tick + 180 + (Math.random() * 300 | 0));
}
function cleanup() {
  compact(shapes, s => {
    if (s.hp > 0) return true;
    s.dead = true;
    if (s.killer && !s.killer.dead && s.killer.addScore) s.killer.addScore(s.xp * (s.killer.isBot ? botXpMul(s.killer) : 1));
    dying.push({ e: s, t: 0 }); return false;
  });
  compact(bullets, b => {
    if (!b.dead && b.hp > 0) return true;
    b.dead = true; dying.push({ e: b, t: 0 }); return false;
  });
  for (const t of tanks) if (t.dom && t.hp <= 0) domCapture(t);   // dominador não morre: muda de time
  compact(tanks, t => { if (t.hp > 0) return true; killTank(t); return false; });
  compact(dying, d => ++d.t < 12);
  compact(respawnQueue, when => { if (tick >= when) { makeBot(botSpawnScore()); return false; } return true; });
}

function update() {
  if (NET.client) { NET.clientStep(); return; }
  tick++;
  const zc = ZONES.map(() => 0), ec = ZONES.map(() => 0);   // formas e inimigos por arena
  for (const s of shapes) { const z = s.z || 0; if (s.E) ec[z] = (ec[z] || 0) + 1; else zc[z] = (zc[z] || 0) + 1; }
  spawnAcc += MATCH.spawnRate / 60;
  while (spawnAcc >= 1) { spawnAcc--; if (zc[0] < MATCH.maxShapes) { spawnShape(0); zc[0]++; } else { spawnAcc = 0; break; } }
  if (zc[0] > MATCH.maxShapes + 50 && tick % 30 === 0) { const s = shapes.find(s => !s.z && !s.killer && !s.E); if (s) { s.dead = true; compact(shapes, x => x !== s); } }
  zoneMaintain(zc, ec);
  for (const t of tanks) t.droneCount = 0;
  for (const s of shapes) if (s.E) s.droneCount = 0;
  for (const b of bullets) if (b.type === 'drone' && !b.dead) b.owner.droneCount++;
  for (const t of tanks) { if (t.dom) domUpdate(t); else if (t.isBot) botUpdate(t); else if (t.remote) remoteInput(t); else playerInput(t); tankUpdate(t); if (!t.isBot) portalCheck(t); }
  for (const s of shapes) shapeUpdate(s);
  for (const b of bullets) bulletUpdate(b);
  doCollisions();
  auraPass();
  enemyAuras();
  modeStep();   // bases dos times, rodadas da Dominação, convites
  statQueueStep(player);
  cleanup();
  for (const m of msgs) m.t--;
  compact(msgs, m => m.t > 0);
  for (const f of fx) f.t++;
  compact(fx, f => f.t < FX_T);
  if (NET.host) NET.hostStep();
}
