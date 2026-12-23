'use strict';

(() => {
  /* ==========================================================================
   * Constants & Persistence
   * ========================================================================== */
  const STORAGE_KEY = 'desk_clock_state_v1';
  const AUTO_HIDE_MS = 3000;
  const OLED_SHIFT_MS = 60000;
  const OLED_SHIFT_POINTS = [
    [0, 0],
    [1, 0],
    [2, 1],
    [1, 2],
    [0, 1],
    [-1, 2],
    [-2, 1],
    [-1, 0],
    [-2, -1],
    [1, -1]
  ];

  const THEMES = [
    { id: 'oled', label: 'OLED', fullLabel: 'OLED Black', color: '#000000' },
    { id: 'amber', label: 'Amber', fullLabel: 'Warm Amber', color: '#050301' },
    { id: 'charcoal', label: 'Charcoal', fullLabel: 'Charcoal', color: '#16171A' }
  ];

  const TIMER_PRESETS = {
    '25/5': { focusMin: 25, breakMin: 5 },
    '50/10': { focusMin: 50, breakMin: 10 },
    '90/15': { focusMin: 90, breakMin: 15 }
  };

  const BUILTIN_AUDIO_PRESETS = [
    { id: 'builtin-deep-focus', name: 'Deep Focus', builtin: true, channels: { brown: 60, pink: 25, rain: 20, thunder: 0, crackle: 0 } },
    { id: 'builtin-rain-night', name: 'Mưa đêm', builtin: true, channels: { brown: 15, pink: 0, rain: 80, thunder: 35, crackle: 15 } },
    { id: 'builtin-campfire', name: 'Lửa trại', builtin: true, channels: { brown: 20, pink: 0, rain: 25, thunder: 0, crackle: 80 } },
    { id: 'builtin-library', name: 'Thư viện', builtin: true, channels: { brown: 25, pink: 45, rain: 30, thunder: 0, crackle: 0 } }
  ];

  const CHANNEL_KEYS = ['brown', 'pink', 'rain', 'thunder', 'crackle'];
  const SAMPLE_URLS = {
    rain: './sounds/rain.mp3',
    thunder: './sounds/thunder.mp3',
    crackle: './sounds/campfire.mp3'
  };
  const SAMPLE_CHANNEL_KEYS = Object.keys(SAMPLE_URLS);

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function pad2(n) {
    return String(Math.floor(Math.max(0, n))).padStart(2, '0');
  }

  function createDefaultState() {
    return {
      theme: 'oled',
      mode: 'clock',
      clock: {
        is24h: true,
        showSeconds: true
      },
      timer: {
        presetId: '25/5',
        focusMin: 25,
        breakMin: 5,
        sessionsDate: todayKey(),
        sessionsToday: 0
      },
      wakeLockPreferred: false,
      audio: {
        master: 70,
        channels: {
          brown: 60,
          pink: 25,
          rain: 20,
          thunder: 0,
          crackle: 0
        },
        activePreset: 'Deep Focus',
        customPresets: []
      }
    };
  }

  function loadState() {
    const base = createDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;

      if (THEMES.some((t) => t.id === parsed.theme)) base.theme = parsed.theme;
      if (['clock', 'timer', 'stopwatch'].includes(parsed.mode)) base.mode = parsed.mode;

      if (parsed.clock && typeof parsed.clock === 'object') {
        if (typeof parsed.clock.is24h === 'boolean') base.clock.is24h = parsed.clock.is24h;
        if (typeof parsed.clock.showSeconds === 'boolean') base.clock.showSeconds = parsed.clock.showSeconds;
      }

      if (parsed.timer && typeof parsed.timer === 'object') {
        if (typeof parsed.timer.presetId === 'string') base.timer.presetId = parsed.timer.presetId;
        if (Number.isFinite(parsed.timer.focusMin)) base.timer.focusMin = clamp(Math.round(parsed.timer.focusMin), 1, 180);
        if (Number.isFinite(parsed.timer.breakMin)) base.timer.breakMin = clamp(Math.round(parsed.timer.breakMin), 1, 60);
        if (parsed.timer.sessionsDate === todayKey() && Number.isFinite(parsed.timer.sessionsToday)) {
          base.timer.sessionsToday = Math.max(0, Math.floor(parsed.timer.sessionsToday));
        }
      }

      if (typeof parsed.wakeLockPreferred === 'boolean') {
        base.wakeLockPreferred = parsed.wakeLockPreferred;
      }

      if (parsed.audio && typeof parsed.audio === 'object') {
        if (Number.isFinite(parsed.audio.master)) {
          base.audio.master = clamp(Math.round(parsed.audio.master), 0, 100);
        }
        if (parsed.audio.channels && typeof parsed.audio.channels === 'object') {
          for (const key of CHANNEL_KEYS) {
            if (Number.isFinite(parsed.audio.channels[key])) {
              base.audio.channels[key] = clamp(Math.round(parsed.audio.channels[key]), 0, 100);
            }
          }
        }
        if (typeof parsed.audio.activePreset === 'string' || parsed.audio.activePreset === null) {
          base.audio.activePreset = parsed.audio.activePreset;
        }
        if (Array.isArray(parsed.audio.customPresets)) {
          base.audio.customPresets = parsed.audio.customPresets
            .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.channels && typeof p.channels === 'object')
            .slice(0, 16)
            .map((p) => ({
              id: p.id,
              name: p.name.trim().slice(0, 24),
              builtin: false,
              channels: {
                brown: clamp(Math.round(Number(p.channels.brown) || 0), 0, 100),
                pink: clamp(Math.round(Number(p.channels.pink) || 0), 0, 100),
                rain: clamp(Math.round(Number(p.channels.rain) || 0), 0, 100),
                thunder: clamp(Math.round(Number(p.channels.thunder) || 0), 0, 100),
                crackle: clamp(Math.round(Number(p.channels.crackle) || 0), 0, 100)
              }
            }));
        }
      }
    } catch (_err) {
      return base;
    }
    return base;
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      /* Ignore storage quota or private-mode restrictions */
    }
  }

  /* ==========================================================================
   * 3D Flip Card Component
   * ========================================================================== */
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  class FlipCard {
    constructor(el) {
      this.el = el;
      this.halfTopText = el.querySelector('.half-top .digit-text');
      this.halfBottomText = el.querySelector('.half-bottom .digit-text');
      this.flapTopText = el.querySelector('.flap-top .digit-text');
      this.flapBottomText = el.querySelector('.flap-bottom .digit-text');
      this.currentValue = '00';
      this.flipTimer = null;
      this.renderStatic('00');
    }

    renderStatic(val) {
      this.halfTopText.textContent = val;
      this.halfBottomText.textContent = val;
      this.flapTopText.textContent = val;
      this.flapBottomText.textContent = val;
      this.el.classList.remove('is-flipping');
      this.currentValue = val;
    }

    setValue(nextVal, immediate = false) {
      const val = String(nextVal);
      if (val === this.currentValue) return;

      if (this.flipTimer) {
        window.clearTimeout(this.flipTimer);
        this.flipTimer = null;
      }

      if (immediate || prefersReducedMotion || document.hidden) {
        this.renderStatic(val);
        return;
      }

      const prevVal = this.currentValue;
      this.currentValue = val;

      this.el.classList.remove('is-flipping');
      this.halfTopText.textContent = val;
      this.halfBottomText.textContent = prevVal;
      this.flapTopText.textContent = prevVal;
      this.flapBottomText.textContent = val;

      // Force reflow so consecutive flips restart CSS keyframes cleanly
      void this.el.offsetWidth;
      this.el.classList.add('is-flipping');

      this.flipTimer = window.setTimeout(() => {
        this.halfBottomText.textContent = val;
        this.flapTopText.textContent = val;
        this.el.classList.remove('is-flipping');
        this.flipTimer = null;
      }, 540);
    }
  }

  /* ==========================================================================
   * Equal-Power Dual-Buffer Crossfade Loop Player
   * ========================================================================== */
  class CrossfadeLoopPlayer {
    constructor(ctx, audioBuffer, outputNode, crossfadeSec = 1.8) {
      this.ctx = ctx;
      this.buffer = audioBuffer;
      this.outputNode = outputNode;
      this.busGain = ctx.createGain();
      this.busGain.gain.value = 1;
      this.busGain.connect(outputNode);

      const dur = audioBuffer.duration;
      this.padStart = Math.min(0.08, dur * 0.02);
      const padEnd = Math.min(0.08, dur * 0.02);
      this.usable = Math.max(0.5, dur - this.padStart - padEnd);
      this.fade = Math.min(crossfadeSec, this.usable * 0.3);
      this.step = this.usable - this.fade;

      const curveLen = 64;
      this.fadeInCurve = new Float32Array(curveLen);
      this.fadeOutCurve = new Float32Array(curveLen);
      for (let i = 0; i < curveLen; i += 1) {
        const t = i / (curveLen - 1);
        this.fadeInCurve[i] = Math.sin(t * Math.PI * 0.5);
        this.fadeOutCurve[i] = Math.cos(t * Math.PI * 0.5);
      }

      this.running = false;
      this.nextStartTime = 0;
      this.timerId = null;
      this.stopTimerId = null;
      this.activeVoices = new Set();
    }

    scheduleVoice(startTime) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.buffer;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.setValueCurveAtTime(this.fadeInCurve, startTime, this.fade);
      const fadeOutStart = startTime + this.usable - this.fade;
      gain.gain.setValueCurveAtTime(this.fadeOutCurve, fadeOutStart, this.fade);

      src.connect(gain);
      gain.connect(this.busGain);

      const voice = { src, gain };
      this.activeVoices.add(voice);
      src.onended = () => {
        this.activeVoices.delete(voice);
        try {
          src.disconnect();
          gain.disconnect();
        } catch (_err) {
          /* Ignore disconnect errors */
        }
      };

      src.start(startTime, this.padStart, this.usable);
    }

    tick() {
      if (!this.running || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const lookahead = 0.85;

      if (this.nextStartTime < now - 0.1) {
        this.nextStartTime = now + 0.05;
      }

      while (this.nextStartTime < now + lookahead) {
        this.scheduleVoice(this.nextStartTime);
        this.nextStartTime += this.step;
      }
    }

    start() {
      if (this.stopTimerId) {
        window.clearTimeout(this.stopTimerId);
        this.stopTimerId = null;
      }
      if (this.running) return;

      this.running = true;
      const now = this.ctx.currentTime;
      this.busGain.gain.cancelScheduledValues(now);
      this.busGain.gain.setValueAtTime(this.busGain.gain.value, now);
      this.busGain.gain.linearRampToValueAtTime(1, now + 0.12);

      this.nextStartTime = now + 0.04;
      this.tick();
      this.timerId = window.setInterval(() => this.tick(), 250);
    }

    stop() {
      if (!this.running) return;
      this.running = false;
      if (this.timerId) {
        window.clearInterval(this.timerId);
        this.timerId = null;
      }

      const now = this.ctx.currentTime;
      this.busGain.gain.cancelScheduledValues(now);
      this.busGain.gain.setValueAtTime(this.busGain.gain.value, now);
      this.busGain.gain.linearRampToValueAtTime(0, now + 0.18);

      this.stopTimerId = window.setTimeout(() => {
        this.stopTimerId = null;
        if (this.running) return;
        for (const voice of this.activeVoices) {
          try {
            voice.src.stop();
          } catch (_err) {
            /* Voice may already have ended */
          }
        }
        this.activeVoices.clear();
      }, 220);
    }
  }

  /* ==========================================================================
   * Ambient Audio Engine (Hybrid Real MP3 Loops + Web Audio Synthesis/Fallback)
   * ========================================================================== */
  class AmbientAudioEngine {
    constructor() {
      this.ctx = null;
      this.initialized = false;
      this.isPlaying = false;
      this.masterVol = 0.7;
      this.channels = { brown: 0.6, pink: 0.25, rain: 0.2, thunder: 0, crackle: 0 };
      this.nodes = {};
      this.sampleGains = {};
      this.synthGains = {};
      this.buffers = {};
      this.loopPlayers = {};
      this.sampleReady = {};
      this.sampleLoading = {};
      this.rainDropTimer = null;
      this.crackleTimer = null;
      this.pauseCleanupTimer = null;
    }

    ensureContext() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    buildCrossfadedBuffer(ctx, fillChannelFn, durationSec = 16, fadeSec = 1.0) {
      const len = Math.floor(ctx.sampleRate * durationSec);
      const fadeLen = Math.min(Math.floor(ctx.sampleRate * fadeSec), Math.floor(len * 0.2));
      const buffer = ctx.createBuffer(2, len, ctx.sampleRate);

      for (let ch = 0; ch < 2; ch += 1) {
        const data = buffer.getChannelData(ch);
        fillChannelFn(data, len);
        // Smooth equal-power cosine crossfade at loop seam
        for (let i = 0; i < fadeLen; i += 1) {
          const t = i / fadeLen;
          const fadeIn = Math.sin(t * Math.PI * 0.5);
          const fadeOut = Math.cos(t * Math.PI * 0.5);
          data[i] = data[i] * fadeIn + data[len - fadeLen + i] * fadeOut;
        }
      }
      return buffer;
    }

    createBrownBuffer(ctx) {
      return this.buildCrossfadedBuffer(ctx, (data, len) => {
        let last = 0;
        for (let i = 0; i < len; i += 1) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.02 * white) / 1.02;
          data[i] = clamp(last * 3.1, -1, 1);
        }
      }, 16, 1.0);
    }

    createPinkBuffer(ctx) {
      return this.buildCrossfadedBuffer(ctx, (data, len) => {
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < len; i += 1) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          b6 = white * 0.115926;
          data[i] = clamp(out * 0.11, -1, 1);
        }
      }, 16, 1.0);
    }

    createBurstBuffer(ctx, durationSec = 0.05) {
      const len = Math.max(64, Math.floor(ctx.sampleRate * durationSec));
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    createSampleChannelBuses(ctx, channelGain) {
      const sampleGain = ctx.createGain();
      sampleGain.gain.value = 0;
      sampleGain.connect(channelGain);

      const synthGain = ctx.createGain();
      synthGain.gain.value = 1;
      synthGain.connect(channelGain);

      return { sampleGain, synthGain };
    }

    initGraph() {
      const ctx = this.ensureContext();
      if (!ctx || this.initialized) return ctx;

      this.buffers.brown = this.createBrownBuffer(ctx);
      this.buffers.pink = this.createPinkBuffer(ctx);
      this.buffers.burst = this.createBurstBuffer(ctx, 0.06);

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.2;

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      // 1. Brown Noise (Web Audio API 16s stereo loop + warm lowpass)
      const brownSrc = ctx.createBufferSource();
      brownSrc.buffer = this.buffers.brown;
      brownSrc.loop = true;
      const brownLp = ctx.createBiquadFilter();
      brownLp.type = 'lowpass';
      brownLp.frequency.value = 360;
      brownLp.Q.value = 0.5;
      const brownGain = ctx.createGain();
      brownGain.gain.value = this.channels.brown * this.channelScale('brown');
      brownSrc.connect(brownLp);
      brownLp.connect(brownGain);
      brownGain.connect(masterGain);
      brownSrc.start();

      // 2. Pink Noise (Web Audio API 16s stereo loop + gentle contour)
      const pinkSrc = ctx.createBufferSource();
      pinkSrc.buffer = this.buffers.pink;
      pinkSrc.loop = true;
      const pinkHp = ctx.createBiquadFilter();
      pinkHp.type = 'highpass';
      pinkHp.frequency.value = 60;
      const pinkLp = ctx.createBiquadFilter();
      pinkLp.type = 'lowpass';
      pinkLp.frequency.value = 2400;
      pinkLp.Q.value = 0.4;
      const pinkGain = ctx.createGain();
      pinkGain.gain.value = this.channels.pink * this.channelScale('pink');
      pinkSrc.connect(pinkHp);
      pinkHp.connect(pinkLp);
      pinkLp.connect(pinkGain);
      pinkGain.connect(masterGain);
      pinkSrc.start();

      // 3. Rain (real MP3 loop + Web Audio fallback)
      const rainGain = ctx.createGain();
      rainGain.gain.value = this.channels.rain * this.channelScale('rain');
      rainGain.connect(masterGain);
      const rainBuses = this.createSampleChannelBuses(ctx, rainGain);

      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = this.buffers.pink;
      rainSrc.loop = true;
      const rainBp = ctx.createBiquadFilter();
      rainBp.type = 'bandpass';
      rainBp.frequency.value = 950;
      rainBp.Q.value = 0.65;
      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 2600;
      rainLp.Q.value = 0.5;
      const rainBodyGain = ctx.createGain();
      rainBodyGain.gain.value = 0.72;
      rainSrc.connect(rainBp);
      rainBp.connect(rainLp);
      rainLp.connect(rainBodyGain);
      rainBodyGain.connect(rainBuses.synthGain);
      rainSrc.start();

      // 4. Thunder & Heavy Rain (real MP3 loop + low rumble fallback)
      const thunderGain = ctx.createGain();
      thunderGain.gain.value = this.channels.thunder * this.channelScale('thunder');
      thunderGain.connect(masterGain);
      const thunderBuses = this.createSampleChannelBuses(ctx, thunderGain);

      const thunderSrc = ctx.createBufferSource();
      thunderSrc.buffer = this.buffers.brown;
      thunderSrc.loop = true;
      const thunderLp = ctx.createBiquadFilter();
      thunderLp.type = 'lowpass';
      thunderLp.frequency.value = 140;
      thunderLp.Q.value = 0.9;
      const thunderBedGain = ctx.createGain();
      thunderBedGain.gain.value = 0.45;
      thunderSrc.connect(thunderLp);
      thunderLp.connect(thunderBedGain);
      thunderBedGain.connect(thunderBuses.synthGain);
      thunderSrc.start();

      // 5. Campfire (real MP3 loop + warm ember/crackle fallback)
      const crackleGain = ctx.createGain();
      crackleGain.gain.value = this.channels.crackle * this.channelScale('crackle');
      crackleGain.connect(masterGain);
      const crackleBuses = this.createSampleChannelBuses(ctx, crackleGain);

      const emberSrc = ctx.createBufferSource();
      emberSrc.buffer = this.buffers.brown;
      emberSrc.loop = true;
      const emberLp = ctx.createBiquadFilter();
      emberLp.type = 'lowpass';
      emberLp.frequency.value = 160;
      emberLp.Q.value = 0.8;
      const emberFlicker = ctx.createGain();
      emberFlicker.gain.value = 0.4;
      const emberLfo = ctx.createOscillator();
      emberLfo.type = 'sine';
      emberLfo.frequency.value = 0.18;
      const emberLfoDepth = ctx.createGain();
      emberLfoDepth.gain.value = 0.08;
      emberLfo.connect(emberLfoDepth);
      emberLfoDepth.connect(emberFlicker.gain);
      emberLfo.start();
      emberSrc.connect(emberLp);
      emberLp.connect(emberFlicker);
      emberFlicker.connect(crackleBuses.synthGain);
      emberSrc.start();

      this.nodes = {
        masterGain,
        brown: brownGain,
        pink: pinkGain,
        rain: rainGain,
        thunder: thunderGain,
        crackle: crackleGain
      };

      this.sampleGains = {
        rain: rainBuses.sampleGain,
        thunder: thunderBuses.sampleGain,
        crackle: crackleBuses.sampleGain
      };

      this.synthGains = {
        rain: rainBuses.synthGain,
        thunder: thunderBuses.synthGain,
        crackle: crackleBuses.synthGain
      };

      this.initialized = true;
      this.startSchedulers();
      return ctx;
    }

    async ensureSampleLoaded(key) {
      if (!SAMPLE_URLS[key] || !this.initialized || !this.ctx) return;
      if (this.sampleReady[key] || this.sampleLoading[key]) return;

      this.sampleLoading[key] = fetch(SAMPLE_URLS[key])
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((arrBuf) => this.ctx.decodeAudioData(arrBuf))
        .then((decoded) => {
          if (this.sampleReady[key]) return;
          const player = new CrossfadeLoopPlayer(this.ctx, decoded, this.sampleGains[key], 1.8);
          this.loopPlayers[key] = player;
          this.sampleReady[key] = true;

          if (this.isPlaying) {
            player.start();
          }

          // Crossfade cleanly from Web Audio fallback to recorded loop
          this.rampParam(this.sampleGains[key].gain, 1, 0.6);
          this.rampParam(this.synthGains[key].gain, 0, 0.6);
        })
        .catch(() => {
          // Stay silently on Web Audio fallback if offline before first cache
        })
        .finally(() => {
          delete this.sampleLoading[key];
        });

      return this.sampleLoading[key];
    }

    preloadActiveSamples() {
      for (const key of SAMPLE_CHANNEL_KEYS) {
        if (this.channels[key] > 0) {
          this.ensureSampleLoaded(key);
        }
      }
    }

    rampParam(param, targetValue, durationSec = 0.05) {
      if (!this.ctx || !param) return;
      const now = this.ctx.currentTime;
      const safeTarget = Math.max(0, targetValue);
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(safeTarget, now + durationSec);
    }

    channelScale(key) {
      if (key === 'brown') return 0.7;
      if (key === 'pink') return 0.56;
      if (key === 'rain') return 0.82;
      if (key === 'thunder') return 0.9;
      if (key === 'crackle') return 1.0;
      return 0.6;
    }

    setMaster(percent) {
      this.masterVol = clamp(percent, 0, 100) / 100;
      if (this.initialized && this.isPlaying) {
        this.rampParam(this.nodes.masterGain.gain, this.masterVol, 0.05);
      }
    }

    setChannel(key, percent) {
      if (!CHANNEL_KEYS.includes(key)) return;
      this.channels[key] = clamp(percent, 0, 100) / 100;
      if (this.initialized && this.nodes[key]) {
        this.rampParam(this.nodes[key].gain, this.channels[key] * this.channelScale(key), 0.05);
        if (this.isPlaying && this.channels[key] > 0 && SAMPLE_URLS[key]) {
          this.ensureSampleLoaded(key);
        }
      }
    }

    play() {
      if (this.pauseCleanupTimer) {
        window.clearTimeout(this.pauseCleanupTimer);
        this.pauseCleanupTimer = null;
      }

      const ctx = this.initGraph();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      this.isPlaying = true;
      for (const key of SAMPLE_CHANNEL_KEYS) {
        if (this.loopPlayers[key]) {
          this.loopPlayers[key].start();
        }
      }
      this.preloadActiveSamples();
      this.rampParam(this.nodes.masterGain.gain, this.masterVol, 0.28);
      return true;
    }

    pause() {
      this.isPlaying = false;
      if (this.initialized && this.nodes.masterGain) {
        this.rampParam(this.nodes.masterGain.gain, 0, 0.28);
      }
      if (this.pauseCleanupTimer) {
        window.clearTimeout(this.pauseCleanupTimer);
      }
      this.pauseCleanupTimer = window.setTimeout(() => {
        this.pauseCleanupTimer = null;
        if (this.isPlaying) return;
        for (const key of SAMPLE_CHANNEL_KEYS) {
          if (this.loopPlayers[key]) {
            this.loopPlayers[key].stop();
          }
        }
      }, 320);
    }

    toggle() {
      if (this.isPlaying) {
        this.pause();
        return false;
      }
      return this.play();
    }

    startSchedulers() {
      const scheduleRainDrop = () => {
        const delay = 90 + Math.random() * 290;
        this.rainDropTimer = window.setTimeout(() => {
          if (
            this.isPlaying &&
            !this.sampleReady.rain &&
            this.channels.rain > 0.02 &&
            this.ctx &&
            this.ctx.state === 'running'
          ) {
            this.triggerRainDrop();
          }
          scheduleRainDrop();
        }, delay);
      };

      const scheduleCrackle = () => {
        const delay = 140 + Math.random() * 910;
        this.crackleTimer = window.setTimeout(() => {
          if (
            this.isPlaying &&
            !this.sampleReady.crackle &&
            this.channels.crackle > 0.02 &&
            this.ctx &&
            this.ctx.state === 'running'
          ) {
            this.triggerCrackle();
            if (Math.random() < 0.28) {
              window.setTimeout(() => {
                if (this.isPlaying && !this.sampleReady.crackle && this.channels.crackle > 0.02) {
                  this.triggerCrackle(0.55);
                }
              }, 26 + Math.random() * 48);
            }
          }
          scheduleCrackle();
        }, delay);
      };

      scheduleRainDrop();
      scheduleCrackle();
    }

    triggerRainDrop() {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.burst;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 1500;
      bp.Q.value = 1.6 + Math.random() * 2.2;

      const env = ctx.createGain();
      const peak = 0.04 + Math.random() * 0.065;
      const dur = 0.018 + Math.random() * 0.018;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = (Math.random() * 2 - 1) * 0.72;
        src.connect(bp);
        bp.connect(env);
        env.connect(pan);
        pan.connect(this.synthGains.rain);
      } else {
        src.connect(bp);
        bp.connect(env);
        env.connect(this.synthGains.rain);
      }

      src.start(now, Math.random() * 0.015, dur + 0.01);
    }

    triggerCrackle(scale = 1) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.burst;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 1700;
      bp.Q.value = 1.2 + Math.random() * 1.4;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3600;

      const env = ctx.createGain();
      const peak = (0.14 + Math.random() * 0.2) * scale;
      const dur = 0.008 + Math.random() * 0.016;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.0015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = (Math.random() * 2 - 1) * 0.5;
        src.connect(bp);
        bp.connect(lp);
        lp.connect(env);
        env.connect(pan);
        pan.connect(this.synthGains.crackle);
      } else {
        src.connect(bp);
        bp.connect(lp);
        lp.connect(env);
        env.connect(this.synthGains.crackle);
      }

      src.start(now, Math.random() * 0.01, dur + 0.008);
    }

    playTimerChime() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const chimeFilter = ctx.createBiquadFilter();
      chimeFilter.type = 'lowpass';
      chimeFilter.frequency.value = 2200;

      const chimeOut = ctx.createGain();
      chimeOut.gain.value = 0.28;
      chimeFilter.connect(chimeOut);
      chimeOut.connect(ctx.destination);

      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 warm soft chime
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.28;
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(freq, start);

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 2, start);

        const gain1 = ctx.createGain();
        gain1.gain.setValueAtTime(0.0001, start);
        gain1.gain.linearRampToValueAtTime(0.45, start + 0.025);
        gain1.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);

        const gain2 = ctx.createGain();
        gain2.gain.setValueAtTime(0.0001, start);
        gain2.gain.linearRampToValueAtTime(0.11, start + 0.02);
        gain2.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);

        osc1.connect(gain1);
        osc2.connect(gain2);
        gain1.connect(chimeFilter);
        gain2.connect(chimeFilter);

        osc1.start(start);
        osc2.start(start);
        osc1.stop(start + 1.9);
        osc2.stop(start + 1.2);
      });
    }
  }

  /* ==========================================================================
   * State & DOM References
   * ========================================================================== */
  const state = loadState();
  const audioEngine = new AmbientAudioEngine();

  audioEngine.masterVol = state.audio.master / 100;
  for (const key of CHANNEL_KEYS) {
    audioEngine.channels[key] = state.audio.channels[key] / 100;
  }

  const dom = {
    html: document.documentElement,
    body: document.body,
    metaThemeColor: document.getElementById('meta-theme-color'),
    stageInner: document.getElementById('stage-inner'),
    flipDisplay: document.getElementById('flip-display'),
    card0: document.getElementById('card-0'),
    card1: document.getElementById('card-1'),
    card2: document.getElementById('card-2'),
    ampmBadge: document.getElementById('ampm-badge'),
    clockDate: document.getElementById('clock-date'),
    timerMeta: document.getElementById('timer-meta'),
    timerPhaseLabel: document.getElementById('timer-phase-label'),
    timerSessionsBadge: document.getElementById('timer-sessions-badge'),
    stopwatchLabel: document.getElementById('stopwatch-label'),
    timerProgressTrack: document.getElementById('timer-progress-track'),
    timerProgressFill: document.getElementById('timer-progress-fill'),
    stopwatchMs: document.getElementById('stopwatch-ms'),
    tabs: Array.from(document.querySelectorAll('.tab-btn')),
    controlsClock: document.getElementById('controls-clock'),
    controlsTimer: document.getElementById('controls-timer'),
    controlsStopwatch: document.getElementById('controls-stopwatch'),
    btnToggle24h: document.getElementById('btn-toggle-24h'),
    btnToggleSec: document.getElementById('btn-toggle-sec'),
    quickPresetLabel: document.getElementById('quick-preset-label'),
    btnTimerStart: document.getElementById('btn-timer-start'),
    btnTimerReset: document.getElementById('btn-timer-reset'),
    btnTimerSkip: document.getElementById('btn-timer-skip'),
    btnTimerCustom: document.getElementById('btn-timer-custom'),
    timerPresetBtns: Array.from(document.querySelectorAll('[data-preset]')),
    btnSwStart: document.getElementById('btn-sw-start'),
    btnSwReset: document.getElementById('btn-sw-reset'),
    btnAudioToggle: document.getElementById('btn-audio-toggle'),
    audioToggleLabel: document.getElementById('audio-toggle-label'),
    btnMixerOpen: document.getElementById('btn-mixer-open'),
    btnTheme: document.getElementById('btn-theme'),
    themeLabel: document.getElementById('theme-label'),
    btnWakeLock: document.getElementById('btn-wakelock'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    mixerBackdrop: document.getElementById('mixer-backdrop'),
    mixerDrawer: document.getElementById('mixer-drawer'),
    mixerPlayBtn: document.getElementById('mixer-play-btn'),
    btnMixerClose: document.getElementById('btn-mixer-close'),
    sliderMaster: document.getElementById('slider-master'),
    valMaster: document.getElementById('val-master'),
    sliders: {
      brown: document.getElementById('slider-brown'),
      pink: document.getElementById('slider-pink'),
      rain: document.getElementById('slider-rain'),
      thunder: document.getElementById('slider-thunder'),
      crackle: document.getElementById('slider-crackle')
    },
    vals: {
      brown: document.getElementById('val-brown'),
      pink: document.getElementById('val-pink'),
      rain: document.getElementById('val-rain'),
      thunder: document.getElementById('val-thunder'),
      crackle: document.getElementById('val-crackle')
    },
    presetList: document.getElementById('preset-list'),
    presetSaveForm: document.getElementById('preset-save-form'),
    presetNameInput: document.getElementById('preset-name-input'),
    themeChips: Array.from(document.querySelectorAll('[data-theme-choice]')),
    customTimerModal: document.getElementById('custom-timer-modal'),
    customTimerForm: document.getElementById('custom-timer-form'),
    inputCustomFocus: document.getElementById('input-custom-focus'),
    inputCustomBreak: document.getElementById('input-custom-break'),
    btnCustomClose: document.getElementById('btn-custom-close'),
    btnCustomCancel: document.getElementById('btn-custom-cancel'),
    toast: document.getElementById('toast')
  };

  const cards = [new FlipCard(dom.card0), new FlipCard(dom.card1), new FlipCard(dom.card2)];

  /* ==========================================================================
   * Runtime Controllers
   * ========================================================================== */
  const timerState = {
    phase: 'focus', // 'focus' | 'break'
    running: false,
    totalMs: state.timer.focusMin * 60000,
    remainingMs: state.timer.focusMin * 60000,
    endTime: 0
  };

  const swState = {
    running: false,
    elapsedBeforeMs: 0,
    startedAt: 0,
    rafId: null
  };

  let wakeLockSentinel = null;
  let toastTimeout = null;
  let autoHideTimeout = null;
  let oledShiftIndex = 0;
  let lastPointerPos = { x: 0, y: 0 };
  let isDraggingSlider = false;

  /* ==========================================================================
   * Toast Helper
   * ========================================================================== */
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    if (toastTimeout) window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, 2400);
  }

  /* ==========================================================================
   * Theme Management
   * ========================================================================== */
  function applyTheme(themeId, announce = false) {
    const found = THEMES.find((t) => t.id === themeId) || THEMES[0];
    state.theme = found.id;
    dom.html.setAttribute('data-theme', found.id);
    dom.metaThemeColor.setAttribute('content', found.color);
    dom.themeLabel.textContent = found.label;

    dom.themeChips.forEach((chip) => {
      const active = chip.dataset.themeChoice === found.id;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-checked', String(active));
    });

    saveState();
    if (announce) showToast(`Giao diện: ${found.fullLabel}`);
  }

  function cycleTheme() {
    const idx = THEMES.findIndex((t) => t.id === state.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    applyTheme(next.id, true);
  }

  /* ==========================================================================
   * Card Layout Helper
   * ========================================================================== */
  function setCardCount(count) {
    const showThree = count === 3;
    dom.flipDisplay.classList.toggle('cards-3', showThree);
    dom.flipDisplay.classList.toggle('cards-2', !showThree);
    dom.card2.classList.toggle('hidden-card', !showThree);
  }

  /* ==========================================================================
   * Clock Mode
   * ========================================================================== */
  const dateFormatter = (() => {
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        weekday: 'long',
        day: '2-digit',
        month: 'short'
      });
    } catch (_err) {
      return null;
    }
  })();

  function formatCompactDate(date) {
    if (dateFormatter) {
      return dateFormatter.format(date).replace(',', ' ·');
    }
    const days = ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'];
    return `${days[date.getDay()]} · ${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
  }

  function ensureSessionsDateFresh() {
    const today = todayKey();
    if (state.timer.sessionsDate !== today) {
      state.timer.sessionsDate = today;
      state.timer.sessionsToday = 0;
      saveState();
    }
  }

  function renderClock(immediate = false) {
    const now = new Date();
    ensureSessionsDateFresh();

    let hours = now.getHours();
    const mins = now.getMinutes();
    const secs = now.getSeconds();

    if (state.clock.is24h) {
      dom.ampmBadge.classList.add('is-hidden');
    } else {
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      dom.ampmBadge.textContent = ampm;
      dom.ampmBadge.classList.remove('is-hidden');
    }

    setCardCount(state.clock.showSeconds ? 3 : 2);
    cards[0].setValue(pad2(hours), immediate);
    cards[1].setValue(pad2(mins), immediate);
    if (state.clock.showSeconds) {
      cards[2].setValue(pad2(secs), immediate);
    }

    dom.clockDate.textContent = formatCompactDate(now);
    dom.btnToggle24h.textContent = state.clock.is24h ? '24H' : '12H';
    dom.btnToggleSec.textContent = state.clock.showSeconds ? 'Giây: Bật' : 'Giây: Tắt';
    dom.btnToggleSec.setAttribute('aria-pressed', String(state.clock.showSeconds));
  }

  /* ==========================================================================
   * Timer Mode (Pomodoro / Study Sessions)
   * ========================================================================== */
  function syncTimerButtons() {
    dom.btnTimerStart.textContent = timerState.running ? 'Tạm dừng' : 'Bắt đầu';
    dom.timerPhaseLabel.textContent = timerState.phase === 'focus' ? 'Tập trung' : 'Nghỉ ngắn';
    dom.timerPhaseLabel.classList.toggle('is-break', timerState.phase === 'break');
    ensureSessionsDateFresh();
    dom.timerSessionsBadge.textContent = `${state.timer.sessionsToday} phiên hôm nay`;

    dom.timerPresetBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === state.timer.presetId);
    });
    dom.btnTimerCustom.classList.toggle('is-active', state.timer.presetId === 'custom');
  }

  function renderTimer(immediate = false) {
    dom.ampmBadge.classList.add('is-hidden');
    const remMs = Math.max(0, timerState.remainingMs);
    const totalSec = Math.ceil(remMs / 1000);
    const useThreeCards = totalSec >= 6000; // >= 100 minutes switches to HH:MM:SS

    setCardCount(useThreeCards ? 3 : 2);

    if (useThreeCards) {
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      cards[0].setValue(pad2(h), immediate);
      cards[1].setValue(pad2(m), immediate);
      cards[2].setValue(pad2(s), immediate);
    } else {
      const m = Math.floor(totalSec / 60);
      const s = totalSec % 60;
      cards[0].setValue(pad2(m), immediate);
      cards[1].setValue(pad2(s), immediate);
    }

    const ratio = timerState.totalMs > 0 ? clamp(1 - remMs / timerState.totalMs, 0, 1) : 0;
    dom.timerProgressFill.style.width = `${(ratio * 100).toFixed(2)}%`;
    syncTimerButtons();
  }

  function resetTimerPhase(phase = timerState.phase, immediate = true) {
    timerState.running = false;
    timerState.phase = phase;
    const minutes = phase === 'focus' ? state.timer.focusMin : state.timer.breakMin;
    timerState.totalMs = minutes * 60000;
    timerState.remainingMs = timerState.totalMs;
    timerState.endTime = 0;
    if (state.mode === 'timer') renderTimer(immediate);
    else syncTimerButtons();
  }

  function handleTimerCompleted() {
    timerState.running = false;
    timerState.remainingMs = 0;
    audioEngine.playTimerChime();

    if (timerState.phase === 'focus') {
      ensureSessionsDateFresh();
      state.timer.sessionsToday += 1;
      saveState();
      showToast(`Hoàn thành phiên tập trung (#${state.timer.sessionsToday})`);
      resetTimerPhase('break', false);
    } else {
      showToast('Hết giờ nghỉ — sẵn sàng phiên mới');
      resetTimerPhase('focus', false);
    }
    revealHUD();
  }

  function tickTimer() {
    if (!timerState.running) return;
    const nextRemaining = timerState.endTime - Date.now();
    if (nextRemaining <= 0) {
      handleTimerCompleted();
      return;
    }
    timerState.remainingMs = nextRemaining;
    if (state.mode === 'timer') {
      renderTimer(false);
    }
  }

  function applyTimerPreset(presetId, focusMin, breakMin) {
    state.timer.presetId = presetId;
    state.timer.focusMin = clamp(Math.round(focusMin), 1, 180);
    state.timer.breakMin = clamp(Math.round(breakMin), 1, 60);
    saveState();
    resetTimerPhase('focus', true);
    showToast(`Timer: ${state.timer.focusMin}p / ${state.timer.breakMin}p`);
  }

  /* ==========================================================================
   * Stopwatch Mode
   * ========================================================================== */
  function currentStopwatchMs() {
    if (!swState.running) return swState.elapsedBeforeMs;
    return swState.elapsedBeforeMs + (Date.now() - swState.startedAt);
  }

  function renderStopwatch(immediate = false) {
    dom.ampmBadge.classList.add('is-hidden');
    const elapsed = currentStopwatchMs();
    const totalSec = Math.floor(elapsed / 1000);
    const cs = Math.floor((elapsed % 1000) / 10);
    const useHours = totalSec >= 3600;

    setCardCount(useHours ? 3 : 2);
    if (useHours) {
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      cards[0].setValue(pad2(h), immediate);
      cards[1].setValue(pad2(m), immediate);
      cards[2].setValue(pad2(s), immediate);
    } else {
      const m = Math.floor(totalSec / 60);
      const s = totalSec % 60;
      cards[0].setValue(pad2(m), immediate);
      cards[1].setValue(pad2(s), immediate);
    }

    dom.stopwatchMs.textContent = `.${pad2(cs)}`;
    dom.btnSwStart.textContent = swState.running ? 'Tạm dừng' : 'Bắt đầu';
  }

  function stopwatchLoop() {
    if (!swState.running) {
      swState.rafId = null;
      return;
    }
    if (state.mode === 'stopwatch') {
      renderStopwatch(false);
    }
    swState.rafId = window.requestAnimationFrame(stopwatchLoop);
  }

  function toggleStopwatch() {
    if (swState.running) {
      swState.elapsedBeforeMs = currentStopwatchMs();
      swState.running = false;
      if (swState.rafId) {
        window.cancelAnimationFrame(swState.rafId);
        swState.rafId = null;
      }
      renderStopwatch(true);
    } else {
      swState.startedAt = Date.now();
      swState.running = true;
      renderStopwatch(true);
      swState.rafId = window.requestAnimationFrame(stopwatchLoop);
    }
  }

  function resetStopwatch() {
    swState.running = false;
    swState.elapsedBeforeMs = 0;
    swState.startedAt = 0;
    if (swState.rafId) {
      window.cancelAnimationFrame(swState.rafId);
      swState.rafId = null;
    }
    renderStopwatch(true);
  }

  /* ==========================================================================
   * Mode Switching
   * ========================================================================== */
  function setMode(mode, immediate = true) {
    if (!['clock', 'timer', 'stopwatch'].includes(mode)) return;
    state.mode = mode;
    saveState();

    dom.tabs.forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    dom.controlsClock.classList.toggle('is-hidden', mode !== 'clock');
    dom.controlsTimer.classList.toggle('is-hidden', mode !== 'timer');
    dom.controlsStopwatch.classList.toggle('is-hidden', mode !== 'stopwatch');

    dom.clockDate.classList.toggle('is-hidden', mode !== 'clock');
    dom.timerMeta.classList.toggle('is-hidden', mode !== 'timer');
    dom.stopwatchLabel.classList.toggle('is-hidden', mode !== 'stopwatch');

    dom.timerProgressTrack.classList.toggle('is-hidden', mode !== 'timer');
    dom.stopwatchMs.classList.toggle('is-hidden', mode !== 'stopwatch');

    if (mode === 'clock') renderClock(immediate);
    else if (mode === 'timer') renderTimer(immediate);
    else renderStopwatch(immediate);
  }

  /* ==========================================================================
   * Ambient Mixer UI & Presets
   * ========================================================================== */
  function updateSliderVisual(inputEl, val) {
    inputEl.value = String(val);
    inputEl.style.setProperty('--fill', `${val}%`);
  }

  function getAllAudioPresets() {
    return [...BUILTIN_AUDIO_PRESETS, ...state.audio.customPresets];
  }

  function syncAudioUI() {
    const playing = audioEngine.isPlaying;
    dom.btnAudioToggle.classList.toggle('is-playing', playing);
    dom.btnAudioToggle.classList.toggle('is-muted', !playing);
    dom.btnAudioToggle.setAttribute('aria-pressed', String(playing));
    dom.audioToggleLabel.textContent = playing ? 'Đang phát' : 'Âm thanh';

    dom.mixerPlayBtn.textContent = playing ? 'Tắt tiếng' : 'Phát';
    dom.mixerPlayBtn.setAttribute('aria-pressed', String(playing));

    updateSliderVisual(dom.sliderMaster, state.audio.master);
    dom.valMaster.textContent = `${state.audio.master}%`;

    for (const key of CHANNEL_KEYS) {
      const val = state.audio.channels[key];
      updateSliderVisual(dom.sliders[key], val);
      dom.vals[key].textContent = `${val}%`;
    }

    dom.quickPresetLabel.textContent = state.audio.activePreset || 'Tùy chỉnh';
    renderAudioPresets();
  }

  function renderAudioPresets() {
    dom.presetList.innerHTML = '';
    const presets = getAllAudioPresets();

    presets.forEach((preset) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'audio-preset-chip';
      if (state.audio.activePreset === preset.name) {
        chip.classList.add('is-active');
      }

      const nameSpan = document.createElement('span');
      nameSpan.textContent = preset.name;
      chip.appendChild(nameSpan);

      chip.addEventListener('click', () => {
        applyAudioPreset(preset);
      });

      if (!preset.builtin) {
        const delBtn = document.createElement('span');
        delBtn.className = 'preset-delete-btn';
        delBtn.setAttribute('role', 'button');
        delBtn.setAttribute('aria-label', `Xóa preset ${preset.name}`);
        delBtn.textContent = '×';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteCustomPreset(preset.id);
        });
        chip.appendChild(delBtn);
      }

      dom.presetList.appendChild(chip);
    });
  }

  function applyAudioPreset(preset) {
    state.audio.activePreset = preset.name;
    for (const key of CHANNEL_KEYS) {
      const v = clamp(Math.round(Number(preset.channels[key]) || 0), 0, 100);
      state.audio.channels[key] = v;
      audioEngine.setChannel(key, v);
    }
    saveState();
    syncAudioUI();
    showToast(`Preset: ${preset.name}`);
  }

  function deleteCustomPreset(id) {
    const idx = state.audio.customPresets.findIndex((p) => p.id === id);
    if (idx === -1) return;
    const [removed] = state.audio.customPresets.splice(idx, 1);
    if (state.audio.activePreset === removed.name) {
      state.audio.activePreset = null;
    }
    saveState();
    syncAudioUI();
  }

  function toggleAmbientPlayback() {
    const nowPlaying = audioEngine.toggle();
    syncAudioUI();
    if (!audioEngine.ctx) {
      showToast('Trình duyệt không hỗ trợ Web Audio API');
    } else {
      showToast(nowPlaying ? 'Đã bật âm thanh nền' : 'Đã tắt âm thanh nền');
    }
  }

  function isAnyModalOpen() {
    return (
      !dom.mixerBackdrop.classList.contains('is-hidden') ||
      !dom.customTimerModal.classList.contains('is-hidden')
    );
  }

  function openMixer() {
    dom.mixerBackdrop.classList.remove('is-hidden');
    dom.mixerBackdrop.setAttribute('aria-hidden', 'false');
    dom.btnMixerOpen.setAttribute('aria-expanded', 'true');
    syncAudioUI();
    clearAutoHide();
    dom.body.classList.remove('ui-hidden');
  }

  function closeMixer() {
    dom.mixerBackdrop.classList.add('is-hidden');
    dom.mixerBackdrop.setAttribute('aria-hidden', 'true');
    dom.btnMixerOpen.setAttribute('aria-expanded', 'false');
    scheduleAutoHide();
  }

  function openCustomTimerModal() {
    dom.inputCustomFocus.value = String(state.timer.focusMin);
    dom.inputCustomBreak.value = String(state.timer.breakMin);
    dom.customTimerModal.classList.remove('is-hidden');
    dom.customTimerModal.setAttribute('aria-hidden', 'false');
    clearAutoHide();
    dom.body.classList.remove('ui-hidden');
    window.setTimeout(() => dom.inputCustomFocus.focus(), 40);
  }

  function closeCustomTimerModal() {
    dom.customTimerModal.classList.add('is-hidden');
    dom.customTimerModal.setAttribute('aria-hidden', 'true');
    scheduleAutoHide();
  }

  /* ==========================================================================
   * Screen Wake Lock & Fullscreen
   * ========================================================================== */
  function syncWakeLockUI(active) {
    dom.btnWakeLock.classList.toggle('is-active', active);
    dom.btnWakeLock.setAttribute('aria-pressed', String(active));
  }

  async function requestWakeLock(silent = false) {
    if (!('wakeLock' in navigator) || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      state.wakeLockPreferred = false;
      saveState();
      syncWakeLockUI(false);
      if (!silent) showToast('Trình duyệt chưa hỗ trợ Keep Awake');
      return;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      state.wakeLockPreferred = true;
      saveState();
      syncWakeLockUI(true);
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
        if (!state.wakeLockPreferred || document.visibilityState !== 'visible') {
          syncWakeLockUI(false);
        }
      });
      if (!silent) showToast('Đã bật giữ sáng màn hình');
    } catch (_err) {
      wakeLockSentinel = null;
      syncWakeLockUI(false);
      if (!silent) showToast('Không thể kích hoạt Keep Awake');
    }
  }

  async function releaseWakeLock(silent = false) {
    state.wakeLockPreferred = false;
    saveState();
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_err) {
        /* Ignore release failure */
      }
      wakeLockSentinel = null;
    }
    syncWakeLockUI(false);
    if (!silent) showToast('Đã tắt giữ sáng màn hình');
  }

  function toggleWakeLock() {
    if (wakeLockSentinel) {
      releaseWakeLock(false);
    } else {
      requestWakeLock(false);
    }
  }

  function isFullscreenSupported() {
    return Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }

  function currentFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function syncFullscreenUI() {
    const active = Boolean(currentFullscreenElement());
    dom.btnFullscreen.classList.toggle('is-fs', active);
    dom.btnFullscreen.setAttribute('aria-pressed', String(active));
  }

  async function toggleFullscreen() {
    if (!isFullscreenSupported()) {
      showToast('Trình duyệt không hỗ trợ Fullscreen');
      return;
    }
    try {
      if (currentFullscreenElement()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      } else {
        const el = document.documentElement;
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      }
    } catch (_err) {
      showToast('Không thể mở toàn màn hình');
    }
  }

  /* ==========================================================================
   * Auto-Hide HUD (3s) & OLED Pixel Shift (60s)
   * ========================================================================== */
  function clearAutoHide() {
    if (autoHideTimeout) {
      window.clearTimeout(autoHideTimeout);
      autoHideTimeout = null;
    }
  }

  function scheduleAutoHide() {
    clearAutoHide();
    if (isAnyModalOpen() || isDraggingSlider) return;
    autoHideTimeout = window.setTimeout(() => {
      if (!isAnyModalOpen() && !isDraggingSlider) {
        dom.body.classList.add('ui-hidden');
      }
    }, AUTO_HIDE_MS);
  }

  function revealHUD() {
    dom.body.classList.remove('ui-hidden');
    scheduleAutoHide();
  }

  function startOledPixelShift() {
    const applyShift = () => {
      const [sx, sy] = OLED_SHIFT_POINTS[oledShiftIndex % OLED_SHIFT_POINTS.length];
      dom.stageInner.style.setProperty('--shift-x', `${sx}px`);
      dom.stageInner.style.setProperty('--shift-y', `${sy}px`);
      oledShiftIndex += 1;
    };
    window.setInterval(applyShift, OLED_SHIFT_MS);
  }

  /* ==========================================================================
   * Event Binding
   * ========================================================================== */
  function bindEvents() {
    // Mode Tabs
    dom.tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        setMode(tab.dataset.mode, true);
        revealHUD();
      });
    });

    // Clock controls
    dom.btnToggle24h.addEventListener('click', () => {
      state.clock.is24h = !state.clock.is24h;
      saveState();
      renderClock(true);
      revealHUD();
    });

    dom.btnToggleSec.addEventListener('click', () => {
      state.clock.showSeconds = !state.clock.showSeconds;
      saveState();
      renderClock(true);
      revealHUD();
    });

    dom.quickPresetLabel.addEventListener('click', () => {
      openMixer();
    });

    // Timer controls
    dom.btnTimerStart.addEventListener('click', () => {
      if (timerState.running) {
        timerState.remainingMs = Math.max(0, timerState.endTime - Date.now());
        timerState.running = false;
        syncTimerButtons();
      } else {
        // Warm up AudioContext on gesture so completion chime can play smoothly
        audioEngine.ensureContext();
        if (timerState.remainingMs <= 0) {
          resetTimerPhase(timerState.phase, true);
        }
        timerState.endTime = Date.now() + timerState.remainingMs;
        timerState.running = true;
        renderTimer(true);
      }
      revealHUD();
    });

    dom.btnTimerReset.addEventListener('click', () => {
      resetTimerPhase(timerState.phase, true);
      revealHUD();
    });

    dom.btnTimerSkip.addEventListener('click', () => {
      const nextPhase = timerState.phase === 'focus' ? 'break' : 'focus';
      resetTimerPhase(nextPhase, true);
      revealHUD();
    });

    dom.timerPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        const preset = TIMER_PRESETS[key];
        if (!preset) return;
        applyTimerPreset(key, preset.focusMin, preset.breakMin);
        revealHUD();
      });
    });

    dom.btnTimerCustom.addEventListener('click', openCustomTimerModal);
    dom.btnCustomClose.addEventListener('click', closeCustomTimerModal);
    dom.btnCustomCancel.addEventListener('click', closeCustomTimerModal);

    dom.customTimerModal.addEventListener('click', (e) => {
      if (e.target === dom.customTimerModal) closeCustomTimerModal();
    });

    dom.customTimerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const focusVal = clamp(Math.round(Number(dom.inputCustomFocus.value) || 25), 1, 180);
      const breakVal = clamp(Math.round(Number(dom.inputCustomBreak.value) || 5), 1, 60);
      applyTimerPreset('custom', focusVal, breakVal);
      closeCustomTimerModal();
    });

    // Stopwatch controls
    dom.btnSwStart.addEventListener('click', () => {
      toggleStopwatch();
      revealHUD();
    });

    dom.btnSwReset.addEventListener('click', () => {
      resetStopwatch();
      revealHUD();
    });

    // Utility controls
    dom.btnAudioToggle.addEventListener('click', () => {
      toggleAmbientPlayback();
      revealHUD();
    });

    dom.mixerPlayBtn.addEventListener('click', () => {
      toggleAmbientPlayback();
    });

    dom.btnMixerOpen.addEventListener('click', openMixer);
    dom.btnMixerClose.addEventListener('click', closeMixer);
    dom.mixerBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.mixerBackdrop) closeMixer();
    });

    dom.btnTheme.addEventListener('click', () => {
      cycleTheme();
      revealHUD();
    });

    dom.themeChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        applyTheme(chip.dataset.themeChoice, true);
      });
    });

    dom.btnWakeLock.addEventListener('click', () => {
      toggleWakeLock();
      revealHUD();
    });

    dom.btnFullscreen.addEventListener('click', () => {
      toggleFullscreen();
      revealHUD();
    });

    // Sliders
    dom.sliderMaster.addEventListener('input', () => {
      const val = clamp(Math.round(Number(dom.sliderMaster.value) || 0), 0, 100);
      state.audio.master = val;
      audioEngine.setMaster(val);
      updateSliderVisual(dom.sliderMaster, val);
      dom.valMaster.textContent = `${val}%`;
      saveState();
    });

    for (const key of CHANNEL_KEYS) {
      const slider = dom.sliders[key];
      slider.addEventListener('input', () => {
        const val = clamp(Math.round(Number(slider.value) || 0), 0, 100);
        state.audio.channels[key] = val;
        state.audio.activePreset = null;
        audioEngine.setChannel(key, val);
        updateSliderVisual(slider, val);
        dom.vals[key].textContent = `${val}%`;
        dom.quickPresetLabel.textContent = 'Tùy chỉnh';
        renderAudioPresets();
        saveState();
      });

      slider.addEventListener('pointerdown', () => {
        isDraggingSlider = true;
        clearAutoHide();
      });
    }

    dom.sliderMaster.addEventListener('pointerdown', () => {
      isDraggingSlider = true;
      clearAutoHide();
    });

    window.addEventListener('pointerup', () => {
      if (isDraggingSlider) {
        isDraggingSlider = false;
        scheduleAutoHide();
      }
    });

    // Save custom preset
    dom.presetSaveForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawName = dom.presetNameInput.value.trim().slice(0, 24);
      if (!rawName) return;

      const existing = state.audio.customPresets.find(
        (p) => p.name.toLowerCase() === rawName.toLowerCase()
      );
      const snapshot = {
        brown: state.audio.channels.brown,
        pink: state.audio.channels.pink,
        rain: state.audio.channels.rain,
        thunder: state.audio.channels.thunder,
        crackle: state.audio.channels.crackle
      };

      if (existing) {
        existing.channels = snapshot;
        existing.name = rawName;
      } else {
        if (state.audio.customPresets.length >= 16) {
          state.audio.customPresets.shift();
        }
        state.audio.customPresets.push({
          id: `custom-${Date.now()}`,
          name: rawName,
          builtin: false,
          channels: snapshot
        });
      }

      state.audio.activePreset = rawName;
      dom.presetNameInput.value = '';
      saveState();
      syncAudioUI();
      showToast(`Đã lưu preset: ${rawName}`);
    });

    // Wake HUD on interaction
    window.addEventListener('pointerdown', (e) => {
      lastPointerPos = { x: e.clientX, y: e.clientY };
      revealHUD();
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
      const dx = Math.abs(e.clientX - lastPointerPos.x);
      const dy = Math.abs(e.clientY - lastPointerPos.y);
      if (dx + dy > 12) {
        lastPointerPos = { x: e.clientX, y: e.clientY };
        revealHUD();
      }
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.customTimerModal.classList.contains('is-hidden')) {
          closeCustomTimerModal();
        } else if (!dom.mixerBackdrop.classList.contains('is-hidden')) {
          closeMixer();
        }
        return;
      }

      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'm' || e.key === 'M') {
        toggleAmbientPlayback();
      } else if (e.key === ' ' && state.mode === 'timer') {
        e.preventDefault();
        dom.btnTimerStart.click();
      } else if (e.key === ' ' && state.mode === 'stopwatch') {
        e.preventDefault();
        dom.btnSwStart.click();
      }
      revealHUD();
    });

    // Fullscreen & Visibility
    document.addEventListener('fullscreenchange', syncFullscreenUI);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUI);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (state.mode === 'clock') renderClock(true);
        else if (state.mode === 'timer') {
          if (timerState.running) tickTimer();
          else renderTimer(true);
        } else if (state.mode === 'stopwatch') {
          renderStopwatch(true);
        }
        if (state.wakeLockPreferred && !wakeLockSentinel) {
          requestWakeLock(true);
        }
      }
    });

    // Clock / Timer polling loop (drift-free via Date.now())
    window.setInterval(() => {
      if (state.mode === 'clock') {
        renderClock(false);
      }
      if (timerState.running) {
        tickTimer();
      }
    }, 200);
  }

  /* ==========================================================================
   * Service Worker Registration & Init
   * ========================================================================== */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* Silent fallback when served in unsupported contexts */
      });
    });
  }

  function init() {
    applyTheme(state.theme, false);
    if (!isFullscreenSupported()) {
      dom.btnFullscreen.classList.add('is-hidden');
    } else {
      syncFullscreenUI();
    }
    syncAudioUI();
    resetTimerPhase('focus', true);
    setMode(state.mode, true);
    bindEvents();
    startOledPixelShift();
    scheduleAutoHide();
    registerServiceWorker();
  }

  init();
})();
