/* Mooncreel Cove — Pure Deterministic Fishing Simulation Engine (DOM-free, seeded PRNG only) */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});
  var clamp = MC.clamp || function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  var lerp = MC.lerp || function (a, b, t) { return a + (b - a) * t; };

  function rngRange(rng, min, max) {
    return min + rng() * (max - min);
  }

  function pad2(n) {
    var i = Math.floor(n);
    return i < 10 ? ('0' + i) : String(i);
  }

  function getTimePhase(timeOfDay) {
    var t = ((timeOfDay % 1) + 1) % 1;
    if (t < 0.25) return 'dawn';
    if (t < 0.50) return 'noon';
    if (t < 0.75) return 'dusk';
    return 'night';
  }

  function getTimePhaseLabel(phase) {
    if (phase === 'dawn') return 'Dawn';
    if (phase === 'noon') return 'Noon';
    if (phase === 'dusk') return 'Dusk';
    return 'Night';
  }

  function formatClock(timeOfDay) {
    var t = ((timeOfDay % 1) + 1) % 1;
    var totalMinutes = Math.floor(((t * 24 + 6) % 24) * 60);
    var hours = Math.floor(totalMinutes / 60) % 24;
    var mins = totalMinutes % 60;
    return pad2(hours) + ':' + pad2(mins);
  }

  function formatGameTimestamp(state) {
    var phaseLabel = getTimePhaseLabel(state.timePhase);
    return 'Day ' + state.day + ' ' + phaseLabel + ' ' + formatClock(state.timeOfDay);
  }

  function getDepthZoneForX(x) {
    var zones = MC.WORLD.depthZones;
    if (x < zones.shallow.maxX) return 'shallow';
    if (x < zones.mid.maxX) return 'mid';
    return 'deep';
  }

  function depthIndex(depth) {
    if (depth === 'shallow') return 0;
    if (depth === 'mid') return 1;
    return 2;
  }

  function emitEvent(state, evt) {
    state.events.push(evt);
  }

  function setMessage(state, text, tone, duration) {
    state.message.text = text;
    state.message.tone = tone || 'info';
    state.message.timer = duration !== undefined ? duration : 3.2;
  }

  function spawnRipple(state, x, y, maxR, color) {
    state.ripples.push({
      x: x,
      y: y,
      r: 4,
      maxR: maxR || 34,
      alpha: 0.75,
      speed: (maxR || 34) * 1.15,
      color: color || 'rgba(186, 240, 236, 0.7)'
    });
    if (state.ripples.length > 24) {
      state.ripples.shift();
    }
  }

  function createShadow(rng, id, depth) {
    var zone = MC.WORLD.depthZones[depth];
    var dir = rng() < 0.5 ? -1 : 1;
    var sizeBase = depth === 'shallow' ? 22 : (depth === 'mid' ? 32 : 44);
    var size = sizeBase + rng() * 14;
    var baseY = rngRange(rng, zone.minY + 12, zone.maxY - 14);
    var speed = rngRange(rng, 18, 42) * (depth === 'deep' ? 0.85 : 1.0);
    return {
      id: id,
      depth: depth,
      x: rngRange(rng, zone.minX + 24, zone.maxX - 24),
      y: baseY,
      baseY: baseY,
      vx: dir * speed,
      vy: 0,
      dir: dir,
      size: size,
      speed: speed,
      wobblePhase: rng() * Math.PI * 2,
      roamTimer: rngRange(rng, 2.2, 6.0),
      fleeTimer: 0,
      state: 'roam',
      alpha: rngRange(rng, 0.28, 0.52)
    };
  }

  function createInitialShadows(rng) {
    var shadows = [];
    var plan = ['shallow', 'shallow', 'shallow', 'mid', 'mid', 'mid', 'mid', 'deep', 'deep', 'deep'];
    for (var i = 0; i < plan.length; i++) {
      shadows.push(createShadow(rng, i + 1, plan[i]));
    }
    return shadows;
  }

  function resetBobberToRod(state) {
    state.cast.bobberX = MC.WORLD.rodTipX;
    state.cast.bobberY = MC.WORLD.rodTipY + 18;
    state.cast.bobberDip = 0;
    state.cast.flightProgress = 0;
    state.cast.waitTimer = 0;
    state.cast.nibbleTimer = 0;
    state.cast.nibbleActive = 0;
    state.cast.biteWindow = 0;
    state.cast.tension = 0;
    state.cast.reelLineStress = 0;
    state.cast.slackEscape = 0;
    state.cast.hookedFish = null;
    state.cast.pendingCatch = null;
    state.cast.targetShadowId = null;
    state.cast.power = 0;
    state.cast.powerDir = 1;
    state.cast.holdMode = true;
  }

  function findShadowById(state, id) {
    if (!id) return null;
    for (var i = 0; i < state.fishShadows.length; i++) {
      if (state.fishShadows[i].id === id) return state.fishShadows[i];
    }
    return null;
  }

  function releaseTargetShadow(state, flee) {
    var sh = findShadowById(state, state.cast.targetShadowId);
    if (sh) {
      if (flee) {
        sh.state = 'flee';
        sh.fleeTimer = 1.6;
        sh.dir = sh.x < MC.WORLD.castMaxX - 100 ? 1 : -1;
        sh.vx = sh.dir * (sh.speed * 3.4);
        sh.vy = 26;
      } else {
        sh.state = 'roam';
      }
    }
    state.cast.targetShadowId = null;
  }

  function respawnShadow(state, shadow) {
    var zone = MC.WORLD.depthZones[shadow.depth];
    var fresh = createShadow(state.rng, shadow.id, shadow.depth);
    fresh.x = state.rng() < 0.5 ? zone.minX + 18 : zone.maxX - 18;
    fresh.dir = fresh.x <= (zone.minX + zone.maxX) * 0.5 ? 1 : -1;
    fresh.vx = fresh.dir * fresh.speed;
    shadow.x = fresh.x;
    shadow.y = fresh.y;
    shadow.baseY = fresh.baseY;
    shadow.vx = fresh.vx;
    shadow.vy = 0;
    shadow.dir = fresh.dir;
    shadow.size = fresh.size;
    shadow.speed = fresh.speed;
    shadow.wobblePhase = fresh.wobblePhase;
    shadow.roamTimer = fresh.roamTimer;
    shadow.fleeTimer = 0;
    shadow.state = 'roam';
    shadow.alpha = fresh.alpha;
  }

  function selectApproachShadow(state, depthZone, bobberX) {
    var best = null;
    var bestScore = Infinity;
    for (var i = 0; i < state.fishShadows.length; i++) {
      var sh = state.fishShadows[i];
      if (sh.state !== 'roam') continue;
      var dist = Math.abs(sh.x - bobberX);
      var depthPenalty = sh.depth === depthZone ? 0 : 280;
      var score = dist + depthPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = sh;
      }
    }
    if (best) {
      best.state = 'approach';
      state.cast.targetShadowId = best.id;
    }
  }

  function pickSpecies(state, depthZone) {
    var fishList = MC.FISH;
    var bait = MC.getBaitById(state.baitId);
    var rod = MC.getRodById(state.rodId);
    var phase = state.timePhase || getTimePhase(state.timeOfDay);
    var zoneIdx = depthIndex(depthZone || 'shallow');
    var weights = [];
    var totalWeight = 0;

    for (var i = 0; i < fishList.length; i++) {
      var f = fishList[i];
      var w = MC.RARITY_WEIGHTS[f.rarity] || 10;

      // Depth preference weighting
      var diff = Math.abs(depthIndex(f.depth) - zoneIdx);
      if (diff === 0) {
        w *= 3.2;
      } else if (diff === 1) {
        w *= 0.52;
      } else {
        w *= 0.07;
      }

      // Time-of-day preference weighting
      if (f.timePref === phase) {
        w *= 2.4;
      } else if (f.timePref === 'any') {
        w *= 1.35;
      } else {
        w *= 0.55;
      }

      // Bait match and bait rarity boost
      if (f.baitPref === bait.id) {
        w *= 2.6;
      }
      if (bait.rarityBoost && bait.rarityBoost[f.rarity]) {
        w *= bait.rarityBoost[f.rarity];
      }

      // Rod power gently improves rare/legendary encounter odds in mid/deep water
      if (zoneIdx >= 1 && (f.rarity === 'rare' || f.rarity === 'legendary')) {
        w *= 1 + (rod.power - 1) * 0.25;
      }

      weights.push(w);
      totalWeight += w;
    }

    var roll = state.rng() * totalWeight;
    var acc = 0;
    for (var j = 0; j < fishList.length; j++) {
      acc += weights[j];
      if (roll <= acc) {
        return fishList[j];
      }
    }
    return fishList[fishList.length - 1];
  }

  function calcFishWeightAndValue(state, species) {
    var r1 = state.rng();
    var r2 = state.rng();
    var r3 = state.rng();
    // Soft bell curve centered around baseWeight, with occasional trophy roll
    var unit = (r1 + r2) * 0.5;
    var weight;
    if (unit < 0.5) {
      weight = lerp(species.minW, species.baseWeight, unit * 2);
    } else {
      weight = lerp(species.baseWeight, species.maxW, (unit - 0.5) * 2);
    }
    if (r3 > 0.88) {
      weight = lerp(weight, species.maxW, 0.45);
    }
    weight = clamp(weight, species.minW, species.maxW);
    weight = Math.round(weight * 100) / 100;

    var span = Math.max(0.01, species.maxW - species.baseWeight);
    var trophyRatio = clamp((weight - species.baseWeight) / span, 0, 1);
    var value = Math.max(1, Math.round(weight * species.valuePerKg * (1 + trophyRatio * 0.25)));

    return {
      weight: weight,
      value: value
    };
  }

  function createHookedFish(state, species, specimen, startDistance) {
    var rarityMeta = MC.RARITY_META[species.rarity] || MC.RARITY_META.common;
    var weightRatio = clamp(
      (specimen.weight - species.minW) / Math.max(0.01, species.maxW - species.minW),
      0,
      1
    );
    var pullStrength = rarityMeta.pullMult * (0.85 + weightRatio * 0.35);
    var maxStamina = rarityMeta.staminaBase * (0.90 + weightRatio * 0.30);

    return {
      species: species,
      speciesId: species.id,
      name: species.name,
      rarity: species.rarity,
      weight: specimen.weight,
      value: specimen.value,
      stamina: 1.0,
      maxStamina: maxStamina,
      distance: startDistance,
      startDistance: startDistance,
      pullStrength: pullStrength,
      pulling: true,
      pullTimer: rngRange(state.rng, 0.85, 1.55),
      pullDir: state.rng() < 0.5 ? -1 : 1,
      thrashPhase: 0
    };
  }

  function createState(seed) {
    var normalizedSeed = (seed === undefined || seed === null) ? MC.DEFAULT_SEED : (seed >>> 0);
    var rng = MC.mulberry32(normalizedSeed);
    var initialTime = MC.WORLD.initialTimeOfDay;
    var initialPhase = getTimePhase(initialTime);

    var state = {
      seed: normalizedSeed,
      rng: rng,
      elapsed: 0,
      timeOfDay: initialTime,
      timePhase: initialPhase,
      day: 1,
      coins: 0,
      totalEarned: 0,
      baitId: MC.BAITS[0].id,
      rodId: MC.RODS[0].id,
      ownedBaits: [MC.BAITS[0].id],
      ownedRods: [MC.RODS[0].id],
      inventory: [],
      log: [],
      totalCaught: 0,
      totalValue: 0,
      creelValue: 0,
      best: null,
      dex: {},
      nextCatchId: 1,
      phase: 'idle',
      phaseTime: 0,
      angler: {
        x: MC.WORLD.anglerX,
        y: MC.WORLD.anglerY,
        lean: 0
      },
      cast: {
        power: 0,
        powerDir: 1,
        holdMode: true,
        startX: MC.WORLD.rodTipX,
        startY: MC.WORLD.rodTipY,
        targetX: MC.WORLD.castMinX,
        bobberX: MC.WORLD.rodTipX,
        bobberY: MC.WORLD.rodTipY + 18,
        bobberDip: 0,
        flightDuration: 0.6,
        flightProgress: 0,
        depthZone: 'shallow',
        waitTimer: 0,
        nibbleTimer: 0,
        nibbleActive: 0,
        biteWindow: 0,
        biteMaxWindow: 1.45,
        tension: 0,
        reelLineStress: 0,
        slackEscape: 0,
        rodBend: 0,
        hookedFish: null,
        pendingCatch: null,
        targetShadowId: null,
        lastResult: null,
        autoDismiss: 0
      },
      fishShadows: createInitialShadows(rng),
      ripples: [],
      events: [],
      message: {
        text: 'Hold Space or Click to cast into Mooncreel Cove.',
        tone: 'info',
        timer: 5.0
      }
    };

    return state;
  }

  function updateRipples(state, dt) {
    for (var i = state.ripples.length - 1; i >= 0; i--) {
      var rp = state.ripples[i];
      rp.r += rp.speed * dt;
      rp.alpha = clamp(1 - rp.r / rp.maxR, 0, 1) * 0.72;
      if (rp.r >= rp.maxR) {
        state.ripples.splice(i, 1);
      }
    }
  }

  function updateFishShadows(state, dt) {
    var waterY = MC.WORLD.waterY;
    var cast = state.cast;

    for (var i = 0; i < state.fishShadows.length; i++) {
      var sh = state.fishShadows[i];
      var zone = MC.WORLD.depthZones[sh.depth];
      sh.wobblePhase += dt * (sh.state === 'flee' ? 11.0 : (sh.state === 'hooked' ? 9.5 : 3.2));

      if (sh.state === 'hooked' && cast.hookedFish) {
        var fish = cast.hookedFish;
        var targetX = cast.bobberX + fish.pullDir * (fish.pulling ? 12 : 4);
        var targetY = waterY + 28 + Math.sin(sh.wobblePhase) * (fish.pulling ? 12 : 5);
        sh.x = lerp(sh.x, targetX, clamp(dt * 9, 0, 1));
        sh.y = lerp(sh.y, targetY, clamp(dt * 9, 0, 1));
        sh.dir = fish.pulling ? 1 : -1;
        continue;
      }

      if (sh.state === 'approach' && (state.phase === 'waiting' || state.phase === 'bite')) {
        var goalX = cast.bobberX;
        var goalY = waterY + 26;
        var dx = goalX - sh.x;
        var dy = goalY - sh.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 28) {
          var approachSpeed = Math.max(sh.speed * 2.1, dist / Math.max(0.55, cast.waitTimer + 0.35));
          approachSpeed = clamp(approachSpeed, 42, 185);
          sh.vx = (dx / dist) * approachSpeed;
          sh.vy = (dy / dist) * approachSpeed;
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          sh.dir = dx >= 0 ? 1 : -1;
        } else {
          sh.state = 'nibble';
        }
        continue;
      }

      if (sh.state === 'nibble' && (state.phase === 'waiting' || state.phase === 'bite')) {
        var orbitX = cast.bobberX + Math.cos(sh.wobblePhase * 0.7) * 22;
        var orbitY = waterY + 26 + Math.sin(sh.wobblePhase * 0.9) * 8;
        var ndx = orbitX - sh.x;
        sh.x = lerp(sh.x, orbitX, clamp(dt * 4.5, 0, 1));
        sh.y = lerp(sh.y, orbitY, clamp(dt * 4.5, 0, 1));
        if (Math.abs(ndx) > 0.5) {
          sh.dir = ndx >= 0 ? 1 : -1;
        }
        continue;
      }

      if (sh.state === 'flee') {
        sh.fleeTimer -= dt;
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.y = clamp(sh.y, zone.minY, zone.maxY);
        if (sh.fleeTimer <= 0 || sh.x < zone.minX - 40 || sh.x > zone.maxX + 40) {
          sh.state = 'roam';
          sh.x = clamp(sh.x, zone.minX + 16, zone.maxX - 16);
          sh.vx = sh.dir * sh.speed;
          sh.vy = 0;
        }
        continue;
      }

      // Default roaming AI within depth zone
      sh.state = 'roam';
      sh.roamTimer -= dt;
      if (sh.roamTimer <= 0) {
        sh.roamTimer = rngRange(state.rng, 2.5, 6.5);
        if (state.rng() < 0.45) {
          sh.dir = -sh.dir;
        }
        sh.speed = rngRange(state.rng, 18, 42) * (sh.depth === 'deep' ? 0.85 : 1.0);
        sh.baseY = rngRange(state.rng, zone.minY + 14, zone.maxY - 14);
      }

      sh.vx = sh.dir * sh.speed;
      sh.x += sh.vx * dt;
      if (sh.x < zone.minX + 18) {
        sh.x = zone.minX + 18;
        sh.dir = 1;
        sh.vx = sh.speed;
      } else if (sh.x > zone.maxX - 18) {
        sh.x = zone.maxX - 18;
        sh.dir = -1;
        sh.vx = -sh.speed;
      }

      var targetRoamY = sh.baseY + Math.sin(sh.wobblePhase) * 6;
      sh.y = lerp(sh.y, targetRoamY, clamp(dt * 2.5, 0, 1));
    }
  }

  function transitionPhase(state, nextPhase) {
    state.phase = nextPhase;
    state.phaseTime = 0;
  }

  function recordCatch(state, fish) {
    var ts = formatGameTimestamp(state);
    var rec = {
      id: state.nextCatchId++,
      speciesId: fish.speciesId,
      name: fish.name,
      weight: fish.weight,
      value: fish.value,
      rarity: fish.rarity,
      depth: fish.species.depth,
      color: fish.species.color,
      belly: fish.species.belly,
      accent: fish.species.accent,
      shape: fish.species.shape,
      desc: fish.species.desc,
      day: state.day,
      timeOfDay: Math.round(state.timeOfDay * 10000) / 10000,
      timePhase: state.timePhase,
      time: ts,
      sold: false
    };

    state.inventory.push(rec);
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
      sold: false
    });

    state.totalCaught += 1;
    state.totalValue += rec.value;
    state.creelValue += rec.value;

    var isNewBest = false;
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
      isNewBest = true;
    }

    var isNewSpecies = false;
    var dexEntry = state.dex[rec.speciesId];
    if (!dexEntry) {
      isNewSpecies = true;
      state.dex[rec.speciesId] = {
        speciesId: rec.speciesId,
        name: rec.name,
        rarity: rec.rarity,
        count: 1,
        bestWeight: rec.weight,
        bestValue: rec.value,
        firstDay: state.day,
        firstTime: rec.time
      };
    } else {
      dexEntry.count += 1;
      if (rec.weight > dexEntry.bestWeight) dexEntry.bestWeight = rec.weight;
      if (rec.value > dexEntry.bestValue) dexEntry.bestValue = rec.value;
    }

    return {
      record: rec,
      isNewSpecies: isNewSpecies,
      isNewBest: isNewBest
    };
  }

  function stepCastMachine(state, inp, dt) {
    var cast = state.cast;
    var rod = MC.getRodById(state.rodId);
    var bait = MC.getBaitById(state.baitId);
    var waterY = MC.WORLD.waterY;

    // Update angler lean smoothly from left/right input
    var targetLean = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    state.angler.lean = lerp(state.angler.lean, targetLean, clamp(dt * 10, 0, 1));

    if (state.phase === 'idle') {
      cast.rodBend = lerp(cast.rodBend, 0, clamp(dt * 8, 0, 1));
      cast.bobberX = MC.WORLD.rodTipX;
      cast.bobberY = MC.WORLD.rodTipY + 18 + Math.sin(state.elapsed * 2.2) * 2;
      cast.bobberDip = 0;

      if (inp.chargeHeld || inp.actionPressed) {
        cast.power = inp.chargeHeld ? 0 : 0.08;
        cast.powerDir = 1;
        cast.holdMode = !!inp.chargeHeld;
        cast.lastResult = null;
        transitionPhase(state, 'charging');
        emitEvent(state, { type: 'charge_start' });
      }
      return;
    }

    if (state.phase === 'charging') {
      var oscSpeed = 1.25;
      cast.power += cast.powerDir * oscSpeed * dt;
      if (cast.power >= 1) {
        cast.power = 1 - (cast.power - 1);
        cast.powerDir = -1;
      } else if (cast.power <= 0) {
        cast.power = -cast.power;
        cast.powerDir = 1;
      }
      cast.power = clamp(cast.power, 0, 1);
      cast.rodBend = 0.14 + cast.power * 0.46;

      if (!cast.holdMode && inp.chargeHeld) {
        cast.holdMode = true;
      }

      var shouldRelease = cast.holdMode
        ? (!inp.chargeHeld)
        : (inp.actionPressed && state.phaseTime >= 0.06);

      if (shouldRelease) {
        var span = (MC.WORLD.castMaxX - MC.WORLD.castMinX) * rod.maxReach;
        cast.startX = MC.WORLD.rodTipX;
        cast.startY = MC.WORLD.rodTipY;
        cast.targetX = MC.WORLD.castMinX + span * clamp(cast.power, 0.04, 1);
        cast.depthZone = getDepthZoneForX(cast.targetX);
        cast.flightDuration = 0.42 + cast.power * 0.36;
        cast.flightProgress = 0;
        transitionPhase(state, 'casting');
        emitEvent(state, { type: 'cast', power: cast.power, targetX: cast.targetX, depthZone: cast.depthZone });
      }
      return;
    }

    if (state.phase === 'casting') {
      cast.flightProgress += dt / Math.max(0.1, cast.flightDuration);
      var p = clamp(cast.flightProgress, 0, 1);
      var arcHeight = 76 + cast.power * 114;
      cast.bobberX = lerp(cast.startX, cast.targetX, p);
      cast.bobberY = lerp(cast.startY, waterY, p) - Math.sin(p * Math.PI) * arcHeight;
      cast.rodBend = lerp(0.55, 0.08, p);

      if (cast.flightProgress >= 1) {
        cast.bobberX = cast.targetX;
        cast.bobberY = waterY;
        cast.bobberDip = 6;
        var baseWait = rngRange(state.rng, 2.2, 5.1) / (bait.biteSpeed || 1.0);
        cast.waitTimer = clamp(baseWait, 1.4, 5.8);
        cast.nibbleTimer = rngRange(state.rng, 0.7, 1.35);
        cast.nibbleActive = 0;
        spawnRipple(state, cast.bobberX, waterY, 44);
        selectApproachShadow(state, cast.depthZone, cast.bobberX);
        transitionPhase(state, 'waiting');
        emitEvent(state, { type: 'splash', x: cast.bobberX, y: waterY, depthZone: cast.depthZone });
      }
      return;
    }

    if (state.phase === 'waiting') {
      cast.rodBend = lerp(cast.rodBend, 0.05, clamp(dt * 6, 0, 1));
      cast.waitTimer -= dt;

      // Allow early retrieval if player taps action while waiting
      if (inp.actionPressed && state.phaseTime >= 0.35) {
        releaseTargetShadow(state, false);
        resetBobberToRod(state);
        transitionPhase(state, 'idle');
        setMessage(state, 'Line retrieved.', 'info', 1.8);
        emitEvent(state, { type: 'retrieve' });
        return;
      }

      // Subtle nibbles while shadow is near the bobber
      var targetShadow = findShadowById(state, cast.targetShadowId);
      if (cast.nibbleActive > 0) {
        cast.nibbleActive = Math.max(0, cast.nibbleActive - dt);
      }
      if (targetShadow && targetShadow.state === 'nibble' && cast.waitTimer > 0.35) {
        cast.nibbleTimer -= dt;
        if (cast.nibbleTimer <= 0) {
          cast.nibbleActive = 0.24;
          cast.nibbleTimer = rngRange(state.rng, 0.75, 1.45);
          spawnRipple(state, cast.bobberX, waterY, 24);
          emitEvent(state, { type: 'nibble', x: cast.bobberX, y: waterY });
        }
      }

      var nibbleOffset = cast.nibbleActive > 0 ? Math.sin((cast.nibbleActive / 0.24) * Math.PI) * 6.5 : 0;
      cast.bobberDip = Math.sin(state.elapsed * 3.1) * 2.1 + nibbleOffset;
      cast.bobberY = waterY + cast.bobberDip;

      if (cast.waitTimer <= 0) {
        var species = pickSpecies(state, cast.depthZone);
        var specimen = calcFishWeightAndValue(state, species);
        var rarityAdjust = species.rarity === 'legendary' ? -0.18 : (species.rarity === 'rare' ? -0.10 : 0);
        var windowSec = clamp(1.48 + (rod.biteWindowBonus || 0) + rarityAdjust, 1.05, 2.2);

        cast.pendingCatch = { species: species, specimen: specimen };
        cast.biteWindow = windowSec;
        cast.biteMaxWindow = windowSec;
        cast.bobberDip = 16;
        cast.bobberY = waterY + cast.bobberDip;
        spawnRipple(state, cast.bobberX, waterY, 56, 'rgba(255, 224, 138, 0.85)');
        transitionPhase(state, 'bite');
        emitEvent(state, { type: 'bite', x: cast.bobberX, y: waterY, rarity: species.rarity });
      }
      return;
    }

    if (state.phase === 'bite') {
      cast.biteWindow -= dt;
      cast.bobberDip = 12 + Math.sin(state.elapsed * 26) * 4.5;
      cast.bobberY = waterY + cast.bobberDip;
      cast.rodBend = 0.28 + Math.sin(state.elapsed * 20) * 0.08;

      if (inp.actionPressed || inp.reelHeld) {
        var pending = cast.pendingCatch;
        var normCast = clamp(
          (cast.bobberX - MC.WORLD.castMinX) / Math.max(1, MC.WORLD.castMaxX - MC.WORLD.castMinX),
          0,
          1
        );
        var startDist = 0.56 + normCast * 0.36;
        cast.hookedFish = createHookedFish(state, pending.species, pending.specimen, startDist);
        cast.pendingCatch = null;
        cast.tension = 0.26;
        cast.reelLineStress = 0;
        cast.slackEscape = 0;

        var hookedShadow = findShadowById(state, cast.targetShadowId);
        if (hookedShadow) {
          hookedShadow.state = 'hooked';
        }
        spawnRipple(state, cast.bobberX, waterY, 52);
        transitionPhase(state, 'reeling');
        emitEvent(state, { type: 'hook', speciesId: pending.species.id, rarity: pending.species.rarity });
        return;
      }

      if (cast.biteWindow <= 0) {
        var missedName = cast.pendingCatch ? cast.pendingCatch.species.name : 'Fish';
        cast.pendingCatch = null;
        cast.lastResult = {
          outcome: 'escaped',
          reason: 'Missed the bite window!',
          speciesName: missedName
        };
        cast.autoDismiss = 2.4;
        releaseTargetShadow(state, true);
        transitionPhase(state, 'escaped');
        setMessage(state, 'The bite slipped away!', 'warn', 2.4);
        emitEvent(state, { type: 'escaped', reason: 'missed_bite' });
      }
      return;
    }

    if (state.phase === 'reeling') {
      var fish = cast.hookedFish;
      if (!fish) {
        resetBobberToRod(state);
        transitionPhase(state, 'idle');
        return;
      }

      fish.thrashPhase += dt * (fish.pulling ? 16 : 5);
      fish.pullTimer -= dt;
      if (fish.pullTimer <= 0) {
        fish.pulling = !fish.pulling;
        if (fish.pulling) {
          fish.pullDir = state.rng() < 0.5 ? -1 : 1;
          // Shorter bursts as stamina wears down
          fish.pullTimer = rngRange(state.rng, 0.85, 1.95) * (0.45 + 0.55 * fish.stamina);
        } else {
          fish.pullTimer = rngRange(state.rng, 1.05, 2.05) * (1.25 - 0.35 * fish.stamina);
        }
      }

      // Counter-steering: leaning opposite to fish pull reduces tension and tires fish faster
      var steeringCounter =
        (fish.pullDir > 0 && inp.left && !inp.right) ||
        (fish.pullDir < 0 && inp.right && !inp.left);
      var counterTensionFactor = steeringCounter ? 0.72 : 1.0;
      var counterStaminaFactor = steeringCounter ? 1.32 : 1.0;

      var energy = 0.35 + 0.65 * fish.stamina;
      var effectivePull = fish.pullStrength * energy;

      if (inp.reelHeld) {
        cast.slackEscape = Math.max(0, cast.slackEscape - dt * 2.5);
        var tensionGain;
        var pullInSpeed;

        if (fish.pulling) {
          tensionGain = (0.96 * effectivePull / Math.pow(rod.power, 0.55)) * counterTensionFactor;
          pullInSpeed = (0.08 * rod.power) / Math.max(0.65, effectivePull);
        } else {
          tensionGain = (0.14 * effectivePull / Math.pow(rod.power, 0.55)) * counterTensionFactor;
          pullInSpeed = (0.26 * rod.power) / Math.max(0.65, fish.pullStrength * 0.75);
        }

        cast.tension = clamp(cast.tension + tensionGain * dt, 0, 1);
        fish.distance -= pullInSpeed * dt;
        var staminaDrain = ((fish.pulling ? 0.24 : 0.14) * rod.power * counterStaminaFactor) / fish.maxStamina;
        fish.stamina = clamp(fish.stamina - staminaDrain * dt, 0, 1);
      } else {
        cast.tension = clamp(cast.tension - 0.78 * dt, 0, 1);
        if (fish.pulling) {
          var runSpeed = (0.105 * effectivePull) / Math.sqrt(rod.power);
          fish.distance += runSpeed * dt;
          fish.stamina = clamp(fish.stamina - (0.09 / fish.maxStamina) * dt, 0, 1);
        } else {
          fish.stamina = clamp(fish.stamina + (0.025 / fish.maxStamina) * dt, 0, 1);
        }

        if (cast.tension <= 0.04) {
          cast.slackEscape += dt;
        } else {
          cast.slackEscape = Math.max(0, cast.slackEscape - dt * 1.4);
        }
      }

      // Line tension stress & snap threshold
      if (cast.tension >= 0.96) {
        cast.reelLineStress += dt;
      } else {
        cast.reelLineStress = Math.max(0, cast.reelLineStress - dt * 1.8);
      }

      // Map fish.distance back to bobber screen position
      var minShoreX = MC.WORLD.dockRightX + 52;
      var maxWaterX = Math.max(cast.targetX, MC.WORLD.castMinX + 80);
      var distRatio = clamp(fish.distance / Math.max(0.1, fish.startDistance), 0, 1.25);
      cast.bobberX = clamp(lerp(minShoreX, maxWaterX, distRatio), minShoreX, MC.WORLD.castMaxX + 20);
      cast.bobberDip = (fish.pulling ? 11 : 4) + Math.sin(fish.thrashPhase) * (fish.pulling ? 5 : 2);
      cast.bobberY = waterY + cast.bobberDip;
      cast.rodBend = clamp(0.28 + cast.tension * 0.72, 0, 1);

      if (fish.pulling && Math.sin(fish.thrashPhase) > 0.94 && state.ripples.length < 18) {
        spawnRipple(state, cast.bobberX, waterY, 28);
      }

      // Check line snap
      if (cast.reelLineStress >= 0.45) {
        cast.lastResult = {
          outcome: 'snapped',
          reason: 'Line snapped under peak tension!',
          speciesName: fish.name
        };
        cast.hookedFish = null;
        cast.autoDismiss = 2.6;
        releaseTargetShadow(state, true);
        transitionPhase(state, 'snapped');
        setMessage(state, 'Snap! Ease off the reel when the line glows red.', 'danger', 3.0);
        emitEvent(state, { type: 'snapped', speciesName: fish.name });
        return;
      }

      // Check escape
      if (fish.distance >= 1.18 || cast.slackEscape >= 4.5) {
        var escapeReason = fish.distance >= 1.18
          ? 'Fish ran past the cove drop-off!'
          : 'Line went slack and the fish slipped free!';
        cast.lastResult = {
          outcome: 'escaped',
          reason: escapeReason,
          speciesName: fish.name
        };
        cast.hookedFish = null;
        cast.autoDismiss = 2.6;
        releaseTargetShadow(state, true);
        transitionPhase(state, 'escaped');
        setMessage(state, escapeReason, 'warn', 2.8);
        emitEvent(state, { type: 'escaped', reason: escapeReason, speciesName: fish.name });
        return;
      }

      // Check catch!
      if (fish.distance <= 0.02) {
        var caughtInfo = recordCatch(state, fish);
        var hookedSh = findShadowById(state, cast.targetShadowId);
        if (hookedSh) {
          respawnShadow(state, hookedSh);
        }
        cast.targetShadowId = null;
        cast.hookedFish = null;
        cast.tension = 0;
        cast.rodBend = 0.2;
        cast.lastResult = {
          outcome: 'caught',
          catchRecord: caughtInfo.record,
          isNewSpecies: caughtInfo.isNewSpecies,
          isNewBest: caughtInfo.isNewBest
        };
        spawnRipple(state, cast.bobberX, waterY, 64, 'rgba(255, 226, 146, 0.9)');
        transitionPhase(state, 'caught');
        setMessage(
          state,
          'Caught ' + caughtInfo.record.name + ' (' + caughtInfo.record.weight.toFixed(2) + ' kg · ' + caughtInfo.record.value + 'g)!',
          'success',
          3.5
        );
        emitEvent(state, {
          type: 'caught',
          catchRecord: caughtInfo.record,
          isNewSpecies: caughtInfo.isNewSpecies,
          isNewBest: caughtInfo.isNewBest
        });
      }
      return;
    }

    if (state.phase === 'caught') {
      cast.rodBend = lerp(cast.rodBend, 0.05, clamp(dt * 6, 0, 1));
      if (inp.actionPressed && state.phaseTime >= 0.25) {
        dismissCard(state);
      }
      return;
    }

    if (state.phase === 'escaped' || state.phase === 'snapped') {
      cast.rodBend = lerp(cast.rodBend, 0, clamp(dt * 8, 0, 1));
      cast.autoDismiss -= dt;
      if ((inp.actionPressed && state.phaseTime >= 0.25) || cast.autoDismiss <= 0) {
        dismissCard(state);
      }
    }
  }

  function dismissCard(state) {
    resetBobberToRod(state);
    transitionPhase(state, 'idle');
    emitEvent(state, { type: 'card_dismissed' });
    return state;
  }

  function step(state, input, dt) {
    var safeDt = clamp(typeof dt === 'number' && !isNaN(dt) ? dt : 0, 0, 0.1);
    var inp = input || {};

    state.events = [];
    state.elapsed += safeDt;
    state.phaseTime += safeDt;

    if (state.message.timer > 0) {
      state.message.timer = Math.max(0, state.message.timer - safeDt);
    }

    // Advance day cycle deterministically: dawn -> noon -> dusk -> night
    var prevPhase = state.timePhase;
    state.timeOfDay += safeDt / MC.WORLD.dayLengthSec;
    if (state.timeOfDay >= 1) {
      var daysPassed = Math.floor(state.timeOfDay);
      state.day += daysPassed;
      state.timeOfDay = state.timeOfDay - daysPassed;
    }
    state.timePhase = getTimePhase(state.timeOfDay);
    if (state.timePhase !== prevPhase) {
      emitEvent(state, { type: 'phase_change', timePhase: state.timePhase, day: state.day });
    }

    stepCastMachine(state, {
      chargeHeld: !!inp.chargeHeld,
      actionPressed: !!inp.actionPressed,
      reelHeld: !!inp.reelHeld,
      left: !!inp.left,
      right: !!inp.right
    }, safeDt);

    updateFishShadows(state, safeDt);
    updateRipples(state, safeDt);

    return state;
  }

  function sellAll(state) {
    if (!state.inventory.length) {
      setMessage(state, 'Your creel is empty.', 'info', 2.0);
      return { ok: false, soldCount: 0, earned: 0, coins: state.coins };
    }

    var earned = 0;
    var soldIds = {};
    for (var i = 0; i < state.inventory.length; i++) {
      earned += state.inventory[i].value;
      soldIds[state.inventory[i].id] = true;
    }

    var soldCount = state.inventory.length;
    state.coins += earned;
    state.totalEarned += earned;
    state.inventory = [];
    state.creelValue = 0;

    for (var j = 0; j < state.log.length; j++) {
      if (soldIds[state.log[j].id]) {
        state.log[j].sold = true;
      }
    }

    setMessage(state, 'Sold ' + soldCount + ' fish for ' + earned + 'g!', 'success', 3.0);
    emitEvent(state, { type: 'sell', count: soldCount, earned: earned, coins: state.coins });

    return {
      ok: true,
      soldCount: soldCount,
      earned: earned,
      coins: state.coins
    };
  }

  function buyBait(state, baitId) {
    var bait = MC.BAITS_BY_ID[baitId];
    if (!bait) {
      return { ok: false, reason: 'unknown_bait', coins: state.coins };
    }

    if (state.ownedBaits.indexOf(baitId) !== -1) {
      state.baitId = baitId;
      setMessage(state, 'Equipped ' + bait.name + '.', 'info', 2.2);
      emitEvent(state, { type: 'equip', kind: 'bait', id: baitId });
      return { ok: true, action: 'equipped', baitId: baitId, coins: state.coins };
    }

    if (state.coins < bait.price) {
      var needed = bait.price - state.coins;
      setMessage(state, 'Need ' + needed + 'g more for ' + bait.name + '.', 'warn', 2.4);
      return { ok: false, reason: 'insufficient_coins', needed: needed, coins: state.coins };
    }

    state.coins -= bait.price;
    state.ownedBaits.push(baitId);
    state.baitId = baitId;
    setMessage(state, 'Bought & equipped ' + bait.name + '!', 'success', 2.8);
    emitEvent(state, { type: 'buy', kind: 'bait', id: baitId, price: bait.price, coins: state.coins });

    return {
      ok: true,
      action: 'bought',
      baitId: baitId,
      price: bait.price,
      coins: state.coins
    };
  }

  function buyRod(state, rodId) {
    var rod = MC.RODS_BY_ID[rodId];
    if (!rod) {
      return { ok: false, reason: 'unknown_rod', coins: state.coins };
    }

    if (state.ownedRods.indexOf(rodId) !== -1) {
      state.rodId = rodId;
      setMessage(state, 'Equipped ' + rod.name + '.', 'info', 2.2);
      emitEvent(state, { type: 'equip', kind: 'rod', id: rodId });
      return { ok: true, action: 'equipped', rodId: rodId, coins: state.coins };
    }

    if (state.coins < rod.price) {
      var needed = rod.price - state.coins;
      setMessage(state, 'Need ' + needed + 'g more for ' + rod.name + '.', 'warn', 2.4);
      return { ok: false, reason: 'insufficient_coins', needed: needed, coins: state.coins };
    }

    state.coins -= rod.price;
    state.ownedRods.push(rodId);
    state.rodId = rodId;
    setMessage(state, 'Bought & equipped ' + rod.name + '!', 'success', 2.8);
    emitEvent(state, { type: 'buy', kind: 'rod', id: rodId, price: rod.price, coins: state.coins });

    return {
      ok: true,
      action: 'bought',
      rodId: rodId,
      price: rod.price,
      coins: state.coins
    };
  }

  function getTotals(state) {
    var dexKeys = Object.keys(state.dex);
    var creelWeight = 0;
    for (var i = 0; i < state.inventory.length; i++) {
      creelWeight += state.inventory[i].weight;
    }
    return {
      totalCaught: state.totalCaught,
      totalValue: state.totalValue,
      totalEarned: state.totalEarned,
      coins: state.coins,
      creelCount: state.inventory.length,
      creelValue: state.creelValue,
      creelWeight: Math.round(creelWeight * 100) / 100,
      logCount: state.log.length,
      dexCount: dexKeys.length,
      dexTotal: MC.FISH.length,
      best: state.best
    };
  }

  function setTimeOfDay(state, timeOfDay, day) {
    state.timeOfDay = ((timeOfDay % 1) + 1) % 1;
    if (typeof day === 'number' && day >= 1) {
      state.day = Math.floor(day);
    }
    state.timePhase = getTimePhase(state.timeOfDay);
    return state;
  }

  MC.Engine = {
    createState: createState,
    step: step,
    sellAll: sellAll,
    buyBait: buyBait,
    buyRod: buyRod,
    dismissCard: dismissCard,
    getTotals: getTotals,
    getTimePhase: getTimePhase,
    getTimePhaseLabel: getTimePhaseLabel,
    formatClock: formatClock,
    getDepthZoneForX: getDepthZoneForX,
    pickSpecies: pickSpecies,
    calcFishWeightAndValue: calcFishWeightAndValue,
    setTimeOfDay: setTimeOfDay
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
