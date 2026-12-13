/* Mooncreel Cove — Static Configuration, Catalogs, Palette, and Deterministic RNG */
var MC = (typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this)).MC || {};
(function (root, MC) {
  'use strict';

  root.MC = MC;

  // Logical canvas dimensions (16:9)
  MC.W = 1280;
  MC.H = 720;
  MC.TITLE = 'Mooncreel Cove';
  MC.DEFAULT_SEED = 20261213;

  // Deterministic 32-bit PRNG (Mulberry32)
  MC.mulberry32 = function mulberry32(seed) {
    var a = (seed >>> 0);
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  MC.clamp = function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  };

  MC.lerp = function lerp(a, b, t) {
    return a + (b - a) * t;
  };

  // Day-cycle phases (ordered dawn -> noon -> dusk -> night)
  MC.PHASES = ['dawn', 'noon', 'dusk', 'night'];

  MC.DAY_PHASES = [
    { id: 'dawn',  label: 'Dawn',  start: 0.00, end: 0.25 },
    { id: 'noon',  label: 'Noon',  start: 0.25, end: 0.50 },
    { id: 'dusk',  label: 'Dusk',  start: 0.50, end: 0.75 },
    { id: 'night', label: 'Night', start: 0.75, end: 1.00 }
  ];

  // Cast state machine phases
  MC.CAST_PHASES = [
    'idle',
    'charging',
    'casting',
    'waiting',
    'bite',
    'reeling',
    'caught',
    'escaped',
    'snapped'
  ];

  // Scene layout and depth zones shared by simulation and renderer
  MC.WORLD = {
    waterY: 432,
    dockRightX: 296,
    dockTopY: 404,
    anglerX: 244,
    anglerY: 364,
    rodTipX: 320,
    rodTipY: 316,
    castMinX: 392,
    castMaxX: 1188,
    dayLengthSec: 180,
    initialTimeOfDay: 0.80,
    depthZones: {
      shallow: { id: 'shallow', label: 'Shallow Cove', minX: 360, maxX: 645, minY: 454, maxY: 548 },
      mid:     { id: 'mid',     label: 'Mid Channel',  minX: 645, maxX: 935, minY: 472, maxY: 618 },
      deep:    { id: 'deep',    label: 'Deep Shelf',   minX: 935, maxX: 1220, minY: 504, maxY: 686 }
    }
  };

  MC.DEPTH_ORDER = ['shallow', 'mid', 'deep'];

  MC.RARITY_WEIGHTS = {
    common: 60,
    uncommon: 26,
    rare: 11,
    legendary: 3
  };

  MC.RARITY_META = {
    common:    { id: 'common',    label: 'Common',    color: '#a8d8d0', bg: 'rgba(168, 216, 208, 0.16)', pullMult: 0.85, staminaBase: 0.85 },
    uncommon:  { id: 'uncommon',  label: 'Uncommon',  color: '#63e2ad', bg: 'rgba(99, 226, 173, 0.18)',  pullMult: 1.05, staminaBase: 1.05 },
    rare:      { id: 'rare',      label: 'Rare',      color: '#72beff', bg: 'rgba(114, 190, 255, 0.20)', pullMult: 1.28, staminaBase: 1.32 },
    legendary: { id: 'legendary', label: 'Legendary', color: '#ffd36b', bg: 'rgba(255, 211, 107, 0.22)', pullMult: 1.52, staminaBase: 1.65 }
  };

  // 16 original Mooncreel Cove fish species
  MC.FISH = [
    {
      id: 'cove_darter',
      name: 'Cove Darter',
      color: '#5ca7a8',
      belly: '#d8f0ec',
      accent: '#9be0dc',
      shape: 'slim',
      rarity: 'common',
      baseWeight: 0.36,
      minW: 0.16,
      maxW: 0.78,
      valuePerKg: 28,
      depth: 'shallow',
      timePref: 'dawn',
      baitPref: 'worm',
      desc: 'Nimble silver-teal minnow darting between barnacled dock pilings at first light.'
    },
    {
      id: 'kelp_perch',
      name: 'Kelp Perch',
      color: '#7f9b58',
      belly: '#e7e4b7',
      accent: '#b8c96b',
      shape: 'perch',
      rarity: 'common',
      baseWeight: 0.78,
      minW: 0.34,
      maxW: 1.55,
      valuePerKg: 23,
      depth: 'shallow',
      timePref: 'any',
      baitPref: 'worm',
      desc: 'Olive-gold harbor perch that shelters in swaying ribbons of shore kelp.'
    },
    {
      id: 'tide_flounder',
      name: 'Tide Flounder',
      color: '#9c8664',
      belly: '#efe7d5',
      accent: '#c7b28a',
      shape: 'flat',
      rarity: 'common',
      baseWeight: 1.15,
      minW: 0.48,
      maxW: 2.35,
      valuePerKg: 21,
      depth: 'shallow',
      timePref: 'noon',
      baitPref: 'worm',
      desc: 'Speckled sandy flatfish that camouflages along sunlit shell beds.'
    },
    {
      id: 'amber_mullet',
      name: 'Amber Mullet',
      color: '#c9824f',
      belly: '#f5dec2',
      accent: '#f0b175',
      shape: 'slim',
      rarity: 'common',
      baseWeight: 1.24,
      minW: 0.55,
      maxW: 2.48,
      valuePerKg: 25,
      depth: 'shallow',
      timePref: 'dusk',
      baitPref: 'shrimp',
      desc: 'Copper-flanked swimmer fond of skimming warm sunset ripples near the pier.'
    },
    {
      id: 'glass_smelt',
      name: 'Glass Smelt',
      color: '#7da8be',
      belly: '#e5f5fa',
      accent: '#bfe8f7',
      shape: 'slim',
      rarity: 'common',
      baseWeight: 0.48,
      minW: 0.22,
      maxW: 0.96,
      valuePerKg: 34,
      depth: 'mid',
      timePref: 'night',
      baitPref: 'worm',
      desc: 'Translucent moon-tinted baitfish drifting in shimmering nocturnal schools.'
    },
    {
      id: 'harbor_bream',
      name: 'Harbor Bream',
      color: '#6b94ad',
      belly: '#e3eff5',
      accent: '#a9cfe0',
      shape: 'round',
      rarity: 'common',
      baseWeight: 1.52,
      minW: 0.65,
      maxW: 3.10,
      valuePerKg: 26,
      depth: 'mid',
      timePref: 'noon',
      baitPref: 'shrimp',
      desc: 'Broad pearlescent bream prized by cove cooks for its sweet coastal flavor.'
    },
    {
      id: 'coral_wrasse',
      name: 'Coral Wrasse',
      color: '#e06c55',
      belly: '#fbe3c9',
      accent: '#4cc4b8',
      shape: 'perch',
      rarity: 'uncommon',
      baseWeight: 1.38,
      minW: 0.58,
      maxW: 2.85,
      valuePerKg: 39,
      depth: 'shallow',
      timePref: 'noon',
      baitPref: 'shrimp',
      desc: 'Vivid tangerine-and-turquoise reef wrasse weaving around submerged stone arches.'
    },
    {
      id: 'mist_trout',
      name: 'Mist Trout',
      color: '#6e8ea8',
      belly: '#f2dfe3',
      accent: '#e09aad',
      shape: 'slim',
      rarity: 'uncommon',
      baseWeight: 2.25,
      minW: 0.95,
      maxW: 4.55,
      valuePerKg: 35,
      depth: 'mid',
      timePref: 'dawn',
      baitPref: 'shrimp',
      desc: 'Rose-flanked sea trout that rises gently whenever dawn fog curls over the water.'
    },
    {
      id: 'copper_snapper',
      name: 'Copper Snapper',
      color: '#b85b3f',
      belly: '#f4d3bc',
      accent: '#ec9c63',
      shape: 'round',
      rarity: 'uncommon',
      baseWeight: 3.05,
      minW: 1.25,
      maxW: 6.20,
      valuePerKg: 37,
      depth: 'mid',
      timePref: 'dusk',
      baitPref: 'minnow',
      desc: 'Stout burnished snapper that strikes hard along the twilight channel drop-off.'
    },
    {
      id: 'cobalt_mackerel',
      name: 'Cobalt Mackerel',
      color: '#2e6ea8',
      belly: '#dceef8',
      accent: '#69c4f0',
      shape: 'long',
      rarity: 'uncommon',
      baseWeight: 2.08,
      minW: 0.85,
      maxW: 4.30,
      valuePerKg: 41,
      depth: 'mid',
      timePref: 'dawn',
      baitPref: 'minnow',
      desc: 'Sleek electric-blue runner streaking across open tide lines in brisk morning currents.'
    },
    {
      id: 'tidewater_eel',
      name: 'Tidewater Eel',
      color: '#3f517a',
      belly: '#b8c4db',
      accent: '#7898cf',
      shape: 'eel',
      rarity: 'uncommon',
      baseWeight: 2.65,
      minW: 1.05,
      maxW: 5.50,
      valuePerKg: 43,
      depth: 'deep',
      timePref: 'night',
      baitPref: 'minnow',
      desc: 'Undulating indigo eel slipping out from moonlit sea-caves to prowl the deep shelf.'
    },
    {
      id: 'lantern_gurnard',
      name: 'Lantern Gurnard',
      color: '#bf3e4b',
      belly: '#f9d4bf',
      accent: '#ffbd59',
      shape: 'lantern',
      rarity: 'rare',
      baseWeight: 3.45,
      minW: 1.45,
      maxW: 6.90,
      valuePerKg: 62,
      depth: 'deep',
      timePref: 'dusk',
      baitPref: 'minnow',
      desc: 'Fan-finned crimson shelf dweller whose pectoral wings glow like dock embers.'
    },
    {
      id: 'sunburst_dorado',
      name: 'Sunburst Dorado',
      color: '#d9a432',
      belly: '#fdf3c2',
      accent: '#42c49e',
      shape: 'long',
      rarity: 'rare',
      baseWeight: 5.75,
      minW: 2.45,
      maxW: 11.20,
      valuePerKg: 54,
      depth: 'mid',
      timePref: 'noon',
      baitPref: 'minnow',
      desc: 'Radiant gold-and-jade hunter chasing baitfish through high-noon sunbeams.'
    },
    {
      id: 'velvet_ray',
      name: 'Velvet Cove Ray',
      color: '#5a4375',
      belly: '#dfd6ec',
      accent: '#a98fe0',
      shape: 'ray',
      rarity: 'rare',
      baseWeight: 6.90,
      minW: 3.10,
      maxW: 13.60,
      valuePerKg: 51,
      depth: 'deep',
      timePref: 'night',
      baitPref: 'moonlure',
      desc: 'Plum-winged glider dusted with starry pale spots that sweeps silently over deep sand.'
    },
    {
      id: 'solstice_marlin',
      name: 'Solstice Marlin',
      color: '#2d7c8f',
      belly: '#eefaf7',
      accent: '#ffd06b',
      shape: 'long',
      rarity: 'legendary',
      baseWeight: 10.80,
      minW: 5.40,
      maxW: 19.50,
      valuePerKg: 88,
      depth: 'deep',
      timePref: 'dawn',
      baitPref: 'moonlure',
      desc: 'Crown-crested pelagic wanderer glimpsed only when golden dawn meets deep teal swells.'
    },
    {
      id: 'mooncreel_coelacanth',
      name: 'Mooncreel Coelacanth',
      color: '#2f5c78',
      belly: '#cdecf4',
      accent: '#8cf2ea',
      shape: 'ancient',
      rarity: 'legendary',
      baseWeight: 12.60,
      minW: 6.20,
      maxW: 22.40,
      valuePerKg: 96,
      depth: 'deep',
      timePref: 'night',
      baitPref: 'moonlure',
      desc: 'Mythic moonlit guardian of the cove abyss whose pale azure scales mirror constellations.'
    }
  ];

  // 4 Baits
  MC.BAITS = [
    {
      id: 'worm',
      name: 'Dock Worm',
      price: 0,
      biteSpeed: 1.0,
      rarityBoost: { common: 1.0, uncommon: 1.0, rare: 1.0, legendary: 1.0 },
      desc: 'Plump shore earthworm. Reliable bite for shallow and everyday cove fish.'
    },
    {
      id: 'shrimp',
      name: 'Tide Shrimp',
      price: 45,
      biteSpeed: 1.12,
      rarityBoost: { common: 0.92, uncommon: 1.45, rare: 1.25, legendary: 1.1 },
      desc: 'Sweet translucent shrimp. Draws mid-channel swimmers and bright reef fish.'
    },
    {
      id: 'minnow',
      name: 'Silver Minnow',
      price: 120,
      biteSpeed: 1.22,
      rarityBoost: { common: 0.78, uncommon: 1.55, rare: 1.95, legendary: 1.65 },
      desc: 'Lively flash bait. Tempts dusk hunters and heavy deep-shelf fighters.'
    },
    {
      id: 'moonlure',
      name: 'Moonpearl Lure',
      price: 280,
      biteSpeed: 1.32,
      rarityBoost: { common: 0.55, uncommon: 1.35, rare: 2.55, legendary: 4.20 },
      desc: 'Hand-carved luminescent spoon. Calls rare and legendary dwellers from the deep.'
    }
  ];

  // 4 Rods
  MC.RODS = [
    {
      id: 'bamboo',
      name: 'Cove Bamboo',
      price: 0,
      power: 1.0,
      maxReach: 0.72,
      biteWindowBonus: 0.0,
      desc: 'Light split-cane rod. Gentle cast well suited to shallow cove pilings.'
    },
    {
      id: 'cedar',
      name: 'Cedar Pier Rod',
      price: 110,
      power: 1.35,
      maxReach: 0.85,
      biteWindowBonus: 0.14,
      desc: 'Supple red-cedar blank. Casts cleanly into mid-water with steadier tension.'
    },
    {
      id: 'graphite',
      name: 'Tidebreaker Carbon',
      price: 290,
      power: 1.75,
      maxReach: 0.94,
      biteWindowBonus: 0.28,
      desc: 'Crisp coastal graphite rod. Reaches the deep shelf and tames hard runs.'
    },
    {
      id: 'moonwood',
      name: 'Mooncreel Sovereign',
      price: 620,
      power: 2.25,
      maxReach: 1.0,
      biteWindowBonus: 0.42,
      desc: 'Lantern-inlaid heirloom rod. Effortless deep casts and forgiving line control.'
    }
  ];

  // Day-cycle & UI color palette
  MC.PALETTE = {
    dawn: {
      skyTop: '#1d324c',
      skyMid: '#5a607a',
      skyHorizon: '#e59a7b',
      celestial: '#ffe3b3',
      celestialGlow: 'rgba(255, 207, 148, 0.35)',
      starAlpha: 0.24,
      cloud: 'rgba(255, 206, 178, 0.34)',
      hillFar: '#273a4d',
      hillNear: '#1b2d3b',
      waterTop: '#3c6375',
      waterMid: '#1f4454',
      waterDeep: '#0d2330',
      shimmer: 'rgba(255, 206, 166, 0.42)',
      fog: 'rgba(232, 189, 174, 0.16)',
      dockWood: '#5c4135',
      dockHighlight: '#85624e',
      dockShadow: '#2b1d18',
      lanternAlpha: 0.45,
      lanternGlow: 'rgba(255, 203, 122, 0.36)'
    },
    noon: {
      skyTop: '#2c7699',
      skyMid: '#5da9c4',
      skyHorizon: '#b9e3e8',
      celestial: '#fff7d1',
      celestialGlow: 'rgba(255, 248, 206, 0.42)',
      starAlpha: 0.0,
      cloud: 'rgba(246, 253, 255, 0.52)',
      hillFar: '#3d6f7c',
      hillNear: '#28525c',
      waterTop: '#32899e',
      waterMid: '#1c6378',
      waterDeep: '#0e3747',
      shimmer: 'rgba(218, 252, 255, 0.45)',
      fog: 'rgba(202, 240, 244, 0.10)',
      dockWood: '#73543e',
      dockHighlight: '#9c785c',
      dockShadow: '#38271c',
      lanternAlpha: 0.12,
      lanternGlow: 'rgba(255, 224, 160, 0.12)'
    },
    dusk: {
      skyTop: '#1c2445',
      skyMid: '#6b4768',
      skyHorizon: '#e07b5c',
      celestial: '#ffbe7d',
      celestialGlow: 'rgba(255, 152, 102, 0.40)',
      starAlpha: 0.36,
      cloud: 'rgba(242, 154, 126, 0.34)',
      hillFar: '#272943',
      hillNear: '#191d30',
      waterTop: '#3e4a66',
      waterMid: '#1f334a',
      waterDeep: '#0b1a29',
      shimmer: 'rgba(255, 162, 114, 0.42)',
      fog: 'rgba(214, 134, 126, 0.14)',
      dockWood: '#4e352e',
      dockHighlight: '#775346',
      dockShadow: '#231614',
      lanternAlpha: 0.78,
      lanternGlow: 'rgba(255, 189, 102, 0.52)'
    },
    night: {
      skyTop: '#06131f',
      skyMid: '#0e2538',
      skyHorizon: '#1a4256',
      celestial: '#ebf7f5',
      celestialGlow: 'rgba(166, 232, 232, 0.34)',
      starAlpha: 0.95,
      cloud: 'rgba(84, 138, 158, 0.18)',
      hillFar: '#0f2735',
      hillNear: '#091b25',
      waterTop: '#133a4c',
      waterMid: '#0c2736',
      waterDeep: '#05141e',
      shimmer: 'rgba(176, 240, 238, 0.42)',
      fog: 'rgba(116, 188, 198, 0.11)',
      dockWood: '#3a2a26',
      dockHighlight: '#59423a',
      dockShadow: '#17100f',
      lanternAlpha: 1.0,
      lanternGlow: 'rgba(255, 206, 118, 0.68)'
    },
    ui: {
      panelBg: 'rgba(8, 24, 34, 0.84)',
      panelBgStrong: 'rgba(6, 19, 28, 0.92)',
      panelBorder: 'rgba(138, 212, 210, 0.28)',
      textPrimary: '#eef7f5',
      textMuted: '#99bec0',
      gold: '#ffd36b',
      teal: '#67d9ce',
      coral: '#f47b6a',
      tensionSafe: '#64dfae',
      tensionWarn: '#f7c95c',
      tensionDanger: '#f26262',
      rarity: {
        common: '#a8d8d0',
        uncommon: '#63e2ad',
        rare: '#72beff',
        legendary: '#ffd36b'
      }
    }
  };

  // Indexed lookup maps for fast O(1) resolution
  MC.FISH_BY_ID = {};
  for (var i = 0; i < MC.FISH.length; i++) {
    MC.FISH_BY_ID[MC.FISH[i].id] = MC.FISH[i];
  }

  MC.BAITS_BY_ID = {};
  for (var j = 0; j < MC.BAITS.length; j++) {
    MC.BAITS_BY_ID[MC.BAITS[j].id] = MC.BAITS[j];
  }

  MC.RODS_BY_ID = {};
  for (var k = 0; k < MC.RODS.length; k++) {
    MC.RODS_BY_ID[MC.RODS[k].id] = MC.RODS[k];
  }

  MC.getFishById = function getFishById(id) {
    return MC.FISH_BY_ID[id] || null;
  };

  MC.getBaitById = function getBaitById(id) {
    return MC.BAITS_BY_ID[id] || MC.BAITS[0];
  };

  MC.getRodById = function getRodById(id) {
    return MC.RODS_BY_ID[id] || MC.RODS[0];
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), MC);
