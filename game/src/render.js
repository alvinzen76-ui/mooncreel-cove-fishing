/* Mooncreel Cove — Layered Scenic Renderer, Fish Illustration Helper, and Splash Particles */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});
  var clamp = MC.clamp || function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  var lerp = MC.lerp || function (a, b, t) { return a + (b - a) * t; };

  var TWO_PI = Math.PI * 2;

  // ---- Color parsing & smooth phase blending ----

  function parseColor(str) {
    if (!str) return [0, 0, 0, 1];
    if (str.charAt(0) === '#') {
      var hex = str.slice(1);
      if (hex.length === 3) {
        return [
          parseInt(hex.charAt(0) + hex.charAt(0), 16),
          parseInt(hex.charAt(1) + hex.charAt(1), 16),
          parseInt(hex.charAt(2) + hex.charAt(2), 16),
          1
        ];
      }
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    var m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (m) {
      return [
        parseFloat(m[1]),
        parseFloat(m[2]),
        parseFloat(m[3]),
        m[4] !== undefined ? parseFloat(m[4]) : 1
      ];
    }
    return [0, 0, 0, 1];
  }

  function formatRgba(c, alphaScale) {
    var a = clamp(c[3] * (alphaScale === undefined ? 1 : alphaScale), 0, 1);
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a.toFixed(3) + ')';
  }

  function lerpColor(aStr, bStr, t) {
    var a = parseColor(aStr);
    var b = parseColor(bStr);
    return formatRgba([
      lerp(a[0], b[0], t),
      lerp(a[1], b[1], t),
      lerp(a[2], b[2], t),
      lerp(a[3], b[3], t)
    ]);
  }

  function smoothstep(t) {
    var x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  // Enrich MC.PALETTE with phase-authentic sky/atmosphere keyframes centered at 0.125/0.375/0.625/0.875
  var PHASE_KEYS = ['dawn', 'noon', 'dusk', 'night'];
  var PHASE_ACCENTS = {
    dawn:  { skyUpper: '#2a3d5e', skyPeach: '#f2a57c', sunColor: '#ffe0a8', beamAlpha: 0.30, nightFactor: 0.28 },
    noon:  { skyUpper: '#2f82ad', skyPeach: '#9ad8e6', sunColor: '#fff8d6', beamAlpha: 0.00, nightFactor: 0.00 },
    dusk:  { skyUpper: '#2a2d57', skyPeach: '#f08252', sunColor: '#ffad66', beamAlpha: 0.56, nightFactor: 0.52 },
    night: { skyUpper: '#0b1c36', skyPeach: '#193b54', sunColor: '#eef8f6', beamAlpha: 0.96, nightFactor: 1.00 }
  };

  function getSkyPalette(timeOfDay) {
    var tod = ((timeOfDay % 1) + 1) % 1;
    // Shift so each phase center (0.125, 0.375, 0.625, 0.875) maps cleanly to index 0..3
    var shifted = ((tod - 0.125) + 1) % 1;
    var scaled = shifted * 4;
    var idxA = Math.floor(scaled) % 4;
    var idxB = (idxA + 1) % 4;
    var blend = smoothstep(scaled - Math.floor(scaled));

    var keyA = PHASE_KEYS[idxA];
    var keyB = PHASE_KEYS[idxB];
    var palA = MC.PALETTE[keyA];
    var palB = MC.PALETTE[keyB];
    var accA = PHASE_ACCENTS[keyA];
    var accB = PHASE_ACCENTS[keyB];

    return {
      skyTop: lerpColor(palA.skyTop, palB.skyTop, blend),
      skyUpper: lerpColor(accA.skyUpper, accB.skyUpper, blend),
      skyMid: lerpColor(palA.skyMid, palB.skyMid, blend),
      skyPeach: lerpColor(accA.skyPeach, accB.skyPeach, blend),
      skyHorizon: lerpColor(palA.skyHorizon, palB.skyHorizon, blend),
      celestial: lerpColor(palA.celestial, palB.celestial, blend),
      celestialGlow: lerpColor(palA.celestialGlow, palB.celestialGlow, blend),
      sunColor: lerpColor(accA.sunColor, accB.sunColor, blend),
      starAlpha: lerp(palA.starAlpha, palB.starAlpha, blend),
      cloud: lerpColor(palA.cloud, palB.cloud, blend),
      hillFar: lerpColor(palA.hillFar, palB.hillFar, blend),
      hillNear: lerpColor(palA.hillNear, palB.hillNear, blend),
      waterTop: lerpColor(palA.waterTop, palB.waterTop, blend),
      waterMid: lerpColor(palA.waterMid, palB.waterMid, blend),
      waterDeep: lerpColor(palA.waterDeep, palB.waterDeep, blend),
      shimmer: lerpColor(palA.shimmer, palB.shimmer, blend),
      fog: lerpColor(palA.fog, palB.fog, blend),
      dockWood: lerpColor(palA.dockWood, palB.dockWood, blend),
      dockHighlight: lerpColor(palA.dockHighlight, palB.dockHighlight, blend),
      dockShadow: lerpColor(palA.dockShadow, palB.dockShadow, blend),
      lanternAlpha: lerp(palA.lanternAlpha, palB.lanternAlpha, blend),
      lanternGlow: lerpColor(palA.lanternGlow, palB.lanternGlow, blend),
      beamAlpha: lerp(accA.beamAlpha, accB.beamAlpha, blend),
      nightFactor: lerp(accA.nightFactor, accB.nightFactor, blend)
    };
  }

  // ---- Deterministic static scenery data (stars, clouds, pines, lily pads, reeds, fireflies) ----

  var sceneCache = null;

  function buildSceneCache() {
    var rng = MC.mulberry32(20260719);
    var W = MC.W || 1280;
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;

    // Stars
    var stars = [];
    for (var s = 0; s < 110; s++) {
      stars.push({
        x: rng() * W,
        y: 16 + rng() * (waterY - 125),
        r: 0.7 + rng() * 1.65,
        phase: rng() * TWO_PI,
        speed: 1.2 + rng() * 2.6,
        tint: rng() < 0.25 ? '#ffe7c4' : (rng() < 0.5 ? '#c6ecff' : '#f4fbfa')
      });
    }

    // Clouds
    var clouds = [];
    for (var c = 0; c < 7; c++) {
      var puffs = [];
      var puffCount = 4 + Math.floor(rng() * 3);
      for (var p = 0; p < puffCount; p++) {
        puffs.push({
          ox: (p - (puffCount - 1) * 0.5) * (26 + rng() * 14),
          oy: (rng() - 0.5) * 14,
          rx: 28 + rng() * 32,
          ry: 11 + rng() * 12
        });
      }
      clouds.push({
        baseX: c * 210 + rng() * 90,
        y: 86 + rng() * 145,
        speed: 4.5 + rng() * 6.5,
        scale: 0.75 + rng() * 0.55,
        puffs: puffs
      });
    }

    // Pine tree silhouettes along left cove ridge and right headland
    var pines = [];
    // Left ridge behind dock
    for (var pl = 0; pl < 22; pl++) {
      var lx = -10 + pl * 17 + (rng() - 0.5) * 9;
      var lHill = getNearHillY(lx, waterY);
      pines.push({
        x: lx,
        baseY: lHill + 4,
        h: 24 + rng() * 32,
        w: 11 + rng() * 9,
        tiers: 3 + Math.floor(rng() * 2),
        layer: 'near'
      });
    }
    // Mid-far ridge pines
    for (var pm = 0; pm < 26; pm++) {
      var mx = 310 + pm * 26 + (rng() - 0.5) * 14;
      var mHill = getFarHillY(mx, waterY);
      pines.push({
        x: mx,
        baseY: mHill + 3,
        h: 14 + rng() * 18,
        w: 7 + rng() * 5,
        tiers: 3,
        layer: 'far'
      });
    }
    // Right headland pines framing the lighthouse
    for (var pr = 0; pr < 18; pr++) {
      var rx = 910 + pr * 20 + (rng() - 0.5) * 10;
      if (rx > 1068 && rx < 1136) continue; // Keep clear space for lighthouse tower
      var rHill = getNearHillY(rx, waterY);
      pines.push({
        x: rx,
        baseY: rHill + 4,
        h: 22 + rng() * 30,
        w: 10 + rng() * 8,
        tiers: 3 + Math.floor(rng() * 2),
        layer: 'near'
      });
    }

    // Lily pads nestled in sheltered cove edges
    var lilyPads = [
      { x: 322, y: 454, rx: 19, ry: 7.5, notch: 0.35, bloom: true,  phase: 0.2 },
      { x: 350, y: 466, rx: 14, ry: 5.5, notch: 2.15, bloom: false, phase: 1.4 },
      { x: 378, y: 456, rx: 22, ry: 8.5, notch: 4.10, bloom: false, phase: 2.3 },
      { x: 408, y: 468, rx: 15, ry: 6.0, notch: 5.30, bloom: true,  phase: 3.1 },
      { x: 432, y: 452, rx: 11, ry: 4.5, notch: 1.15, bloom: false, phase: 4.5 },
      { x: 1152, y: 452, rx: 16, ry: 6.0, notch: 2.60, bloom: false, phase: 1.1 },
      { x: 1184, y: 461, rx: 20, ry: 7.5, notch: 0.80, bloom: true,  phase: 2.8 },
      { x: 1216, y: 455, rx: 13, ry: 5.0, notch: 3.80, bloom: false, phase: 4.0 }
    ];

    // Shoreline reeds & cattails
    var reeds = [];
    var reedClusters = [
      { cx: 34,  count: 10, spread: 42, baseY: 462, maxH: 88, fg: true },
      { cx: 112, count: 7,  spread: 34, baseY: 454, maxH: 70, fg: false },
      { cx: 292, count: 8,  spread: 26, baseY: 448, maxH: 64, fg: false },
      { cx: 1236, count: 11, spread: 46, baseY: 458, maxH: 84, fg: true }
    ];
    for (var rc = 0; rc < reedClusters.length; rc++) {
      var cl = reedClusters[rc];
      for (var r = 0; r < cl.count; r++) {
        reeds.push({
          x: cl.cx + (rng() - 0.5) * cl.spread * 2,
          baseY: cl.baseY + (rng() - 0.5) * 14,
          h: cl.maxH * (0.55 + rng() * 0.45),
          lean: (rng() - 0.5) * 18,
          cattail: rng() < 0.36,
          phase: rng() * TWO_PI,
          fg: cl.fg,
          thick: 1.6 + rng() * 1.4
        });
      }
    }

    // Water sparkles
    var sparkles = [];
    for (var sp = 0; sp < 48; sp++) {
      var depthT = rng();
      sparkles.push({
        x: 310 + rng() * (W - 340),
        y: waterY + 10 + depthT * (720 - waterY - 26),
        size: 1.8 + (1 - depthT * 0.4) * (1.2 + rng() * 2.4),
        phase: rng() * TWO_PI,
        speed: 1.8 + rng() * 3.0
      });
    }

    // Underwater kelp ribbons
    var kelp = [];
    for (var k = 0; k < 14; k++) {
      kelp.push({
        x: 340 + k * 66 + (rng() - 0.5) * 28,
        baseY: 724,
        h: 65 + rng() * 90,
        phase: rng() * TWO_PI,
        sway: 10 + rng() * 12
      });
    }

    // Dusk/night fireflies near dock & shore
    var fireflies = [];
    for (var ff = 0; ff < 18; ff++) {
      fireflies.push({
        bx: 40 + rng() * 360,
        by: 310 + rng() * 130,
        rx: 14 + rng() * 26,
        ry: 8 + rng() * 16,
        phase: rng() * TWO_PI,
        speed: 0.7 + rng() * 1.1
      });
    }

    return {
      stars: stars,
      clouds: clouds,
      pines: pines,
      lilyPads: lilyPads,
      reeds: reeds,
      sparkles: sparkles,
      kelp: kelp,
      fireflies: fireflies
    };
  }

  function getFarHillY(x, waterY) {
    return waterY - 56
      - Math.sin(x * 0.0042 + 0.4) * 34
      - Math.sin(x * 0.0115 - 1.2) * 16
      - Math.cos(x * 0.0021) * 18;
  }

  function getNearHillY(x, waterY) {
    // Higher left cove ridge, dipping open across middle channel, rising to right lighthouse headland
    var leftMound = Math.exp(-Math.pow((x - 110) / 240, 2)) * 88;
    var rightHeadland = Math.exp(-Math.pow((x - 1120) / 220, 2)) * 92;
    var midBump = Math.sin(x * 0.0085 + 0.7) * 10 + Math.cos(x * 0.019) * 5;
    return waterY - 8 - leftMound - rightHeadland - Math.max(0, midBump);
  }

  function ensureSceneCache() {
    if (!sceneCache) {
      sceneCache = buildSceneCache();
    }
    return sceneCache;
  }

  // ---- Transient splash particle pool (read-only on state) ----

  var particles = [];
  var lastParticleElapsed = -1;
  var lastParticlePhase = '';
  var lastParticleCatchId = 0;
  var particleSeq = 1;

  function resetEffects() {
    particles = [];
    lastParticleElapsed = -1;
    lastParticlePhase = '';
    lastParticleCatchId = 0;
  }

  function spawnSplashBurst(x, y, count, strength, tint) {
    for (var i = 0; i < count; i++) {
      particleSeq = (particleSeq * 1664525 + 1013904223) >>> 0;
      var u1 = (particleSeq & 0xffff) / 65535;
      particleSeq = (particleSeq * 1664525 + 1013904223) >>> 0;
      var u2 = (particleSeq & 0xffff) / 65535;

      var angle = -Math.PI * (0.16 + u1 * 0.68);
      var speed = (68 + u2 * 135) * (strength || 1);
      particles.push({
        x: x + (u1 - 0.5) * 16,
        y: y - 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 24 * (strength || 1),
        r: 1.8 + u2 * 3.2,
        life: 0,
        maxLife: 0.45 + u1 * 0.45,
        color: tint || '#d8f6f8',
        gravity: 360
      });
    }
    if (particles.length > 140) {
      particles.splice(0, particles.length - 140);
    }
  }

  function updateTransientParticles(state, t) {
    var elapsed = (state && typeof state.elapsed === 'number') ? state.elapsed : t;
    var dt = 0;
    if (lastParticleElapsed < 0 || elapsed < lastParticleElapsed || elapsed - lastParticleElapsed > 1.0) {
      // Fresh state or jump in time (e.g. screenshot harness)
      particles = [];
      dt = 0;
    } else {
      dt = clamp(elapsed - lastParticleElapsed, 0, 0.1);
    }
    lastParticleElapsed = elapsed;

    // Advance existing droplets
    for (var i = particles.length - 1; i >= 0; i--) {
      var pt = particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    if (!state || !state.cast) return;
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var cast = state.cast;

    // React to engine events when stepped live
    if (state.events && state.events.length) {
      for (var e = 0; e < state.events.length; e++) {
        var evt = state.events[e];
        if (evt.type === 'splash') {
          spawnSplashBurst(evt.x || cast.bobberX, evt.y || waterY, 16, 1.05, '#dff8fa');
        } else if (evt.type === 'nibble') {
          spawnSplashBurst(evt.x || cast.bobberX, evt.y || waterY, 5, 0.5, '#c9eef2');
        } else if (evt.type === 'bite') {
          spawnSplashBurst(evt.x || cast.bobberX, evt.y || waterY, 18, 1.2, '#ffe9a8');
        } else if (evt.type === 'hook') {
          spawnSplashBurst(cast.bobberX, waterY, 20, 1.25, '#e8fbff');
        } else if (evt.type === 'caught') {
          spawnSplashBurst(cast.bobberX, waterY, 28, 1.45, '#fff0be');
        } else if (evt.type === 'snapped') {
          spawnSplashBurst(cast.bobberX, waterY, 14, 0.9, '#ffb3a7');
        }
      }
    }

    // Detect phase transitions even if events were cleared
    var curPhase = state.phase || 'idle';
    if (curPhase !== lastParticlePhase) {
      if (curPhase === 'waiting' && lastParticlePhase === 'casting') {
        spawnSplashBurst(cast.bobberX, waterY, 14, 1.0, '#dff8fa');
      } else if (curPhase === 'bite') {
        spawnSplashBurst(cast.bobberX, waterY, 16, 1.15, '#ffe8a6');
      } else if (curPhase === 'caught') {
        var recId = (cast.lastResult && cast.lastResult.catchRecord) ? cast.lastResult.catchRecord.id : 0;
        if (recId !== lastParticleCatchId) {
          lastParticleCatchId = recId;
          spawnSplashBurst(cast.bobberX, waterY, 24, 1.4, '#fff1c4');
        }
      }
      lastParticlePhase = curPhase;
    }

    // Continuous lively spray while fighting a pulling fish
    if (curPhase === 'reeling' && cast.hookedFish && cast.hookedFish.pulling && dt > 0) {
      if (Math.sin(t * 28) > 0.78) {
        spawnSplashBurst(cast.bobberX, waterY, 2, 0.72, '#e2f9fc');
      }
    }
  }

  // Deterministic procedural splash droplets so single-frame renders (shots) look alive too
  function drawProceduralSplashes(ctx, state, t) {
    if (!state || !state.cast) return;
    var phase = state.phase;
    var cast = state.cast;
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var phaseTime = state.phaseTime || 0;

    function drawArcDroplets(cx, cy, age, count, spread, height, color) {
      if (age < 0 || age > 0.95) return;
      var alpha = clamp(1 - age / 0.95, 0, 1);
      ctx.save();
      ctx.fillStyle = color;
      for (var i = 0; i < count; i++) {
        var frac = (i / Math.max(1, count - 1)) - 0.5;
        var jitter = Math.sin(i * 17.3 + 1.1) * 0.14;
        var dx = (frac + jitter) * spread * (0.4 + age * 1.4);
        var peak = height * (0.65 + Math.abs(Math.cos(i * 5.7)) * 0.55);
        var dy = -peak * Math.sin(clamp(age * 1.35, 0, 1) * Math.PI) + age * age * 42;
        var r = (2.1 + (i % 3) * 0.9) * (0.55 + alpha * 0.55);
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    if (phase === 'waiting' && phaseTime < 0.75) {
      drawArcDroplets(cast.bobberX, waterY, phaseTime, 11, 52, 34, '#e2f8fb');
    } else if (phase === 'bite') {
      var pulseAge = (t * 1.65) % 0.75;
      drawArcDroplets(cast.bobberX, waterY, pulseAge, 13, 66, 44, '#ffefc0');
    } else if (phase === 'reeling' && cast.hookedFish) {
      if (isReelingLeap(state)) {
        var rLeap = getReelingLeapPosition(state, t);
        // Dramatic bursting crown splash beneath the leaping hooked fish
        drawArcDroplets(rLeap.waterX, waterY, 0.34, 18, 108, 72, '#e8fbff');
        drawArcDroplets(rLeap.waterX, waterY, 0.52, 12, 82, 48, '#fff1c9');
        ctx.save();
        // Bright surface plume directly under the breaching tail
        ctx.fillStyle = 'rgba(232, 252, 255, 0.72)';
        ctx.beginPath();
        ctx.ellipse(rLeap.waterX, waterY + 2, 34, 8, 0, 0, TWO_PI);
        ctx.fill();
        // Glistening water droplets cascading off the leaping fish
        for (var rd = 0; rd < 10; rd++) {
          var rDropT = ((t * 1.15) + rd * 0.19) % 1;
          var rdx = rLeap.x + Math.sin(rd * 2.4) * 42;
          var rdy = rLeap.y + 8 + rDropT * rDropT * 104;
          if (rdy < waterY + 6) {
            ctx.globalAlpha = (1 - rDropT) * 0.88;
            ctx.fillStyle = rd % 3 === 0 ? '#ffe9a8' : '#eefcff';
            ctx.beginPath();
            ctx.ellipse(rdx, rdy, 2.1, 3.8, 0.12, 0, TWO_PI);
            ctx.fill();
          }
        }
        ctx.restore();
      } else {
        var fightAge = (t * (cast.hookedFish.pulling ? 2.2 : 1.1)) % 0.72;
        drawArcDroplets(
          cast.bobberX,
          waterY,
          fightAge,
          cast.hookedFish.pulling ? 12 : 6,
          cast.hookedFish.pulling ? 70 : 38,
          cast.hookedFish.pulling ? 40 : 20,
          '#e8fbff'
        );
      }
    } else if (phase === 'caught') {
      var leapPos = getCaughtFishPosition(state, t);
      var burstAge = clamp(phaseTime, 0, 0.85);
      drawArcDroplets(leapPos.waterX, waterY, burstAge, 16, 86, 62, '#fff1c9');
      // Subtle sparkling droplets falling off the leaping fish continuously
      ctx.save();
      for (var d = 0; d < 7; d++) {
        var dropT = (t * 1.4 + d * 0.27) % 1;
        var dx = leapPos.x + Math.sin(d * 2.9) * 28;
        var dy = leapPos.y + 10 + dropT * dropT * 92;
        if (dy < waterY + 6) {
          ctx.globalAlpha = (1 - dropT) * 0.82;
          ctx.fillStyle = d % 2 === 0 ? '#eefcff' : '#ffe9a8';
          ctx.beginPath();
          ctx.ellipse(dx, dy, 1.8, 3.2, 0, 0, TWO_PI);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function drawParticlePool(ctx) {
    if (!particles.length) return;
    ctx.save();
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      var a = clamp(1 - pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * (0.5 + a * 0.5), 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- Reusable Fish Drawing Helper: drawFish(ctx, x, y, size, species, flip, angle) ----

  function resolveSpecies(species) {
    if (!species) {
      return (MC.FISH && MC.FISH[0]) || {
        id: 'default',
        color: '#5ca7a8',
        belly: '#d8f0ec',
        accent: '#9be0dc',
        shape: 'slim',
        rarity: 'common'
      };
    }
    if (typeof species === 'string') {
      return (MC.getFishById && MC.getFishById(species)) || MC.FISH[0];
    }
    if (!species.color && species.speciesId && MC.getFishById) {
      return MC.getFishById(species.speciesId) || species;
    }
    return species;
  }

  function drawFish(ctx, x, y, size, species, flip, angle) {
    var sp = resolveSpecies(species);
    var s = Math.max(8, size || 32);
    var bodyColor = sp.color || '#5ca7a8';
    var bellyColor = sp.belly || '#dff2f0';
    var accentColor = sp.accent || '#9be0dc';
    var shape = sp.shape || 'slim';
    var isMarlin = sp.id === 'solstice_marlin';
    var shouldFlip = flip === true || flip === -1;

    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    if (shouldFlip) ctx.scale(-1, 1);

    // Proportions by species body plan
    var halfLen = s * 0.54;
    var halfH = s * 0.24;
    if (shape === 'round') {
      halfLen = s * 0.48;
      halfH = s * 0.34;
    } else if (shape === 'perch') {
      halfLen = s * 0.52;
      halfH = s * 0.29;
    } else if (shape === 'flat') {
      halfLen = s * 0.50;
      halfH = s * 0.36;
    } else if (shape === 'long') {
      halfLen = s * 0.62;
      halfH = s * 0.20;
    } else if (shape === 'lantern') {
      halfLen = s * 0.50;
      halfH = s * 0.30;
    } else if (shape === 'ancient') {
      halfLen = s * 0.58;
      halfH = s * 0.28;
    }

    // Specialized silhouettes: eel & ray have unique sculptural paths
    if (shape === 'eel') {
      drawEelBody(ctx, s, bodyColor, bellyColor, accentColor);
      ctx.restore();
      return;
    }
    if (shape === 'ray') {
      drawRayBody(ctx, s, bodyColor, bellyColor, accentColor);
      ctx.restore();
      return;
    }

    // 1. Dorsal & Anal Fins (behind body)
    ctx.save();
    ctx.fillStyle = accentColor;
    ctx.strokeStyle = 'rgba(10, 22, 32, 0.48)';
    ctx.lineWidth = Math.max(1, s * 0.025);

    // Dorsal fin
    ctx.beginPath();
    if (isMarlin) {
      // Dramatic sail crest
      ctx.moveTo(-halfLen * 0.55, -halfH * 0.65);
      ctx.quadraticCurveTo(-halfLen * 0.08, -halfH * 2.45, halfLen * 0.32, -halfH * 0.92);
      ctx.lineTo(halfLen * 0.14, -halfH * 0.58);
      ctx.closePath();
    } else if (shape === 'ancient') {
      // Twin lobed dorsal fins
      ctx.moveTo(-halfLen * 0.42, -halfH * 0.72);
      ctx.quadraticCurveTo(-halfLen * 0.26, -halfH * 1.65, -halfLen * 0.04, -halfH * 0.82);
      ctx.quadraticCurveTo(halfLen * 0.14, -halfH * 1.52, halfLen * 0.30, -halfH * 0.76);
      ctx.closePath();
    } else if (shape === 'flat') {
      // Sweeping ribbon dorsal fringe
      ctx.moveTo(-halfLen * 0.75, -halfH * 0.35);
      ctx.quadraticCurveTo(0, -halfH * 1.38, halfLen * 0.62, -halfH * 0.48);
      ctx.lineTo(-halfLen * 0.55, -halfH * 0.2);
      ctx.closePath();
    } else {
      ctx.moveTo(-halfLen * 0.46, -halfH * 0.68);
      ctx.quadraticCurveTo(-halfLen * 0.05, -halfH * 1.72, halfLen * 0.32, -halfH * 0.74);
      ctx.closePath();
    }
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.stroke();

    // Anal / ventral fin
    ctx.beginPath();
    ctx.moveTo(-halfLen * 0.48, halfH * 0.62);
    ctx.quadraticCurveTo(-halfLen * 0.22, halfH * 1.48, halfLen * 0.08, halfH * 0.72);
    ctx.closePath();
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.stroke();

    // 2. Tail Fin (caudal)
    var tailX = -halfLen * 0.88;
    ctx.beginPath();
    if (shape === 'ancient') {
      // Tri-lobed coelacanth tail
      ctx.moveTo(tailX + s * 0.04, -halfH * 0.32);
      ctx.quadraticCurveTo(tailX - s * 0.28, -halfH * 1.15, tailX - s * 0.32, -halfH * 0.25);
      ctx.lineTo(tailX - s * 0.42, 0);
      ctx.lineTo(tailX - s * 0.32, halfH * 0.25);
      ctx.quadraticCurveTo(tailX - s * 0.28, halfH * 1.15, tailX + s * 0.04, halfH * 0.32);
      ctx.closePath();
    } else if (shape === 'round' || shape === 'flat') {
      // Soft fan tail
      ctx.moveTo(tailX + s * 0.03, -halfH * 0.26);
      ctx.quadraticCurveTo(tailX - s * 0.24, -halfH * 0.95, tailX - s * 0.32, -halfH * 0.52);
      ctx.quadraticCurveTo(tailX - s * 0.24, 0, tailX - s * 0.32, halfH * 0.52);
      ctx.quadraticCurveTo(tailX - s * 0.24, halfH * 0.95, tailX + s * 0.03, halfH * 0.26);
      ctx.closePath();
    } else {
      // Crisp crescent / forked tail
      var forkDepth = shape === 'long' ? 0.16 : 0.12;
      var tailSpread = shape === 'long' ? 1.18 : 0.95;
      ctx.moveTo(tailX + s * 0.04, -halfH * 0.24);
      ctx.quadraticCurveTo(tailX - s * 0.18, -halfH * tailSpread, tailX - s * 0.34, -halfH * (tailSpread * 0.98));
      ctx.lineTo(tailX - s * forkDepth, 0);
      ctx.lineTo(tailX - s * 0.34, halfH * (tailSpread * 0.98));
      ctx.quadraticCurveTo(tailX - s * 0.18, halfH * tailSpread, tailX + s * 0.04, halfH * 0.24);
      ctx.closePath();
    }
    var tailGrad = ctx.createLinearGradient(tailX, 0, tailX - s * 0.35, 0);
    tailGrad.addColorStop(0, bodyColor);
    tailGrad.addColorStop(1, accentColor);
    ctx.fillStyle = tailGrad;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.stroke();

    // Subtle tail fin rays
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = Math.max(0.7, s * 0.015);
    for (var ray = -1; ray <= 1; ray++) {
      ctx.beginPath();
      ctx.moveTo(tailX, ray * halfH * 0.12);
      ctx.lineTo(tailX - s * 0.26, ray * halfH * 0.65);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Sculpted Fish Body
    function traceBodyPath() {
      ctx.beginPath();
      ctx.moveTo(halfLen, 0);
      ctx.bezierCurveTo(
        halfLen * 0.65, -halfH * 1.12,
        -halfLen * 0.45, -halfH * 1.08,
        -halfLen * 0.92, -halfH * 0.16
      );
      ctx.lineTo(-halfLen * 0.92, halfH * 0.16);
      ctx.bezierCurveTo(
        -halfLen * 0.45, halfH * 1.08,
        halfLen * 0.65, halfH * 1.12,
        halfLen, 0
      );
      ctx.closePath();
    }

    // Marlin sword bill
    if (isMarlin) {
      ctx.save();
      ctx.fillStyle = accentColor;
      ctx.strokeStyle = 'rgba(10, 22, 32, 0.6)';
      ctx.lineWidth = Math.max(1, s * 0.022);
      ctx.beginPath();
      ctx.moveTo(halfLen * 0.85, -halfH * 0.22);
      ctx.lineTo(halfLen * 1.48, -halfH * 0.04);
      ctx.lineTo(halfLen * 0.85, halfH * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    traceBodyPath();
    var bodyGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
    bodyGrad.addColorStop(0.0, bodyColor);
    bodyGrad.addColorStop(0.52, bodyColor);
    bodyGrad.addColorStop(0.76, bellyColor);
    bodyGrad.addColorStop(1.0, bellyColor);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // 4. Clipped Body Details: lateral sheen, stripes/spots, and overlapping scales
    ctx.save();
    traceBodyPath();
    ctx.clip();

    // Accent lateral stripe along mid-upper flank
    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = Math.max(1.5, halfH * 0.28);
    ctx.beginPath();
    ctx.moveTo(-halfLen * 0.85, -halfH * 0.1);
    ctx.quadraticCurveTo(0, -halfH * 0.34, halfLen * 0.72, -halfH * 0.08);
    ctx.stroke();

    // Species-specific markings
    if (shape === 'perch' || sp.id === 'cobalt_mackerel') {
      ctx.fillStyle = 'rgba(12, 24, 34, 0.22)';
      ctx.globalAlpha = 0.75;
      for (var st = -3; st <= 2; st++) {
        var sx = st * halfLen * 0.22;
        ctx.beginPath();
        ctx.ellipse(sx, -halfH * 0.45, halfLen * 0.055, halfH * 0.52, 0.18, 0, TWO_PI);
        ctx.fill();
      }
    } else if (shape === 'flat') {
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.6;
      for (var fl = 0; fl < 6; fl++) {
        var fx = (-0.5 + (fl % 3) * 0.38) * halfLen;
        var fy = (fl < 3 ? -0.32 : 0.25) * halfH;
        ctx.beginPath();
        ctx.arc(fx, fy, s * 0.045, 0, TWO_PI);
        ctx.fill();
      }
    }

    // Crisp overlapping scales (for sizes >= 18px so icons stay crisp)
    if (s >= 18) {
      var scaleStepX = Math.max(4.5, s * 0.13);
      var scaleStepY = Math.max(4.0, s * 0.115);
      var scaleR = scaleStepX * 0.56;
      ctx.strokeStyle = shape === 'ancient' ? 'rgba(164, 248, 244, 0.45)' : 'rgba(255, 255, 255, 0.26)';
      ctx.lineWidth = Math.max(0.75, s * 0.017);
      ctx.globalAlpha = 0.85;
      var rowIdx = 0;
      for (var sy = -halfH * 0.62; sy <= halfH * 0.55; sy += scaleStepY) {
        var xOff = (rowIdx % 2) * (scaleStepX * 0.5);
        for (var scx = -halfLen * 0.68 + xOff; scx <= halfLen * 0.36; scx += scaleStepX) {
          ctx.beginPath();
          ctx.arc(scx, sy, scaleR, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.stroke();
        }
        rowIdx++;
      }
    }

    // Constellation glow dots on Mooncreel Coelacanth
    if (shape === 'ancient') {
      ctx.fillStyle = '#d4fffb';
      ctx.globalAlpha = 0.85;
      var spots = [
        [-0.42, -0.18], [-0.15, -0.34], [0.06, -0.08],
        [0.24, -0.28], [-0.24, 0.20], [0.02, 0.24]
      ];
      for (var cs = 0; cs < spots.length; cs++) {
        ctx.beginPath();
        ctx.arc(spots[cs][0] * halfLen, spots[cs][1] * halfH, Math.max(1.2, s * 0.026), 0, TWO_PI);
        ctx.fill();
      }
    }

    // Top wet sheen highlight
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(halfLen * 0.05, -halfH * 0.52, halfLen * 0.56, halfH * 0.22, -0.08, 0, TWO_PI);
    ctx.fill();

    ctx.restore();

    // Crisp body outline
    traceBodyPath();
    ctx.strokeStyle = 'rgba(7, 18, 28, 0.72)';
    ctx.lineWidth = Math.max(1.1, s * 0.028);
    ctx.stroke();

    // 5. Gill arc & Pectoral Fin
    var gillX = halfLen * 0.40;
    ctx.strokeStyle = 'rgba(9, 22, 32, 0.42)';
    ctx.lineWidth = Math.max(1.0, s * 0.024);
    ctx.beginPath();
    ctx.arc(gillX + halfLen * 0.08, 0, halfH * 0.62, Math.PI * 0.72, Math.PI * 1.28);
    ctx.stroke();

    // Pectoral fin (dramatic glowing wing for Lantern Gurnard)
    ctx.save();
    if (shape === 'lantern') {
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = s * 0.18;
      var wingGrad = ctx.createRadialGradient(gillX - s * 0.06, halfH * 0.12, 1, gillX - s * 0.12, halfH * 0.18, s * 0.34);
      wingGrad.addColorStop(0, '#fff2b0');
      wingGrad.addColorStop(0.55, accentColor);
      wingGrad.addColorStop(1, bodyColor);
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(gillX, halfH * 0.08);
      ctx.quadraticCurveTo(gillX - s * 0.26, halfH * 0.85, gillX - s * 0.34, halfH * 0.22);
      ctx.quadraticCurveTo(gillX - s * 0.20, -halfH * 0.28, gillX, halfH * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 232, 160, 0.75)';
      ctx.lineWidth = Math.max(0.9, s * 0.02);
      ctx.stroke();
    } else {
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.84;
      ctx.beginPath();
      ctx.moveTo(gillX - s * 0.02, halfH * 0.14);
      ctx.quadraticCurveTo(gillX - s * 0.18, halfH * 0.72, gillX - s * 0.24, halfH * 0.24);
      ctx.quadraticCurveTo(gillX - s * 0.12, halfH * 0.02, gillX - s * 0.02, halfH * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(8, 20, 30, 0.42)';
      ctx.lineWidth = Math.max(0.8, s * 0.02);
      ctx.stroke();
    }
    ctx.restore();

    // 6. Eye & Mouth
    var eyeX = halfLen * 0.64;
    var eyeY = -halfH * 0.18;
    var eyeR = clamp(s * 0.085, 2.2, 8.5);

    ctx.fillStyle = '#f8fbfa';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eyeR, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 18, 28, 0.68)';
    ctx.lineWidth = Math.max(0.8, s * 0.02);
    ctx.stroke();

    ctx.fillStyle = '#0c1824';
    ctx.beginPath();
    ctx.arc(eyeX + eyeR * 0.18, eyeY, eyeR * 0.56, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeX - eyeR * 0.18, eyeY - eyeR * 0.24, eyeR * 0.25, 0, TWO_PI);
    ctx.fill();

    // Subtle mouth line
    ctx.strokeStyle = 'rgba(8, 18, 28, 0.6)';
    ctx.lineWidth = Math.max(1.0, s * 0.024);
    ctx.beginPath();
    ctx.moveTo(halfLen * 0.96, halfH * 0.08);
    ctx.quadraticCurveTo(halfLen * 0.80, halfH * 0.18, halfLen * 0.72, halfH * 0.10);
    ctx.stroke();

    ctx.restore();
  }

  function drawEelBody(ctx, s, bodyColor, bellyColor, accentColor) {
    // Sinuous dorsal ribbon fin
    ctx.save();
    ctx.strokeStyle = accentColor;
    ctx.lineCap = 'round';
    ctx.lineWidth = s * 0.22;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-s * 0.56, s * 0.04);
    ctx.bezierCurveTo(-s * 0.28, -s * 0.24, s * 0.06, s * 0.18, s * 0.34, -s * 0.12);
    ctx.stroke();

    // Main undulating eel body
    ctx.globalAlpha = 1;
    var grad = ctx.createLinearGradient(0, -s * 0.18, 0, s * 0.22);
    grad.addColorStop(0, bodyColor);
    grad.addColorStop(0.65, bodyColor);
    grad.addColorStop(1, bellyColor);

    ctx.beginPath();
    ctx.moveTo(s * 0.52, -s * 0.05);
    ctx.bezierCurveTo(s * 0.25, -s * 0.20, -s * 0.05, s * 0.22, -s * 0.32, -s * 0.10);
    ctx.quadraticCurveTo(-s * 0.48, -s * 0.16, -s * 0.62, s * 0.05);
    ctx.quadraticCurveTo(-s * 0.44, s * 0.02, -s * 0.30, s * 0.08);
    ctx.bezierCurveTo(-s * 0.02, s * 0.36, s * 0.28, -s * 0.02, s * 0.52, s * 0.08);
    ctx.quadraticCurveTo(s * 0.60, s * 0.02, s * 0.52, -s * 0.05);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(7, 18, 28, 0.72)';
    ctx.lineWidth = Math.max(1.1, s * 0.028);
    ctx.stroke();

    // Shimmer speckles along eel flank
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.65;
    for (var i = 0; i < 6; i++) {
      var u = -0.35 + i * 0.14;
      var ey = Math.sin(i * 1.25) * s * 0.08;
      ctx.beginPath();
      ctx.arc(u * s, ey, Math.max(1.1, s * 0.024), 0, TWO_PI);
      ctx.fill();
    }

    // Eye
    var eyeR = clamp(s * 0.068, 2.0, 7.0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f8fbfa';
    ctx.beginPath();
    ctx.arc(s * 0.44, -s * 0.02, eyeR, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#0c1824';
    ctx.beginPath();
    ctx.arc(s * 0.455, -s * 0.02, eyeR * 0.55, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s * 0.43, -s * 0.035, eyeR * 0.24, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawRayBody(ctx, s, bodyColor, bellyColor, accentColor) {
    ctx.save();
    // Long tapering whip tail
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = Math.max(2, s * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.28, 0);
    ctx.quadraticCurveTo(-s * 0.52, s * 0.08, -s * 0.70, -s * 0.04);
    ctx.stroke();

    // Diamond winged mantle
    var grad = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
    grad.addColorStop(0, bodyColor);
    grad.addColorStop(0.5, accentColor);
    grad.addColorStop(1, bellyColor);

    ctx.beginPath();
    ctx.moveTo(s * 0.50, 0);
    ctx.quadraticCurveTo(s * 0.14, -s * 0.46, -s * 0.10, -s * 0.36);
    ctx.quadraticCurveTo(-s * 0.24, -s * 0.14, -s * 0.34, 0);
    ctx.quadraticCurveTo(-s * 0.24, s * 0.14, -s * 0.10, s * 0.36);
    ctx.quadraticCurveTo(s * 0.14, s * 0.46, s * 0.50, 0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(7, 18, 28, 0.72)';
    ctx.lineWidth = Math.max(1.1, s * 0.028);
    ctx.stroke();

    // Starry velvet speckles
    ctx.fillStyle = '#efe9ff';
    ctx.globalAlpha = 0.72;
    var dots = [
      [-0.04, -0.18], [0.12, -0.14], [0.02, 0.18],
      [0.18, 0.12], [-0.12, -0.04], [0.06, 0.0]
    ];
    for (var i = 0; i < dots.length; i++) {
      ctx.beginPath();
      ctx.arc(dots[i][0] * s, dots[i][1] * s, Math.max(1.2, s * 0.026), 0, TWO_PI);
      ctx.fill();
    }

    // Twin subtle eyes on upper mantle
    var eyeR = clamp(s * 0.06, 1.8, 6.0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f8fbfa';
    ctx.beginPath();
    ctx.arc(s * 0.28, -s * 0.08, eyeR, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#0c1824';
    ctx.beginPath();
    ctx.arc(s * 0.29, -s * 0.08, eyeR * 0.55, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s * 0.275, -s * 0.095, eyeR * 0.24, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  // ---- Celestial & Background Layers ----

  function getCelestialState(timeOfDay, W, waterY) {
    var tod = ((timeOfDay % 1) + 1) % 1;
    // Daytime sun spans 0.00 -> 0.72, night moon spans 0.70 -> 1.00 (and lingers faintly 0.00 -> 0.08)
    var isMoon = tod >= 0.70 || tod < 0.04;
    var x, y, alpha;
    if (!isMoon) {
      var u = clamp((tod - 0.02) / 0.68, 0, 1);
      x = lerp(940, 340, u);
      y = waterY - 58 - Math.sin(u * Math.PI) * 245;
      alpha = 1;
    } else {
      var mu = tod >= 0.70 ? (tod - 0.70) / 0.34 : (tod + 0.30) / 0.34;
      mu = clamp(mu, 0, 1);
      x = lerp(920, 480, mu);
      y = waterY - 125 - Math.sin(mu * Math.PI) * 165;
      alpha = tod < 0.04 ? (1 - tod / 0.04) * 0.65 : clamp((tod - 0.70) / 0.08, 0.35, 1);
    }
    return { isMoon: isMoon, x: x, y: y, alpha: alpha };
  }

  function drawSky(ctx, pal, cel, cache, W, waterY, t) {
    var skyGrad = ctx.createLinearGradient(0, 0, 0, waterY);
    skyGrad.addColorStop(0.00, pal.skyTop);
    skyGrad.addColorStop(0.32, pal.skyUpper);
    skyGrad.addColorStop(0.66, pal.skyMid);
    skyGrad.addColorStop(0.88, pal.skyPeach);
    skyGrad.addColorStop(1.00, pal.skyHorizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, waterY + 2);

    // Subtle warm/cool horizon glow bloom around celestial azimuth
    ctx.save();
    var hGlow = ctx.createRadialGradient(cel.x, waterY - 16, 20, cel.x, waterY - 16, 420);
    hGlow.addColorStop(0, pal.celestialGlow);
    hGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, 0, W, waterY);
    ctx.restore();

    // Twinkling stars
    if (pal.starAlpha > 0.02) {
      ctx.save();
      for (var i = 0; i < cache.stars.length; i++) {
        var st = cache.stars[i];
        var tw = 0.55 + 0.45 * Math.sin(t * st.speed + st.phase);
        var a = pal.starAlpha * tw;
        if (a <= 0.02) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = st.tint;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, TWO_PI);
        ctx.fill();
        // Occasional crisp 4-point star cross on larger stars
        if (st.r > 1.85 && pal.starAlpha > 0.45) {
          ctx.strokeStyle = st.tint;
          ctx.lineWidth = 0.7;
          ctx.globalAlpha = a * 0.55;
          ctx.beginPath();
          ctx.moveTo(st.x - st.r * 2.5, st.y);
          ctx.lineTo(st.x + st.r * 2.5, st.y);
          ctx.moveTo(st.x, st.y - st.r * 2.5);
          ctx.lineTo(st.x, st.y + st.r * 2.5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Moon or Sun disc with multi-layered halo
    ctx.save();
    ctx.globalAlpha = cel.alpha;
    var discR = cel.isMoon ? 34 : 38;

    var outerHalo = ctx.createRadialGradient(cel.x, cel.y, discR * 0.4, cel.x, cel.y, discR * 4.4);
    outerHalo.addColorStop(0, pal.celestialGlow);
    outerHalo.addColorStop(0.45, pal.celestialGlow);
    outerHalo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = outerHalo;
    ctx.beginPath();
    ctx.arc(cel.x, cel.y, discR * 4.4, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = cel.isMoon ? '#eef9f6' : pal.sunColor;
    ctx.beginPath();
    ctx.arc(cel.x, cel.y, discR, 0, TWO_PI);
    ctx.fill();

    if (cel.isMoon) {
      // Soft lunar maria craters for painterly texture
      ctx.fillStyle = 'rgba(130, 178, 184, 0.24)';
      ctx.beginPath();
      ctx.arc(cel.x - 10, cel.y - 6, 8.5, 0, TWO_PI);
      ctx.arc(cel.x + 12, cel.y + 8, 6.2, 0, TWO_PI);
      ctx.arc(cel.x + 4, cel.y - 14, 4.5, 0, TWO_PI);
      ctx.arc(cel.x - 6, cel.y + 13, 5.0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();

    // Soft drifting clouds
    ctx.save();
    for (var c = 0; c < cache.clouds.length; c++) {
      var cl = cache.clouds[c];
      var cx = ((cl.baseX + t * cl.speed) % (W + 340)) - 170;
      ctx.fillStyle = pal.cloud;
      ctx.beginPath();
      for (var p = 0; p < cl.puffs.length; p++) {
        var pf = cl.puffs[p];
        ctx.ellipse(
          cx + pf.ox * cl.scale,
          cl.y + pf.oy * cl.scale,
          pf.rx * cl.scale,
          pf.ry * cl.scale,
          0,
          0,
          TWO_PI
        );
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPine(ctx, x, baseY, h, w, tiers) {
    ctx.beginPath();
    for (var i = 0; i < tiers; i++) {
      var fracTop = i / tiers;
      var fracBot = (i + 1.15) / tiers;
      var topY = baseY - h * (1 - fracTop * 0.72);
      var botY = baseY - h * Math.max(0, 1 - fracBot * 0.92);
      var tierW = w * (0.42 + (i / Math.max(1, tiers - 1)) * 0.62);
      ctx.moveTo(x, topY);
      ctx.lineTo(x - tierW, botY);
      ctx.lineTo(x + tierW, botY);
      ctx.closePath();
    }
    ctx.fill();
  }

  function drawHillsAndPines(ctx, pal, cache, W, waterY) {
    // Far hill ridge
    ctx.save();
    ctx.fillStyle = pal.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, waterY + 2);
    for (var fx = 0; fx <= W; fx += 16) {
      ctx.lineTo(fx, getFarHillY(fx, waterY));
    }
    ctx.lineTo(W, waterY + 2);
    ctx.closePath();
    ctx.fill();

    // Far ridge pines
    for (var i = 0; i < cache.pines.length; i++) {
      var pf = cache.pines[i];
      if (pf.layer === 'far') {
        drawPine(ctx, pf.x, pf.baseY, pf.h, pf.w, pf.tiers);
      }
    }

    // Soft cove mist between far and near ridges
    var mistGrad = ctx.createLinearGradient(0, waterY - 82, 0, waterY + 4);
    mistGrad.addColorStop(0, 'rgba(0,0,0,0)');
    mistGrad.addColorStop(0.65, pal.fog);
    mistGrad.addColorStop(1, pal.fog);
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, waterY - 82, W, 86);

    // Near cove headlands
    ctx.fillStyle = pal.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, waterY + 2);
    for (var nx = 0; nx <= W; nx += 12) {
      ctx.lineTo(nx, getNearHillY(nx, waterY));
    }
    ctx.lineTo(W, waterY + 2);
    ctx.closePath();
    ctx.fill();

    // Near ridge pine silhouettes
    for (var j = 0; j < cache.pines.length; j++) {
      var pn = cache.pines[j];
      if (pn.layer === 'near') {
        drawPine(ctx, pn.x, pn.baseY, pn.h, pn.w, pn.tiers);
      }
    }
    ctx.restore();
  }

  function drawLighthouse(ctx, pal, waterY, t) {
    var baseX = 1102;
    var baseY = getNearHillY(baseX, waterY) + 12;
    var towerH = 104;
    var lampY = baseY - towerH - 6;

    ctx.save();

    // Rotating lighthouse beam (volumetric twin-cone sweep at dusk/night/dawn)
    if (pal.beamAlpha > 0.03) {
      var sweep = Math.sin(t * 0.62);
      var beamAngle = Math.PI + sweep * 0.34;
      var beamLen = 540 + (1 - Math.abs(sweep)) * 220;
      var spread = 0.085 + (1 - Math.abs(sweep)) * 0.045;
      var intensity = pal.beamAlpha * (0.45 + 0.55 * Math.cos(sweep * 1.15));

      ctx.save();
      ctx.translate(baseX, lampY);
      ctx.rotate(beamAngle);
      var bGrad = ctx.createLinearGradient(0, 0, beamLen, 0);
      bGrad.addColorStop(0.0, 'rgba(255, 240, 186, ' + (intensity * 0.58).toFixed(3) + ')');
      bGrad.addColorStop(0.35, 'rgba(255, 232, 162, ' + (intensity * 0.24).toFixed(3) + ')');
      bGrad.addColorStop(1.0, 'rgba(255, 230, 160, 0)');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(beamLen, -Math.tan(spread) * beamLen);
      ctx.lineTo(beamLen, Math.tan(spread) * beamLen);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();

      // Secondary opposite counter-beam
      var backLen = 210;
      var bGrad2 = ctx.createLinearGradient(0, 0, -backLen, 0);
      bGrad2.addColorStop(0.0, 'rgba(255, 238, 182, ' + (intensity * 0.34).toFixed(3) + ')');
      bGrad2.addColorStop(1.0, 'rgba(255, 230, 160, 0)');
      ctx.fillStyle = bGrad2;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(-backLen, -backLen * 0.11);
      ctx.lineTo(-backLen, backLen * 0.11);
      ctx.lineTo(0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Small keeper cottage silhouette next to lighthouse
    ctx.fillStyle = lerpColor('#263240', pal.hillNear, 0.45);
    ctx.fillRect(baseX + 16, baseY - 22, 34, 22);
    ctx.beginPath();
    ctx.moveTo(baseX + 12, baseY - 22);
    ctx.lineTo(baseX + 33, baseY - 35);
    ctx.lineTo(baseX + 54, baseY - 22);
    ctx.closePath();
    ctx.fill();
    // Warm cottage window
    ctx.fillStyle = 'rgba(255, 212, 126, ' + (0.35 + pal.lanternAlpha * 0.65).toFixed(2) + ')';
    ctx.fillRect(baseX + 26, baseY - 15, 7, 8);
    ctx.fillRect(baseX + 37, baseY - 15, 6, 8);

    // Tapered lighthouse tower
    var botHalfW = 14.5;
    var topHalfW = 9.0;
    ctx.beginPath();
    ctx.moveTo(baseX - botHalfW, baseY);
    ctx.lineTo(baseX - topHalfW, baseY - towerH);
    ctx.lineTo(baseX + topHalfW, baseY - towerH);
    ctx.lineTo(baseX + botHalfW, baseY);
    ctx.closePath();
    ctx.fillStyle = lerpColor('#dde5e6', '#566c7c', pal.nightFactor * 0.62);
    ctx.fill();

    // Red/terracotta bands clipped to tower
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lerpColor('#b94842', '#4c262d', pal.nightFactor * 0.52);
    ctx.fillRect(baseX - 18, baseY - towerH * 0.78, 36, towerH * 0.22);
    ctx.fillRect(baseX - 18, baseY - towerH * 0.34, 36, towerH * 0.21);
    // Shaded right edge of cylinder
    ctx.fillStyle = 'rgba(6, 15, 24, 0.32)';
    ctx.fillRect(baseX + 2, baseY - towerH, 18, towerH);
    ctx.restore();

    // Tower window
    ctx.fillStyle = 'rgba(255, 220, 145, ' + (0.3 + pal.lanternAlpha * 0.65).toFixed(2) + ')';
    ctx.fillRect(baseX - 2.5, baseY - towerH * 0.52, 5, 8);

    // Gallery deck & railing
    ctx.fillStyle = pal.hillNear;
    ctx.fillRect(baseX - 13, baseY - towerH - 2, 26, 4);

    // Lantern glass room
    ctx.fillStyle = 'rgba(255, 236, 168, ' + (0.45 + pal.beamAlpha * 0.55).toFixed(2) + ')';
    ctx.fillRect(baseX - 7.5, lampY - 7, 15, 13);

    // Dome cap & finial
    ctx.fillStyle = lerpColor('#8f3432', '#261822', pal.nightFactor * 0.55);
    ctx.beginPath();
    ctx.arc(baseX, lampY - 7, 8.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal.hillNear;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(baseX, lampY - 15);
    ctx.lineTo(baseX, lampY - 22);
    ctx.stroke();

    // Warm lantern beacon glow
    if (pal.beamAlpha > 0.05) {
      var lampHalo = ctx.createRadialGradient(baseX, lampY, 2, baseX, lampY, 38);
      lampHalo.addColorStop(0, 'rgba(255, 246, 198, ' + (0.72 * pal.beamAlpha).toFixed(3) + ')');
      lampHalo.addColorStop(1, 'rgba(255, 224, 140, 0)');
      ctx.fillStyle = lampHalo;
      ctx.beginPath();
      ctx.arc(baseX, lampY, 38, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  // ---- Water, Reflections, Shadows, Waves, Sparkles, Lily Pads & Reeds ----

  function drawWaterAndUnderwater(ctx, state, pal, cel, cache, W, H, waterY, t) {
    // 1. Base water gradient
    var waterGrad = ctx.createLinearGradient(0, waterY, 0, H);
    waterGrad.addColorStop(0.00, pal.waterTop);
    waterGrad.addColorStop(0.38, pal.waterMid);
    waterGrad.addColorStop(1.00, pal.waterDeep);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterY, W, H - waterY);

    // Subtle horizontal depth-shelf tint (warmer shallow left, deeper abyss right)
    var shelfGrad = ctx.createLinearGradient(300, waterY, W, H);
    shelfGrad.addColorStop(0, 'rgba(84, 184, 178, 0.09)');
    shelfGrad.addColorStop(0.55, 'rgba(20, 74, 102, 0.04)');
    shelfGrad.addColorStop(1, 'rgba(3, 12, 24, 0.24)');
    ctx.fillStyle = shelfGrad;
    ctx.fillRect(0, waterY, W, H - waterY);

    // 2. Soft inverted headland reflection near shoreline
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = pal.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, waterY);
    for (var rx = 0; rx <= W; rx += 20) {
      var hillH = waterY - getNearHillY(rx, waterY);
      var ripple = Math.sin(rx * 0.06 + t * 2.1) * 3;
      ctx.lineTo(rx, waterY + hillH * 0.55 + ripple);
    }
    ctx.lineTo(W, waterY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Underwater swaying kelp ribbons
    ctx.save();
    for (var k = 0; k < cache.kelp.length; k++) {
      var kp = cache.kelp[k];
      var sway1 = Math.sin(t * 1.15 + kp.phase) * kp.sway;
      var sway2 = Math.cos(t * 1.55 + kp.phase) * kp.sway * 0.7;
      ctx.strokeStyle = 'rgba(18, 62, 64, 0.34)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(kp.x, kp.baseY);
      ctx.quadraticCurveTo(kp.x + sway1, kp.baseY - kp.h * 0.5, kp.x + sway2, kp.baseY - kp.h);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Shimmering celestial reflection column on the water
    ctx.save();
    ctx.fillStyle = pal.shimmer;
    for (var row = 0; row < 20; row++) {
      var frac = row / 19;
      var ry = waterY + 6 + Math.pow(frac, 1.35) * (H - waterY - 22);
      var barW = (34 + frac * 112) * (0.72 + 0.28 * Math.sin(t * 2.2 + row * 0.85));
      var drift = Math.sin(t * 1.7 + row * 1.1) * (6 + frac * 18);
      var barH = 1.6 + frac * 3.2;
      ctx.globalAlpha = (1 - frac * 0.65) * 0.52 * cel.alpha;
      ctx.beginPath();
      ctx.roundRect
        ? ctx.roundRect(cel.x - barW * 0.5 + drift, ry, barW, barH, barH * 0.5)
        : ctx.rect(cel.x - barW * 0.5 + drift, ry, barW, barH);
      ctx.fill();
    }
    ctx.restore();

    // Lighthouse water shimmer reflection
    if (pal.beamAlpha > 0.1) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 224, 152, 0.34)';
      for (var lr = 0; lr < 7; lr++) {
        var lry = waterY + 8 + lr * 13;
        var lrw = 10 + lr * 3.5;
        var lx = 1102 + Math.sin(t * 2.6 + lr) * 5;
        ctx.globalAlpha = pal.beamAlpha * (0.55 - lr * 0.065);
        ctx.fillRect(lx - lrw * 0.5, lry, lrw, 2);
      }
      ctx.restore();
    }

    // 5. Underwater fish shadows (roaming, approaching bobber, nibbling, hooked)
    if (state && state.fishShadows) {
      drawFishShadows(ctx, state, waterY, t);
    }

    // 6. Animated wave bands across cove surface
    ctx.save();
    for (var wv = 0; wv < 11; wv++) {
      var wFrac = wv / 10;
      var wy = waterY + 8 + Math.pow(wFrac, 1.38) * (H - waterY - 18);
      var amp = 1.4 + wFrac * 2.8;
      var freq = 0.022 - wFrac * 0.008;
      var speed = 1.1 + (wv % 3) * 0.45;
      ctx.strokeStyle = wv % 2 === 0 ? pal.shimmer : 'rgba(182, 236, 238, 0.22)';
      ctx.globalAlpha = 0.14 + (1 - wFrac) * 0.14;
      ctx.lineWidth = 1.0 + wFrac * 1.1;
      ctx.beginPath();
      for (var wx = 0; wx <= W; wx += 24) {
        var wyOff = Math.sin(wx * freq + t * speed + wv * 1.9) * amp;
        if (wx === 0) ctx.moveTo(wx, wy + wyOff);
        else ctx.lineTo(wx, wy + wyOff);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Horizon shoreline highlight seam
    ctx.save();
    ctx.strokeStyle = pal.shimmer;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, waterY + 1);
    ctx.lineTo(W, waterY + 1);
    ctx.stroke();
    ctx.restore();

    // 7. Animated diamond water sparkles
    ctx.save();
    for (var sp = 0; sp < cache.sparkles.length; sp++) {
      var sk = cache.sparkles[sp];
      var glint = Math.sin(t * sk.speed + sk.phase);
      if (glint < 0.45) continue;
      var ga = (glint - 0.45) / 0.55;
      var nearCel = Math.exp(-Math.pow((sk.x - cel.x) / 260, 2));
      ctx.globalAlpha = ga * (0.28 + nearCel * 0.62);
      ctx.fillStyle = '#f2ffff';
      var sr = sk.size * (0.6 + ga * 0.5);
      ctx.beginPath();
      ctx.moveTo(sk.x, sk.y - sr * 1.4);
      ctx.lineTo(sk.x + sr * 0.45, sk.y);
      ctx.lineTo(sk.x, sk.y + sr * 1.4);
      ctx.lineTo(sk.x - sr * 0.45, sk.y);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sk.x - sr * 2.1, sk.y);
      ctx.lineTo(sk.x + sr * 2.1, sk.y);
      ctx.strokeStyle = 'rgba(240, 255, 255, 0.7)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
    ctx.restore();

    // 8. Lily pads & floating water lilies
    drawLilyPads(ctx, cache.lilyPads, pal, t);

    // 9. Background shoreline reeds
    drawReeds(ctx, cache.reeds, pal, t, false);
  }

  function drawFishShadows(ctx, state, waterY, t) {
    var shadows = state.fishShadows;
    if (!shadows || !shadows.length) return;

    ctx.save();
    for (var i = 0; i < shadows.length; i++) {
      var sh = shadows[i];
      if (sh.state === 'hooked' && isReelingLeap(state)) continue;
      var isActive = sh.state === 'approach' || sh.state === 'nibble' || sh.state === 'hooked';
      var depthFade = clamp(1 - (sh.y - waterY) / 340, 0.42, 1.0);
      var alpha = clamp((sh.alpha || 0.36) * (isActive ? 1.45 : 1.0) * depthFade, 0.16, 0.74);
      var s = sh.size || 30;
      var wag = Math.sin(sh.wobblePhase || t * 4) * (isActive ? 0.24 : 0.12);

      ctx.save();
      ctx.translate(sh.x, sh.y);
      if (sh.dir < 0) ctx.scale(-1, 1);

      // Subtle wake shimmer when approaching or fleeing
      if (sh.state === 'approach' || sh.state === 'flee' || sh.state === 'hooked') {
        ctx.strokeStyle = 'rgba(176, 236, 238, ' + (alpha * 0.42).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(-s * 0.18, 0, s * 0.72, s * 0.24, 0, 0, TWO_PI);
        ctx.stroke();
      }

      // Soft dark fish silhouette under water
      ctx.fillStyle = sh.state === 'hooked'
        ? 'rgba(4, 18, 28, ' + (alpha * 1.1).toFixed(3) + ')'
        : 'rgba(5, 22, 32, ' + alpha.toFixed(3) + ')';

      // Body
      ctx.beginPath();
      ctx.moveTo(s * 0.48, 0);
      ctx.quadraticCurveTo(s * 0.10, -s * 0.24, -s * 0.38, -s * 0.05);
      ctx.lineTo(-s * 0.38, s * 0.05);
      ctx.quadraticCurveTo(s * 0.10, s * 0.24, s * 0.48, 0);
      ctx.closePath();
      ctx.fill();

      // Wagging tail
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, 0);
      ctx.lineTo(-s * 0.68, -s * 0.22 + wag * s * 0.6);
      ctx.lineTo(-s * 0.58, wag * s * 0.3);
      ctx.lineTo(-s * 0.68, s * 0.22 + wag * s * 0.6);
      ctx.closePath();
      ctx.fill();

      // Faint translucent aquatic contour glint for approaching/hooked fish
      if (isActive) {
        ctx.strokeStyle = 'rgba(166, 244, 240, ' + (alpha * 0.42).toFixed(3) + ')';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(s * 0.46, 0);
        ctx.quadraticCurveTo(s * 0.10, -s * 0.23, -s * 0.36, -s * 0.05);
        ctx.stroke();

        ctx.fillStyle = 'rgba(156, 238, 236, ' + (alpha * 0.34).toFixed(3) + ')';
        ctx.beginPath();
        ctx.ellipse(s * 0.06, -s * 0.06, s * 0.25, s * 0.075, 0, 0, TWO_PI);
        ctx.fill();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  function drawLilyPads(ctx, pads, pal, t) {
    ctx.save();
    var padFill = lerpColor('#2d6b56', '#143831', pal.nightFactor * 0.65);
    var padEdge = lerpColor('#549b79', '#255a50', pal.nightFactor * 0.65);
    var bloomColor = lerpColor('#ffe7ea', '#d6c8dc', pal.nightFactor * 0.35);

    for (var i = 0; i < pads.length; i++) {
      var lp = pads[i];
      var bob = Math.sin(t * 1.7 + lp.phase) * 1.4;
      var py = lp.y + bob;

      // Subtle shadow beneath pad
      ctx.fillStyle = 'rgba(3, 14, 20, 0.35)';
      ctx.beginPath();
      ctx.ellipse(lp.x + 2, py + 2.5, lp.rx, lp.ry, 0, 0, TWO_PI);
      ctx.fill();

      // Notched lily pad
      ctx.fillStyle = padFill;
      ctx.strokeStyle = padEdge;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lp.x, py);
      ctx.ellipse(lp.x, py, lp.rx, lp.ry, 0, lp.notch + 0.22, lp.notch + TWO_PI - 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Delicate water-lily flower
      if (lp.bloom) {
        ctx.fillStyle = bloomColor;
        for (var p = -2; p <= 2; p++) {
          ctx.beginPath();
          ctx.ellipse(lp.x + p * 2.4, py - 3.2 - (2 - Math.abs(p)) * 0.8, 2.2, 4.4, p * 0.28, 0, TWO_PI);
          ctx.fill();
        }
        ctx.fillStyle = '#ffd76e';
        ctx.beginPath();
        ctx.arc(lp.x, py - 3.6, 2.0, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawReeds(ctx, reeds, pal, t, foregroundOnly) {
    ctx.save();
    var stalkColor = lerpColor('#264c3d', '#0b1e21', pal.nightFactor * 0.72);
    var headColor = lerpColor('#5a392b', '#221515', pal.nightFactor * 0.65);
    ctx.lineCap = 'round';

    for (var i = 0; i < reeds.length; i++) {
      var rd = reeds[i];
      if (!!rd.fg !== !!foregroundOnly) continue;
      var sway = Math.sin(t * 1.35 + rd.phase) * 7 + rd.lean;
      var tipX = rd.x + sway;
      var tipY = rd.baseY - rd.h;

      ctx.strokeStyle = stalkColor;
      ctx.lineWidth = rd.thick;
      ctx.beginPath();
      ctx.moveTo(rd.x, rd.baseY);
      ctx.quadraticCurveTo(rd.x + sway * 0.35, rd.baseY - rd.h * 0.55, tipX, tipY);
      ctx.stroke();

      if (rd.cattail) {
        var cx = rd.x + sway * 0.82;
        var cy = rd.baseY - rd.h * 0.82;
        var ang = Math.atan2(tipY - rd.baseY, tipX - rd.x) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = headColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.2, 9.5, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ---- Ripples, Bobber, Angler, Bending Rod, Fishing Line, Leaping Caught Fish ----

  function getAnglerPose(state, t) {
    var world = MC.WORLD;
    var lean = (state && state.angler && typeof state.angler.lean === 'number') ? state.angler.lean : 0;
    var phase = state ? state.phase : 'idle';
    var cast = (state && state.cast) ? state.cast : {};
    var bend = clamp(cast.rodBend || 0, 0, 1);
    var tension = clamp(cast.tension || 0, 0, 1);

    var pullBack = 0;
    if (phase === 'charging') {
      pullBack = -0.35 - (cast.power || 0) * 0.45;
    } else if (phase === 'reeling') {
      pullBack = -0.25 - tension * 0.42 + lean * 0.28;
    } else if (phase === 'bite') {
      pullBack = -0.18;
    } else if (phase === 'caught') {
      pullBack = -0.28;
    } else {
      pullBack = lean * 0.16;
    }

    var breath = Math.sin(t * 2.0) * 1.2;
    var ax = world.anglerX + pullBack * 12;
    var ay = world.anglerY + breath;

    // Hands gripping rod butt
    var handX = ax + 24 + pullBack * 6;
    var handY = ay - 16 - (phase === 'caught' ? 10 : 0);

    // Base unbent rod vector pointing gracefully out over the water
    var baseAngle = -0.58; // up and right
    if (phase === 'charging') {
      baseAngle = -0.92 - (cast.power || 0) * 0.55; // pull back overhead while charging
    } else if (phase === 'casting') {
      var fp = clamp(cast.flightProgress || 0, 0, 1);
      baseAngle = lerp(-1.35, -0.32, smoothstep(Math.min(1, fp * 2.2)));
    } else if (phase === 'reeling') {
      baseAngle = -0.78 - tension * 0.18 + lean * 0.12;
    } else if (phase === 'caught') {
      baseAngle = -0.96;
    }

    var rodLen = 114;
    var vibration = 0;
    if (phase === 'bite') {
      vibration = Math.sin(t * 36) * 4.5;
    } else if (phase === 'reeling' && cast.hookedFish && cast.hookedFish.pulling) {
      vibration = Math.sin(t * 32) * (2.5 + tension * 5.0);
    }

    // Mid control point and bent tip (rod bends downward toward water/bobber under tension)
    var midX = handX + Math.cos(baseAngle) * (rodLen * 0.58);
    var midY = handY + Math.sin(baseAngle) * (rodLen * 0.58);

    var flexDrop = bend * 56 + tension * 22;
    var flexForward = bend * 14;
    var tipX = handX + Math.cos(baseAngle) * rodLen + flexForward;
    var tipY = handY + Math.sin(baseAngle) * rodLen + flexDrop + vibration;

    return {
      ax: ax,
      ay: ay,
      pullBack: pullBack,
      handX: handX,
      handY: handY,
      midX: midX,
      midY: midY,
      tipX: tipX,
      tipY: tipY,
      bend: bend,
      tension: tension
    };
  }

  function getRodTip(state, t) {
    var pose = getAnglerPose(state, t || 0);
    return { x: pose.tipX, y: pose.tipY };
  }

  function isReelingLeap(state) {
    return !!(
      state &&
      state.phase === 'reeling' &&
      state.cast &&
      state.cast.hookedFish &&
      state.cast.hookedFish.leaping
    );
  }

  function getReelingLeapPosition(state, t) {
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var cast = (state && state.cast) ? state.cast : {};
    var fish = cast.hookedFish || {};
    var sp = fish.species || (MC.getFishById && MC.getFishById(fish.speciesId)) || MC.FISH[0];
    var waterX = clamp(cast.bobberX || 760, 400, 1100);
    var leapH = typeof fish.leapHeight === 'number' ? fish.leapHeight : 94;
    var baseAngle = typeof fish.leapAngle === 'number' ? fish.leapAngle : 0.54;
    var bob = Math.sin((t || 0) * 6.5) * 4;
    var size = typeof fish.leapSize === 'number'
      ? fish.leapSize
      : (sp.rarity === 'legendary' ? 116 : (sp.rarity === 'rare' ? 106 : 86));
    return {
      x: waterX,
      y: waterY - leapH + bob,
      waterX: waterX,
      angle: baseAngle + Math.sin((t || 0) * 9.5) * 0.05,
      size: size,
      species: sp
    };
  }

  function getCaughtFishPosition(state, t) {
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var cast = (state && state.cast) ? state.cast : {};
    var waterX = clamp(cast.bobberX || 455, 365, 580);
    var pt = (state && typeof state.phaseTime === 'number') ? state.phaseTime : 0.6;
    // Dramatic leap out of water in first 0.55s, then hangs glistening & wiggling proudly on the line!
    var rise = smoothstep(clamp(pt / 0.52, 0, 1));
    var settle = smoothstep(clamp((pt - 0.52) / 0.45, 0, 1));
    var targetX = lerp(waterX, 468, rise);
    var leapPeakY = waterY - 122;
    var hangY = waterY - 94 + Math.sin(t * 4.4) * 5.5;
    var y = lerp(waterY + 14, lerp(leapPeakY, hangY, settle), rise);
    var wiggle = Math.sin(t * 11.5) * (0.14 + (1 - settle) * 0.16);
    var angle = lerp(0.88, 0.42, settle) + wiggle;
    return { x: targetX, y: y, waterX: waterX, angle: angle, rise: rise };
  }

  function drawRipples(ctx, state, waterY, t) {
    ctx.save();
    var ripples = (state && state.ripples) ? state.ripples : [];
    for (var i = 0; i < ripples.length; i++) {
      var rp = ripples[i];
      var a = clamp(rp.alpha || 0.5, 0, 1);
      if (a <= 0.02) continue;
      ctx.strokeStyle = rp.color || 'rgba(186, 240, 236, 0.72)';
      ctx.globalAlpha = a;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.27, 0, 0, TWO_PI);
      ctx.stroke();
    }

    // Continuous live concentric bobber ripples in waiting / bite / reeling
    if (state && state.cast && (state.phase === 'waiting' || state.phase === 'bite' || state.phase === 'reeling')) {
      var bx = state.cast.bobberX;
      var ringCount = state.phase === 'waiting' ? 2 : 3;
      var ringSpeed = state.phase === 'waiting' ? 0.55 : 1.35;
      var maxR = state.phase === 'waiting' ? 26 : 48;
      for (var r = 0; r < ringCount; r++) {
        var u = (t * ringSpeed + r / ringCount) % 1;
        var rad = 6 + u * maxR;
        ctx.strokeStyle = state.phase === 'bite' ? '#ffe394' : '#d2f6f8';
        ctx.globalAlpha = (1 - u) * (state.phase === 'waiting' ? 0.36 : 0.72);
        ctx.lineWidth = state.phase === 'bite' ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.ellipse(bx, waterY + 2, rad, rad * 0.26, 0, 0, TWO_PI);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBobber(ctx, state, waterY) {
    if (!state || !state.cast) return;
    var phase = state.phase;
    if (phase === 'caught' || isReelingLeap(state)) return; // Fish is leaping on line end instead of bobber

    var bx = state.cast.bobberX;
    var by = state.cast.bobberY;
    var inWater = (phase === 'waiting' || phase === 'bite' || phase === 'reeling');

    ctx.save();
    ctx.translate(bx, by);

    // Slight tilt when pulling or nibbling
    var tilt = 0;
    if (phase === 'bite') tilt = 0.28;
    else if (phase === 'reeling') tilt = 0.42;
    else if (state.cast.nibbleActive > 0) tilt = 0.16;
    ctx.rotate(tilt);

    var r = 7.6;
    // Antenna / float pin with dark contrast backing
    ctx.strokeStyle = 'rgba(6, 18, 28, 0.75)';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r - 8);
    ctx.lineTo(0, -r + 1);
    ctx.stroke();

    ctx.strokeStyle = '#f8f4e8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -r - 8);
    ctx.lineTo(0, -r + 1);
    ctx.stroke();

    // Bright tip bead
    ctx.fillStyle = phase === 'bite' ? '#ffe066' : '#ff6452';
    ctx.beginPath();
    ctx.arc(0, -r - 8, 3.0, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 20, 30, 0.72)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Top crimson hemisphere
    ctx.fillStyle = '#ee5040';
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Bottom cream hemisphere (dimmed slightly if submerged)
    ctx.fillStyle = inWater ? '#dcf0ec' : '#faf5e8';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI);
    ctx.closePath();
    ctx.fill();

    // Crisp outline & wet highlight
    ctx.strokeStyle = 'rgba(6, 18, 28, 0.86)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TWO_PI);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(-2.4, -2.6, 2.2, 0, TWO_PI);
    ctx.fill();

    ctx.restore();

    // Waterline foam cap when submerged/thrashing
    if (inWater && by >= waterY - 4) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 252, 255, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(bx, waterY + 1, phase === 'reeling' ? 14 : 9, 3.2, 0, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFishingLine(ctx, state, pose, waterY, t) {
    if (!state || !state.cast) return;
    var phase = state.phase;
    var cast = state.cast;

    var endX = cast.bobberX;
    var endY = cast.bobberY - 12;

    if (phase === 'caught') {
      var leap = getCaughtFishPosition(state, t);
      var mouthDist = 34;
      endX = leap.x - Math.cos(leap.angle) * mouthDist;
      endY = leap.y - Math.sin(leap.angle) * mouthDist;
    } else if (isReelingLeap(state)) {
      var rLeap = getReelingLeapPosition(state, t);
      var rMouthDist = rLeap.size * (rLeap.species && rLeap.species.shape === 'long' ? 0.56 : 0.46);
      endX = rLeap.x - Math.cos(rLeap.angle) * rMouthDist;
      endY = rLeap.y - Math.sin(rLeap.angle) * rMouthDist;
    } else if (phase === 'idle' || phase === 'charging' || phase === 'escaped' || phase === 'snapped') {
      endX = pose.tipX + 2;
      endY = pose.tipY + 26 + Math.sin(t * 2.4) * 2;
    }

    var tension = clamp(cast.tension || 0, 0, 1);
    var lineColor = 'rgba(240, 252, 254, 0.92)';
    var lineWidth = 1.9;
    var backingColor = 'rgba(5, 16, 26, 0.56)';
    var glowBlur = 0;

    if (phase === 'reeling') {
      if (tension >= 0.80) {
        lineColor = 'rgba(255, 110, 102, 1.0)';
        lineWidth = 2.8;
        backingColor = 'rgba(42, 8, 10, 0.70)';
        glowBlur = 10;
      } else if (tension >= 0.52) {
        lineColor = 'rgba(255, 220, 114, 0.98)';
        lineWidth = 2.45;
        backingColor = 'rgba(28, 18, 6, 0.66)';
        glowBlur = 6;
      } else {
        lineColor = 'rgba(178, 252, 228, 0.95)';
        lineWidth = 2.2;
        backingColor = 'rgba(5, 18, 26, 0.60)';
        glowBlur = 3;
      }
    } else if (phase === 'bite') {
      lineColor = 'rgba(255, 236, 158, 0.98)';
      lineWidth = 2.35;
      backingColor = 'rgba(24, 16, 6, 0.64)';
      glowBlur = 5;
    }

    var midX = (pose.tipX + endX) * 0.5;
    var sag = 0;
    if (phase === 'waiting') {
      sag = 36 + Math.sin(t * 2.1) * 4;
    } else if (phase === 'casting') {
      sag = -18;
    } else if (phase === 'reeling') {
      // Taut line: nearly zero sag when tense, slight belly when slack
      sag = (1 - tension) * 26 + (tension > 0.7 ? Math.sin(t * 48) * 2.4 : 0);
    } else if (phase === 'bite') {
      sag = 6 + Math.sin(t * 32) * 3;
    } else if (phase === 'caught') {
      sag = 10;
    } else {
      sag = 4;
    }

    var ctrlY = Math.min(waterY + 12, (pose.tipY + endY) * 0.5 + sag);

    ctx.save();
    ctx.lineCap = 'round';

    // Pass 1: dark contrast backing so the line stays crisp across bright sky & dark water
    ctx.strokeStyle = backingColor;
    ctx.lineWidth = lineWidth + 2.1;
    ctx.beginPath();
    ctx.moveTo(pose.tipX, pose.tipY);
    ctx.quadraticCurveTo(midX, ctrlY, endX, endY);
    ctx.stroke();

    // Pass 2: primary luminous fishing line
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = lineWidth;
    if (glowBlur > 0) {
      ctx.shadowColor = lineColor;
      ctx.shadowBlur = glowBlur;
    }
    ctx.beginPath();
    ctx.moveTo(pose.tipX, pose.tipY);
    ctx.quadraticCurveTo(midX, ctrlY, endX, endY);
    ctx.stroke();

    // Small hooked lure/sinker glint when idle
    if (phase === 'idle' || phase === 'charging') {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffe296';
      ctx.strokeStyle = 'rgba(6, 18, 28, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(endX, endY, 3.4, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLeapingCaughtFish(ctx, state, t) {
    if (!state || !state.cast) return;

    if (isReelingLeap(state)) {
      var rLeap = getReelingLeapPosition(state, t);
      var rSp = rLeap.species;
      var rMeta = (MC.RARITY_META && MC.RARITY_META[rSp.rarity]) || { color: '#72beff' };
      ctx.save();
      var rHaloR = rLeap.size * 0.92;
      var rHalo = ctx.createRadialGradient(rLeap.x, rLeap.y, 8, rLeap.x, rLeap.y, rHaloR);
      rHalo.addColorStop(0, formatRgba(parseColor(rMeta.color), 0.42));
      rHalo.addColorStop(0.55, formatRgba(parseColor(rMeta.color), 0.14));
      rHalo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rHalo;
      ctx.beginPath();
      ctx.arc(rLeap.x, rLeap.y, rHaloR, 0, TWO_PI);
      ctx.fill();

      drawFish(ctx, rLeap.x, rLeap.y, rLeap.size, rSp, true, rLeap.angle);
      ctx.restore();
      return;
    }

    if (state.phase !== 'caught' || !state.cast.lastResult) return;
    var rec = state.cast.lastResult.catchRecord;
    if (!rec) return;

    var leap = getCaughtFishPosition(state, t);
    var rarityMeta = (MC.RARITY_META && MC.RARITY_META[rec.rarity]) || { color: '#a8d8d0' };
    // Size scales nicely with fish weight while staying balanced on screen
    var sp = (MC.getFishById && MC.getFishById(rec.speciesId)) || rec;
    var wRatio = clamp((rec.weight - (sp.minW || 0.2)) / Math.max(0.1, (sp.maxW || 5) - (sp.minW || 0.2)), 0, 1);
    var baseVisual = sp.rarity === 'legendary' ? 96 : (sp.rarity === 'rare' ? 84 : (sp.rarity === 'uncommon' ? 74 : 64));
    var fishSize = baseVisual + wRatio * 20;

    ctx.save();
    // Celebratory rarity halo behind the leaping catch
    var haloR = fishSize * 0.95;
    var halo = ctx.createRadialGradient(leap.x, leap.y, 6, leap.x, leap.y, haloR);
    halo.addColorStop(0, formatRgba(parseColor(rarityMeta.color), 0.48));
    halo.addColorStop(0.55, formatRgba(parseColor(rarityMeta.color), 0.16));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(leap.x, leap.y, haloR, 0, TWO_PI);
    ctx.fill();

    // Draw the species fish itself via shared helper!
    drawFish(ctx, leap.x, leap.y, fishSize, sp, true, leap.angle);
    ctx.restore();
  }

  // ---- Foreground Wooden Dock, Hanging Lantern, Fisher Silhouette & Bending Rod ----

  function drawDock(ctx, state, pal, waterY, t) {
    var world = MC.WORLD;
    var dockR = world.dockRightX; // 296
    var dockY = world.dockTopY;   // 404
    var deckH = 22;

    ctx.save();

    // Water reflection shadow under dock
    ctx.fillStyle = 'rgba(3, 12, 18, 0.48)';
    ctx.fillRect(0, waterY, dockR + 12, 54);

    // Sturdy vertical pilings into the water
    var pilingXs = [26, 98, 178, 256, 286];
    for (var i = 0; i < pilingXs.length; i++) {
      var px = pilingXs[i];
      var pw = i === 4 ? 16 : 14;
      var pGrad = ctx.createLinearGradient(px - pw * 0.5, 0, px + pw * 0.5, 0);
      pGrad.addColorStop(0, pal.dockShadow);
      pGrad.addColorStop(0.45, pal.dockWood);
      pGrad.addColorStop(1, pal.dockShadow);
      ctx.fillStyle = pGrad;
      ctx.fillRect(px - pw * 0.5, dockY + 8, pw, 165);

      // Mooring bollard cap above deck on front-most & mid pilings
      if (i === 1 || i === 4) {
        ctx.fillStyle = pal.dockWood;
        ctx.fillRect(px - pw * 0.55, dockY - 14, pw * 1.1, 16);
        ctx.fillStyle = pal.dockHighlight;
        ctx.fillRect(px - pw * 0.55, dockY - 14, pw * 1.1, 3.5);
        // Coiled rope wrap on bollard
        ctx.strokeStyle = '#b99c72';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(px - pw * 0.58, dockY - 6);
        ctx.lineTo(px + pw * 0.58, dockY - 5);
        ctx.moveTo(px - pw * 0.58, dockY - 3);
        ctx.lineTo(px + pw * 0.58, dockY - 2);
        ctx.stroke();
      }

      // Waterline foam ring around piling
      ctx.strokeStyle = 'rgba(182, 232, 234, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(px, waterY + 2, pw * 0.92, 3.4, 0, 0, TWO_PI);
      ctx.stroke();
    }

    // Cross-bracing support beam
    ctx.fillStyle = pal.dockShadow;
    ctx.fillRect(0, dockY + deckH - 2, dockR + 2, 11);

    // Individual weathered wooden deck planks (foreground left)
    var plankCount = 13;
    var plankW = (dockR + 6) / plankCount;
    for (var p = 0; p < plankCount; p++) {
      var x0 = p * plankW;
      var shade = (p % 2 === 0) ? 0 : 0.14;
      ctx.fillStyle = lerpColor(pal.dockWood, pal.dockShadow, shade);
      ctx.fillRect(x0, dockY, plankW - 2, deckH);

      // Warm beveled top edge
      ctx.fillStyle = pal.dockHighlight;
      ctx.fillRect(x0, dockY, plankW - 2, 4.5);

      // Subtle wood grain lines
      ctx.strokeStyle = 'rgba(18, 10, 8, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 + 3, dockY + 9);
      ctx.lineTo(x0 + plankW - 5, dockY + 9);
      ctx.moveTo(x0 + 2, dockY + 15);
      ctx.lineTo(x0 + plankW - 6, dockY + 16);
      ctx.stroke();

      // Iron nailheads
      ctx.fillStyle = pal.dockShadow;
      ctx.beginPath();
      ctx.arc(x0 + 5, dockY + 6, 1.3, 0, TWO_PI);
      ctx.arc(x0 + plankW - 7, dockY + 6, 1.3, 0, TWO_PI);
      ctx.fill();
    }

    // Front fascia board
    ctx.fillStyle = pal.dockShadow;
    ctx.fillRect(0, dockY + deckH - 4, dockR + 4, 4);

    // Woven wicker creel basket resting on the dock behind angler
    var creelX = 166;
    var creelY = dockY - 1;
    ctx.fillStyle = lerpColor('#8b643f', '#422d1e', pal.nightFactor * 0.5);
    ctx.beginPath();
    ctx.moveTo(creelX - 18, creelY);
    ctx.lineTo(creelX - 14, creelY - 24);
    ctx.lineTo(creelX + 14, creelY - 24);
    ctx.lineTo(creelX + 18, creelY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal.dockShadow;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Creel lid & weave stripes
    ctx.fillStyle = lerpColor('#a87c4f', '#593e29', pal.nightFactor * 0.5);
    ctx.fillRect(creelX - 16, creelY - 27, 32, 5);
    ctx.strokeStyle = 'rgba(30, 18, 10, 0.35)';
    ctx.beginPath();
    ctx.moveTo(creelX - 16, creelY - 16);
    ctx.lineTo(creelX + 16, creelY - 16);
    ctx.moveTo(creelX - 17, creelY - 8);
    ctx.lineTo(creelX + 17, creelY - 8);
    ctx.stroke();

    // Little fish tails peeking from creel if player has caught fish in inventory!
    if (state && state.inventory && state.inventory.length > 0) {
      ctx.fillStyle = '#8ad8d6';
      ctx.beginPath();
      ctx.moveTo(creelX + 4, creelY - 27);
      ctx.lineTo(creelX + 12, creelY - 37);
      ctx.lineTo(creelX + 16, creelY - 29);
      ctx.closePath();
      ctx.fill();
    }

    // Hanging Dock Lantern Post (left side of dock)
    var postX = 98;
    var postTopY = dockY - 114;
    ctx.strokeStyle = pal.dockShadow;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(postX, dockY);
    ctx.lineTo(postX, postTopY);
    ctx.stroke();

    // Curved iron bracket arm
    ctx.strokeStyle = '#1b1d24';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(postX, postTopY + 6);
    ctx.quadraticCurveTo(postX + 20, postTopY - 6, postX + 34, postTopY + 8);
    ctx.stroke();

    // Gently swaying lantern housing
    var sway = Math.sin(t * 1.4) * 0.06;
    var lx = postX + 34;
    var ly = postTopY + 10;

    // Warm radial lantern glow across dock & water
    if (pal.lanternAlpha > 0.05) {
      var glowR = 138 + Math.sin(t * 6.5) * 4;
      var lGlow = ctx.createRadialGradient(lx, ly + 16, 4, lx, ly + 16, glowR);
      lGlow.addColorStop(0, pal.lanternGlow);
      lGlow.addColorStop(0.45, formatRgba(parseColor(pal.lanternGlow), 0.38));
      lGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lGlow;
      ctx.beginPath();
      ctx.arc(lx, ly + 16, glowR, 0, TWO_PI);
      ctx.fill();

      // Warm golden shimmer reflection on the water right beneath lantern
      ctx.save();
      ctx.fillStyle = 'rgba(255, 206, 118, ' + (pal.lanternAlpha * 0.25).toFixed(3) + ')';
      for (var wr = 0; wr < 6; wr++) {
        var wy = waterY + 14 + wr * 14;
        var ww = 24 + wr * 9 + Math.sin(t * 3 + wr) * 6;
        ctx.fillRect(lx - ww * 0.5 + 16, wy, ww, 2.4);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(sway);
    ctx.fillStyle = '#1d1c22';
    ctx.fillRect(-7, 4, 14, 3);
    ctx.fillRect(-6, 22, 12, 3);
    ctx.fillStyle = 'rgba(255, 222, 134, ' + (0.45 + pal.lanternAlpha * 0.55).toFixed(2) + ')';
    ctx.fillRect(-5.5, 7, 11, 15);
    ctx.strokeStyle = '#1d1c22';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-6, 7, 12, 15);
    // Lantern roof cap
    ctx.beginPath();
    ctx.moveTo(-8, 4);
    ctx.lineTo(0, -3);
    ctx.lineTo(8, 4);
    ctx.closePath();
    ctx.fillStyle = '#1d1c22';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawFisherAndRod(ctx, state, pal, pose, t) {
    var dockY = MC.WORLD.dockTopY;
    var ax = pose.ax;
    var ay = pose.ay;
    var pull = pose.pullBack;

    ctx.save();

    // Character silhouette color with subtle cool-dark body and warm lantern rim light
    var silColor = lerpColor('#1b2530', '#0b141d', pal.nightFactor * 0.65);
    var coatColor = lerpColor('#273949', '#12212e', pal.nightFactor * 0.6);
    var hatColor = lerpColor('#3c3028', '#1c181a', pal.nightFactor * 0.55);
    var rimColor = pal.lanternAlpha > 0.35
      ? 'rgba(255, 214, 140, ' + (0.38 * pal.lanternAlpha).toFixed(2) + ')'
      : 'rgba(220, 246, 250, 0.25)';

    // Boots & legs planted on dock edge (front foot braced slightly forward)
    ctx.fillStyle = silColor;
    ctx.beginPath();
    // Back leg
    ctx.moveTo(ax - 12, ay + 6);
    ctx.lineTo(ax - 17, dockY + 2);
    ctx.lineTo(ax - 3, dockY + 2);
    ctx.lineTo(ax - 1, ay + 6);
    // Front leg braced near dock edge
    ctx.moveTo(ax + 1, ay + 6);
    ctx.lineTo(ax + 14, dockY + 2);
    ctx.lineTo(ax + 26, dockY + 2);
    ctx.lineTo(ax + 11, ay + 4);
    ctx.closePath();
    ctx.fill();

    // Fluttering scarf tail behind shoulder
    var scarfWave = Math.sin(t * 3.4) * 5;
    ctx.fillStyle = lerpColor('#c25548', '#683035', pal.nightFactor * 0.45);
    ctx.beginPath();
    ctx.moveTo(ax - 6, ay - 26);
    ctx.quadraticCurveTo(ax - 24, ay - 22 + scarfWave * 0.5, ax - 34, ay - 14 + scarfWave);
    ctx.lineTo(ax - 28, ay - 9 + scarfWave);
    ctx.quadraticCurveTo(ax - 18, ay - 16 + scarfWave * 0.4, ax - 4, ay - 21);
    ctx.closePath();
    ctx.fill();

    // Cozy angled fisherman coat torso
    ctx.fillStyle = coatColor;
    ctx.beginPath();
    ctx.moveTo(ax - 15 + pull * 5, ay - 28);
    ctx.quadraticCurveTo(ax + 6 + pull * 4, ay - 32, ax + 15 + pull * 3, ay - 20);
    ctx.lineTo(ax + 15, ay + 12);
    ctx.lineTo(ax - 16, ay + 12);
    ctx.closePath();
    ctx.fill();

    // Warm rim highlight along coat back (facing dock lantern)
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ax - 15 + pull * 5, ay - 27);
    ctx.lineTo(ax - 16, ay + 10);
    ctx.stroke();

    // Head silhouette
    var headX = ax + 2 + pull * 7;
    var headY = ay - 41;
    ctx.fillStyle = silColor;
    ctx.beginPath();
    ctx.arc(headX, headY, 10.5, 0, TWO_PI);
    ctx.fill();

    // Wide-brimmed fisher hat
    ctx.save();
    ctx.translate(headX, headY - 5);
    ctx.rotate(-0.08 + pull * 0.12);
    // Hat brim
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.ellipse(1, 1, 21, 5.2, 0.04, 0, TWO_PI);
    ctx.fill();
    // Hat crown
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.quadraticCurveTo(-9, -14, 0, -14);
    ctx.quadraticCurveTo(10, -14, 11, 0);
    ctx.closePath();
    ctx.fill();
    // Hatband accent
    ctx.fillStyle = '#c88c4a';
    ctx.fillRect(-10.5, -3.5, 21, 3);
    // Hat rim highlight
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, -4, 11, Math.PI * 0.95, Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();

    // Arms reaching forward to grip the fishing rod
    ctx.strokeStyle = coatColor;
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax + 4 + pull * 4, ay - 23);
    ctx.lineTo(ax + 14 + pull * 3, ay - 14);
    ctx.lineTo(pose.handX, pose.handY);
    ctx.stroke();

    // Fishing rod style keyed to equipped rodId
    var rodId = (state && state.rodId) ? state.rodId : 'bamboo';
    var rodBaseColor = '#c79958';
    var rodTipColor = '#e7c686';
    if (rodId === 'cedar') {
      rodBaseColor = '#9f4e36';
      rodTipColor = '#d4825c';
    } else if (rodId === 'graphite') {
      rodBaseColor = '#3f5060';
      rodTipColor = '#93b6cc';
    } else if (rodId === 'moonwood') {
      rodBaseColor = '#2d4b6e';
      rodTipColor = '#9df3ea';
    }

    // Rod butt extending slightly behind hands + reel housing
    var buttAngle = Math.atan2(pose.midY - pose.handY, pose.midX - pose.handX);
    var buttX = pose.handX - Math.cos(buttAngle) * 16;
    var buttY = pose.handY - Math.sin(buttAngle) * 16;

    ctx.strokeStyle = '#2c1e16';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(buttX, buttY);
    ctx.lineTo(pose.handX + Math.cos(buttAngle) * 10, pose.handY + Math.sin(buttAngle) * 10);
    ctx.stroke();

    // Spinning reel drum
    ctx.fillStyle = rodId === 'moonwood' ? '#ffd36b' : '#b7c7cf';
    ctx.beginPath();
    ctx.arc(pose.handX + 6, pose.handY + 4, 4.5, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#18242e';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Tapered bending fishing rod blank with subtle dark silhouette backing for sky readability
    var rodGrad = ctx.createLinearGradient(pose.handX, pose.handY, pose.tipX, pose.tipY);
    rodGrad.addColorStop(0, rodBaseColor);
    rodGrad.addColorStop(1, rodTipColor);

    ctx.strokeStyle = 'rgba(6, 16, 24, 0.58)';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(pose.handX, pose.handY);
    ctx.quadraticCurveTo(pose.midX, pose.midY, (pose.midX + pose.tipX) * 0.5, (pose.midY + pose.tipY) * 0.5);
    ctx.stroke();

    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(pose.handX, pose.handY);
    ctx.quadraticCurveTo(pose.midX, pose.midY, pose.tipX, pose.tipY);
    ctx.stroke();

    ctx.strokeStyle = rodGrad;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(pose.handX, pose.handY);
    ctx.quadraticCurveTo(pose.midX, pose.midY, (pose.midX + pose.tipX) * 0.5, (pose.midY + pose.tipY) * 0.5);
    ctx.stroke();

    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(pose.handX, pose.handY);
    ctx.quadraticCurveTo(pose.midX, pose.midY, pose.tipX, pose.tipY);
    ctx.stroke();

    // Moonwood luminous tip jewel
    if (rodId === 'moonwood') {
      ctx.fillStyle = '#9ff8f0';
      ctx.beginPath();
      ctx.arc(pose.tipX, pose.tipY, 2.8, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFireflies(ctx, cache, pal, t) {
    if (pal.nightFactor < 0.25) return;
    ctx.save();
    for (var i = 0; i < cache.fireflies.length; i++) {
      var ff = cache.fireflies[i];
      var fx = ff.bx + Math.sin(t * ff.speed + ff.phase) * ff.rx;
      var fy = ff.by + Math.cos(t * ff.speed * 0.8 + ff.phase * 1.3) * ff.ry;
      var pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.6 + ff.phase), 2);
      var a = pal.nightFactor * pulse * 0.85;
      if (a <= 0.04) continue;

      var glow = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, 9);
      glow.addColorStop(0, 'rgba(255, 240, 152, ' + a.toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255, 224, 110, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fx, fy, 9, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 250, 210, ' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.5, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- Main Render Entrypoint ----

  function draw(ctx, state, t) {
    if (!ctx) return;
    var W = MC.W || 1280;
    var H = MC.H || 720;
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var time = (typeof t === 'number' && !isNaN(t)) ? t : ((state && state.elapsed) || 0);
    var tod = (state && typeof state.timeOfDay === 'number') ? state.timeOfDay : 0.80;

    var cache = ensureSceneCache();
    var pal = getSkyPalette(tod);
    var cel = getCelestialState(tod, W, waterY);
    var pose = getAnglerPose(state, time);

    updateTransientParticles(state, time);

    ctx.save();
    // 1. Sky, stars, moon/sun, drifting clouds
    drawSky(ctx, pal, cel, cache, W, waterY, time);

    // 2. Distant mountain ridges & layered pine silhouettes
    drawHillsAndPines(ctx, pal, cache, W, waterY);

    // 3. Coastal lighthouse with sweeping beam at night/dusk
    drawLighthouse(ctx, pal, waterY, time);

    // 4. Water surface, reflections, kelp, fish shadows, waves, sparkles, lily pads, shore reeds
    drawWaterAndUnderwater(ctx, state, pal, cel, cache, W, H, waterY, time);

    // 5. Water surface ripples & bobber
    drawRipples(ctx, state, waterY, time);
    drawBobber(ctx, state, waterY);

    // 6. Foreground wooden dock, pilings, creel & warm hanging lantern
    drawDock(ctx, state, pal, waterY, time);

    // 7. Fisher silhouette with wide-brimmed hat & tension-bending rod
    drawFisherAndRod(ctx, state, pal, pose, time);

    // 8. Curved fishing line from exact rod tip to bobber / leaping fish
    drawFishingLine(ctx, state, pose, waterY, time);

    // 9. Caught fish leaping & glistening on line end
    drawLeapingCaughtFish(ctx, state, time);

    // 10. Splash droplets & dusk/night fireflies
    drawProceduralSplashes(ctx, state, time);
    drawParticlePool(ctx);
    drawFireflies(ctx, cache, pal, time);

    // 11. Foreground corner reeds for framing depth
    drawReeds(ctx, cache.reeds, pal, time, true);

    ctx.restore();
  }

  MC.Render = {
    draw: draw,
    drawFish: drawFish,
    getSkyPalette: getSkyPalette,
    getRodTip: getRodTip,
    getCaughtFishPosition: getCaughtFishPosition,
    resetEffects: resetEffects
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
