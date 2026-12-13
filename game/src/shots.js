/* Mooncreel Cove — Deterministic Staged Scenes for Screenshots */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});

  // Curated Day 1 catch roster (7 distinct species spanning Dawn -> Noon -> Dusk)
  var STAGED_CATCHES = [
    { speciesId: 'cove_darter',     weight: 0.54, value: 17,  day: 1, timeOfDay: 0.055, timePhase: 'dawn', time: 'Day 1 Dawn 07:19', sold: true },
    { speciesId: 'mist_trout',      weight: 3.12, value: 119, day: 1, timeOfDay: 0.112, timePhase: 'dawn', time: 'Day 1 Dawn 08:41', sold: true },
    { speciesId: 'coral_wrasse',    weight: 2.18, value: 97,  day: 1, timeOfDay: 0.260, timePhase: 'noon', time: 'Day 1 Noon 12:14', sold: true },
    { speciesId: 'sunburst_dorado', weight: 7.85, value: 466, day: 1, timeOfDay: 0.352, timePhase: 'noon', time: 'Day 1 Noon 14:26', sold: true },
    { speciesId: 'amber_mullet',    weight: 1.86, value: 52,  day: 1, timeOfDay: 0.508, timePhase: 'dusk', time: 'Day 1 Dusk 18:11', sold: false },
    { speciesId: 'copper_snapper',  weight: 4.45, value: 188, day: 1, timeOfDay: 0.526, timePhase: 'dusk', time: 'Day 1 Dusk 18:37', sold: false },
    { speciesId: 'lantern_gurnard', weight: 5.84, value: 421, day: 1, timeOfDay: 0.545, timePhase: 'dusk', time: 'Day 1 Dusk 19:04', sold: false }
  ];

  function setPanel(state, panel) {
    state.panel = panel || null;
    state.activePanel = panel || null;
    state.ui = { panel: panel || null, logScroll: 0 };
  }

  function populateSevenCatches(state) {
    state.inventory = [];
    state.log = [];
    state.dex = {};
    state.totalCaught = 0;
    state.totalValue = 0;
    state.totalEarned = 0;
    state.creelValue = 0;
    state.best = null;
    state.nextCatchId = 1;

    for (var i = 0; i < STAGED_CATCHES.length; i++) {
      var item = STAGED_CATCHES[i];
      var sp = (MC.getFishById && MC.getFishById(item.speciesId)) || MC.FISH[i % MC.FISH.length];
      var id = state.nextCatchId++;

      var rec = {
        id: id,
        speciesId: sp.id,
        name: sp.name,
        weight: item.weight,
        value: item.value,
        rarity: sp.rarity,
        depth: sp.depth,
        color: sp.color,
        belly: sp.belly,
        accent: sp.accent,
        shape: sp.shape,
        desc: sp.desc,
        day: item.day,
        timeOfDay: item.timeOfDay,
        timePhase: item.timePhase,
        time: item.time,
        sold: !!item.sold
      };

      state.log.push({
        id: rec.id,
        speciesId: rec.speciesId,
        name: rec.name,
        weight: rec.weight,
        value: rec.value,
        rarity: rec.rarity,
        depth: rec.depth,
        day: rec.day,
        timeOfDay: rec.timeOfDay,
        timePhase: rec.timePhase,
        time: rec.time,
        sold: rec.sold
      });

      if (rec.sold) {
        state.totalEarned += rec.value;
      } else {
        state.inventory.push(rec);
        state.creelValue += rec.value;
      }

      state.totalCaught += 1;
      state.totalValue += rec.value;

      if (
        !state.best ||
        rec.value > state.best.value ||
        (rec.value === state.best.value && rec.weight > state.best.weight)
      ) {
        state.best = {
          speciesId: rec.speciesId,
          name: rec.name,
          weight: rec.weight,
          value: rec.value,
          rarity: rec.rarity,
          time: rec.time
        };
      }

      var dexEntry = state.dex[sp.id];
      if (!dexEntry) {
        state.dex[sp.id] = {
          speciesId: sp.id,
          name: sp.name,
          rarity: sp.rarity,
          count: 1,
          bestWeight: rec.weight,
          bestValue: rec.value,
          firstDay: rec.day,
          firstTime: rec.time
        };
      } else {
        dexEntry.count += 1;
        if (rec.weight > dexEntry.bestWeight) dexEntry.bestWeight = rec.weight;
        if (rec.value > dexEntry.bestValue) dexEntry.bestValue = rec.value;
      }
    }
  }

  function clearToast(state) {
    state.message = { text: '', tone: 'info', timer: 0 };
    state.events = [];
  }

  function setupCover(state) {
    var waterY = MC.WORLD.waterY;
    var frozenT = 5.36;

    populateSevenCatches(state);
    state.day = 1;
    state.timeOfDay = 0.61;
    state.timePhase = 'dusk';
    state.coins = 420;
    state.ownedBaits = ['worm', 'shrimp'];
    state.baitId = 'shrimp';
    state.ownedRods = ['bamboo', 'cedar'];
    state.rodId = 'cedar';

    state.phase = 'waiting';
    state.phaseTime = 1.9;
    state.elapsed = frozenT;
    state.angler.lean = 0.08;

    state.cast.power = 0.62;
    state.cast.targetX = 760;
    state.cast.bobberX = 760;
    state.cast.bobberY = waterY + 1.5;
    state.cast.bobberDip = 1.5;
    state.cast.depthZone = 'mid';
    state.cast.waitTimer = 1.4;
    state.cast.nibbleActive = 0.14;
    state.cast.tension = 0;
    state.cast.rodBend = 0.09;
    state.cast.hookedFish = null;
    state.cast.pendingCatch = null;
    state.cast.lastResult = null;
    state.cast.targetShadowId = 2;

    // 3 prominent fish shadows gathering around the bobber + subtle ambient cove life
    state.fishShadows = [
      { id: 1, depth: 'mid',     x: 690,  y: waterY + 42, baseY: waterY + 42, vx: 26,  vy: 0, dir: 1,  size: 46, speed: 26, wobblePhase: 1.0, roamTimer: 4, fleeTimer: 0, state: 'approach', alpha: 0.56 },
      { id: 2, depth: 'mid',     x: 780,  y: waterY + 30, baseY: waterY + 30, vx: -22, vy: 0, dir: -1, size: 40, speed: 22, wobblePhase: 2.5, roamTimer: 4, fleeTimer: 0, state: 'nibble',   alpha: 0.60 },
      { id: 3, depth: 'mid',     x: 828,  y: waterY + 66, baseY: waterY + 66, vx: -28, vy: 0, dir: -1, size: 52, speed: 28, wobblePhase: 4.0, roamTimer: 4, fleeTimer: 0, state: 'approach', alpha: 0.54 },
      { id: 4, depth: 'shallow', x: 472,  y: waterY + 86, baseY: waterY + 86, vx: 20,  vy: 0, dir: 1,  size: 28, speed: 20, wobblePhase: 0.6, roamTimer: 5, fleeTimer: 0, state: 'roam',     alpha: 0.34 },
      { id: 5, depth: 'deep',    x: 1055, y: waterY + 132, baseY: waterY + 132, vx: -24, vy: 0, dir: -1, size: 54, speed: 24, wobblePhase: 3.1, roamTimer: 5, fleeTimer: 0, state: 'roam',   alpha: 0.36 },
      { id: 6, depth: 'deep',    x: 1140, y: waterY + 188, baseY: waterY + 188, vx: 18,  vy: 0, dir: 1,  size: 48, speed: 18, wobblePhase: 5.2, roamTimer: 5, fleeTimer: 0, state: 'roam',     alpha: 0.30 }
    ];

    state.ripples = [
      { x: 760, y: waterY + 2, r: 16, maxR: 48, alpha: 0.64, speed: 36, color: 'rgba(255, 224, 174, 0.78)' },
      { x: 760, y: waterY + 2, r: 34, maxR: 60, alpha: 0.38, speed: 36, color: 'rgba(186, 240, 236, 0.72)' }
    ];

    setPanel(state, null);
    clearToast(state);
    return frozenT;
  }

  function setupCatch(state) {
    var waterY = MC.WORLD.waterY;
    var frozenT = 5.18;
    var dorado = (MC.getFishById && MC.getFishById('sunburst_dorado')) || MC.FISH[12];

    populateSevenCatches(state);
    state.day = 1;
    state.timeOfDay = 0.65;
    state.timePhase = 'dusk';
    state.coins = 420;
    state.ownedBaits = ['worm', 'shrimp', 'minnow'];
    state.baitId = 'minnow';
    state.ownedRods = ['bamboo', 'cedar', 'graphite'];
    state.rodId = 'graphite';

    state.phase = 'reeling';
    state.phaseTime = 1.65;
    state.elapsed = frozenT;
    state.angler.lean = -0.58;

    state.cast.power = 0.82;
    state.cast.targetX = 960;
    state.cast.bobberX = 762;
    state.cast.bobberY = waterY + 8;
    state.cast.bobberDip = 8;
    state.cast.depthZone = 'mid';
    state.cast.tension = 0.58;
    state.cast.reelLineStress = 0;
    state.cast.slackEscape = 0;
    state.cast.rodBend = 0.74;
    state.cast.pendingCatch = null;
    state.cast.lastResult = null;
    state.cast.targetShadowId = 1;

    state.cast.hookedFish = {
      species: dorado,
      speciesId: dorado.id,
      name: dorado.name,
      rarity: dorado.rarity,
      weight: 9.85,
      value: 638,
      stamina: 0.48,
      maxStamina: 1.56,
      distance: 0.44,
      startDistance: 0.84,
      pullStrength: 1.46,
      pulling: true,
      pullTimer: 1.15,
      pullDir: 1,
      thrashPhase: 2.3,
      leaping: true,
      leapHeight: 96,
      leapAngle: 0.54,
      leapSize: 114
    };

    state.fishShadows = [
      { id: 1, depth: 'mid',     x: 762,  y: waterY + 32, baseY: waterY + 32, vx: 30,  vy: 0, dir: 1,  size: 56, speed: 30, wobblePhase: 2.3, roamTimer: 3, fleeTimer: 0, state: 'hooked', alpha: 0.55 },
      { id: 2, depth: 'shallow', x: 486,  y: waterY + 74, baseY: waterY + 74, vx: -20, vy: 0, dir: -1, size: 28, speed: 20, wobblePhase: 1.4, roamTimer: 5, fleeTimer: 0, state: 'roam',   alpha: 0.34 },
      { id: 3, depth: 'deep',    x: 1048, y: waterY + 128, baseY: waterY + 128, vx: 22, vy: 0, dir: 1, size: 50, speed: 22, wobblePhase: 3.8, roamTimer: 5, fleeTimer: 0, state: 'roam',   alpha: 0.35 }
    ];

    state.ripples = [
      { x: 762, y: waterY + 2, r: 22, maxR: 56, alpha: 0.84, speed: 46, color: 'rgba(255, 240, 186, 0.90)' },
      { x: 762, y: waterY + 2, r: 44, maxR: 72, alpha: 0.58, speed: 46, color: 'rgba(214, 250, 255, 0.84)' },
      { x: 762, y: waterY + 2, r: 66, maxR: 92, alpha: 0.34, speed: 46, color: 'rgba(186, 240, 236, 0.72)' }
    ];

    setPanel(state, null);
    clearToast(state);
    return frozenT;
  }

  function setupLog(state) {
    var frozenT = 6.0;

    populateSevenCatches(state);
    state.day = 1;
    state.timeOfDay = 0.76;
    state.timePhase = 'night';
    state.coins = 420;
    state.ownedBaits = ['worm', 'shrimp'];
    state.baitId = 'shrimp';
    state.ownedRods = ['bamboo', 'cedar'];
    state.rodId = 'cedar';

    state.phase = 'idle';
    state.phaseTime = 2.0;
    state.elapsed = frozenT;
    state.angler.lean = 0;
    state.cast.rodBend = 0;
    state.cast.tension = 0;
    state.cast.hookedFish = null;
    state.cast.pendingCatch = null;
    state.cast.lastResult = null;
    state.ripples = [];

    setPanel(state, 'log');
    clearToast(state);
    return frozenT;
  }

  function setupShop(state) {
    var frozenT = 6.0;

    populateSevenCatches(state);
    state.day = 1;
    state.timeOfDay = 0.62;
    state.timePhase = 'dusk';
    // 345g cleanly illustrates all four tackle states: Equipped, Owned, Affordable Buy, and Locked
    state.coins = 345;
    state.ownedBaits = ['worm', 'shrimp'];
    state.baitId = 'shrimp';
    state.ownedRods = ['bamboo', 'cedar'];
    state.rodId = 'cedar';

    state.phase = 'idle';
    state.phaseTime = 2.0;
    state.elapsed = frozenT;
    state.angler.lean = 0;
    state.cast.rodBend = 0;
    state.cast.tension = 0;
    state.cast.hookedFish = null;
    state.cast.pendingCatch = null;
    state.cast.lastResult = null;
    state.ripples = [];

    setPanel(state, 'shop');
    clearToast(state);
    return frozenT;
  }

  function setup(state, shot, seed) {
    if (!state) return { shot: 'cover', t: 5.0, state: null };

    var normalizedSeed = (seed === undefined || seed === null || isNaN(seed))
      ? (state.seed || MC.DEFAULT_SEED)
      : (seed >>> 0);
    state.seed = normalizedSeed;
    if (MC.mulberry32) {
      state.rng = MC.mulberry32(normalizedSeed);
    }

    if (MC.Render && typeof MC.Render.resetEffects === 'function') {
      MC.Render.resetEffects();
    }

    var name = String(shot || 'cover').trim().toLowerCase();
    var frozenT;

    if (name === 'catch' || name === 'reel' || name === 'reeling') {
      name = 'catch';
      frozenT = setupCatch(state);
    } else if (name === 'log' || name === 'creel') {
      name = 'log';
      frozenT = setupLog(state);
    } else if (name === 'shop' || name === 'dex') {
      name = 'shop';
      frozenT = setupShop(state);
    } else {
      name = 'cover';
      frozenT = setupCover(state);
    }

    state.shot = name;
    state.frozenTime = frozenT;
    state.elapsed = frozenT;

    return {
      shot: name,
      t: frozenT,
      state: state
    };
  }

  MC.Shots = {
    setup: setup,
    STAGED_CATCHES: STAGED_CATCHES
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
