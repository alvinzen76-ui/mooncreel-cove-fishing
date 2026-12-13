/* Mooncreel Cove — Mouse, Touch & Keyboard Input Controller */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});

  function getActivePanel(state) {
    if (!state) return null;
    if (state.panel) return state.panel;
    if (state.activePanel) return state.activePanel;
    if (state.openPanel) return state.openPanel;
    if (state.ui && state.ui.panel) return state.ui.panel;
    return null;
  }

  function setActivePanel(state, panel) {
    if (!state) return;
    state.panel = panel || null;
    state.activePanel = panel || null;
    if (!state.ui) state.ui = { panel: null, logScroll: 0 };
    state.ui.panel = panel || null;
    if (panel === 'log') state.ui.logScroll = 0;
  }

  function isEditableTarget(target) {
    if (!target || !target.tagName) return false;
    var tag = target.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target.isContentEditable;
  }

  function mapClientToCanvas(canvas, clientX, clientY) {
    var W = MC.W || 1280;
    var H = MC.H || 720;
    if (!canvas || typeof canvas.getBoundingClientRect !== 'function') {
      return { x: clientX || 0, y: clientY || 0 };
    }
    var rect = canvas.getBoundingClientRect();
    var rw = rect.width || W;
    var rh = rect.height || H;
    return {
      x: ((clientX - rect.left) / rw) * W,
      y: ((clientY - rect.top) / rh) * H
    };
  }

  function attach(canvas, state, callbacks) {
    var cb = callbacks || {};
    var win = root;

    // Raw hardware state
    var mouseDown = false;
    var spaceDown = false;
    var arrowRightDown = false;
    var arrowLeftDown = false;
    var keyADown = false;
    var keyDDown = false;
    var suppressChargeUntilRelease = false;
    var pendingActionPress = false;
    var activePointerId = null;

    // Exposed polled input state object
    var input = {
      chargeHeld: false,
      actionPressed: false,
      reelHeld: false,
      easeHeld: false,
      left: false,
      right: false,
      mouseHeld: false,
      spaceHeld: false,
      pointerX: 0,
      pointerY: 0,
      poll: null,
      consumeFrame: null,
      reset: null,
      detach: null
    };

    function notifyInteraction() {
      if (typeof cb.onInteract === 'function') {
        cb.onInteract();
      } else if (MC.Audio && typeof MC.Audio.unlock === 'function') {
        MC.Audio.unlock();
      }
    }

    function syncInput() {
      var panelOpen = !!getActivePanel(state);
      var allowWorld = !panelOpen;
      var holdAction = allowWorld && !suppressChargeUntilRelease && (mouseDown || spaceDown);

      input.mouseHeld = mouseDown;
      input.spaceHeld = spaceDown;
      input.easeHeld = allowWorld && arrowLeftDown;
      input.chargeHeld = holdAction;
      // Hold mouse/Space or ArrowRight to reel; holding ArrowLeft eases off the line
      input.reelHeld = allowWorld && !arrowLeftDown && !suppressChargeUntilRelease && (mouseDown || spaceDown || arrowRightDown);
      input.left = allowWorld && (arrowLeftDown || keyADown);
      input.right = allowWorld && (arrowRightDown || keyDDown);
      input.actionPressed = allowWorld && pendingActionPress;
      return input;
    }

    function clearHeldWorldInputs() {
      mouseDown = false;
      spaceDown = false;
      arrowRightDown = false;
      arrowLeftDown = false;
      keyADown = false;
      keyDDown = false;
      pendingActionPress = false;
      suppressChargeUntilRelease = false;
      activePointerId = null;
      syncInput();
    }

    // ---- Callback dispatchers with sensible engine fallbacks ----

    function doToggleLog() {
      if (typeof cb.toggleLog === 'function') {
        cb.toggleLog();
      } else {
        setActivePanel(state, getActivePanel(state) === 'log' ? null : 'log');
      }
      pendingActionPress = false;
      syncInput();
    }

    function doToggleShop() {
      if (typeof cb.toggleShop === 'function') {
        cb.toggleShop();
      } else {
        setActivePanel(state, getActivePanel(state) === 'shop' ? null : 'shop');
      }
      pendingActionPress = false;
      syncInput();
    }

    function doClosePanels() {
      if (typeof cb.closePanels === 'function') {
        cb.closePanels();
      } else {
        setActivePanel(state, null);
      }
      pendingActionPress = false;
      syncInput();
    }

    function doSellAll() {
      if (typeof cb.sellAll === 'function') {
        cb.sellAll();
      } else if (MC.Engine && typeof MC.Engine.sellAll === 'function') {
        var res = MC.Engine.sellAll(state);
        if (res && res.ok && MC.Audio && typeof MC.Audio.playCoin === 'function') {
          MC.Audio.playCoin(res.soldCount);
        }
      }
    }

    function doBuyBait(baitId) {
      if (!baitId) return;
      if (typeof cb.buyBait === 'function') {
        cb.buyBait(baitId);
      } else if (MC.Engine && typeof MC.Engine.buyBait === 'function') {
        MC.Engine.buyBait(state, baitId);
      }
    }

    function doBuyRod(rodId) {
      if (!rodId) return;
      if (typeof cb.buyRod === 'function') {
        cb.buyRod(rodId);
      } else if (MC.Engine && typeof MC.Engine.buyRod === 'function') {
        MC.Engine.buyRod(state, rodId);
      }
    }

    function doDismissCard() {
      if (typeof cb.dismissCard === 'function') {
        cb.dismissCard();
      } else if (MC.Engine && typeof MC.Engine.dismissCard === 'function') {
        MC.Engine.dismissCard(state);
      }
    }

    function doResetDayOrCast() {
      if (typeof cb.resetDayOrCast === 'function') {
        cb.resetDayOrCast();
      } else if (typeof cb.onReset === 'function') {
        cb.onReset();
      } else if (state && MC.Engine) {
        if (state.phase && state.phase !== 'idle') {
          MC.Engine.dismissCard(state);
          state.message = { text: 'Cast reset. Press R again for a new day.', tone: 'info', timer: 2.5 };
        } else {
          MC.Engine.setTimeOfDay(state, 0.06, (state.day || 1) + 1);
          state.ripples = [];
          setActivePanel(state, null);
          state.message = { text: 'Day ' + state.day + ' — Dawn breaks over Mooncreel Cove.', tone: 'info', timer: 3.0 };
        }
      }
      pendingActionPress = false;
      syncInput();
    }

    function doToggleMute() {
      if (typeof cb.toggleMute === 'function') {
        cb.toggleMute();
      } else if (MC.Audio && typeof MC.Audio.toggleMute === 'function') {
        var nowMuted = MC.Audio.toggleMute();
        if (state) state.muted = nowMuted;
      }
    }

    function handleHudHit(hit) {
      if (!hit) return false;
      if (hit.type === 'toggle_log') {
        doToggleLog();
        return true;
      }
      if (hit.type === 'toggle_shop') {
        doToggleShop();
        return true;
      }
      if (hit.type === 'close_panel') {
        doClosePanels();
        return true;
      }
      if (hit.type === 'sell_all') {
        doSellAll();
        return true;
      }
      if (hit.type === 'buy_bait') {
        doBuyBait(hit.id);
        return true;
      }
      if (hit.type === 'buy_rod') {
        doBuyRod(hit.id);
        return true;
      }
      if (hit.type === 'dismiss_card') {
        doDismissCard();
        return true;
      }
      return false;
    }

    // ---- Keyboard Listeners ----

    function onKeyDown(e) {
      if (isEditableTarget(e.target)) return;
      var code = e.code || '';
      var key = (e.key || '').toLowerCase();

      // Always prevent default page scroll on Space and Arrow keys
      if (
        code === 'Space' || key === ' ' ||
        code === 'ArrowLeft' || code === 'ArrowRight' ||
        code === 'ArrowUp' || code === 'ArrowDown'
      ) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }

      notifyInteraction();

      // Mute toggle (M)
      if (!e.repeat && (key === 'm' || code === 'KeyM')) {
        doToggleMute();
        return;
      }

      // Close panels (Esc)
      if (!e.repeat && (key === 'escape' || code === 'Escape')) {
        if (getActivePanel(state)) {
          doClosePanels();
        } else if (state && (state.phase === 'caught' || state.phase === 'escaped' || state.phase === 'snapped')) {
          doDismissCard();
        }
        return;
      }

      // Log toggle (L)
      if (!e.repeat && (key === 'l' || code === 'KeyL')) {
        doToggleLog();
        return;
      }

      // Shop toggle (B)
      if (!e.repeat && (key === 'b' || code === 'KeyB')) {
        doToggleShop();
        return;
      }

      // Sell all in Log or Shop (S); also allow E as convenient creel-sell alias
      var panel = getActivePanel(state);
      if (!e.repeat && (key === 's' || code === 'KeyS')) {
        if (panel === 'log' || panel === 'shop' || panel === 'dex') {
          doSellAll();
        }
        return;
      }
      if (!e.repeat && (key === 'e' || code === 'KeyE')) {
        if (panel === 'log' || panel === 'shop' || panel === 'dex' || (state && state.inventory && state.inventory.length > 0)) {
          doSellAll();
        }
        return;
      }

      // Number keys 1-4 buy/select baits in shop; 5-8 buy/select rods in shop
      if (!e.repeat && (panel === 'shop' || panel === 'dex')) {
        var digit = -1;
        if (key >= '1' && key <= '8') {
          digit = parseInt(key, 10);
        } else if (code.indexOf('Digit') === 0 && code.length === 6) {
          digit = parseInt(code.charAt(5), 10);
        }
        if (digit >= 1 && digit <= 4 && MC.BAITS && MC.BAITS[digit - 1]) {
          doBuyBait(MC.BAITS[digit - 1].id);
          return;
        }
        if (digit >= 5 && digit <= 8 && MC.RODS && MC.RODS[digit - 5]) {
          doBuyRod(MC.RODS[digit - 5].id);
          return;
        }
      }

      // New day / reset cast (R)
      if (!e.repeat && (key === 'r' || code === 'KeyR')) {
        doResetDayOrCast();
        return;
      }

      // Log scroll with ArrowUp/ArrowDown while Log is open
      if (panel === 'log' && state && state.ui) {
        if (code === 'ArrowDown') {
          state.ui.logScroll = (state.ui.logScroll || 0) + 1;
          return;
        }
        if (code === 'ArrowUp') {
          state.ui.logScroll = Math.max(0, (state.ui.logScroll || 0) - 1);
          return;
        }
      }

      // World gameplay controls: Space, ArrowRight (reel), ArrowLeft (ease), A/D (steer)
      if (code === 'Space' || key === ' ') {
        if (!panel) {
          if (!e.repeat) {
            if (state && (state.phase === 'caught' || state.phase === 'escaped' || state.phase === 'snapped')) {
              pendingActionPress = true;
              suppressChargeUntilRelease = true;
            } else {
              pendingActionPress = true;
            }
          }
          spaceDown = true;
        }
        syncInput();
        return;
      }

      if (code === 'ArrowRight') {
        arrowRightDown = true;
        syncInput();
        return;
      }

      if (code === 'ArrowLeft') {
        arrowLeftDown = true;
        syncInput();
        return;
      }

      if (key === 'a' || code === 'KeyA') {
        keyADown = true;
        syncInput();
        return;
      }

      if (key === 'd' || code === 'KeyD') {
        keyDDown = true;
        syncInput();
      }
    }

    function onKeyUp(e) {
      var code = e.code || '';
      var key = (e.key || '').toLowerCase();

      if (code === 'Space' || key === ' ') {
        spaceDown = false;
        if (!mouseDown) suppressChargeUntilRelease = false;
      } else if (code === 'ArrowRight') {
        arrowRightDown = false;
      } else if (code === 'ArrowLeft') {
        arrowLeftDown = false;
      } else if (key === 'a' || code === 'KeyA') {
        keyADown = false;
      } else if (key === 'd' || code === 'KeyD') {
        keyDDown = false;
      }
      syncInput();
    }

    // ---- Pointer / Mouse Listeners ----

    function onPointerDown(e) {
      // Only handle primary button for mouse pointers
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      notifyInteraction();
      if (canvas && typeof canvas.focus === 'function') {
        try { canvas.focus({ preventScroll: true }); } catch (err) {
          try { canvas.focus(); } catch (err2) {}
        }
      }

      var pt = mapClientToCanvas(canvas, e.clientX, e.clientY);
      input.pointerX = pt.x;
      input.pointerY = pt.y;

      // Check HUD interactive regions first (Log/Shop buttons, Shop cards, Sell, Close, Card dismiss)
      if (MC.Hud && typeof MC.Hud.hitTest === 'function') {
        var hit = MC.Hud.hitTest(pt.x, pt.y);
        if (hit && handleHudHit(hit)) {
          suppressChargeUntilRelease = true;
          mouseDown = true;
          activePointerId = e.pointerId !== undefined ? e.pointerId : null;
          syncInput();
          return;
        }
      }

      // Ignore world clicks while a modal panel is open
      if (getActivePanel(state)) {
        suppressChargeUntilRelease = true;
        syncInput();
        return;
      }

      mouseDown = true;
      activePointerId = e.pointerId !== undefined ? e.pointerId : null;

      if (state && (state.phase === 'caught' || state.phase === 'escaped' || state.phase === 'snapped')) {
        pendingActionPress = true;
        suppressChargeUntilRelease = true;
      } else {
        pendingActionPress = true;
      }

      if (canvas && typeof canvas.setPointerCapture === 'function' && e.pointerId !== undefined) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }

      syncInput();
    }

    function onPointerMove(e) {
      var pt = mapClientToCanvas(canvas, e.clientX, e.clientY);
      input.pointerX = pt.x;
      input.pointerY = pt.y;

      if (canvas && canvas.style && MC.Hud && typeof MC.Hud.hitTest === 'function') {
        var hit = MC.Hud.hitTest(pt.x, pt.y);
        canvas.style.cursor = hit ? 'pointer' : (getActivePanel(state) ? 'default' : 'crosshair');
      }
    }

    function onPointerUp(e) {
      if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
        return;
      }
      mouseDown = false;
      activePointerId = null;
      if (!spaceDown) {
        suppressChargeUntilRelease = false;
      }
      syncInput();
    }

    function onWheel(e) {
      if (getActivePanel(state) !== 'log' || !state) return;
      if (!state.ui) state.ui = { panel: 'log', logScroll: 0 };
      if (typeof e.preventDefault === 'function') e.preventDefault();
      var delta = e.deltaY > 0 ? 1 : (e.deltaY < 0 ? -1 : 0);
      state.ui.logScroll = Math.max(0, (state.ui.logScroll || 0) + delta);
    }

    function onBlur() {
      clearHeldWorldInputs();
    }

    // Bind listeners safely (works in DOM and degrades cleanly if mocked)
    var usePointer = typeof win.PointerEvent !== 'undefined';
    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('keydown', onKeyDown, { passive: false });
      win.addEventListener('keyup', onKeyUp);
      win.addEventListener('blur', onBlur);
      if (usePointer) {
        win.addEventListener('pointerup', onPointerUp);
        win.addEventListener('pointercancel', onPointerUp);
      } else {
        win.addEventListener('mouseup', onPointerUp);
        win.addEventListener('touchend', onPointerUp);
      }
    }

    if (canvas && typeof canvas.addEventListener === 'function') {
      if (usePointer) {
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
      } else {
        canvas.addEventListener('mousedown', onPointerDown);
        canvas.addEventListener('mousemove', onPointerMove);
        canvas.addEventListener('touchstart', function (te) {
          if (te.touches && te.touches[0]) {
            if (typeof te.preventDefault === 'function') te.preventDefault();
            onPointerDown({
              pointerType: 'touch',
              button: 0,
              clientX: te.touches[0].clientX,
              clientY: te.touches[0].clientY
            });
          }
        }, { passive: false });
      }
      canvas.addEventListener('wheel', onWheel, { passive: false });
    }

    input.poll = function poll() {
      return syncInput();
    };

    input.consumeFrame = function consumeFrame() {
      pendingActionPress = false;
      input.actionPressed = false;
    };

    input.reset = clearHeldWorldInputs;

    input.detach = function detach() {
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('keydown', onKeyDown);
        win.removeEventListener('keyup', onKeyUp);
        win.removeEventListener('blur', onBlur);
        if (usePointer) {
          win.removeEventListener('pointerup', onPointerUp);
          win.removeEventListener('pointercancel', onPointerUp);
        } else {
          win.removeEventListener('mouseup', onPointerUp);
          win.removeEventListener('touchend', onPointerUp);
        }
      }
      if (canvas && typeof canvas.removeEventListener === 'function') {
        if (usePointer) {
          canvas.removeEventListener('pointerdown', onPointerDown);
          canvas.removeEventListener('pointermove', onPointerMove);
        } else {
          canvas.removeEventListener('mousedown', onPointerDown);
          canvas.removeEventListener('mousemove', onPointerMove);
        }
        canvas.removeEventListener('wheel', onWheel);
      }
      clearHeldWorldInputs();
    };

    syncInput();
    MC.Input.current = input;
    return input;
  }

  MC.Input = {
    attach: attach,
    current: null
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
