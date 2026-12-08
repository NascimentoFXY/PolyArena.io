'use strict';
/* =========================================================
   GERADOR DE TANQUES — cria árvores de evolução por arquétipo
   (tiro, metralhadora, sniper, aríete, drones, armadilhas, cura, velocista).

   Modelo "genoma que cresce" (como Colmeia → Matriarca → Mothership → Celestial → Divine Mothership):
   - Cada linha nasce de uma forma inicial do arquétipo (ex.: drones = 2 lançadores laterais).
   - Cada estágio copia o anterior e faz UMA mudança visível:
       MAIS      a forma principal ganha peças (2 → 4 → 8 → 12 lançadores…)        → nome novo
       MAIOR     mesma forma, maior e mais forte                                     → mesmo nome, título novo
       CAMADA    entra uma peça que fica (anel de armadilhas, canhão, escolta…)      → às vezes nome novo
       TRAÇO     muda o comportamento (kamikaze, invisível, gira, munição pesada…)   → nome novo
     Assim dá para seguir a linha com os olhos: cada tanque é o anterior + alguma coisa.
   - Ramificações: os ramos saem do mesmo tanque e cada um puxa para um lado
     (um multiplica peças, outro ganha traços/força, outro ganha camadas).
   - Força: a vida base cresce 2 por nível, então dano/penetração crescem junto + ganho (nível/45)^0,25.
     O dano total dos canos é normalizado: mais canos = cada um mais fraco (o visual cresce sem explodir o dano).
   - Nomes: título da faixa de nível (Ascended, Celestial, Divine…) + nome da forma.
   Usa as globais do jogo (pasta game/) e o visual do editor (classes .ed-*).
   ========================================================= */
(() => {
  function rng32(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const r2 = v => Math.round(v * 100) / 100;
  const pickR = (R, a) => a[Math.floor(R() * a.length)];
  const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
  const TITLES = [[90, '', ''], [200, 'Ascended', 'ascended'], [300, 'Celestial', 'celestial'], [400, 'Divine', 'divine'], [500, 'Angelical', 'angelical'],
    [650, 'Ethereal', 'ethereal'], [800, 'Astral', 'ethereal'], [1000, 'Primordial', 'primordial'], [1250, 'Cosmic', 'cosmic'],
    [1600, 'Eternal', 'infinite'], [2200, 'Infinite', 'infinite'], [Infinity, 'Omega', 'infinite']];
  const titleOf = L => TITLES.find(t => L < t[0]);
  const clone = o => JSON.parse(JSON.stringify(o));
  const fanOf = (m, step, f) => Array.from({ length: m }, (_, j) => { const off = j - (m - 1) / 2; return f(off * step, Math.abs(off), j); });

  // ---------- moldes de cano (unidade) ----------
  const SHOT = { len: 1.9, w: 0.8, dmg: 1, reload: 1 };
  const FLARE = { shape: 'flare', len: 1.9, w: 0.9, reload: 0.45, dmg: 0.45, spread: 0.3 };
  const LONG = { len: 2.6, w: 0.7, reload: 1.8, speed: 1.8, dmg: 1.4, pen: 1.4, spread: 0, recoil: 2.5, life: 1.3 };
  const DRONE = { type: 'drone', shape: 'drone', len: 1.6, w: 0.8, reload: 2, dmg: 0.7, pen: 1.2 };
  const TRAPT = { type: 'trap', shape: 'trap', len: 1.5, w: 0.8, reload: 1.5, pen: 1.5, speed: 2, life: 12, recoil: 0.3 };
  const SPIKE = { shape: 'trap', len: 1.22, w: 0.75, reload: 40, dmg: 0.1, pen: 0.3, recoil: 0, fixed: true };   // só visual
  const THR = { shape: 'flare', len: 1.5, w: 0.75, reload: 0.6, dmg: 0.22, pen: 0.55, recoil: 6, life: 0.5, spread: 0.25, fixed: true };   // propulsor

  // quantas peças um grupo pode ter, por disposição (cada "mais" sobe um ou dois degraus)
  const STEPS = { ring: [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 28, 32], fan: [1, 2, 3, 5, 7, 9], twin: [1, 2, 3, 4], stack: [1, 2, 3] };
  // grupo: { key, label, layout (ring/fan/twin/stack), n, max, a0 ('off' = entre as peças), step (fan), tmpl, s (escala), thinRef }
  const G = (o) => Object.assign({ s: 1, a0: 0, step: 0.4, thinRef: 6 }, o);

  // ---------- camadas: peças que entram e ficam (como o anel de armadilhas da Divine Mothership) ----------
  const LAY = {
    rearPair: { label: 'canos traseiros', g: { layout: 'fan', a0: PI, step: 0.7, n: 2, max: 3, tmpl: { len: 1.5, w: 0.6, dmg: 0.4 } } },
    sideGuns: { label: 'canos laterais', g: { layout: 'ring', a0: PI / 2, n: 2, max: 2, tmpl: { len: 1.6, w: 0.55, dmg: 0.4 } } },
    innerRing: { label: 'anel interno', g: { layout: 'ring', a0: 'off', n: 4, max: 12, tmpl: { len: 1.3, w: 0.38, dmg: 0.3, reload: 0.8 } } },
    trapRing: { label: 'anel de armadilhas', g: { layout: 'ring', a0: 0, n: 3, max: 8, tmpl: { type: 'trap', shape: 'trap', len: 1.25, w: 0.45, reload: 0.9, dmg: 1.2, pen: 2.5, size: 0.5, life: 3, speed: 2, recoil: 0.3 } } },
    escort: { label: 'drones de escolta', drones: 3, g: { layout: 'ring', a0: PI / 2, n: 2, max: 6, tmpl: { type: 'drone', shape: 'drone', len: 1.35, w: 0.6, reload: 2.4, dmg: 0.6, size: 0.8, pen: 1 } } },
    frontCannon: { label: 'canhão frontal', g: { layout: 'twin', n: 1, max: 2, tmpl: { len: 2.15, w: 1, dmg: 1.5, pen: 1.5, reload: 1.7, recoil: 3 } } },
    frontGun: { label: 'canhão', g: { layout: 'twin', n: 1, max: 3, tmpl: { len: 1.95, w: 0.75, dmg: 1 } } },
    thrusters: { label: 'propulsores', g: { layout: 'fan', a0: PI, step: 0.5, n: 2, max: 5, tmpl: THR } },
    spikes: { label: 'espinhos', g: { layout: 'ring', a0: 'off', n: 6, max: 16, tmpl: SPIKE } },
    giantTrap: { label: 'armadilha gigante', g: { layout: 'twin', n: 1, max: 1, tmpl: { type: 'trap', shape: 'trap', len: 1.7, w: 1.3, reload: 2.5, dmg: 1.9, pen: 2.6, speed: 2, life: 17, recoil: 0.5 } } },
    sideSpawners: { label: 'lançadores laterais', drones: 4, g: { layout: 'ring', a0: PI / 2, n: 2, max: 4, tmpl: { type: 'drone', shape: 'drone', len: 1.45, w: 0.75, reload: 2.2, dmg: 0.7, pen: 1.2 } } },
  };
  // ---------- traços: mudanças de comportamento (dão nome novo) ----------
  const TRAIT = {
    fuse: { label: 'drones kamikaze', ok: gm => gm.groups[0].tmpl.type === 'drone', fx: gm => { gm.groups[0].tmpl.fuse = 2.2; } },
    giantDrones: { label: 'drones gigantes', ok: gm => gm.groups[0].tmpl.type === 'drone' && gm.groups[0].n <= 6, fx: gm => { const t = gm.groups[0].tmpl; t.w *= 1.45; t.size = 1.7; t.dmg *= 2.2; t.pen = 2.2; t.reload *= 1.5; gm.droneK = 0.55; } },
    spin: { label: 'gira sozinho', ok: gm => gm.groups[0].layout === 'ring' && gm.groups[0].n >= 4 && gm.groups[0].tmpl.type !== 'drone', fx: gm => { gm.spin = true; } },
    invis: { label: 'invisível parado', ok: () => true, fx: gm => { gm.invis = true; } },
    rail: { label: 'cano de trilho', ok: gm => !gm.groups[0].tmpl.shape, fx: gm => { const t = gm.groups[0].tmpl; t.len += 0.55; t.speed = (t.speed || 1) * 1.3; t.pen = (t.pen || 1) * 1.3; gm.fov += 0.25; } },
    heavy: { label: 'munição pesada', ok: gm => !gm.groups[0].tmpl.type || gm.groups[0].tmpl.type === 'trap', fx: gm => { const t = gm.groups[0].tmpl; t.w *= 1.3; t.size = (t.size || 1) * 1.3; t.reload *= 1.5; t.dmg *= 1.4; t.recoil = (t.recoil || 1) * 2; } },
    swift: { label: 'mais veloz', ok: () => true, fx: gm => { gm.speedK *= 1.07; } },
    vamp: { label: 'vampiro', ok: () => true, fx: gm => { gm.leech += 0.12; } },
  };

  // ---------- arquétipos ----------
  // mains: formas iniciais possíveis (a semente escolhe uma; a linha inteira cresce a partir dela)
  // start: camadas que já vêm no primeiro estágio · layers: camadas que podem entrar · names: nomes da linha
  const ARCH = {
    drones: {
      label: 'Drones', desc: 'Lançadores de drones. Começa com 2 lançadores (como a Colmeia) e vai ganhando mais lançadores, mais finos e mais drones (Matriarca → Mothership), além de camadas como anel de armadilhas e canhão.',
      hint: ['choir_a'], k: [1, 1, 1, 1, 1, 0.9, 1, 1], dps: 0, fov: 1.1,
      mains: [G({ layout: 'ring', a0: 'off', n: 2, max: 32, thinRef: 4, tmpl: DRONE })],
      layers: ['trapRing', 'frontCannon', 'escort', 'innerRing', 'rearPair'], traits: ['fuse', 'giantDrones', 'vamp'],
      names: ['Colmeia', 'Vespeiro', 'Cardume', 'Revoada', 'Enxame', 'Rainha', 'Matriarca', 'Colônia', 'Imperatriz', 'Soberana', 'Cruzador', 'Nave-Mãe', 'Frota', 'Legião', 'Arca', 'Armada'],
    },
    tiro: {
      label: 'Tiro (multicanhão)', desc: 'Muitos canos. Conforme a semente começa em leque (Trio → Penta…), em cruz (Cruz → Octo → anel) ou gêmeo, e ganha canos e camadas (traseiros, laterais, anel interno).',
      hint: ['seraph_a'], k: [1, 1, 1, 1, 1, 1, 1, 1], dps: 1.8, fov: 1.05,
      mains: [G({ layout: 'fan', n: 3, max: 9, step: 0.38, tmpl: { ...SHOT, w: 0.75 } }), G({ layout: 'ring', n: 4, max: 16, tmpl: { ...SHOT, w: 0.75 } }), G({ layout: 'twin', n: 2, max: 4, tmpl: { ...SHOT, w: 0.72 } })],
      layers: ['rearPair', 'sideGuns', 'innerRing', 'trapRing', 'escort', 'frontCannon'], traits: ['spin', 'heavy'],
      names: ['Trio', 'Tridente', 'Leque', 'Penta', 'Estrela', 'Bússola', 'Pavão', 'Coroa', 'Hidra', 'Cérbero', 'Vórtice', 'Turbina', 'Quimera', 'Rosácea', 'Halo', 'Sol'],
    },
    metralhadora: {
      label: 'Metralhadora', desc: 'Canos cônicos de muita cadência: começa num cano largo e vira gatling (canos lado a lado) ou leque de canos cônicos, ganhando camadas.',
      hint: ['valkyrie_a', 'seraph_a'], k: [1, 1, 1, 0.97, 0.95, 1, 1.1, 1], dps: 1.9, fov: 1,
      mains: [G({ layout: 'twin', n: 1, max: 4, tmpl: FLARE }), G({ layout: 'fan', n: 1, max: 7, step: 0.3, tmpl: FLARE })],
      layers: ['rearPair', 'trapRing', 'escort', 'thrusters', 'sideGuns'], traits: ['heavy', 'swift'],
      names: ['Rajada', 'Gatling', 'Moedor', 'Granizo', 'Saraivada', 'Tormenta', 'Trovoada', 'Ciclone', 'Tufão', 'Monção', 'Dilúvio', 'Metralha Real', 'Chuva de Aço'],
    },
    sniper: {
      label: 'Sniper', desc: 'Tiros longos e fortes, visão enorme. Um cano longo que vira dois ou três (lado a lado) ou empilhado (caçador), com defesa traseira, invisibilidade ou cano de trilho.',
      hint: ['arbiter_a'], k: [1, 1, 1, 1.05, 1, 1, 1, 0.97], dps: 0.95, fov: 1.45,
      mains: [G({ layout: 'twin', n: 1, max: 3, tmpl: LONG }), G({ layout: 'stack', n: 1, max: 3, tmpl: LONG })],
      layers: ['rearPair', 'sideGuns', 'trapRing', 'thrusters', 'escort'], traits: ['invis', 'rail', 'heavy'],
      names: ['Lança', 'Agulha', 'Caçador', 'Falcoeiro', 'Duelista', 'Espectro', 'Arauto', 'Trilho', 'Railgun', 'Olho de Águia', 'Ceifador', 'Tribunal', 'Sentença'],
    },
    ariete: {
      label: 'Aríete (corpo a corpo)', desc: 'Vive de bater: espinhos em volta (que vão multiplicando), propulsores atrás, muita vida e dano de corpo.',
      hint: [], k: [1.6, 1.4, 2.6, 0.8, 0.6, 0.45, 1, 1.12], dps: 0, fov: 1, size: 1.1,
      mains: [G({ layout: 'ring', a0: 'off', n: 4, max: 24, tmpl: SPIKE, thinRef: 8 })], start: ['thrusters'],
      layers: ['trapRing', 'escort', 'sideGuns'], traits: ['swift', 'vamp'],
      names: ['Bisão', 'Touro', 'Javali', 'Ouriço', 'Cardo', 'Meteoro', 'Bólido', 'Mamute', 'Serra', 'Moenda', 'Avalanche', 'Trovão', 'Titã', 'Monólito'],
    },
    armadilha: {
      label: 'Armadilhas', desc: 'Lançadores de armadilhas: um lançador que vira anel (3, 4, 6, 8 lados), com armadilha gigante, canhão ou drones.',
      hint: ['bastion_a'], k: [1, 1.1, 1, 1, 1, 1, 1, 1], dps: 1.1, fov: 1.15,
      mains: [G({ layout: 'ring', n: 1, max: 8, tmpl: TRAPT })],
      layers: ['giantTrap', 'frontCannon', 'escort', 'rearPair', 'spikes'], traits: ['heavy'],
      names: ['Armadilheiro', 'Tripé', 'Minador', 'Sapador', 'Barricada', 'Fortim', 'Trincheira', 'Muralha', 'Baluarte', 'Labirinto', 'Redoma', 'Bastilha', 'Cidadela'],
    },
    cura: {
      label: 'Cura (roubo de vida)', desc: 'Parte do dano volta como vida e a regeneração é alta. Canos gêmeos ou em anel que se multiplicam, ganhando drones, armadilhas e mais roubo de vida.',
      hint: [], k: [3, 1.15, 1, 1, 1, 0.85, 1, 1], dps: 1.5, fov: 1.05, leech: 0.15,
      mains: [G({ layout: 'twin', n: 2, max: 4, tmpl: { ...SHOT, w: 0.7 } }), G({ layout: 'ring', n: 2, max: 12, tmpl: { ...SHOT, w: 0.65 } })],
      layers: ['innerRing', 'escort', 'trapRing', 'rearPair'], traits: ['vamp', 'heavy'],
      names: ['Médico', 'Curandeiro', 'Clérigo', 'Monge', 'Xamã', 'Druida', 'Lótus', 'Elixir', 'Paladino', 'Templário', 'Fênix', 'Vitae', 'Oráculo', 'Santuário'],
    },
    velocista: {
      label: 'Velocista', desc: 'Propulsores atrás (o recuo empurra para frente) que vão se multiplicando, com armas na frente.',
      hint: ['valkyrie_a'], k: [1, 0.92, 1.2, 1.05, 1, 1, 1.05, 1.15], dps: 1.2, fov: 1,
      mains: [G({ layout: 'fan', a0: PI, n: 2, max: 7, step: 0.5, tmpl: THR })], start: ['frontGun'],
      layers: ['sideGuns', 'trapRing', 'escort', 'frontCannon'], traits: ['swift', 'heavy'],
      names: ['Foguete', 'Rojão', 'Estilingue', 'Lâmina', 'Navalha', 'Jato', 'Caça', 'Harpia', 'Gavião', 'Cometa', 'Zéfiro', 'Vendaval', 'Relâmpago'],
    },
  };

  // ---------- força pelo nível ----------
  function power(L, force) {
    const r = Math.max(1, L / 45), lg = Math.log2(r), g = Math.pow(r, 0.25);
    const hpR = (190 + 2 * (L - 1)) / 278, ttk = Math.pow(r, 0.12);
    return { r, lg, g: g * Math.sqrt(force), dmg: Math.max(1, hpR * g / ttk) * force };
  }
  const lvlQ = L => Math.max(0, Math.min(1, Math.log2(L / 15) / Math.log2(100)));

  // ---------- genoma → canos ----------
  function renderGroup(g) {
    const T = g.tmpl, n = g.n, s = g.s || 1;
    const thin = g.layout === 'ring' ? Math.max(0.3, Math.min(1, Math.sqrt(g.thinRef / Math.max(n, 1))))
      : g.layout === 'twin' ? Math.min(1, 1.7 / (n + 0.7)) : g.layout === 'fan' && n > 5 ? 0.8 : 1;
    const base = { ...T, len: T.len * s, w: T.w * Math.sqrt(s) * thin };
    delete base.fixed;
    if (g.layout === 'ring') return [B({ ...base, a: g.a0 === 'off' ? PI / Math.max(1, n) : g.a0, rep: n, stagger: n > 1 })];
    if (g.layout === 'fan') return fanOf(n, g.step * (n > 5 ? 0.8 : 1), (a, ao, j) => B({ ...base, a: g.a0 + a, len: base.len * (1 - ao * 0.07), delay: (j / n) % 1 }));
    if (g.layout === 'twin') return fanOf(n, base.w * 0.95, (x, ao, j) => B({ ...base, a: g.a0, x, delay: (j / n) % 1 }));
    // stack: canos empilhados, cada camada mais curta e mais larga (como o Caçador)
    return Array.from({ length: n }, (_, j) => B({ ...base, a: g.a0, len: base.len - 0.38 * j, w: base.w * (1 + 0.3 * j), size: (base.size || 1) * Math.pow(0.75, j), delay: j * 0.12 }));
  }
  const countOf = b => Math.max(1, b.rep || 1);
  function genomeBarrels(gm, A, stage) {
    const out = [], counted = [];
    const order = gm.groups.slice(1).concat(gm.groups[0]);   // camadas atrás, forma principal por cima
    for (const g of order) {
      const bs = renderGroup(g);
      for (const b of bs) { out.push(b); if (!g.tmpl.fixed && b.type !== 'drone') counted.push(b); }
    }
    // o dano total por segundo dos canos fica perto do alvo do arquétipo: mais canos = cada um mais fraco
    if (A.dps > 0 && counted.length) {
      const units = counted.reduce((a, b) => a + b.dmg * countOf(b) / b.reload, 0);
      const f = A.dps * (1 + 0.03 * stage) / units;
      for (const b of counted) b.dmg *= f;
    }
    return out;
  }
  function canMore(g) { const st = STEPS[g.layout]; const i = st.indexOf(g.n); return i >= 0 && i < st.length - 1 && st[i + 1] <= g.max; }
  function more(g, R, q) {
    const st = STEPS[g.layout]; let i = st.indexOf(g.n) + 1;
    if (q > 0.5 && R() < 0.5 && i + 1 < st.length && st[i + 1] <= g.max) i++;   // em níveis altos às vezes pula um degrau
    g.n = st[i];
  }

  // ---------- passo de evolução: UMA mudança visível por estágio ----------
  // bias: peso de cada tipo de mudança (o tronco é equilibrado; cada ramo puxa para um lado)
  const THEMES = [{ more: 2.6, big: 0.6, layer: 0.5, trait: 0.5 }, { more: 0.6, big: 1.6, layer: 0.5, trait: 2.2 }, { more: 0.7, big: 0.6, layer: 2.6, trait: 0.8 }];
  function options(A, gm, bias, last) {
    const o = [], main = gm.groups[0];
    if (canMore(main)) o.push({ kind: 'more', w: 2.2 * bias.more });
    o.push({ kind: 'big', w: (last === 'big' ? 0.25 : 1) * bias.big });
    const free = A.layers.filter(k => !gm.groups.some(g => g.key === k) && !(k === 'trapRing' && main.tmpl.type === 'trap'));
    if (free.length && gm.groups.length < 4) o.push({ kind: 'layer', w: 1.4 * bias.layer, free });
    const grow = gm.groups.slice(1).filter(canMore);
    if (grow.length) o.push({ kind: 'grow', w: 0.8 * bias.layer, grow });
    const tr = A.traits.filter(k => !gm.traits.includes(k) && TRAIT[k].ok(gm));
    if (tr.length) o.push({ kind: 'trait', w: 0.7 * bias.trait, tr });
    return o;
  }
  function mutate(A, gm, R, q, bias, last, force) {
    const ops = options(A, gm, bias, last);
    let op = force ? ops.find(o => o.kind === force) : null;
    if (!op) { let r = R() * ops.reduce((a, o) => a + o.w, 0); op = ops.find(o => (r -= o.w) <= 0) || ops[ops.length - 1]; }
    const main = gm.groups[0];
    switch (op.kind) {
      case 'more': more(main, R, q); return { kind: 'more', rename: true, label: `${main.n} ${main.tmpl.type === 'drone' ? 'lançadores' : main.tmpl.type === 'trap' ? 'lançadores' : main.tmpl === SPIKE || main.tmpl.fixed ? (main.tmpl.recoil > 1 ? 'propulsores' : 'espinhos') : 'canos'}` };
      case 'big': main.s *= 1.1; for (const g of gm.groups.slice(1)) g.s *= 1.04; gm.size *= 1.08; return { kind: 'big', rename: false, label: 'maior e mais forte' };
      case 'layer': {
        const k = op.free[Math.floor(R() * op.free.length)], L = LAY[k];
        gm.groups.push(G({ ...clone(L.g), key: k, label: L.label, tmpl: clone(L.g.tmpl) }));
        return { kind: 'layer', rename: R() < 0.45, label: '+ ' + L.label };
      }
      case 'grow': { const g = op.grow[Math.floor(R() * op.grow.length)]; more(g, R, 0); return { kind: 'grow', rename: false, label: `${g.label} (${g.n})` }; }
      default: { const k = op.tr[Math.floor(R() * op.tr.length)]; TRAIT[k].fx(gm); gm.traits.push(k); return { kind: 'trait', rename: true, label: TRAIT[k].label }; }
    }
  }

  function build(A, gm, L, o, line, stage, change, nameKey) {
    const q = lvlQ(L), pw = power(L, o.force);
    const k = [0, 1, 2, 3, 4, 5, 6, 7].map(i => (A.k ? A.k[i] : 1) * (i === 7 ? gm.speedK : 1));
    const mult = [pw.g * k[0], pw.g * k[1], pw.dmg * 0.6 * k[2], (1 + 0.06 * pw.lg) * k[3], pw.dmg * 0.9 * k[4], pw.dmg * k[5],
      (1 + 0.05 * pw.lg) * k[6], Math.pow(pw.r, -0.03) * k[7]].map(r2);
    const barrels = genomeBarrels(gm, A, stage).map(x => {
      const y = { ...x, len: x.len * line.lenK, w: x.w * line.wK };
      for (const key of ['len', 'w', 'x', 'a', 'reload', 'dmg', 'pen', 'speed', 'size', 'spread', 'recoil', 'life', 'delay', 'fuse']) y[key] = Math.round((y[key] || 0) * 1000) / 1000;
      return y;
    });
    let drones = 0;
    for (const g of gm.groups) if (g.tmpl.type === 'drone') drones += g === gm.groups[0] ? (4 + 3 * g.n) * (gm.droneK || 1) : (LAY[g.key].drones || 3) * g.n / 2;
    const size = r2(Math.min(2.8, (1 + 0.2 * Math.log2(pw.r)) * gm.size * (A.size || 1)));
    return {
      level: L, barrels, size, fov: r2(gm.fov + 0.02 * stage), maxDrones: Math.min(120, Math.round(drones * (1 + 0.3 * q))),
      invis: !!gm.invis, spin: !!gm.spin, deco: titleOf(L)[2], mult,
      lifesteal: gm.leech > 0 ? r2(Math.min(0.9, gm.leech + 0.25 * q)) : 0,
      _key: nameKey, _role: change ? change.label : 'forma inicial', _asc: !!change && !change.rename,
      _mods: gm.groups.slice(1).map(g => g.label),
    };
  }

  function generate(o) {
    const A = ARCH[o.arch], R = rng32(o.seed);
    const line = { id: 'gen_' + o.arch + '_' + o.seed.toString(36), lenK: 0.95 + 0.1 * R(), wK: 0.93 + 0.14 * R() };
    const n = Math.max(1, o.stages), levels = Array.from({ length: n }, (_, i) => Math.round(o.start + (o.end - o.start) * (n === 1 ? 1 : i / (n - 1))));
    const branches = n < 3 ? 1 : Math.max(1, Math.min(3, o.branches));
    const trunkN = branches > 1 ? Math.max(2, Math.round(n * 0.35)) : n;
    // genoma inicial
    const main = clone(A.mains[Math.floor(R() * A.mains.length)]);
    let gm = { groups: [main], size: 1, fov: A.fov, speedK: 1, leech: A.leech || 0, traits: [], spin: false, invis: false };
    for (const k of A.start || []) gm.groups.push(G({ ...clone(LAY[k].g), key: k, label: LAY[k].label, tmpl: clone(LAY[k].g.tmpl) }));
    // nomes: a lista de cada arquétipo vai do mais simples ao mais grandioso; o estágio pega um nome
    // perto da sua posição na linha (início = Colmeia, fim = Armada), sem repetir
    const taken = new Set(Object.keys(C).filter(id => !id.startsWith(line.id)).map(id => C[id].name));   // nomes de tanques que já existem
    const usedN = new Set([...taken].filter(x => A.names.includes(x)));
    const nextName = i => {
      const L = A.names, want = Math.round((n > 1 ? i / (n - 1) : 0) * (L.length - 1));
      for (let d = 0; d < L.length; d++) for (const j of R() < 0.5 ? [want + d, want - d] : [want - d, want + d])
        if (j >= 0 && j < L.length && !usedN.has(L[j])) { usedN.add(L[j]); return L[j]; }
      return L[want];
    };
    const out = [];
    const stepLine = (gm0, from, to, R2, bias, prevC, prevName, forceFirst, branch, idOf) => {
      let g = gm0, prev = prevC, name = prevName, last = null;
      for (let i = from; i < to; i++) {
        let change = null;
        if (i > 0) {
          g = clone(g);
          const q = lvlQ(levels[i]);
          change = mutate(A, g, R2, q, bias, last, i === from ? forceFirst : null);
          if (q > 0.65 && R2() < 0.3) { const c2 = mutate(A, g, R2, q, bias, change.kind); if (c2.rename) change.rename = true; change.label += ' · ' + c2.label; }
          last = change.kind;
          if (change.rename) name = nextName(i);
        }
        const c = build(A, g, levels[i], o, line, i, change, name);
        c.id = idOf(i); c.parents = prev ? [prev.id] : o.parents.slice(); c.branch = branch;
        out.push(c); prev = c;
      }
      return { g, prev, name };
    };
    const first = nextName(0);
    const T = stepLine(gm, 0, trunkN, R, { more: 1, big: 1, layer: 1, trait: 1 }, null, first, null, 0, i => line.id + '_' + i);
    // ramos: cada um com um "jeito" (mais peças, mais força/traços, mais camadas) e começando por uma mudança diferente
    const firstKind = ['more', 'trait', 'layer'], rot = Math.floor(R() * 3);
    for (let b = 1; b <= (branches > 1 ? branches : 0); b++) {
      const th = (b - 1 + rot) % 3, Rb = rng32(o.seed * 31 + b * 7919);
      stepLine(T.g, trunkN, n, Rb, THEMES[th], T.prev, T.name, firstKind[th], b, i => line.id + '_b' + b + '_' + i);
    }
    // nomes finais: título da faixa de nível + nome da forma; repetidos ganham II, III…
    const seen = {};
    for (const c of out) {
      const t = titleOf(c.level)[1], full = ((t ? t + ' ' : '') + c._key).trim();
      const base = full.length > 20 ? c._key : full;   // nome longo demais: fica só o nome da forma
      let k = (seen[base] || 0) + 1;
      while (taken.has(base + (k < ROMAN.length ? ROMAN[k] : ' ' + k))) k++;
      seen[base] = k;
      c.name = (base + (k < ROMAN.length ? ROMAN[k] : ' ' + k)).slice(0, 24);
    }
    return out;
  }

  // ---------- tela ----------
  const css = `
  #gen{z-index:10;padding:0}
  #gen .ed{position:fixed;inset:0;background:#1a2030;color:#dfe6f2;display:flex;flex-direction:column;text-align:left}
  #gen .ed-body{grid-template-columns:340px minmax(0,1fr)}
  .gn-form{overflow:auto;padding:4px 16px 16px;border-right:2px solid #2f3a52;background:#1f2636}
  .gn-form .ed-row input[type=number]{width:90px}
  .gn-grid{overflow:auto;padding:4px 14px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;align-content:start}
  .gn-row{grid-column:1/-1;font-size:13px;color:#e8cf5c;margin-top:10px;border-bottom:1px solid #2f3a52;padding-bottom:3px}
  .gn-card{background:#232b3d;border:2px solid #2f3a52;border-radius:12px;padding:6px 8px 8px;text-align:center;position:relative}
  .gn-card.asc{border-color:#6a5a2a}
  .gn-card canvas{display:block;margin:0 auto}
  .gn-card b{display:block;font-size:14px;margin-top:2px}
  .gn-card .lv{color:#e8cf5c;font-size:12px}
  .gn-card .role{font-size:11px;color:#8fd8f5;margin-top:2px}
  .gn-card .st{font-size:11px;opacity:.8;line-height:1.45;margin-top:3px}
  .gn-card .tag{position:absolute;top:6px;left:6px;font-size:10px;padding:1px 6px;border-radius:8px;background:#2f3a52}
  .gn-card.asc .tag{background:#6a5a2a;color:#ffe9a8}
  .gn-line{display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;background:#232b3d;margin:4px 0;font-size:13px}
  .gn-line span{flex:1}
  .gn-desc{font-size:12px;opacity:.75;margin:2px 0 8px;line-height:1.4}
  @media (max-width:900px){ #gen .ed-body{grid-template-columns:1fr;overflow:auto} .gn-form{border-right:none;border-bottom:2px solid #2f3a52} .gn-grid{overflow:visible} }`;
  const stEl = document.createElement('style'); stEl.textContent = css; document.head.appendChild(stEl);

  const root = document.createElement('div');
  root.id = 'gen'; root.className = 'overlay hidden';
  root.innerHTML = `<div class="ed">
    <div class="ed-head">
      <h2>Gerador de tanques</h2>
      <button class="ed-btn" id="gnClose">Fechar (Esc)</button>
    </div>
    <div class="ed-body">
      <div class="gn-form">
        <h3>Árvore de evolução</h3>
        <div class="ed-row"><label>Arquétipo</label><select id="gnArch">${Object.entries(ARCH).map(([k, a]) => `<option value="${k}">${a.label}</option>`).join('')}</select></div>
        <div class="gn-desc" id="gnDesc"></div>
        <div class="ed-row"><label>Evolui de</label><select id="gnParent"></select></div>
        <div class="ed-hint" id="gnParentHint"></div>
        <div class="ed-row" style="margin-top:8px"><label>Ramificações</label><select id="gnBranches"><option value="1">Linha única</option><option value="2">2 ramos</option><option value="3">3 ramos</option></select></div>
        <h3>Níveis</h3>
        <div class="ed-row"><label>Primeiro estágio no nível</label><input type="number" id="gnStart" min="2" max="3000" step="1"></div>
        <div class="ed-row"><label>Último estágio no nível</label><input type="number" id="gnEnd" min="2" max="3000" step="1"></div>
        <div class="ed-row"><label>Estágios em cada caminho</label><input type="number" id="gnStages" min="1" max="30" step="1"></div>
        <div class="ed-hint" id="gnEvery"></div>
        <h3>Força e variação</h3>
        <div class="ed-row"><label>Força</label><select id="gnForce"><option value="0.85">Suave</option><option value="1" selected>Equilibrada</option><option value="1.2">Brutal</option></select></div>
        <div class="ed-row"><label>Semente</label><input type="number" id="gnSeed" min="0" step="1" style="width:110px"><button class="ed-btn" id="gnReroll">Outra variação</button></div>
        <div class="ed-hint">Cada estágio é o anterior + <b>uma</b> mudança visível: <b>mais peças</b> (nome novo), <b style="color:#ffe9a8">maior</b>
          (ascensão: mesmo nome, título novo — Mothership → Celestial Mothership), <b>uma camada</b> que fica (anel de armadilhas, canhão…)
          ou <b>um traço</b> (kamikaze, invisível, gira…). Os ramos puxam para lados diferentes: um multiplica peças, outro ganha força e traços,
          outro ganha camadas. A semente escolhe a forma inicial, a ordem das mudanças e os nomes.</div>
        <h3>Árvores já geradas</h3>
        <div id="gnLines"></div>
        <div class="ed-hint" style="margin-top:8px">Depois de adicionadas, aparecem no editor de tanques (T) e podem ser ajustadas lá como qualquer tanque.
          Bots também evoluem para elas. Para passar do nível 45 é preciso "Sem limite de nível" (editor) ou o modo Sem limites;
          os portais levam a arenas de nível 90, 200, 300, 500, 800, 1100 e 1500.</div>
      </div>
      <div class="gn-grid" id="gnGrid"></div>
    </div>
    <div class="ed-foot">
      <div class="ed-status" id="gnStatus"></div>
      <button class="ed-btn pri" id="gnAdd">Adicionar ao jogo</button>
    </div>
  </div>`;
  document.body.appendChild(root);

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const status = (t, color = '#dfe6f2') => { $('gnStatus').innerHTML = `<span style="color:${color}">${esc(t)}</span>`; };
  let isOpen = false, wasPaused = false, preview = [], cards = [], raf = 0, frame = 0;
  const opt = { arch: 'drones', parent: 'auto', branches: 2, start: 15, end: 1500, stages: 12, force: 1, seed: 1 };

  const realIds = () => Object.keys(C).filter(id => !id.startsWith('__'));
  function autoParents(arch, start) {
    const hint = ARCH[arch].hint.filter(id => C[id] && C[id].level < start);
    if (hint.length) return hint;
    const pool = realIds().filter(id => C[id].level < start && !id.startsWith('gen_'));
    const top = Math.max(1, ...pool.map(id => C[id].level));
    return pool.filter(id => C[id].level === top);
  }
  const parentsOf = () => opt.parent === 'auto' ? autoParents(opt.arch, opt.start) : (C[opt.parent] ? [opt.parent] : []);
  function suggestStart() {
    const ps = opt.parent === 'auto' ? autoParents(opt.arch, 3000) : parentsOf();
    return Math.max(2, ...ps.map(id => C[id].level)) + 30;
  }

  function renderForm() {
    $('gnArch').value = opt.arch; $('gnDesc').textContent = ARCH[opt.arch].desc;
    const ids = realIds().sort((a, b) => C[b].level - C[a].level || C[a].name.localeCompare(C[b].name));
    $('gnParent').innerHTML = `<option value="auto">Automático</option>` + ids.map(id => `<option value="${esc(id)}">${esc(C[id].name)} (nível ${C[id].level})</option>`).join('');
    $('gnParent').value = C[opt.parent] || opt.parent === 'auto' ? opt.parent : 'auto';
    $('gnBranches').value = String(opt.branches);
    $('gnStart').value = opt.start; $('gnEnd').value = opt.end; $('gnStages').value = opt.stages;
    $('gnForce').value = String(opt.force); $('gnSeed').value = opt.seed;
  }
  function regen() {
    opt.start = Math.max(2, Math.min(3000, Math.round(opt.start))); opt.end = Math.max(opt.start, Math.min(3000, Math.round(opt.end)));
    opt.stages = Math.max(1, Math.min(30, Math.round(opt.stages)));
    const ps = parentsOf();
    $('gnParentHint').textContent = ps.length ? 'Evolui de: ' + ps.map(id => C[id].name + ' (' + C[id].level + ')').join(', ')
      : 'Nenhum tanque abaixo do primeiro estágio: a árvore ficaria solta.';
    const gap = opt.stages > 1 ? (opt.end - opt.start) / (opt.stages - 1) : 0;
    preview = generate({ ...opt, parents: ps });
    $('gnEvery').textContent = (opt.stages > 1 ? `Um tanque novo a cada ~${Math.round(gap)} níveis (${opt.start} → ${opt.end}). ` : `Um único tanque no nível ${opt.start}. `) +
      `Total: ${preview.length} tanques.`;
    renderGrid();
  }
  function stats(c) {
    const m = c.mult, x = v => v >= 10 ? v.toFixed(0) : v.toFixed(1);
    const guns = withGuns(normalizeClass(c, c.id)).guns;
    let s = `Vida ×${x(m[1])} · Dano ×${x(m[5])} · Corpo ×${x(m[2])}<br>${guns.length} cano${guns.length === 1 ? '' : 's'} · tamanho ×${c.size}`;
    if (c.maxDrones) s += ` · ${c.maxDrones} drones`;
    const tags = [];
    if (c.lifesteal) tags.push(Math.round(c.lifesteal * 100) + '% roubo de vida');
    if (c.invis) tags.push('invisível'); if (c.spin) tags.push('gira');
    if (c._mods.length) tags.push('camadas: ' + c._mods.join(', '));
    if (tags.length) s += '<br>' + tags.join(' · ');
    return s;
  }
  function renderGrid() {
    const g = $('gnGrid'); g.innerHTML = ''; cards = [];
    const groups = [...new Set(preview.map(c => c.branch))];
    for (const b of groups) {
      const list = preview.filter(c => c.branch === b);
      g.insertAdjacentHTML('beforeend', `<div class="gn-row">${b === 0 ? (groups.length > 1 ? 'Tronco' : 'Linha') : 'Ramo ' + b + ' (evolui de ' + esc(preview.find(c => c.id === list[0].parents[0]).name) + ')'}</div>`);
      for (const c of list) {
        const d = document.createElement('div'); d.className = 'gn-card' + (c._asc ? ' asc' : '');
        const cv = document.createElement('canvas'); d.appendChild(cv);
        d.insertAdjacentHTML('beforeend', `<span class="tag">${c._role === 'forma inicial' ? 'início' : c._asc ? 'ascensão' : 'nova forma'}</span><b>${esc(c.name)}</b><div class="lv">Nível ${c.level}</div>
          <div class="role">${esc(c._role)}</div><div class="st">${stats(c)}</div>`);
        g.appendChild(d);
        cards.push({ cv, cls: normalizeClass(c, c.id) });
      }
    }
    drawCards();
  }
  function drawCards() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), S = 130;
    for (const { cv, cls } of cards) {
      if (cv.width !== S * dpr) { cv.width = cv.height = S * dpr; cv.style.width = cv.style.height = S + 'px'; }
      const pc = cv.getContext('2d'); pc.setTransform(dpr, 0, 0, dpr, 0, 0); pc.clearRect(0, 0, S, S);
      let ext = cls.deco ? 2.3 : 1.2;
      for (const b of cls.guns) ext = Math.max(ext, Math.hypot(b.len * 1.05, Math.abs(b.x) + b.w));
      // o tamanho do corpo aparece na prévia (corpo maior = desenhado maior), dentro de um limite
      const r = S / 2 / ext * 0.95 * Math.min(1, 0.62 + 0.2 * cls.size), old = ctx, oldTick = tick;
      ctx = pc; C.__genTmp = cls; tick = frame;   // relógio próprio: anima os enfeites sem mexer no tempo do jogo
      try { drawTank(S / 2, S / 2, -PI / 4 + (cls.spin ? frame * 0.02 : 0), r, '__genTmp', COL.player, 1, false, null, 2.5); }
      finally { ctx = old; tick = oldTick; delete C.__genTmp; }
    }
  }
  function loop() { if (!isOpen) return; frame++; drawCards(); raf = requestAnimationFrame(loop); }

  // árvores já geradas (ids gen_<arquétipo>_<semente>_…)
  function lines() {
    const by = {};
    for (const id of realIds()) { const m = id.match(/^(gen_[a-z]+_[0-9a-z]+)_(b\d+_)?\d+$/); if (m) (by[m[1]] = by[m[1]] || []).push(id); }
    return Object.values(by).map(ids => ids.sort((a, b) => C[a].level - C[b].level));
  }
  function renderLines() {
    const L = lines(), el = $('gnLines');
    if (!L.length) { el.innerHTML = '<div class="ed-hint">Nenhuma ainda.</div>'; return; }
    el.innerHTML = L.map((ids, i) => `<div class="gn-line"><span>${esc(C[ids[0]].name)} → ${esc(C[ids[ids.length - 1]].name)}<br>
      <small style="opacity:.7">${ids.length} tanques · nível ${C[ids[0]].level}–${C[ids[ids.length - 1]].level}</small></span>
      <button class="ed-btn dang" data-rm="${i}">Remover</button></div>`).join('');
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => removeLine(L[+b.dataset.rm]));
  }
  function canEdit() { if (NET.client && !NET.admin) { status('Numa partida online, só o host e os ADMs podem criar tanques.', '#ee6b5a'); return false; } return true; }
  function addLine() {
    if (!canEdit() || !preview.length) return;
    if (preview.some(c => C[c.id])) { status('Essa árvore (mesma semente) já está no jogo. Clique em "Outra variação".', '#ee6b5a'); return; }
    if (!preview[0].parents.length && !confirm('O primeiro estágio não evolui de nenhum tanque, então ninguém vai conseguir chegar nesta árvore. Adicionar mesmo assim?')) return;
    for (const c of preview) C[c.id] = normalizeClass(c, c.id);
    rebuildTree();
    if (opt.end > BASE_MAX_LEVEL && !SETTINGS.uncapped && !unlimited() &&
      confirm(`Esta árvore vai até o nível ${opt.end}, mas o limite de nível está em ${BASE_MAX_LEVEL}.\n\nLigar "Sem limite de nível" (até ${UNCAPPED_MAX_LEVEL})?`)) {
      SETTINGS.uncapped = true; applySettings();
    }
    saveClasses(); refreshTanks();
    msg(`Árvore ${preview[0].name} adicionada (${preview.length} tanques)!`, '#62dc95');
    status(`Adicionada: ${preview.length} tanques. Gerei outra variação para a próxima.`, '#62dc95');
    opt.seed = (Math.random() * 1e6) | 0; renderForm(); renderLines(); regen();
  }
  function removeLine(ids) {
    if (!canEdit()) return;
    if (!confirm(`Remover os ${ids.length} tanques da árvore ${C[ids[0]].name}? Tanques em jogo com essas classes voltam para Recruta.`)) return;
    for (const id of ids) delete C[id];
    for (const id of realIds()) C[id].parents = C[id].parents.filter(p => C[p]);
    rebuildTree(); saveClasses(); refreshTanks();
    status('Árvore removida.', '#e8cf5c'); renderForm(); renderLines(); regen();
  }

  // ---------- eventos ----------
  $('gnArch').onchange = () => { opt.arch = $('gnArch').value; opt.parent = 'auto'; opt.start = suggestStart(); renderForm(); regen(); };
  $('gnParent').onchange = () => { opt.parent = $('gnParent').value; opt.start = suggestStart(); $('gnStart').value = opt.start; regen(); };
  $('gnBranches').onchange = () => { opt.branches = +$('gnBranches').value || 1; regen(); };
  for (const [id, k] of [['gnStart', 'start'], ['gnEnd', 'end'], ['gnStages', 'stages'], ['gnSeed', 'seed']])
    $(id).addEventListener('change', () => { const v = parseFloat($(id).value); if (Number.isFinite(v)) { opt[k] = Math.max(0, v); regen(); renderForm(); } });
  $('gnForce').onchange = () => { opt.force = parseFloat($('gnForce').value) || 1; regen(); };
  $('gnReroll').onclick = () => { opt.seed = (Math.random() * 1e6) | 0; $('gnSeed').value = opt.seed; regen(); };
  $('gnAdd').onclick = addLine;

  function open() {
    if (isOpen) return;
    if (NET.client && !NET.admin) { msg('Numa partida online, só o host e os ADMs podem criar tanques.', '#e8cf5c'); return; }
    if ((window.Editor && Editor.isOpen()) || (window.Match && Match.isOpen())) return;
    isOpen = true; wasPaused = paused;
    if (!NET.host && !NET.client) paused = true;
    for (const k in keys) keys[k] = false; mouse.down = mouse.right = false;
    if (!opt.seedSet) { opt.seed = (Math.random() * 1e6) | 0; opt.seedSet = true; opt.start = suggestStart(); }
    root.classList.remove('hidden');
    renderForm(); renderLines(); regen();
    status('Escolha o arquétipo, os níveis e as ramificações; a prévia atualiza na hora.');
    raf = requestAnimationFrame(loop);
  }
  function close() { isOpen = false; cancelAnimationFrame(raf); root.classList.add('hidden'); paused = wasPaused; }
  $('gnClose').onclick = close;
  addEventListener('keydown', e => { if (isOpen && e.key === 'Escape') close(); });

  const btn = document.createElement('button');
  btn.className = 'alt'; btn.id = 'openGen'; btn.textContent = 'Gerador de tanques';
  btn.onclick = open;
  const anchor = document.getElementById('openMatch') || document.getElementById('openEditor');
  if (anchor) anchor.after(' ', btn);

  window.Generator = { open, close, isOpen: () => isOpen, generate, ARCH, LAY };
})();
