/* Mooncreel Cove — Pure WebAudio Procedural Synthesizer (Zero External Assets) */
(function (root) {
  'use strict';

  var MC = root.MC || (root.MC = {});

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var ambientGain = null;
  var noiseBuffer = null;
  var waveBuffer = null;

  var ambientRunning = false;
  var ambientNodes = null;
  var muted = false;
  var unlocked = false;
  var lastReelClickAt = 0;

  var MASTER_VOL = 0.68;
  var SFX_VOL = 0.88;
  var AMBIENT_VOL = 0.16;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function getAudioContextCtor() {
    if (!root) return null;
    return root.AudioContext || root.webkitAudioContext || null;
  }

  // Build reusable white noise buffer for transient splashes, whooshes, and clicks
  function ensureNoiseBuffer(audioCtx) {
    if (noiseBuffer && noiseBuffer.sampleRate === audioCtx.sampleRate) {
      return noiseBuffer;
    }
    var length = Math.floor(audioCtx.sampleRate * 2.0);
    var buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    var data = buf.getChannelData(0);
    // Deterministic LCG so synth noise is reproducible and self-contained
    var seed = 0x51a7c0de;
    for (var i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648) - 1.0;
    }
    noiseBuffer = buf;
    return buf;
  }

  // Build seamlessly crossfaded pink/brown-tinted noise loop for gentle coastal waves
  function ensureWaveBuffer(audioCtx) {
    if (waveBuffer && waveBuffer.sampleRate === audioCtx.sampleRate) {
      return waveBuffer;
    }
    var dur = 4.0;
    var length = Math.floor(audioCtx.sampleRate * dur);
    var buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    var data = buf.getChannelData(0);
    var seed = 0x20261213;
    var b0 = 0;
    var b1 = 0;
    var b2 = 0;
    var i;

    for (i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      var white = (seed / 2147483648) - 1.0;
      // Soft pink/brown spectral tilt for warm ocean wash
      b0 = 0.9965 * b0 + white * 0.055;
      b1 = 0.9850 * b1 + white * 0.075;
      b2 = 0.9300 * b2 + white * 0.095;
      data[i] = clamp((b0 + b1 + b2) * 0.72, -0.95, 0.95);
    }

    // Smooth boundary crossfade (first/last 120ms) so looping has zero seam click
    var fadeSamples = Math.min(Math.floor(audioCtx.sampleRate * 0.12), Math.floor(length * 0.1));
    for (i = 0; i < fadeSamples; i++) {
      var u = i / fadeSamples;
      var tailIdx = length - fadeSamples + i;
      var blended = data[i] * u + data[tailIdx] * (1 - u);
      data[i] = blended;
      data[tailIdx] = blended;
    }

    waveBuffer = buf;
    return buf;
  }

  function ensureContext() {
    try {
      if (!ctx) {
        var Ctor = getAudioContextCtor();
        if (!Ctor) return null;
        ctx = new Ctor();
        masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(muted ? 0 : MASTER_VOL, ctx.currentTime);
        masterGain.connect(ctx.destination);

        sfxGain = ctx.createGain();
        sfxGain.gain.setValueAtTime(SFX_VOL, ctx.currentTime);
        sfxGain.connect(masterGain);

        ambientGain = ctx.createGain();
        ambientGain.gain.setValueAtTime(AMBIENT_VOL, ctx.currentTime);
        ambientGain.connect(masterGain);
      }
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        var res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(function () {});
        }
      }
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function startAmbient() {
    try {
      if (ambientRunning) return true;
      var audioCtx = ensureContext();
      if (!audioCtx || !ambientGain) return false;

      var now = audioCtx.currentTime;
      var src = audioCtx.createBufferSource();
      src.buffer = ensureWaveBuffer(audioCtx);
      src.loop = true;

      // Low-pass filter swept gently by a slow ocean-swell LFO
      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(360, now);
      lp.Q.setValueAtTime(0.75, now);

      // Gentle high-pass to keep sub-rumble clean on small speakers
      var hp = audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(65, now);
      hp.Q.setValueAtTime(0.5, now);

      var swellGain = audioCtx.createGain();
      swellGain.gain.setValueAtTime(0.55, now);

      // Primary wave swell LFO (~9.5s per shoreline wave)
      var lfo = audioCtx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.105, now);

      var lfoFilterDepth = audioCtx.createGain();
      lfoFilterDepth.gain.setValueAtTime(215, now);

      var lfoAmpDepth = audioCtx.createGain();
      lfoAmpDepth.gain.setValueAtTime(0.28, now);

      lfo.connect(lfoFilterDepth);
      lfoFilterDepth.connect(lp.frequency);

      lfo.connect(lfoAmpDepth);
      lfoAmpDepth.connect(swellGain.gain);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(swellGain);
      swellGain.connect(ambientGain);

      // Fade in smoothly from silence
      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setValueAtTime(0.0001, now);
      ambientGain.gain.linearRampToValueAtTime(AMBIENT_VOL, now + 1.4);

      src.start(now);
      lfo.start(now);

      ambientNodes = { src: src, lfo: lfo, lp: lp, hp: hp, swellGain: swellGain };
      ambientRunning = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  function stopAmbient() {
    try {
      if (!ambientRunning || !ambientNodes) return;
      try { ambientNodes.src.stop(); } catch (e1) {}
      try { ambientNodes.lfo.stop(); } catch (e2) {}
      try { ambientNodes.src.disconnect(); } catch (e3) {}
      try { ambientNodes.lfo.disconnect(); } catch (e4) {}
      ambientNodes = null;
      ambientRunning = false;
    } catch (e) {}
  }

  function unlock() {
    try {
      var audioCtx = ensureContext();
      if (!audioCtx) return false;
      unlocked = true;
      if (!ambientRunning) {
        startAmbient();
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function setMuted(flag) {
    muted = !!flag;
    try {
      if (ctx && masterGain) {
        var now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOL, now, 0.025);
      }
    } catch (e) {}
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function isMuted() {
    return muted;
  }

  function isUnlocked() {
    return unlocked;
  }

  // ---- Synthesized Sound Effects ----

  // 1. Cast whoosh: rod whip + airy line sweep
  function playCastWhoosh(power) {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var p = clamp(typeof power === 'number' ? power : 0.65, 0.1, 1.0);
      var now = audioCtx.currentTime;
      var dur = 0.22 + p * 0.14;

      var src = audioCtx.createBufferSource();
      src.buffer = ensureNoiseBuffer(audioCtx);

      var bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.8, now);
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(1150 + p * 950, now + dur * 0.42);
      bp.frequency.exponentialRampToValueAtTime(340, now + dur);

      var g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.32 + p * 0.18, now + dur * 0.30);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(sfxGain);

      // Soft rod-flex airy whistle
      var osc = audioCtx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180 + p * 70, now);
      osc.frequency.exponentialRampToValueAtTime(520 + p * 260, now + dur * 0.48);
      osc.frequency.exponentialRampToValueAtTime(160, now + dur);

      var og = audioCtx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.linearRampToValueAtTime(0.08 + p * 0.05, now + dur * 0.25);
      og.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(og);
      og.connect(sfxGain);

      src.start(now, (p * 0.7) % 1.2, dur + 0.04);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    } catch (e) {}
  }

  // 2. Plop: bobber hitting cove surface (pitch-dip-pop droplet + soft puff)
  function playPlop() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      // Water droplet bubble pop
      var osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.032);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.115);

      var g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.34, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.145);

      osc.connect(g);
      g.connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.16);

      // Tiny second bubble echo
      var osc2 = audioCtx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(340, now + 0.055);
      osc2.frequency.exponentialRampToValueAtTime(780, now + 0.13);

      var g2 = audioCtx.createGain();
      g2.gain.setValueAtTime(0.0001, now + 0.055);
      g2.gain.linearRampToValueAtTime(0.14, now + 0.068);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

      osc2.connect(g2);
      g2.connect(sfxGain);
      osc2.start(now + 0.055);
      osc2.stop(now + 0.165);

      // Brief muted water impact puff
      var src = audioCtx.createBufferSource();
      src.buffer = ensureNoiseBuffer(audioCtx);
      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, now);
      lp.frequency.exponentialRampToValueAtTime(260, now + 0.11);

      var ng = audioCtx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.18, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      src.connect(lp);
      lp.connect(ng);
      ng.connect(sfxGain);
      src.start(now, 0.2, 0.14);
    } catch (e) {}
  }

  // 3. Subtle nibble blip
  function playNibble() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      var osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);

      var g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.13, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

      osc.connect(g);
      g.connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch (e) {}
  }

  // 4. Bite ding: crisp luminous brass/glass chime alert
  function playBiteDing() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      var notes = [
        { freq: 783.99, delay: 0.00, dur: 0.32, vol: 0.24, type: 'triangle' },  // G5
        { freq: 1174.66, delay: 0.055, dur: 0.44, vol: 0.28, type: 'sine' },   // D6
        { freq: 2349.32, delay: 0.055, dur: 0.24, vol: 0.09, type: 'sine' }    // D7 bell overtone
      ];

      for (var i = 0; i < notes.length; i++) {
        var n = notes[i];
        var t0 = now + n.delay;
        var osc = audioCtx.createOscillator();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, t0);

        var g = audioCtx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(n.vol, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);

        osc.connect(g);
        g.connect(sfxGain);
        osc.start(t0);
        osc.stop(t0 + n.dur + 0.02);
      }
    } catch (e) {}
  }

  // 5. Reel click: tactile mechanical drag-pawl click, pitch scales with tension
  function playReelClick(tension) {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;
      if (now - lastReelClickAt < 0.042) return;
      lastReelClickAt = now;

      var ten = clamp(typeof tension === 'number' ? tension : 0.35, 0, 1);

      // Sharp mechanical pawl impulse
      var osc = audioCtx.createOscillator();
      osc.type = 'triangle';
      var baseFreq = 860 + ten * 920;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.48, now + 0.018);

      var og = audioCtx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.linearRampToValueAtTime(0.14 + ten * 0.08, now + 0.002);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

      osc.connect(og);
      og.connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.028);

      // Short high-bandpass ratchet tick
      var src = audioCtx.createBufferSource();
      src.buffer = ensureNoiseBuffer(audioCtx);
      var bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 + ten * 1400, now);
      bp.Q.setValueAtTime(3.2, now);

      var ng = audioCtx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.11 + ten * 0.07, now + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

      src.connect(bp);
      bp.connect(ng);
      ng.connect(sfxGain);
      src.start(now, (now * 7.3) % 1.4, 0.025);
    } catch (e) {}
  }

  // 6. Water splash: layered body surge + foamy spray
  function playSplash(intensity) {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var k = clamp(typeof intensity === 'number' ? intensity : 0.85, 0.2, 1.4);
      var now = audioCtx.currentTime;
      var dur = 0.24 + k * 0.22;

      // Low body water churn
      var src1 = audioCtx.createBufferSource();
      src1.buffer = ensureNoiseBuffer(audioCtx);
      var bp1 = audioCtx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.Q.setValueAtTime(0.9, now);
      bp1.frequency.setValueAtTime(480 + k * 240, now);
      bp1.frequency.exponentialRampToValueAtTime(175, now + dur);

      var g1 = audioCtx.createGain();
      g1.gain.setValueAtTime(0.0001, now);
      g1.gain.linearRampToValueAtTime(0.24 * k, now + 0.025);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src1.connect(bp1);
      bp1.connect(g1);
      g1.connect(sfxGain);
      src1.start(now, 0.12, dur + 0.04);

      // Foamy surface spray
      var src2 = audioCtx.createBufferSource();
      src2.buffer = ensureNoiseBuffer(audioCtx);
      var bp2 = audioCtx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.Q.setValueAtTime(1.1, now);
      bp2.frequency.setValueAtTime(1950 + k * 650, now);
      bp2.frequency.exponentialRampToValueAtTime(680, now + dur * 0.9);

      var g2 = audioCtx.createGain();
      g2.gain.setValueAtTime(0.0001, now);
      g2.gain.linearRampToValueAtTime(0.20 * k, now + 0.018);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.92);

      src2.connect(bp2);
      bp2.connect(g2);
      g2.connect(sfxGain);
      src2.start(now, 0.75, dur + 0.04);
    } catch (e) {}
  }

  // 7. Caught jingle arpeggio: warm rising coastal fanfare (richer for rare/legendary)
  function playCaughtJingle(rarity) {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      var isBig = rarity === 'rare' || rarity === 'legendary';
      // C5, E5, G5, B5, D6 (+ G6 shimmer for rare/legendary)
      var freqs = isBig
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
        : [523.25, 659.25, 783.99, 1046.50];

      var step = isBig ? 0.072 : 0.078;

      for (var i = 0; i < freqs.length; i++) {
        var t0 = now + i * step;
        var isLast = i === freqs.length - 1;
        var dur = isLast ? 0.62 : 0.34;
        var vol = isLast ? 0.24 : 0.18;

        var osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[i], t0);

        var g = audioCtx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        osc.connect(g);
        g.connect(sfxGain);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);

        // Soft bell harmonic octave overtone
        var over = audioCtx.createOscillator();
        over.type = 'sine';
        over.frequency.setValueAtTime(freqs[i] * 2, t0);

        var og = audioCtx.createGain();
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.linearRampToValueAtTime(vol * 0.26, t0 + 0.008);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.65);

        over.connect(og);
        og.connect(sfxGain);
        over.start(t0);
        over.stop(t0 + dur * 0.7);
      }
    } catch (e) {}
  }

  // 8. Coin clink: crisp golden two-tone chime (cascades slightly for multi-fish sells)
  function playCoin(count) {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;
      var clinks = clamp(typeof count === 'number' ? Math.min(count, 3) : 1, 1, 3);

      for (var c = 0; c < clinks; c++) {
        var baseT = now + c * 0.075;
        var shift = 1 + c * 0.04;

        var o1 = audioCtx.createOscillator();
        o1.type = 'sine';
        o1.frequency.setValueAtTime(987.77 * shift, baseT); // B5
        var g1 = audioCtx.createGain();
        g1.gain.setValueAtTime(0.0001, baseT);
        g1.gain.linearRampToValueAtTime(0.20, baseT + 0.005);
        g1.gain.exponentialRampToValueAtTime(0.0001, baseT + 0.14);
        o1.connect(g1);
        g1.connect(sfxGain);
        o1.start(baseT);
        o1.stop(baseT + 0.16);

        var o2 = audioCtx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(1318.51 * shift, baseT + 0.052); // E6
        var g2 = audioCtx.createGain();
        g2.gain.setValueAtTime(0.0001, baseT + 0.052);
        g2.gain.linearRampToValueAtTime(0.22, baseT + 0.058);
        g2.gain.exponentialRampToValueAtTime(0.0001, baseT + 0.30);
        o2.connect(g2);
        g2.connect(sfxGain);
        o2.start(baseT + 0.052);
        o2.stop(baseT + 0.32);
      }
    } catch (e) {}
  }

  // 9. Line snap twang
  function playSnap() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      var osc = audioCtx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.16);

      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1900, now);
      lp.frequency.exponentialRampToValueAtTime(320, now + 0.16);

      var g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.26, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

      osc.connect(lp);
      lp.connect(g);
      g.connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.21);
    } catch (e) {}
  }

  // 10. Escaped gentle downward wooden cadence
  function playEscape() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;
      var seq = [392.0, 311.13]; // G4 -> Eb4

      for (var i = 0; i < seq.length; i++) {
        var t0 = now + i * 0.11;
        var osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(seq[i], t0);
        osc.frequency.exponentialRampToValueAtTime(seq[i] * 0.94, t0 + 0.18);

        var g = audioCtx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.15, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.20);

        osc.connect(g);
        g.connect(sfxGain);
        osc.start(t0);
        osc.stop(t0 + 0.22);
      }
    } catch (e) {}
  }

  // 11. Subtle wooden UI tap
  function playUiClick() {
    if (muted) return;
    try {
      var audioCtx = ensureContext();
      if (!audioCtx || !sfxGain) return;
      var now = audioCtx.currentTime;

      var osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);

      var g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

      osc.connect(g);
      g.connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.048);
    } catch (e) {}
  }

  MC.Audio = {
    unlock: unlock,
    init: unlock,
    isUnlocked: isUnlocked,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    playCastWhoosh: playCastWhoosh,
    playPlop: playPlop,
    playNibble: playNibble,
    playBiteDing: playBiteDing,
    playReelClick: playReelClick,
    playSplash: playSplash,
    playCaughtJingle: playCaughtJingle,
    playCoin: playCoin,
    playSnap: playSnap,
    playEscape: playEscape,
    playUiClick: playUiClick,
    // Concise aliases
    whoosh: playCastWhoosh,
    plop: playPlop,
    bite: playBiteDing,
    reel: playReelClick,
    splash: playSplash,
    caught: playCaughtJingle,
    coin: playCoin
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
