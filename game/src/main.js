/* Mooncreel Cove — Main Entrypoint, Query Parser, Shot Mode, rAF Loop & Audio Hooks */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});

  function hashStringToUint32(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function parseSeedValue(raw) {
    if (raw === null || raw === undefined || raw === '') {
      return MC.DEFAULT_SEED || 20261213;
    }
    var trimmed = String(raw).trim();
    if (/^-?\d+$/.test(trimmed)) {
      return (parseInt(trimmed, 10) >>> 0);
    }
    return hashStringToUint32(trimmed);
  }

  function parseQuery(searchStr) {
    var result = { shot: null, seed: MC.DEFAULT_SEED || 20261213 };
    var raw = typeof searchStr === 'string'
      ? searchStr
      : ((root.location && root.location.search) || '');
    if (!raw) return result;

    if (typeof root.URLSearchParams === 'function') {
      try {
        var sp = new root.URLSearchParams(raw);
        var shotParam = sp.get('shot');
        var seedParam = sp.get('seed');
        if (shotParam && shotParam.trim()) {
          result.shot = shotParam.trim().toLowerCase();
        }
        if (seedParam !== null && seedParam !== '') {
          result.seed = parseSeedValue(seedParam);
        }
        return result;
      } catch (e) {}
    }

    var clean = raw.charAt(0) === '?' ? raw.slice(1) : raw;
    var pairs = clean.split('&');
    for (var i = 0; i < pairs.length; i++) {
      var eq = pairs[i].indexOf('=');
      if (eq === -1) continue;
      var k = decodeURIComponent(pairs[i].slice(0, eq)).trim().toLowerCase();
      var v = decodeURIComponent(pairs[i].slice(eq + 1)).trim();
      if (k === 'shot' && v) {
        result.shot = v.toLowerCase();
      } else if (k === 'seed' && v) {
        result.seed = parseSeedValue(v);
      }
    }
    return result;
  }

  function setPanel(state, panel) {
    state.panel = panel || null;
    state.activePanel = panel || null;
    if (!state.ui) state.ui = { panel: null, logScroll: 0 };
    state.ui.panel = panel || null;
    if (panel === 'log') state.ui.logScroll = 0;
  }

  function drawScene(ctx, state, t) {
    if (MC.Render && typeof MC.Render.draw === 'function') {
      MC.Render.draw(ctx, state, t);
    }
    if (MC.Hud && typeof MC.Hud.draw === 'function') {
      MC.Hud.draw(ctx, state, t, {
        panel: state.panel,
        logScroll: state.ui ? state.ui.logScroll : 0
      });
    }
  }

  function boot() {
    if (typeof document === 'undefined') return null;

    var canvas = document.getElementById('game') || document.querySelector('canvas');
    if (!canvas) return null;

    canvas.width = MC.W || 1280;
    canvas.height = MC.H || 720;

    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var params = parseQuery();
    var state = MC.Engine.createState(params.seed);
    state.panel = null;
    state.activePanel = null;
    state.ui = { panel: null, logScroll: 0 };
    state.muted = false;

    // ---- Deterministic Screenshot Mode (?shot=cover|catch|log|shop) ----
    if (params.shot && MC.Shots && typeof MC.Shots.setup === 'function') {
      var shotInfo = MC.Shots.setup(state, params.shot, params.seed);
      var fixedT = (shotInfo && typeof shotInfo.t === 'number')
        ? shotInfo.t
        : (typeof state.frozenTime === 'number' ? state.frozenTime : 5.0);

      var renderShot = function renderShot() {
        state.elapsed = fixedT;
        if (MC.Render && typeof MC.Render.resetEffects === 'function') {
          MC.Render.resetEffects();
        }
        drawScene(ctx, state, fixedT);
      };

      // Synchronous deterministic render + single paint confirmation at exact fixed t
      renderShot();
      if (typeof root.requestAnimationFrame === 'function') {
        root.requestAnimationFrame(function () {
          renderShot();
        });
      }
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready.then(function () {
          renderShot();
        });
      }

      MC.game = {
        canvas: canvas,
        ctx: ctx,
        state: state,
        shot: shotInfo ? shotInfo.shot : params.shot,
        fixedT: fixedT,
        render: renderShot
      };
      return MC.game;
    }

    // ---- Live Interactive Mode ----
    var audio = MC.Audio || {};
    var reelClickTimer = 0;
    var thrashSplashTimer = 0;

    function safeAudio(methodName, arg) {
      if (audio && typeof audio[methodName] === 'function') {
        audio[methodName](arg);
      }
    }

    var callbacks = {
      onInteract: function () {
        safeAudio('unlock');
      },
      toggleLog: function () {
        setPanel(state, state.panel === 'log' ? null : 'log');
        safeAudio('playUiClick');
      },
      toggleShop: function () {
        setPanel(state, state.panel === 'shop' ? null : 'shop');
        safeAudio('playUiClick');
      },
      closePanels: function () {
        if (state.panel) {
          setPanel(state, null);
          safeAudio('playUiClick');
        }
      },
      sellAll: function () {
        var res = MC.Engine.sellAll(state);
        if (res && res.ok) {
          safeAudio('playCoin', res.soldCount);
        } else {
          safeAudio('playUiClick');
        }
      },
      buyBait: function (baitId) {
        var res = MC.Engine.buyBait(state, baitId);
        if (res && res.ok && res.action === 'bought') {
          safeAudio('playCoin', 1);
        } else {
          safeAudio('playUiClick');
        }
      },
      buyRod: function (rodId) {
        var res = MC.Engine.buyRod(state, rodId);
        if (res && res.ok && res.action === 'bought') {
          safeAudio('playCoin', 2);
        } else {
          safeAudio('playUiClick');
        }
      },
      dismissCard: function () {
        MC.Engine.dismissCard(state);
        safeAudio('playUiClick');
      },
      resetDayOrCast: function () {
        if (state.phase && state.phase !== 'idle') {
          // Release any approaching/hooked fish shadow and reset cast cleanly to idle
          if (state.fishShadows && state.cast && state.cast.targetShadowId) {
            for (var i = 0; i < state.fishShadows.length; i++) {
              if (state.fishShadows[i].id === state.cast.targetShadowId) {
                state.fishShadows[i].state = 'roam';
              }
            }
          }
          MC.Engine.dismissCard(state);
          state.message = {
            text: 'Cast reset. Press R again to start a new day.',
            tone: 'info',
            timer: 2.6
          };
          safeAudio('playUiClick');
        } else {
          setPanel(state, null);
          MC.Engine.setTimeOfDay(state, 0.06, (state.day || 1) + 1);
          state.ripples = [];
          state.message = {
            text: 'Day ' + state.day + ' — Dawn breaks over Mooncreel Cove.',
            tone: 'info',
            timer: 3.2
          };
          safeAudio('playBiteDing');
        }
      },
      toggleMute: function () {
        var isMuted = (audio && typeof audio.toggleMute === 'function')
          ? audio.toggleMute()
          : !state.muted;
        state.muted = !!isMuted;
        state.message = {
          text: state.muted ? 'Sound muted (press M to unmute).' : 'Sound unmuted.',
          tone: 'info',
          timer: 2.0
        };
      }
    };

    var input = MC.Input ? MC.Input.attach(canvas, state, callbacks) : null;

    function handleAudioHooks(prevPhase, activeInp, dt) {
      var events = state.events || [];
      var handledSplash = false;
      var handledBite = false;
      var handledCaught = false;
      var handledCast = false;

      for (var i = 0; i < events.length; i++) {
        var evt = events[i];
        if (!evt || !evt.type) continue;

        if (evt.type === 'cast') {
          handledCast = true;
          safeAudio('playCastWhoosh', evt.power);
        } else if (evt.type === 'splash') {
          handledSplash = true;
          safeAudio('playPlop');
          safeAudio('playSplash', 0.42);
        } else if (evt.type === 'nibble') {
          safeAudio('playNibble');
        } else if (evt.type === 'bite') {
          handledBite = true;
          safeAudio('playBiteDing');
          safeAudio('playSplash', 0.56);
        } else if (evt.type === 'hook') {
          safeAudio('playSplash', 0.92);
          safeAudio('playReelClick', 0.35);
          reelClickTimer = 0.08;
          thrashSplashTimer = 0.55;
        } else if (evt.type === 'caught') {
          handledCaught = true;
          safeAudio('playSplash', 1.08);
          safeAudio('playCaughtJingle', evt.catchRecord ? evt.catchRecord.rarity : 'common');
        } else if (evt.type === 'snapped') {
          safeAudio('playSnap');
        } else if (evt.type === 'escaped') {
          safeAudio('playEscape');
        }
      }

      // Fallback phase-change hooks in case state changed without an explicit event
      if (state.phase !== prevPhase) {
        if (state.phase === 'casting' && !handledCast) {
          safeAudio('playCastWhoosh', state.cast ? state.cast.power : 0.6);
        } else if (state.phase === 'waiting' && prevPhase === 'casting' && !handledSplash) {
          safeAudio('playPlop');
        } else if (state.phase === 'bite' && !handledBite) {
          safeAudio('playBiteDing');
        } else if (state.phase === 'caught' && !handledCaught) {
          var rec = state.cast && state.cast.lastResult ? state.cast.lastResult.catchRecord : null;
          safeAudio('playCaughtJingle', rec ? rec.rarity : 'common');
        }
      }

      // Continuous tactile reel clicks and fighting splashes while reeling
      if (state.phase === 'reeling' && state.cast && state.cast.hookedFish) {
        var tension = state.cast.tension || 0;
        if (activeInp.reelHeld) {
          reelClickTimer -= dt;
          if (reelClickTimer <= 0) {
            safeAudio('playReelClick', tension);
            reelClickTimer = 0.115 - tension * 0.062;
          }
        } else {
          reelClickTimer = Math.min(reelClickTimer, 0.03);
        }

        if (state.cast.hookedFish.pulling) {
          thrashSplashTimer -= dt;
          if (thrashSplashTimer <= 0) {
            safeAudio('playSplash', 0.45 + tension * 0.35);
            thrashSplashTimer = 0.72;
          }
        }
      } else {
        reelClickTimer = 0;
        thrashSplashTimer = 0;
      }
    }

    var neutralInput = {
      chargeHeld: false,
      actionPressed: false,
      reelHeld: false,
      left: false,
      right: false
    };

    var lastTime = null;
    var rafId = null;

    function loop(now) {
      if (lastTime === null) lastTime = now;
      var rawDt = (now - lastTime) / 1000;
      lastTime = now;
      var dt = rawDt < 0 ? 0 : (rawDt > 0.05 ? 0.05 : rawDt);

      var polled = input ? input.poll() : neutralInput;
      var activeInp = state.panel ? neutralInput : polled;
      var prevPhase = state.phase;

      MC.Engine.step(state, activeInp, dt);
      if (input) input.consumeFrame();

      handleAudioHooks(prevPhase, activeInp, dt);
      drawScene(ctx, state, state.elapsed);

      rafId = root.requestAnimationFrame(loop);
    }

    drawScene(ctx, state, state.elapsed);
    if (typeof root.requestAnimationFrame === 'function') {
      rafId = root.requestAnimationFrame(loop);
    }

    MC.game = {
      canvas: canvas,
      ctx: ctx,
      state: state,
      input: input,
      stop: function () {
        if (rafId !== null && typeof root.cancelAnimationFrame === 'function') {
          root.cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (input && typeof input.detach === 'function') {
          input.detach();
        }
      }
    };
    return MC.game;
  }

  MC.Main = {
    boot: boot,
    parseQuery: parseQuery
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
