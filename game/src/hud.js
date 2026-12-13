/* Mooncreel Cove — High-Contrast HUD, Gameplay Meters, Caught Card, Catch Log, and Tackle Shop + Dex */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});
  var clamp = MC.clamp || function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };

  var TWO_PI = Math.PI * 2;
  var FONT = 'ui-rounded, "Trebuchet MS", "Segoe UI", system-ui, -apple-system, sans-serif';

  // Interactive hit areas populated each draw pass for pointer support in input.js
  var hitRegions = [];

  function clearHitRegions() {
    hitRegions = [];
  }

  function addHitRegion(x, y, w, h, type, id) {
    hitRegions.push({ x: x, y: y, w: w, h: h, type: type, id: id || null });
  }

  function getHitRegions() {
    return hitRegions.slice();
  }

  function hitTest(x, y) {
    // Check topmost rendered regions first
    for (var i = hitRegions.length - 1; i >= 0; i--) {
      var r = hitRegions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  // ---- Drawing & Typography Utilities ----

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1.5;
      ctx.stroke();
    }
  }

  function setFont(ctx, size, weight) {
    ctx.font = (weight || '700') + ' ' + size + 'px ' + FONT;
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var str = String(text || '');
    var words = str.split(/\s+/);
    var line = '';
    var lines = [];

    for (var i = 0; i < words.length; i++) {
      var testLine = line ? (line + ' ' + words[i]) : words[i];
      if (ctx.measureText(testLine).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
        if (maxLines && lines.length >= maxLines - 1) {
          var rest = words.slice(i + 1).join(' ');
          var finalLine = rest ? (line + ' ' + rest) : line;
          if (ctx.measureText(finalLine).width > maxWidth) {
            while (finalLine.length > 4 && ctx.measureText(finalLine + '…').width > maxWidth) {
              finalLine = finalLine.slice(0, -1).trim();
            }
            finalLine += '…';
          }
          lines.push(finalLine);
          line = '';
          break;
        }
      } else {
        line = testLine;
      }
    }
    if (line) lines.push(line);

    for (var j = 0; j < lines.length; j++) {
      ctx.fillText(lines[j], x, y + j * lineHeight);
    }
    return lines.length;
  }

  function drawFishPreview(ctx, x, y, size, species, flip, angle) {
    if (MC.Render && typeof MC.Render.drawFish === 'function') {
      MC.Render.drawFish(ctx, x, y, size, species, flip, angle);
      return;
    }
    // Minimal fallback silhouette if render.js is absent
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = (species && species.color) || '#67d9ce';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.45, size * 0.22, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function getDayStats(state) {
    var day = (state && state.day) || 1;
    var log = (state && state.log) || [];
    var todayRows = [];
    var dayValue = 0;
    var dayBest = null;

    for (var i = 0; i < log.length; i++) {
      var entry = log[i];
      if (!entry.day || entry.day === day) {
        todayRows.push(entry);
        dayValue += (entry.value || 0);
        if (
          !dayBest ||
          entry.value > dayBest.value ||
          (entry.value === dayBest.value && entry.weight > dayBest.weight)
        ) {
          dayBest = entry;
        }
      }
    }

    return {
      day: day,
      rows: todayRows,
      count: todayRows.length,
      dayValue: dayValue,
      dayBest: dayBest || (state && state.best) || null
    };
  }

  function getRarityMeta(rarity) {
    return (MC.RARITY_META && MC.RARITY_META[rarity]) || {
      id: 'common',
      label: 'Common',
      color: '#a8d8d0',
      bg: 'rgba(168, 216, 208, 0.16)'
    };
  }

  function formatCoins(n) {
    return String(Math.round(n || 0)) + 'g';
  }

  // ---- Vector Mini Icons ----

  function drawClockPhaseIcon(ctx, x, y, r, phase) {
    ctx.save();
    ctx.translate(x, y);

    if (phase === 'night') {
      // Glowing crescent moon + tiny star
      ctx.fillStyle = '#e7f8f5';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = '#091f2d';
      ctx.beginPath();
      ctx.arc(r * 0.42, -r * 0.22, r * 0.78, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath();
      ctx.arc(r * 0.56, -r * 0.50, r * 0.22, 0, TWO_PI);
      ctx.fill();
    } else if (phase === 'noon') {
      // Bright sun with crisp rays
      ctx.fillStyle = '#ffe57f';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = '#ffe57f';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (var i = 0; i < 8; i++) {
        var ang = (i / 8) * TWO_PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r * 0.78, Math.sin(ang) * r * 0.78);
        ctx.lineTo(Math.cos(ang) * r * 1.05, Math.sin(ang) * r * 1.05);
        ctx.stroke();
      }
    } else {
      // Dawn (peach rising sun) or Dusk (orange setting sun) over horizon line
      var isDawn = phase === 'dawn';
      ctx.fillStyle = isDawn ? '#ffc28f' : '#ff8c5a';
      ctx.beginPath();
      ctx.arc(0, r * 0.16, r * 0.68, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isDawn ? '#ffe2b8' : '#ffb884';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, r * 0.26);
      ctx.lineTo(r * 0.95, r * 0.26);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(130, 214, 224, 0.75)';
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.64);
      ctx.lineTo(r * 0.62, r * 0.64);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCoinIcon(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ffd36b';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#b97e1c';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#fff3be';
    ctx.beginPath();
    ctx.arc(-r * 0.25, -r * 0.25, r * 0.24, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawMiniFishIcon(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color || '#67d9ce';
    ctx.beginPath();
    ctx.ellipse(r * 0.15, 0, r * 0.72, r * 0.44, 0, 0, TWO_PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, 0);
    ctx.lineTo(-r * 1.05, -r * 0.48);
    ctx.lineTo(-r * 1.05, r * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#061620';
    ctx.beginPath();
    ctx.arc(r * 0.48, -r * 0.08, r * 0.15, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawRodMiniIcon(ctx, x, y, rodId) {
    var col = '#e7c686';
    if (rodId === 'cedar') col = '#df8d64';
    else if (rodId === 'graphite') col = '#9ec6df';
    else if (rodId === 'moonwood') col = '#8cf5ec';

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 9);
    ctx.quadraticCurveTo(-2, -6, 11, -9);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 246, 248, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(11, -9);
    ctx.lineTo(11, 5);
    ctx.stroke();
    ctx.fillStyle = '#f46a57';
    ctx.beginPath();
    ctx.arc(11, 6, 2.5, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawBaitMiniIcon(ctx, x, y, baitId) {
    ctx.save();
    ctx.translate(x, y);
    if (baitId === 'moonlure') {
      ctx.fillStyle = '#8ef6ef';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 4.5, -0.35, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath();
      ctx.arc(3, -1, 2.4, 0, TWO_PI);
      ctx.fill();
    } else if (baitId === 'minnow') {
      drawMiniFishIcon(ctx, 1, 0, 9, '#9fd8f5');
    } else if (baitId === 'shrimp') {
      ctx.strokeStyle = '#ff9a76';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 1, 6.5, Math.PI * 0.9, Math.PI * 2.15);
      ctx.stroke();
      ctx.fillStyle = '#ffe5cf';
      ctx.beginPath();
      ctx.arc(4, -3, 1.5, 0, TWO_PI);
      ctx.fill();
    } else {
      // Dock worm
      ctx.strokeStyle = '#e5887c';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, 4);
      ctx.bezierCurveTo(-4, -6, 4, 6, 9, -4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- Top Bar ----

  function drawTopBar(ctx, state, t, activePanel) {
    var W = MC.W || 1280;
    var barX = 16;
    var barY = 12;
    var barW = W - 32;
    var barH = 54;
    var ui = MC.PALETTE.ui;

    var dayStats = getDayStats(state);
    var phase = (state && state.timePhase) || (MC.Engine ? MC.Engine.getTimePhase(state ? state.timeOfDay : 0.8) : 'night');
    var phaseLabel = MC.Engine ? MC.Engine.getTimePhaseLabel(phase) : 'Night';
    var clockStr = MC.Engine ? MC.Engine.formatClock(state ? state.timeOfDay : 0.8) : '01:12';

    ctx.save();
    // Main top glass container
    fillRoundRect(ctx, barX, barY, barW, barH, 14, 'rgba(5, 17, 26, 0.93)', 'rgba(154, 224, 222, 0.46)', 1.6);

    // Subtle luminous top sheen
    ctx.fillStyle = 'rgba(196, 244, 242, 0.06)';
    roundRectPath(ctx, barX + 2, barY + 2, barW - 4, 18, 12);
    ctx.fill();

    // Brand crest + Title: Mooncreel Cove
    var cy = barY + barH * 0.5;
    drawClockPhaseIcon(ctx, barX + 28, cy, 11, 'night');
    setFont(ctx, 22.5, '800');
    ctx.fillStyle = '#f5fcfb';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(MC.TITLE || 'Mooncreel Cove', barX + 48, cy + 1);

    // Day & Clock Phase Pill
    var clockX = barX + 252;
    var clockW = 222;
    fillRoundRect(ctx, clockX, barY + 8, clockW, barH - 16, 10, 'rgba(14, 38, 54, 0.94)', 'rgba(152, 224, 222, 0.38)', 1.3);
    drawClockPhaseIcon(ctx, clockX + 22, cy, 10, phase);
    setFont(ctx, 16.5, '800');
    ctx.fillStyle = '#f2fbfa';
    ctx.fillText('Day ' + dayStats.day + ' · ' + phaseLabel + ' ' + clockStr, clockX + 40, cy + 1);

    // Stat pills: Coins, Caught Count, Day Value Total
    var statY = barY + 8;
    var statH = barH - 16;

    // 1) Coins
    var coinsX = clockX + clockW + 12;
    var coinsW = 132;
    fillRoundRect(ctx, coinsX, statY, coinsW, statH, 10, 'rgba(36, 30, 14, 0.90)', 'rgba(255, 214, 112, 0.58)', 1.3);
    drawCoinIcon(ctx, coinsX + 20, cy, 8.5);
    setFont(ctx, 18.5, '800');
    ctx.fillStyle = '#ffdc78';
    ctx.fillText(formatCoins(state ? state.coins : 0), coinsX + 36, cy + 1);

    // 2) Caught Count
    var caughtX = coinsX + coinsW + 10;
    var caughtW = 150;
    fillRoundRect(ctx, caughtX, statY, caughtW, statH, 10, 'rgba(12, 38, 50, 0.92)', 'rgba(116, 226, 216, 0.46)', 1.3);
    drawMiniFishIcon(ctx, caughtX + 20, cy, 9, ui.teal);
    setFont(ctx, 15, '700');
    ctx.fillStyle = '#c2e2e4';
    ctx.fillText('Caught', caughtX + 36, cy + 1);
    setFont(ctx, 18.5, '800');
    ctx.fillStyle = '#f5fcfb';
    ctx.textAlign = 'right';
    ctx.fillText(String((state && state.totalCaught) || 0), caughtX + caughtW - 14, cy + 1);

    // 3) Day Value Total
    var valX = caughtX + caughtW + 10;
    var valW = 190;
    fillRoundRect(ctx, valX, statY, valW, statH, 10, 'rgba(15, 36, 44, 0.92)', 'rgba(255, 214, 112, 0.44)', 1.3);
    ctx.textAlign = 'left';
    setFont(ctx, 15, '700');
    ctx.fillStyle = '#c2e2e4';
    ctx.fillText('Day Value', valX + 14, cy + 1);
    setFont(ctx, 18.5, '800');
    ctx.fillStyle = '#ffdc78';
    ctx.textAlign = 'right';
    ctx.fillText(formatCoins(dayStats.dayValue), valX + valW - 14, cy + 1);

    // 4) Interactive [L] Log and [B] Shop toggle buttons on right
    var btnW = 114;
    var shopBtnX = barX + barW - btnW - 10;
    var logBtnX = shopBtnX - btnW - 10;

    drawTopButton(ctx, logBtnX, statY, btnW, statH, 'L', 'Log', activePanel === 'log', dayStats.count > 0);
    addHitRegion(logBtnX, statY, btnW, statH, 'toggle_log');

    var canAfford = hasAffordableUpgrade(state);
    drawTopButton(ctx, shopBtnX, statY, btnW, statH, 'B', 'Shop', activePanel === 'shop', canAfford);
    addHitRegion(shopBtnX, statY, btnW, statH, 'toggle_shop');

    ctx.restore();
  }

  function hasAffordableUpgrade(state) {
    if (!state) return false;
    var coins = state.coins || 0;
    var ownedB = state.ownedBaits || [];
    var ownedR = state.ownedRods || [];
    var i;
    for (i = 0; i < MC.BAITS.length; i++) {
      if (ownedB.indexOf(MC.BAITS[i].id) === -1 && coins >= MC.BAITS[i].price) return true;
    }
    for (i = 0; i < MC.RODS.length; i++) {
      if (ownedR.indexOf(MC.RODS[i].id) === -1 && coins >= MC.RODS[i].price) return true;
    }
    return false;
  }

  function drawTopButton(ctx, x, y, w, h, keyChar, label, isActive, hasBadge) {
    var fill = isActive ? 'rgba(66, 178, 174, 0.34)' : 'rgba(18, 44, 60, 0.90)';
    var border = isActive ? '#67d9ce' : 'rgba(138, 212, 210, 0.36)';
    fillRoundRect(ctx, x, y, w, h, 10, fill, border, isActive ? 2 : 1.2);

    // Keycap chip
    fillRoundRect(ctx, x + 8, y + 7, 24, h - 14, 6, 'rgba(6, 18, 26, 0.85)', 'rgba(186, 232, 230, 0.42)', 1);
    setFont(ctx, 13, '800');
    ctx.fillStyle = '#ffd36b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(keyChar, x + 20, y + h * 0.5 + 1);

    setFont(ctx, 16, '800');
    ctx.fillStyle = '#eef7f5';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 40, y + h * 0.5 + 1);

    if (hasBadge && !isActive) {
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath();
      ctx.arc(x + w - 11, y + 10, 4.5, 0, TWO_PI);
      ctx.fill();
    }
  }

  // ---- Toast Message Banner ----

  function drawToastMessage(ctx, state) {
    if (!state || !state.message || !state.message.text || state.message.timer <= 0) return;
    if (state.phase === 'reeling' || state.phase === 'caught' || state.phase === 'bite') return;

    var W = MC.W || 1280;
    var alpha = clamp(state.message.timer / 0.45, 0, 1);
    var tone = state.message.tone || 'info';
    var border = 'rgba(103, 217, 206, 0.55)';
    var dotColor = '#67d9ce';
    if (tone === 'success') {
      border = 'rgba(99, 226, 173, 0.72)';
      dotColor = '#63e2ad';
    } else if (tone === 'warn') {
      border = 'rgba(247, 201, 92, 0.75)';
      dotColor = '#f7c95c';
    } else if (tone === 'danger') {
      border = 'rgba(242, 98, 98, 0.80)';
      dotColor = '#f26262';
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    setFont(ctx, 16, '700');
    var tw = ctx.measureText(state.message.text).width;
    var pillW = clamp(tw + 56, 220, 680);
    var pillH = 38;
    var px = (W - pillW) * 0.5;
    var py = 78;

    fillRoundRect(ctx, px, py, pillW, pillH, 19, 'rgba(6, 20, 30, 0.88)', border, 1.5);
    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(px + 20, py + pillH * 0.5, 4.5, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = '#f2fbfa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.message.text, px + 34, py + pillH * 0.5 + 1);
    ctx.restore();
  }

  // ---- Power Meter (Charging) ----

  function drawPowerMeter(ctx, state, t) {
    if (!state || state.phase !== 'charging' || !state.cast) return;

    var power = clamp(state.cast.power || 0, 0, 1);
    var rod = MC.getRodById(state.rodId);
    var world = MC.WORLD;
    var span = (world.castMaxX - world.castMinX) * (rod.maxReach || 0.72);
    var predX = world.castMinX + span * clamp(power, 0.04, 1);
    var predZone = MC.Engine ? MC.Engine.getDepthZoneForX(predX) : 'shallow';
    var zoneMeta = (world.depthZones && world.depthZones[predZone]) || { label: 'Shallow Cove' };

    var panelW = 360;
    var panelH = 104;
    var px = 342;
    var py = 248;

    ctx.save();
    fillRoundRect(ctx, px, py, panelW, panelH, 14, 'rgba(6, 20, 30, 0.90)', 'rgba(138, 212, 210, 0.45)', 1.8);

    // Header row
    setFont(ctx, 15, '800');
    ctx.fillStyle = '#9fd3d5';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAST POWER', px + 18, py + 22);

    setFont(ctx, 16, '800');
    ctx.fillStyle = predZone === 'deep' ? '#72beff' : (predZone === 'mid' ? '#63e2ad' : '#ffd36b');
    ctx.textAlign = 'right';
    ctx.fillText(zoneMeta.label + ' · ' + Math.round(power * 100) + '%', px + panelW - 18, py + 22);

    // Meter bar track
    var barX = px + 18;
    var barY = py + 40;
    var barW = panelW - 36;
    var barH = 24;
    fillRoundRect(ctx, barX, barY, barW, barH, 12, 'rgba(12, 34, 46, 0.95)', 'rgba(160, 224, 224, 0.3)', 1.2);

    // Depth threshold ticks inside bar
    var shallowCut = clamp((world.depthZones.shallow.maxX - world.castMinX) / Math.max(1, span), 0, 1);
    var midCut = clamp((world.depthZones.mid.maxX - world.castMinX) / Math.max(1, span), 0, 1);

    // Gradient power fill
    var fillW = Math.max(10, barW * power);
    var grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0.0, '#4dd8b8');
    grad.addColorStop(0.55, '#ffd36b');
    grad.addColorStop(1.0, '#ff7d66');

    ctx.save();
    roundRectPath(ctx, barX + 2, barY + 2, barW - 4, barH - 4, 10);
    ctx.clip();
    ctx.fillStyle = grad;
    ctx.fillRect(barX + 2, barY + 2, fillW - 2, barH - 4);
    ctx.restore();

    // Tick lines for Mid & Deep boundaries if reachable
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.5;
    if (shallowCut > 0.05 && shallowCut < 0.96) {
      var sx = barX + barW * shallowCut;
      ctx.beginPath();
      ctx.moveTo(sx, barY + 2);
      ctx.lineTo(sx, barY + barH - 2);
      ctx.stroke();
    }
    if (midCut > 0.05 && midCut < 0.96) {
      var mx = barX + barW * midCut;
      ctx.beginPath();
      ctx.moveTo(mx, barY + 2);
      ctx.lineTo(mx, barY + barH - 2);
      ctx.stroke();
    }

    // Crisp needle cursor
    var needleX = barX + barW * power;
    ctx.fillStyle = '#ffffff';
    fillRoundRect(ctx, needleX - 3, barY - 4, 6, barH + 8, 3, '#ffffff', '#061924', 1.2);

    // Release cue
    var pulse = 0.78 + 0.22 * Math.sin(t * 7);
    ctx.globalAlpha = pulse;
    setFont(ctx, 15, '800');
    ctx.fillStyle = '#ffd36b';
    ctx.textAlign = 'center';
    ctx.fillText('RELEASE SPACE / MOUSE TO CAST', px + panelW * 0.5, py + 84);

    ctx.restore();
  }

  // ---- Bite Prompt ("!" + PRESS SPACE) ----

  function drawBitePrompt(ctx, state, t) {
    if (!state || state.phase !== 'bite' || !state.cast) return;

    var W = MC.W || 1280;
    var waterY = (MC.WORLD && MC.WORLD.waterY) ? MC.WORLD.waterY : 432;
    var bx = clamp(state.cast.bobberX || 640, 170, W - 170);
    var by = clamp(waterY - 122, 130, 320);

    var pulse = 1 + Math.sin(t * 22) * 0.08;
    var remain = clamp((state.cast.biteWindow || 0) / Math.max(0.1, state.cast.biteMaxWindow || 1.4), 0, 1);

    ctx.save();
    // Radiating shock ring behind "!"
    var ringU = (t * 2.4) % 1;
    ctx.strokeStyle = 'rgba(255, 211, 107, ' + ((1 - ringU) * 0.85).toFixed(3) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, by, 30 + ringU * 38, 0, TWO_PI);
    ctx.stroke();

    // Big circular golden-coral "!" badge
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(pulse, pulse);
    var badgeGrad = ctx.createRadialGradient(0, -8, 4, 0, 0, 36);
    badgeGrad.addColorStop(0, '#fff3b0');
    badgeGrad.addColorStop(0.55, '#ffb948');
    badgeGrad.addColorStop(1, '#e85845');
    ctx.fillStyle = badgeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#fff9df';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    setFont(ctx, 48, '900');
    ctx.fillStyle = '#1b0f0a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 3);
    ctx.restore();

    // "PRESS SPACE" prompt banner + reaction timer bar
    var boxW = 246;
    var boxH = 56;
    var boxX = bx - boxW * 0.5;
    var boxY = by + 44;
    fillRoundRect(ctx, boxX, boxY, boxW, boxH, 12, 'rgba(10, 22, 32, 0.94)', '#ffd36b', 2.2);

    setFont(ctx, 21, '900');
    ctx.fillStyle = '#ffe585';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PRESS SPACE!', bx, boxY + 23);

    // Reaction window countdown bar
    var barX = boxX + 16;
    var barY = boxY + 41;
    var barW = boxW - 32;
    var barH = 8;
    fillRoundRect(ctx, barX, barY, barW, barH, 4, 'rgba(255, 255, 255, 0.14)');
    fillRoundRect(ctx, barX, barY, Math.max(4, barW * remain), barH, 4, remain < 0.32 ? '#f26262' : '#ffd36b');

    ctx.restore();
  }

  // ---- Reeling Combat HUD (Tension Green/Yellow/Red + Fish Stamina + Distance) ----

  function drawReelingHud(ctx, state, t) {
    if (!state || state.phase !== 'reeling' || !state.cast || !state.cast.hookedFish) return;

    var W = MC.W || 1280;
    var cast = state.cast;
    var fish = cast.hookedFish;
    var tension = clamp(cast.tension || 0, 0, 1);
    var stamina = clamp(fish.stamina || 0, 0, 1);
    var distRatio = clamp((fish.distance || 0) / Math.max(0.1, fish.startDistance || 1), 0, 1);
    var metersLeft = Math.max(0.1, (fish.distance || 0) * 32).toFixed(1) + 'm';
    var ui = MC.PALETTE.ui;

    var panelW = 588;
    var panelH = 154;
    var px = (W - panelW) * 0.5;
    var py = 78;

    var inDanger = tension >= 0.80;
    var panelBorder = inDanger
      ? ('rgba(255, 104, 104, ' + (0.72 + 0.28 * Math.sin(t * 18)).toFixed(2) + ')')
      : 'rgba(154, 226, 224, 0.58)';

    ctx.save();
    ctx.shadowColor = 'rgba(2, 10, 16, 0.58)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    fillRoundRect(ctx, px, py, panelW, panelH, 16, 'rgba(5, 16, 25, 0.94)', panelBorder, inDanger ? 2.6 : 1.8);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Top row: FISH ON status + Pull/Rest cue + Steer direction
    setFont(ctx, 19, '900');
    ctx.fillStyle = '#f5fcfb';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FISH ON!', px + 20, py + 25);

    // Pulling vs Resting chip
    var isPulling = !!fish.pulling;
    var chipText = isPulling ? 'FIGHTING — TAP / EASE REEL' : 'TIRED — HOLD SPACE TO REEL!';
    var chipFill = isPulling ? 'rgba(242, 98, 98, 0.28)' : 'rgba(99, 226, 173, 0.26)';
    var chipStroke = isPulling ? '#ff8b78' : '#6eeab8';
    fillRoundRect(ctx, px + 116, py + 10, 294, 30, 9, chipFill, chipStroke, 1.5);
    setFont(ctx, 14, '800');
    ctx.fillStyle = isPulling ? '#ffd4cc' : '#bdfde2';
    ctx.textAlign = 'center';
    ctx.fillText(chipText, px + 263, py + 25.5);

    // Counter-steer directional badge
    var steerText = fish.pullDir > 0 ? '← EASE [←/A]' : 'REEL [→/D] →';
    fillRoundRect(ctx, px + panelW - 166, py + 10, 146, 30, 9, 'rgba(18, 48, 68, 0.95)', 'rgba(130, 202, 255, 0.62)', 1.4);
    setFont(ctx, 14, '800');
    ctx.fillStyle = '#c2e4ff';
    ctx.textAlign = 'center';
    ctx.fillText(steerText, px + panelW - 93, py + 25.5);

    // 1. LINE TENSION BAR (Green / Yellow / Red zones)
    var barLeft = px + 124;
    var barW = panelW - 146;
    var tY = py + 54;
    var tH = 24;

    setFont(ctx, 15, '800');
    ctx.fillStyle = inDanger ? '#ff9696' : '#f2fbfa';
    ctx.textAlign = 'left';
    ctx.fillText('TENSION', px + 20, tY + tH * 0.5);

    // Zoned background track: green 0..55%, yellow 55..80%, red 80..100%
    fillRoundRect(ctx, barLeft, tY, barW, tH, 9, 'rgba(8, 22, 32, 0.97)', 'rgba(190, 236, 238, 0.40)', 1.3);
    ctx.save();
    roundRectPath(ctx, barLeft + 2, tY + 2, barW - 4, tH - 4, 7);
    ctx.clip();

    var greenW = (barW - 4) * 0.55;
    var yellowW = (barW - 4) * 0.25;
    var redW = (barW - 4) * 0.20;

    // Distinct zone guides underneath
    ctx.fillStyle = 'rgba(100, 223, 174, 0.24)';
    ctx.fillRect(barLeft + 2, tY + 2, greenW, tH - 4);
    ctx.fillStyle = 'rgba(247, 201, 92, 0.26)';
    ctx.fillRect(barLeft + 2 + greenW, tY + 2, yellowW, tH - 4);
    ctx.fillStyle = 'rgba(242, 98, 98, 0.30)';
    ctx.fillRect(barLeft + 2 + greenW + yellowW, tY + 2, redW, tH - 4);

    // Active filled tension bar with segmented green -> yellow -> red coloring
    var activeW = (barW - 4) * tension;
    var tGrad = ctx.createLinearGradient(barLeft + 2, 0, barLeft + barW - 2, 0);
    tGrad.addColorStop(0.00, ui.tensionSafe);
    tGrad.addColorStop(0.54, ui.tensionSafe);
    tGrad.addColorStop(0.56, ui.tensionWarn);
    tGrad.addColorStop(0.79, ui.tensionWarn);
    tGrad.addColorStop(0.81, ui.tensionDanger);
    tGrad.addColorStop(1.00, '#ff3d3d');
    ctx.fillStyle = tGrad;
    ctx.fillRect(barLeft + 2, tY + 2, activeW, tH - 4);

    // Zone divider markers
    ctx.fillStyle = 'rgba(5, 16, 24, 0.88)';
    ctx.fillRect(barLeft + 2 + greenW, tY + 2, 2.5, tH - 4);
    ctx.fillRect(barLeft + 2 + greenW + yellowW, tY + 2, 2.5, tH - 4);
    ctx.restore();

    // Bright tension pointer
    var ptrX = barLeft + 2 + (barW - 4) * tension;
    fillRoundRect(ctx, ptrX - 4, tY - 3, 8, tH + 6, 4, '#ffffff', '#051520', 1.5);

    // Danger or slack overlay label with crisp dark stroke for legibility over bright fill
    if (cast.tension >= 0.85) {
      setFont(ctx, 13.5, '900');
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(18, 6, 8, 0.88)';
      ctx.lineWidth = 3.2;
      ctx.strokeText('LINE STRAINING! EASE OFF!', barLeft + barW * 0.5, tY + tH * 0.5 + 0.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('LINE STRAINING! EASE OFF!', barLeft + barW * 0.5, tY + tH * 0.5 + 0.5);
    } else if (cast.slackEscape > 1.2) {
      setFont(ctx, 13.5, '900');
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(6, 16, 24, 0.88)';
      ctx.lineWidth = 3.2;
      ctx.strokeText('LINE SLACK! HOLD SPACE TO REEL!', barLeft + barW * 0.5, tY + tH * 0.5 + 0.5);
      ctx.fillStyle = '#ffea94';
      ctx.fillText('LINE SLACK! HOLD SPACE TO REEL!', barLeft + barW * 0.5, tY + tH * 0.5 + 0.5);
    }

    // 2. FISH STAMINA BAR
    var sY = py + 90;
    var sH = 18;
    setFont(ctx, 15, '800');
    ctx.fillStyle = '#b4f2ee';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA', px + 20, sY + sH * 0.5);

    fillRoundRect(ctx, barLeft, sY, barW - 72, sH, 8, 'rgba(8, 22, 32, 0.96)', 'rgba(116, 226, 216, 0.42)', 1.2);
    var stamW = Math.max(6, (barW - 76) * stamina);
    var stamGrad = ctx.createLinearGradient(barLeft, 0, barLeft + barW - 72, 0);
    stamGrad.addColorStop(0, '#44b8d6');
    stamGrad.addColorStop(1, '#7cf2d8');
    fillRoundRect(ctx, barLeft + 2, sY + 2, stamW, sH - 4, 6, stamGrad);

    setFont(ctx, 15, '800');
    ctx.fillStyle = '#e6faf8';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(stamina * 100) + '%', px + panelW - 20, sY + sH * 0.5 + 0.5);

    // 3. DISTANCE TO DOCK BAR
    var dY = py + 120;
    var dH = 20;
    setFont(ctx, 15, '800');
    ctx.fillStyle = '#ffdc78';
    ctx.textAlign = 'left';
    ctx.fillText('DISTANCE', px + 20, dY + dH * 0.5);

    var dTrackW = barW - 72;
    fillRoundRect(ctx, barLeft, dY, dTrackW, dH, 9, 'rgba(8, 22, 32, 0.96)', 'rgba(255, 214, 112, 0.44)', 1.2);

    // Progress fill from dock (left) toward fish position
    var fishMarkX = barLeft + 10 + (dTrackW - 20) * distRatio;
    fillRoundRect(ctx, barLeft + 2, dY + 2, Math.max(8, fishMarkX - barLeft), dH - 4, 7, 'rgba(255, 214, 112, 0.34)');

    // Dock emblem on left end, moving mini fish marker along track
    fillRoundRect(ctx, barLeft + 4, dY + 3, 6, dH - 6, 2, '#dfb07c');
    drawMiniFishIcon(ctx, fishMarkX, dY + dH * 0.5, 9, '#ffdc78');

    setFont(ctx, 15, '800');
    ctx.fillStyle = '#ffdc78';
    ctx.textAlign = 'right';
    ctx.fillText(metersLeft, px + panelW - 20, dY + dH * 0.5 + 0.5);

    ctx.restore();
  }

  // ---- Caught Card Panel ----

  function drawCaughtCard(ctx, state, t) {
    if (!state || state.phase !== 'caught' || !state.cast || !state.cast.lastResult) return;
    var res = state.cast.lastResult;
    var rec = res.catchRecord;
    if (!rec) return;

    var rarity = getRarityMeta(rec.rarity);
    var sp = (MC.getFishById && MC.getFishById(rec.speciesId)) || rec;
    var ui = MC.PALETTE.ui;

    // Position card right-of-center so the leaping fish on the line (x ~ 468) stays in full view!
    var cardW = 508;
    var cardH = 442;
    var cx = 716;
    var cy = 122;

    ctx.save();

    // Soft drop shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    fillRoundRect(ctx, cx, cy, cardW, cardH, 20, 'rgba(6, 19, 28, 0.94)', rarity.color, 2.4);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Subtle colored top banner wash
    var topWash = ctx.createLinearGradient(cx, cy, cx, cy + 165);
    topWash.addColorStop(0, rarity.bg || 'rgba(103, 217, 206, 0.2)');
    topWash.addColorStop(1, 'rgba(6, 19, 28, 0)');
    roundRectPath(ctx, cx + 2, cy + 2, cardW - 4, 165, 18);
    ctx.fillStyle = topWash;
    ctx.fill();

    // Rarity badge top-left + NEW SPECIES / NEW RECORD pills top-right
    var badgeX = cx + 24;
    var badgeY = cy + 20;
    setFont(ctx, 13, '900');
    var rarLabel = rarity.label.toUpperCase() + ' CATCH';
    var rarW = ctx.measureText(rarLabel).width + 26;
    fillRoundRect(ctx, badgeX, badgeY, rarW, 28, 14, rarity.bg, rarity.color, 1.5);
    ctx.fillStyle = rarity.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rarLabel, badgeX + rarW * 0.5, badgeY + 14.5);

    var rightPillX = cx + cardW - 24;
    if (res.isNewSpecies) {
      var nsText = 'NEW SPECIES!';
      var nsW = ctx.measureText(nsText).width + 22;
      rightPillX -= nsW;
      fillRoundRect(ctx, rightPillX, badgeY, nsW, 28, 14, 'rgba(99, 226, 173, 0.24)', '#63e2ad', 1.4);
      ctx.fillStyle = '#9cf8d2';
      ctx.fillText(nsText, rightPillX + nsW * 0.5, badgeY + 14.5);
      rightPillX -= 8;
    }
    if (res.isNewBest) {
      var nbText = 'BEST CATCH!';
      var nbW = ctx.measureText(nbText).width + 22;
      rightPillX -= nbW;
      fillRoundRect(ctx, rightPillX, badgeY, nbW, 28, 14, 'rgba(255, 211, 107, 0.24)', '#ffd36b', 1.4);
      ctx.fillStyle = '#ffe596';
      ctx.fillText(nbText, rightPillX + nbW * 0.5, badgeY + 14.5);
    }

    // Showcase Medallion with large drawn species fish
    var medX = cx + cardW * 0.5;
    var medY = cy + 122;
    var halo = ctx.createRadialGradient(medX, medY, 12, medX, medY, 92);
    halo.addColorStop(0, rarity.bg || 'rgba(138, 212, 210, 0.28)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(medX, medY, 92, 0, TWO_PI);
    ctx.fill();

    var gentleFloat = Math.sin(t * 3.0) * 3.5;
    var gentleTilt = Math.sin(t * 2.2) * 0.05;
    drawFishPreview(ctx, medX, medY + gentleFloat, 118, sp, false, gentleTilt);

    // Species Name
    setFont(ctx, 30, '900');
    ctx.fillStyle = '#f5fcfb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rec.name, medX, cy + 206);

    // Sub-meta (depth & time)
    var depthMeta = (MC.WORLD.depthZones && MC.WORLD.depthZones[rec.depth]) || { label: rec.depth || 'Cove' };
    setFont(ctx, 14, '700');
    ctx.fillStyle = ui.textMuted;
    ctx.fillText(depthMeta.label + '  ·  ' + (rec.time || ('Day ' + state.day)), medX, cy + 234);

    // Two Large Stat Tiles: Weight (kg) & Value (coins)
    var tileY = cy + 256;
    var tileH = 66;
    var tileGap = 14;
    var tileW = (cardW - 48 - tileGap) * 0.5;

    // Weight Tile
    fillRoundRect(ctx, cx + 24, tileY, tileW, tileH, 12, 'rgba(14, 38, 52, 0.92)', 'rgba(138, 212, 210, 0.34)', 1.3);
    setFont(ctx, 12, '800');
    ctx.fillStyle = ui.textMuted;
    ctx.textAlign = 'center';
    ctx.fillText('WEIGHT', cx + 24 + tileW * 0.5, tileY + 19);
    setFont(ctx, 25, '900');
    ctx.fillStyle = '#eef7f5';
    ctx.fillText((rec.weight || 0).toFixed(2) + ' kg', cx + 24 + tileW * 0.5, tileY + 45);

    // Value Tile
    var valTileX = cx + 24 + tileW + tileGap;
    fillRoundRect(ctx, valTileX, tileY, tileW, tileH, 12, 'rgba(34, 28, 14, 0.88)', 'rgba(255, 211, 107, 0.52)', 1.3);
    setFont(ctx, 12, '800');
    ctx.fillStyle = '#e5c678';
    ctx.fillText('VALUE', valTileX + tileW * 0.5, tileY + 19);
    drawCoinIcon(ctx, valTileX + tileW * 0.5 - 44, tileY + 44, 9);
    setFont(ctx, 25, '900');
    ctx.fillStyle = ui.gold;
    ctx.fillText(formatCoins(rec.value), valTileX + tileW * 0.5 + 8, tileY + 45);

    // Species Description (high contrast wrapped text)
    setFont(ctx, 16, '600');
    ctx.fillStyle = '#d4eaec';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    drawWrappedText(ctx, rec.desc || sp.desc || '', cx + 28, cy + 336, cardW - 56, 22, 2);

    // Footer Continue Button
    var btnW = cardW - 48;
    var btnH = 42;
    var btnX = cx + 24;
    var btnY = cy + cardH - btnH - 18;
    fillRoundRect(ctx, btnX, btnY, btnW, btnH, 11, 'rgba(66, 178, 174, 0.28)', '#67d9ce', 1.6);
    setFont(ctx, 16, '800');
    ctx.fillStyle = '#f2fbfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SPACE / CLICK  —  Keep in Creel & Continue', btnX + btnW * 0.5, btnY + btnH * 0.5 + 1);
    addHitRegion(btnX, btnY, btnW, btnH, 'dismiss_card');

    ctx.restore();
  }

  // ---- Escaped / Snapped Compact Card ----

  function drawOutcomeToastCard(ctx, state) {
    if (!state || (state.phase !== 'escaped' && state.phase !== 'snapped')) return;
    var W = MC.W || 1280;
    var res = (state.cast && state.cast.lastResult) || {};
    var isSnapped = state.phase === 'snapped';
    var accent = isSnapped ? '#f26262' : '#f7c95c';

    var cardW = 460;
    var cardH = 148;
    var cx = (W - cardW) * 0.5;
    var cy = 196;

    ctx.save();
    fillRoundRect(ctx, cx, cy, cardW, cardH, 16, 'rgba(8, 20, 30, 0.94)', accent, 2.2);

    setFont(ctx, 24, '900');
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isSnapped ? 'LINE SNAPPED!' : 'FISH ESCAPED!', cx + cardW * 0.5, cy + 38);

    setFont(ctx, 17, '700');
    ctx.fillStyle = '#eef7f5';
    ctx.fillText(res.reason || 'Better luck on the next cast.', cx + cardW * 0.5, cy + 78);

    setFont(ctx, 14, '700');
    ctx.fillStyle = '#9cc2c4';
    ctx.fillText('Press SPACE or Click to cast again', cx + cardW * 0.5, cy + 116);
    addHitRegion(cx, cy, cardW, cardH, 'dismiss_card');

    ctx.restore();
  }

  // ---- Waiting Phase Subtle Indicator ----

  function drawWaitingChip(ctx, state, t) {
    if (!state || state.phase !== 'waiting' || !state.cast) return;
    var W = MC.W || 1280;
    var zoneId = state.cast.depthZone || 'shallow';
    var zoneMeta = (MC.WORLD.depthZones && MC.WORLD.depthZones[zoneId]) || { label: 'Cove' };
    var dots = '.'.repeat(1 + (Math.floor(t * 2.2) % 3));

    ctx.save();
    var text = 'Waiting in ' + zoneMeta.label + dots + '   [SPACE] Retrieve';
    setFont(ctx, 16, '800');
    var pw = ctx.measureText(text).width + 48;
    var ph = 38;
    var px = (W - pw) * 0.5;
    var py = 600;
    fillRoundRect(ctx, px, py, pw, ph, 19, 'rgba(5, 17, 26, 0.90)', 'rgba(154, 226, 224, 0.54)', 1.5);
    ctx.fillStyle = '#eef9f8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W * 0.5, py + ph * 0.5 + 1);
    ctx.restore();
  }

  // ---- Bottom Bar (Equipped Rod & Bait Chips + Controls Hint Bar) ----

  function drawBottomBar(ctx, state) {
    var W = MC.W || 1280;
    var H = MC.H || 720;
    var barX = 16;
    var barH = 54;
    var barY = H - barH - 12;
    var barW = W - 32;
    var cy = barY + barH * 0.5;
    var ui = MC.PALETTE.ui;

    var rod = MC.getRodById(state ? state.rodId : 'bamboo');
    var bait = MC.getBaitById(state ? state.baitId : 'worm');
    var creelCount = (state && state.inventory) ? state.inventory.length : 0;
    var creelVal = (state && state.creelValue) || 0;

    ctx.save();
    fillRoundRect(ctx, barX, barY, barW, barH, 14, 'rgba(5, 17, 26, 0.93)', 'rgba(154, 224, 222, 0.44)', 1.6);

    // 1. Equipped Rod Chip (clickable -> opens Shop)
    var chipY = barY + 8;
    var chipH = barH - 16;
    var rodX = barX + 12;
    var rodW = 224;
    fillRoundRect(ctx, rodX, chipY, rodW, chipH, 10, 'rgba(14, 38, 52, 0.95)', 'rgba(150, 222, 220, 0.44)', 1.3);
    drawRodMiniIcon(ctx, rodX + 20, cy, rod.id);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    setFont(ctx, 12, '800');
    ctx.fillStyle = '#badde0';
    ctx.fillText('ROD', rodX + 38, chipY + 11.5);
    setFont(ctx, 15.5, '800');
    ctx.fillStyle = '#f5fcfb';
    ctx.fillText(rod.name, rodX + 38, chipY + 27.5);
    addHitRegion(rodX, chipY, rodW, chipH, 'toggle_shop');

    // 2. Equipped Bait Chip (clickable -> opens Shop)
    var baitX = rodX + rodW + 10;
    var baitW = 204;
    fillRoundRect(ctx, baitX, chipY, baitW, chipH, 10, 'rgba(14, 38, 52, 0.95)', 'rgba(150, 222, 220, 0.44)', 1.3);
    drawBaitMiniIcon(ctx, baitX + 20, cy, bait.id);
    setFont(ctx, 12, '800');
    ctx.fillStyle = '#badde0';
    ctx.fillText('BAIT', baitX + 38, chipY + 11.5);
    setFont(ctx, 15.5, '800');
    ctx.fillStyle = '#f5fcfb';
    ctx.fillText(bait.name, baitX + 38, chipY + 27.5);
    addHitRegion(baitX, chipY, baitW, chipH, 'toggle_shop');

    // 3. Creel Unsold Pill (clickable -> Sell All)
    var creelX = baitX + baitW + 10;
    var creelW = 194;
    var hasFish = creelCount > 0;
    fillRoundRect(
      ctx,
      creelX,
      chipY,
      creelW,
      chipH,
      10,
      hasFish ? 'rgba(40, 34, 14, 0.92)' : 'rgba(12, 30, 42, 0.82)',
      hasFish ? 'rgba(255, 214, 112, 0.66)' : 'rgba(146, 216, 216, 0.30)',
      1.3
    );
    setFont(ctx, 12, '800');
    ctx.fillStyle = hasFish ? '#f9da88' : '#badde0';
    ctx.fillText(hasFish ? 'CREEL · CLICK SELL' : 'CREEL', creelX + 12, chipY + 11.5);
    setFont(ctx, 15.5, '800');
    ctx.fillStyle = hasFish ? '#ffdc78' : '#b2d2d4';
    ctx.fillText(creelCount + ' fish (' + formatCoins(creelVal) + ')', creelX + 12, chipY + 27.5);
    if (hasFish) {
      addHitRegion(creelX, chipY, creelW, chipH, 'sell_all');
    }

    // 4. Right Controls Hint Strip
    var isMuted = !!(state && state.muted);
    var hints = [
      { key: 'SPACE / CLICK', label: 'Cast & Reel' },
      { key: '← / →', label: 'Ease/Reel' },
      { key: 'L', label: 'Log' },
      { key: 'B', label: 'Shop' },
      { key: 'M', label: isMuted ? 'Muted' : 'Mute' }
    ];

    var cursorX = barX + barW - 14;
    for (var i = hints.length - 1; i >= 0; i--) {
      var h = hints[i];
      setFont(ctx, 14, '700');
      var lblW = ctx.measureText(h.label).width;
      setFont(ctx, 12.5, '800');
      var keyW = ctx.measureText(h.key).width + 14;
      var itemW = keyW + 6 + lblW;
      var ix = cursorX - itemW;

      fillRoundRect(ctx, ix, cy - 12.5, keyW, 25, 6, 'rgba(16, 46, 62, 0.96)', 'rgba(176, 236, 234, 0.62)', 1.2);
      ctx.fillStyle = '#ffe07d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(h.key, ix + keyW * 0.5, cy + 0.5);

      setFont(ctx, 14, '700');
      ctx.fillStyle = '#f0faf9';
      ctx.textAlign = 'left';
      ctx.fillText(h.label, ix + keyW + 6, cy + 0.5);

      cursorX = ix - 11;
    }

    ctx.restore();
  }

  // ---- Modal Backdrop & Close Button ----

  function drawModalBackdrop(ctx, W, H) {
    ctx.fillStyle = 'rgba(3, 10, 16, 0.78)';
    ctx.fillRect(0, 0, W, H);
  }

  function drawCloseButton(ctx, x, y, w, h, keyLabel) {
    fillRoundRect(ctx, x, y, w, h, 9, 'rgba(30, 44, 56, 0.92)', 'rgba(176, 224, 224, 0.42)', 1.3);
    setFont(ctx, 14, '800');
    ctx.fillStyle = '#eef7f5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕ ' + (keyLabel || 'ESC'), x + w * 0.5, y + h * 0.5 + 0.5);
    addHitRegion(x, y, w, h, 'close_panel');
  }

  // ---- Log Panel: MC.Hud.drawLog(ctx, state, t, uiOpts) ----

  function drawLog(ctx, state, t, uiOpts) {
    if (!ctx) return;
    var W = MC.W || 1280;
    var H = MC.H || 720;
    var ui = MC.PALETTE.ui;
    var dayStats = getDayStats(state);
    var creelCount = (state && state.inventory) ? state.inventory.length : 0;
    var creelVal = (state && state.creelValue) || 0;
    var scrollOffset = (uiOpts && uiOpts.logScroll) || (state && state.ui && state.ui.logScroll) || 0;

    var pw = 1060;
    var ph = 564;
    var px = (W - pw) * 0.5;
    var py = 78;
    var innerX = px + 30;
    var innerW = pw - 60;

    ctx.save();
    drawModalBackdrop(ctx, W, H);

    // Outer modal container
    fillRoundRect(ctx, px, py, pw, ph, 18, 'rgba(6, 19, 28, 0.96)', 'rgba(138, 212, 210, 0.45)', 2);

    // Header bar
    setFont(ctx, 27, '900');
    ctx.fillStyle = '#f2fbfa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Catch Log — Day ' + dayStats.day, innerX, py + 34);

    // Sell Creel CTA button in header
    var sellW = 216;
    var sellX = px + pw - 30 - 94 - 12 - sellW;
    var headerBtnY = py + 16;
    var headerBtnH = 36;
    fillRoundRect(
      ctx,
      sellX,
      headerBtnY,
      sellW,
      headerBtnH,
      9,
      creelCount > 0 ? 'rgba(255, 211, 107, 0.24)' : 'rgba(18, 36, 48, 0.72)',
      creelCount > 0 ? '#ffd36b' : 'rgba(138, 212, 210, 0.22)',
      1.5
    );
    setFont(ctx, 15, '800');
    ctx.fillStyle = creelCount > 0 ? '#ffe58f' : '#7ea2a4';
    ctx.textAlign = 'center';
    ctx.fillText(
      creelCount > 0 ? ('[S] Sell Creel (+' + formatCoins(creelVal) + ')') : 'Creel Empty',
      sellX + sellW * 0.5,
      headerBtnY + headerBtnH * 0.5 + 0.5
    );
    if (creelCount > 0) {
      addHitRegion(sellX, headerBtnY, sellW, headerBtnH, 'sell_all');
    }

    drawCloseButton(ctx, px + pw - 30 - 94, headerBtnY, 94, headerBtnH, 'L / ESC');

    // Hero KPI Summary Strip (3 cards: BIG Total Day Worth, Count, Best Catch)
    var kpiY = py + 68;
    var kpiH = 98;
    var gap = 12;
    var c1W = 344;
    var c2W = 264;
    var c3W = innerW - c1W - c2W - gap * 2;

    // KPI 1: TOTAL DAY WORTH (BIG!)
    fillRoundRect(ctx, innerX, kpiY, c1W, kpiH, 13, 'rgba(36, 29, 13, 0.90)', 'rgba(255, 211, 107, 0.65)', 1.8);
    setFont(ctx, 13, '800');
    ctx.fillStyle = '#e5c678';
    ctx.textAlign = 'left';
    ctx.fillText('TOTAL DAY WORTH', innerX + 18, kpiY + 20);

    drawCoinIcon(ctx, innerX + 30, kpiY + 54, 13);
    setFont(ctx, 38, '900');
    ctx.fillStyle = ui.gold;
    ctx.fillText(formatCoins(dayStats.dayValue), innerX + 52, kpiY + 56);

    setFont(ctx, 14, '700');
    ctx.fillStyle = '#e0d5ba';
    ctx.fillText(
      'Wallet: ' + formatCoins(state ? state.coins : 0) + '  ·  All-Time: ' + formatCoins(state ? state.totalValue : 0),
      innerX + 18,
      kpiY + 84
    );

    // KPI 2: TODAY'S COUNT
    var c2X = innerX + c1W + gap;
    fillRoundRect(ctx, c2X, kpiY, c2W, kpiH, 13, 'rgba(13, 36, 48, 0.94)', 'rgba(116, 226, 216, 0.50)', 1.5);
    setFont(ctx, 13.5, '800');
    ctx.fillStyle = '#badde0';
    ctx.fillText("TODAY'S CATCH COUNT", c2X + 18, kpiY + 20);

    setFont(ctx, 34, '900');
    ctx.fillStyle = '#f5fcfb';
    ctx.fillText(dayStats.count + (dayStats.count === 1 ? ' Fish' : ' Fish'), c2X + 18, kpiY + 54);

    setFont(ctx, 14, '700');
    ctx.fillStyle = '#bde0e2';
    ctx.fillText(
      'Total: ' + ((state && state.totalCaught) || 0) + '  ·  Unsold: ' + creelCount,
      c2X + 18,
      kpiY + 84
    );

    // KPI 3: BEST CATCH
    var c3X = c2X + c2W + gap;
    var best = dayStats.dayBest;
    var bestRar = best ? getRarityMeta(best.rarity) : null;
    fillRoundRect(
      ctx,
      c3X,
      kpiY,
      c3W,
      kpiH,
      13,
      'rgba(13, 36, 48, 0.92)',
      bestRar ? bestRar.color : 'rgba(138, 212, 210, 0.34)',
      1.5
    );
    setFont(ctx, 13, '800');
    ctx.fillStyle = bestRar ? bestRar.color : ui.textMuted;
    ctx.fillText('BEST CATCH', c3X + 18, kpiY + 20);

    if (best) {
      var bestSp = (MC.getFishById && MC.getFishById(best.speciesId)) || best;
      drawFishPreview(ctx, c3X + 54, kpiY + 58, 52, bestSp, false, 0);
      setFont(ctx, 20, '900');
      ctx.fillStyle = '#f2fbfa';
      ctx.fillText(best.name, c3X + 98, kpiY + 47);
      setFont(ctx, 16, '800');
      ctx.fillStyle = ui.gold;
      ctx.fillText((best.weight || 0).toFixed(2) + ' kg  ·  ' + formatCoins(best.value), c3X + 98, kpiY + 74);
    } else {
      setFont(ctx, 18, '700');
      ctx.fillStyle = '#8cb0b4';
      ctx.fillText('No catches recorded yet', c3X + 18, kpiY + 58);
    }

    // Table Header Bar
    var tblY = kpiY + kpiH + 16;
    var hdrH = 32;
    fillRoundRect(ctx, innerX, tblY, innerW, hdrH, 8, 'rgba(18, 46, 62, 0.96)', 'rgba(154, 224, 222, 0.34)', 1.2);

    setFont(ctx, 14, '800');
    ctx.fillStyle = '#c4e3e5';
    ctx.textAlign = 'left';
    ctx.fillText('SPECIES', innerX + 18, tblY + hdrH * 0.5 + 0.5);
    ctx.fillText('RARITY', innerX + 356, tblY + hdrH * 0.5 + 0.5);
    ctx.fillText('CAUGHT AT', innerX + 498, tblY + hdrH * 0.5 + 0.5);
    ctx.textAlign = 'right';
    ctx.fillText('WEIGHT', innerX + 754, tblY + hdrH * 0.5 + 0.5);
    ctx.fillText('VALUE', innerX + 876, tblY + hdrH * 0.5 + 0.5);
    ctx.textAlign = 'center';
    ctx.fillText('STATUS', innerX + 944, tblY + hdrH * 0.5 + 0.5);

    // Today's Catch Rows (newest first)
    var rowsStartY = tblY + hdrH + 6;
    var rowH = 44;
    var maxVisible = 7;
    var ordered = dayStats.rows.slice().reverse();

    if (ordered.length === 0) {
      fillRoundRect(ctx, innerX, rowsStartY, innerW, rowH * 4, 12, 'rgba(10, 28, 38, 0.65)', 'rgba(138, 212, 210, 0.16)', 1);
      setFont(ctx, 20, '800');
      ctx.fillStyle = '#c0e0e2';
      ctx.textAlign = 'center';
      ctx.fillText('No fish logged today yet.', innerX + innerW * 0.5, rowsStartY + 74);
      setFont(ctx, 16, '600');
      ctx.fillStyle = '#9cc0c4';
      ctx.fillText('Close this log and cast your line into Mooncreel Cove!', innerX + innerW * 0.5, rowsStartY + 108);
    } else {
      var startIdx = clamp(scrollOffset, 0, Math.max(0, ordered.length - maxVisible));
      var visibleCount = Math.min(maxVisible, ordered.length - startIdx);

      for (var r = 0; r < visibleCount; r++) {
        var entry = ordered[startIdx + r];
        var ry = rowsStartY + r * rowH;
        var rowBg = r % 2 === 0 ? 'rgba(14, 38, 52, 0.90)' : 'rgba(9, 27, 38, 0.88)';
        var rar = getRarityMeta(entry.rarity);
        var sp = (MC.getFishById && MC.getFishById(entry.speciesId)) || entry;

        fillRoundRect(ctx, innerX, ry, innerW, rowH - 4, 9, rowBg, 'rgba(148, 222, 220, 0.24)', 1.1);

        // Mini fish graphic
        drawFishPreview(ctx, innerX + 36, ry + (rowH - 4) * 0.5, 34, sp, false, 0);

        // Species name
        setFont(ctx, 18, '800');
        ctx.fillStyle = '#f4fcfb';
        ctx.textAlign = 'left';
        ctx.fillText(entry.name || 'Unknown Fish', innerX + 70, ry + (rowH - 4) * 0.5 + 0.5);

        // Rarity badge
        fillRoundRect(ctx, innerX + 352, ry + 8, 108, 24, 12, rar.bg, rar.color, 1.3);
        setFont(ctx, 13, '800');
        ctx.fillStyle = rar.color;
        ctx.textAlign = 'center';
        ctx.fillText(rar.label.toUpperCase(), innerX + 406, ry + 20.5);

        // Caught timestamp
        setFont(ctx, 15.5, '600');
        ctx.fillStyle = '#cfe8ea';
        ctx.textAlign = 'left';
        ctx.fillText(entry.time || ('Day ' + dayStats.day), innerX + 498, ry + (rowH - 4) * 0.5 + 0.5);

        // Weight (kg)
        setFont(ctx, 17.5, '800');
        ctx.fillStyle = '#eef8f7';
        ctx.textAlign = 'right';
        ctx.fillText((entry.weight || 0).toFixed(2) + ' kg', innerX + 754, ry + (rowH - 4) * 0.5 + 0.5);

        // Value (coins)
        setFont(ctx, 18.5, '900');
        ctx.fillStyle = '#ffdc78';
        ctx.fillText(formatCoins(entry.value), innerX + 876, ry + (rowH - 4) * 0.5 + 0.5);

        // Sold / Creel pill
        var sold = !!entry.sold;
        fillRoundRect(
          ctx,
          innerX + 902,
          ry + 8,
          84,
          24,
          12,
          sold ? 'rgba(99, 226, 173, 0.22)' : 'rgba(103, 217, 206, 0.24)',
          sold ? '#73ebb8' : '#7ae6dc',
          1.2
        );
        setFont(ctx, 13, '800');
        ctx.fillStyle = sold ? '#b4fce0' : '#b8f8f4';
        ctx.textAlign = 'center';
        ctx.fillText(sold ? 'SOLD' : 'CREEL', innerX + 944, ry + 20.5);
      }
    }

    // Footer status line
    setFont(ctx, 14, '700');
    ctx.fillStyle = '#b6d8dc';
    ctx.textAlign = 'left';
    var countNote = ordered.length > maxVisible
      ? ('Showing latest ' + maxVisible + ' of ' + ordered.length + " catches today")
      : (ordered.length + ' ' + (ordered.length === 1 ? 'catch' : 'catches') + ' logged today');
    ctx.fillText(countNote, innerX + 4, py + ph - 18);

    ctx.textAlign = 'right';
    ctx.fillText('[S] Sell Creel   ·   [B] Tackle Shop   ·   [L / ESC] Close', innerX + innerW - 4, py + ph - 18);

    ctx.restore();
  }

  // ---- Shop + Field Guide (Dex) Panel: MC.Hud.drawShop(ctx, state, t, uiOpts) ----

  function drawShop(ctx, state, t, uiOpts) {
    if (!ctx) return;
    var W = MC.W || 1280;
    var H = MC.H || 720;
    var ui = MC.PALETTE.ui;
    var coins = (state && state.coins) || 0;
    var creelCount = (state && state.inventory) ? state.inventory.length : 0;
    var creelVal = (state && state.creelValue) || 0;
    var ownedBaits = (state && state.ownedBaits) || ['worm'];
    var ownedRods = (state && state.ownedRods) || ['bamboo'];
    var activeBait = (state && state.baitId) || 'worm';
    var activeRod = (state && state.rodId) || 'bamboo';
    var dex = (state && state.dex) || {};

    var pw = 1112;
    var ph = 570;
    var px = (W - pw) * 0.5;
    var py = 74;
    var innerX = px + 28;
    var innerW = pw - 56; // 1056 exact

    ctx.save();
    drawModalBackdrop(ctx, W, H);
    fillRoundRect(ctx, px, py, pw, ph, 18, 'rgba(6, 19, 28, 0.96)', 'rgba(138, 212, 210, 0.48)', 2);

    // Header Row: Title, Coins Balance, Sell Button, Close Button
    setFont(ctx, 26, '900');
    ctx.fillStyle = '#f2fbfa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Tackle Shop & Field Guide', innerX, py + 30);

    var closeW = 94;
    var closeX = innerX + innerW - closeW;
    var hdrY = py + 12;
    var hdrH = 36;
    drawCloseButton(ctx, closeX, hdrY, closeW, hdrH, 'B / ESC');

    var sellW = 196;
    var sellX = closeX - 10 - sellW;
    fillRoundRect(
      ctx,
      sellX,
      hdrY,
      sellW,
      hdrH,
      9,
      creelCount > 0 ? 'rgba(99, 226, 173, 0.24)' : 'rgba(16, 36, 48, 0.72)',
      creelCount > 0 ? '#63e2ad' : 'rgba(138, 212, 210, 0.22)',
      1.4
    );
    setFont(ctx, 14, '800');
    ctx.fillStyle = creelCount > 0 ? '#a8f8d8' : '#7ba0a4';
    ctx.textAlign = 'center';
    ctx.fillText(
      creelCount > 0 ? ('[S] Sell Creel +' + formatCoins(creelVal)) : 'Creel Empty',
      sellX + sellW * 0.5,
      hdrY + hdrH * 0.5 + 0.5
    );
    if (creelCount > 0) {
      addHitRegion(sellX, hdrY, sellW, hdrH, 'sell_all');
    }

    // Big Coins Pill
    var coinW = 166;
    var coinX = sellX - 12 - coinW;
    fillRoundRect(ctx, coinX, hdrY, coinW, hdrH, 9, 'rgba(38, 30, 12, 0.92)', '#ffd36b', 1.6);
    drawCoinIcon(ctx, coinX + 22, hdrY + hdrH * 0.5, 9.5);
    setFont(ctx, 20, '900');
    ctx.fillStyle = ui.gold;
    ctx.textAlign = 'left';
    ctx.fillText(formatCoins(coins), coinX + 40, hdrY + hdrH * 0.5 + 1);

    // ---- SECTION 1: BAITS (4 Cards) ----
    var baitLabelY = py + 62;
    setFont(ctx, 15, '900');
    ctx.fillStyle = '#7ceae0';
    ctx.textAlign = 'left';
    ctx.fillText('BAITS  (Faster Bites & Rarity Odds)', innerX, baitLabelY);

    var cardGap = 12;
    var cardW = (innerW - cardGap * 3) / 4; // 255px each
    var baitCardY = baitLabelY + 12;
    var baitCardH = 118;

    for (var b = 0; b < MC.BAITS.length; b++) {
      var bait = MC.BAITS[b];
      var bx = innerX + b * (cardW + cardGap);
      var bOwned = ownedBaits.indexOf(bait.id) !== -1;
      var bEquipped = activeBait === bait.id;
      var bCanBuy = coins >= bait.price;

      var bFill = bEquipped ? 'rgba(20, 62, 72, 0.96)' : 'rgba(11, 30, 42, 0.94)';
      var bBorder = bEquipped
        ? '#78ece2'
        : (bOwned ? 'rgba(150, 224, 222, 0.52)' : (bCanBuy ? 'rgba(255, 214, 112, 0.62)' : 'rgba(148, 216, 216, 0.28)'));

      fillRoundRect(ctx, bx, baitCardY, cardW, baitCardH, 12, bFill, bBorder, bEquipped ? 2.4 : 1.4);

      // Icon + Name + Hotkey [1]-[4]
      drawBaitMiniIcon(ctx, bx + 22, baitCardY + 22, bait.id);
      setFont(ctx, 17, '900');
      ctx.fillStyle = '#f5fcfb';
      ctx.textAlign = 'left';
      ctx.fillText(bait.name, bx + 40, baitCardY + 22);

      fillRoundRect(ctx, bx + cardW - 29, baitCardY + 10, 20, 20, 5, 'rgba(6, 18, 26, 0.90)', 'rgba(176, 234, 232, 0.52)', 1.1);
      setFont(ctx, 12, '800');
      ctx.fillStyle = '#ffe07d';
      ctx.textAlign = 'center';
      ctx.fillText(String(b + 1), bx + cardW - 19, baitCardY + 20.5);
      ctx.textAlign = 'left';

      // Stats pill line
      var rareMult = (bait.rarityBoost && bait.rarityBoost.rare) ? bait.rarityBoost.rare : 1;
      setFont(ctx, 13, '800');
      ctx.fillStyle = '#a4ebe6';
      ctx.fillText(
        'Bite ' + bait.biteSpeed.toFixed(2) + 'x  ·  Rare ' + rareMult.toFixed(1) + 'x',
        bx + 14,
        baitCardY + 42
      );

      // Short desc
      setFont(ctx, 13, '600');
      ctx.fillStyle = '#d4ebed';
      ctx.textBaseline = 'top';
      drawWrappedText(ctx, bait.desc, bx + 14, baitCardY + 53, cardW - 28, 14.5, 2);
      ctx.textBaseline = 'middle';

      // Bottom price / owned / equipped action strip
      drawShopStatusPill(
        ctx,
        bx + 12,
        baitCardY + baitCardH - 30,
        cardW - 24,
        24,
        bEquipped,
        bOwned,
        bait.price,
        bCanBuy
      );
      addHitRegion(bx, baitCardY, cardW, baitCardH, 'buy_bait', bait.id);
    }

    // ---- SECTION 2: RODS (4 Cards) ----
    var rodLabelY = baitCardY + baitCardH + 16;
    setFont(ctx, 15, '900');
    ctx.fillStyle = '#ffdc78';
    ctx.textAlign = 'left';
    ctx.fillText('RODS  (Cast Reach, Line Control & Bite Window)', innerX, rodLabelY);

    var rodCardY = rodLabelY + 12;
    var rodCardH = 120;

    for (var r = 0; r < MC.RODS.length; r++) {
      var rod = MC.RODS[r];
      var rx = innerX + r * (cardW + cardGap);
      var rOwned = ownedRods.indexOf(rod.id) !== -1;
      var rEquipped = activeRod === rod.id;
      var rCanBuy = coins >= rod.price;

      var rFill = rEquipped ? 'rgba(20, 62, 72, 0.96)' : 'rgba(11, 30, 42, 0.94)';
      var rBorder = rEquipped
        ? '#78ece2'
        : (rOwned ? 'rgba(150, 224, 222, 0.52)' : (rCanBuy ? 'rgba(255, 214, 112, 0.62)' : 'rgba(148, 216, 216, 0.28)'));

      fillRoundRect(ctx, rx, rodCardY, cardW, rodCardH, 12, rFill, rBorder, rEquipped ? 2.4 : 1.4);

      drawRodMiniIcon(ctx, rx + 22, rodCardY + 22, rod.id);
      setFont(ctx, 16.5, '900');
      ctx.fillStyle = '#f5fcfb';
      ctx.textAlign = 'left';
      ctx.fillText(rod.name, rx + 40, rodCardY + 22);

      fillRoundRect(ctx, rx + cardW - 29, rodCardY + 10, 20, 20, 5, 'rgba(6, 18, 26, 0.90)', 'rgba(255, 216, 114, 0.56)', 1.1);
      setFont(ctx, 12, '800');
      ctx.fillStyle = '#ffe07d';
      ctx.textAlign = 'center';
      ctx.fillText(String(r + 5), rx + cardW - 19, rodCardY + 20.5);
      ctx.textAlign = 'left';

      // Stats line
      setFont(ctx, 13, '800');
      ctx.fillStyle = '#fce08c';
      ctx.fillText(
        'Power ' + rod.power.toFixed(2) + 'x  ·  Reach ' + Math.round(rod.maxReach * 100) + '%',
        rx + 14,
        rodCardY + 43
      );

      // Desc
      setFont(ctx, 13, '600');
      ctx.fillStyle = '#d4ebed';
      ctx.textBaseline = 'top';
      drawWrappedText(ctx, rod.desc, rx + 14, rodCardY + 54, cardW - 28, 14.5, 2);
      ctx.textBaseline = 'middle';

      drawShopStatusPill(
        ctx,
        rx + 12,
        rodCardY + rodCardH - 30,
        cardW - 24,
        24,
        rEquipped,
        rOwned,
        rod.price,
        rCanBuy
      );
      addHitRegion(rx, rodCardY, cardW, rodCardH, 'buy_rod', rod.id);
    }

    // ---- SECTION 3: SPECIES FIELD GUIDE (DEX 8×2 GRID) ----
    var dexLabelY = rodCardY + rodCardH + 20;
    var discoveredCount = Object.keys(dex).length;
    setFont(ctx, 15, '900');
    ctx.fillStyle = '#8ccbff';
    ctx.textAlign = 'left';
    ctx.fillText('SPECIES DEX  (' + discoveredCount + ' / ' + MC.FISH.length + ' Discovered)', innerX, dexLabelY);

    // Rarity legend dots on right of Dex header
    var legOrder = ['legendary', 'rare', 'uncommon', 'common'];
    var legX = innerX + innerW;
    setFont(ctx, 13, '800');
    for (var l = 0; l < legOrder.length; l++) {
      var lm = getRarityMeta(legOrder[l]);
      var lw = ctx.measureText(lm.label).width;
      legX -= lw;
      ctx.fillStyle = lm.color;
      ctx.textAlign = 'left';
      ctx.fillText(lm.label, legX, dexLabelY);
      legX -= 12;
      ctx.beginPath();
      ctx.arc(legX, dexLabelY, 4.5, 0, TWO_PI);
      ctx.fill();
      legX -= 16;
    }

    var dexGridY = dexLabelY + 12;
    var cols = 8;
    var dexGap = 8;
    var cellW = (innerW - dexGap * (cols - 1)) / cols; // 125px exact
    var cellH = 74;

    for (var f = 0; f < MC.FISH.length; f++) {
      var sp = MC.FISH[f];
      var col = f % cols;
      var row = Math.floor(f / cols);
      var dx = innerX + col * (cellW + dexGap);
      var dy = dexGridY + row * (cellH + dexGap);
      var entry = dex[sp.id];
      var rar = getRarityMeta(sp.rarity);

      if (entry) {
        fillRoundRect(ctx, dx, dy, cellW, cellH, 9, 'rgba(13, 38, 52, 0.96)', rar.color, 1.8);
        // Rarity corner pip
        ctx.fillStyle = rar.color;
        ctx.beginPath();
        ctx.arc(dx + cellW - 9, dy + 9, 3.8, 0, TWO_PI);
        ctx.fill();

        drawFishPreview(ctx, dx + cellW * 0.5, dy + 25, 36, sp, false, 0);

        setFont(ctx, 12.5, '800');
        ctx.fillStyle = '#f4fcfb';
        ctx.textAlign = 'center';
        ctx.fillText(truncateText(ctx, sp.name, cellW - 8), dx + cellW * 0.5, dy + 50);

        setFont(ctx, 11.5, '700');
        ctx.fillStyle = '#ffdc7d';
        ctx.fillText(
          (entry.bestWeight || 0).toFixed(1) + 'kg · ×' + (entry.count || 1),
          dx + cellW * 0.5,
          dy + 64
        );
      } else {
        fillRoundRect(ctx, dx, dy, cellW, cellH, 9, 'rgba(9, 25, 36, 0.90)', 'rgba(148, 220, 220, 0.28)', 1.1);
        // Mysterious dark fish silhouette
        drawFishPreview(ctx, dx + cellW * 0.5, dy + 24, 32, {
          color: '#26485c',
          belly: '#1e3b4c',
          accent: '#345f75',
          shape: sp.shape,
          id: sp.id
        }, false, 0);

        setFont(ctx, 13, '800');
        ctx.fillStyle = '#9fc3c9';
        ctx.textAlign = 'center';
        ctx.fillText('???', dx + cellW * 0.5, dy + 49);

        // Helpful habitat hint (depth · time)
        var tHint = sp.timePref === 'any' ? 'Any' : (sp.timePref.charAt(0).toUpperCase() + sp.timePref.slice(1));
        var dHint = sp.depth.charAt(0).toUpperCase() + sp.depth.slice(1);
        setFont(ctx, 11.5, '700');
        ctx.fillStyle = '#95bcc2';
        ctx.fillText(dHint + ' · ' + tHint, dx + cellW * 0.5, dy + 63);
      }
    }

    // Footer hint line
    setFont(ctx, 14, '700');
    ctx.fillStyle = '#b6d8dc';
    ctx.textAlign = 'left';
    ctx.fillText('[1-4] Baits  ·  [5-8] Rods  ·  Click any card to Buy or Equip', innerX + 2, py + ph - 16);
    ctx.textAlign = 'right';
    ctx.fillText('[S] Sell Creel   ·   [L] Catch Log   ·   [B / ESC] Close', innerX + innerW - 2, py + ph - 16);

    ctx.restore();
  }

  function truncateText(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    var s = text;
    while (s.length > 3 && ctx.measureText(s + '…').width > maxW) {
      s = s.slice(0, -1);
    }
    return s + '…';
  }

  function drawShopStatusPill(ctx, x, y, w, h, isEquipped, isOwned, price, canBuy) {
    var fill, stroke, textColor, label;
    if (isEquipped) {
      fill = 'rgba(103, 217, 206, 0.30)';
      stroke = '#78ece2';
      textColor = '#bcfff8';
      label = '✓ EQUIPPED';
    } else if (isOwned) {
      fill = 'rgba(114, 190, 255, 0.24)';
      stroke = '#88c9ff';
      textColor = '#daf0ff';
      label = 'OWNED · EQUIP';
    } else if (canBuy) {
      fill = 'rgba(255, 211, 107, 0.28)';
      stroke = '#ffdc78';
      textColor = '#ffefb3';
      label = formatCoins(price) + ' · BUY';
    } else {
      fill = 'rgba(30, 42, 54, 0.92)';
      stroke = 'rgba(244, 134, 118, 0.60)';
      textColor = '#f0b8b2';
      label = formatCoins(price) + ' · LOCKED';
    }

    fillRoundRect(ctx, x, y, w, h, 7, fill, stroke, 1.3);
    setFont(ctx, 13.5, '900');
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  }

  // ---- Main HUD Entrypoint ----

  function resolveActivePanel(state, uiOpts) {
    if (uiOpts && uiOpts.panel) return uiOpts.panel;
    if (!state) return null;
    if (state.panel) return state.panel;
    if (state.activePanel) return state.activePanel;
    if (state.openPanel) return state.openPanel;
    if (state.ui && state.ui.panel) return state.ui.panel;
    return null;
  }

  function draw(ctx, state, t, uiOpts) {
    if (!ctx) return;
    var time = (typeof t === 'number' && !isNaN(t)) ? t : ((state && state.elapsed) || 0);
    var activePanel = resolveActivePanel(state, uiOpts);

    clearHitRegions();

    ctx.save();
    // Persistent chrome: Top Bar & Bottom Bar
    drawTopBar(ctx, state, time, activePanel);
    drawBottomBar(ctx, state);

    // Gameplay overlays (only when no modal covers screen)
    if (!activePanel) {
      drawToastMessage(ctx, state);
      drawPowerMeter(ctx, state, time);
      drawWaitingChip(ctx, state, time);
      drawBitePrompt(ctx, state, time);
      drawReelingHud(ctx, state, time);
      drawCaughtCard(ctx, state, time);
      drawOutcomeToastCard(ctx, state);
    } else if (activePanel === 'log') {
      drawLog(ctx, state, time, uiOpts);
    } else if (activePanel === 'shop' || activePanel === 'dex') {
      drawShop(ctx, state, time, uiOpts);
    }

    ctx.restore();
  }

  MC.Hud = {
    draw: draw,
    drawLog: drawLog,
    drawShop: drawShop,
    hitTest: hitTest,
    getHitRegions: getHitRegions,
    getDayStats: getDayStats
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
