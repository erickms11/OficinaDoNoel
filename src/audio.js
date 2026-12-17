const BGM_TRACKS = [
  './assets/audio/bgm_workshop.mp3',
  './assets/audio/bgm_workshop2.mp3',
  './assets/audio/bgm_workshop3.mp3',
  './assets/audio/bgm_workshop4.mp3',
  './assets/audio/bgm_workshop5.mp3',
];

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmAudio = null;
    this.bgmTrackIndex = -1;
    this.bgmShuffleBag = [];
    this.bgmUnlocked = false;
    this.bgmCurrentVolume = 0.36;
    this.bgmCurrentRate = 1.0;
    this.duckTimer = 0;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.bgmAudio || !this.bgmUnlocked) return;
        if (document.hidden) {
          this.bgmAudio.pause();
        } else if (!this.muted) {
          this.bgmAudio.play().catch(() => {});
        }
      });
    }
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _nextShuffledTrackIndex() {
    if (this.bgmShuffleBag.length === 0) {
      const bag = BGM_TRACKS.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Avoid repeating the track that just finished
      if (bag.length > 1 && bag[0] === this.bgmTrackIndex) {
        [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
      }
      this.bgmShuffleBag = bag;
    }
    return this.bgmShuffleBag.shift();
  }

  _ensureBgm(trackIndex = null) {
    if (typeof Audio === 'undefined') return null;

    if (!this.bgmAudio) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.loop = false;
      audio.volume = this.muted ? 0 : this.bgmCurrentVolume;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
      if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
      audio.addEventListener('ended', () => {
        this._loadTrack(this._nextShuffledTrackIndex(), true);
      });
      this.bgmAudio = audio;
    }

    if (trackIndex !== null) {
      const idx = ((trackIndex % BGM_TRACKS.length) + BGM_TRACKS.length) % BGM_TRACKS.length;
      if (this.bgmTrackIndex !== idx) {
        this._loadTrack(idx, this.bgmUnlocked && !this.muted);
      }
    } else if (this.bgmTrackIndex === -1) {
      this._loadTrack(this._nextShuffledTrackIndex(), this.bgmUnlocked && !this.muted);
    }

    return this.bgmAudio;
  }

  _loadTrack(idx, autoplay = false) {
    if (!this.bgmAudio) return;
    this.bgmTrackIndex = idx;
    this.bgmAudio.src = BGM_TRACKS[idx];
    this.bgmAudio.currentTime = 0;
    this.bgmAudio.playbackRate = this.bgmCurrentRate;
    if ('preservesPitch' in this.bgmAudio) this.bgmAudio.preservesPitch = true;
    if (autoplay && !this.muted) {
      this.bgmAudio.play().catch(() => {});
    }
  }

  unlockBgm() {
    this.bgmUnlocked = true;
    const audio = this._ensureBgm(null);
    if (audio && !this.muted && audio.paused) {
      audio.play().catch(() => {});
    }
  }

  selectTrackForDay() {
    this._ensureBgm(this._nextShuffledTrackIndex());
  }

  syncBgm(game, dt = 0.016) {
    if (!this.bgmUnlocked || !this.bgmAudio) return;

    if (this.muted) {
      if (!this.bgmAudio.paused) this.bgmAudio.pause();
      return;
    }

    if (this.bgmAudio.paused && game.status !== 'title') {
      this.bgmAudio.play().catch(() => {});
    }

    // Target volume by game state (ducked in menus/pause, clear during gameplay)
    let targetVol = 0.36;
    if (game.status === 'playing') {
      targetVol = 0.36;
    } else if (game.status === 'paused' || game.status === 'recipes' || game.status === 'day_intro' || game.status === 'shop') {
      targetVol = 0.16;
    } else if (game.status === 'day_win' || game.status === 'day_lose' || game.status === 'campaign_win') {
      targetVol = 0.10;
    } else {
      targetVol = 0.18;
    }

    // Smooth tempo rush when timer is running low (last 25% or <= 20s): 1.0x -> 1.22x
    let targetRate = 1.0;
    if (game.status === 'playing' && game.dayDuration > 0) {
      const rushThreshold = Math.min(20, game.dayDuration * 0.28);
      if (game.timeLeft <= rushThreshold) {
        const urgency = Math.max(0, Math.min(1, 1 - game.timeLeft / Math.max(1, rushThreshold)));
        targetRate = 1.0 + urgency * 0.22;
      }
    }

    if (this.duckTimer > 0) {
      this.duckTimer = Math.max(0, this.duckTimer - dt);
      targetVol *= 0.55;
    }

    const alpha = Math.min(1, dt * 3.5);
    this.bgmCurrentVolume += (targetVol - this.bgmCurrentVolume) * alpha;
    this.bgmCurrentRate += (targetRate - this.bgmCurrentRate) * alpha;

    this.bgmAudio.volume = Math.max(0, Math.min(1, this.bgmCurrentVolume));
    if (Math.abs(this.bgmAudio.playbackRate - this.bgmCurrentRate) > 0.002) {
      this.bgmAudio.playbackRate = this.bgmCurrentRate;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.bgmAudio) {
      if (this.muted) {
        this.bgmAudio.pause();
      } else if (this.bgmUnlocked) {
        this.bgmAudio.volume = this.bgmCurrentVolume;
        this.bgmAudio.play().catch(() => {});
      }
    }
    return this.muted;
  }

  _tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0, slideTo = null) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(eventType) {
    if (this.muted) return;
    // Subtle pitch & gain variation (~±6% / ±10%) kills robotic "machine-gun" repetition
    const vary = () => 0.94 + Math.random() * 0.12;
    const vol = (base) => base * (0.9 + Math.random() * 0.2);

    switch (eventType) {
      case 'click': {
        const p = vary();
        this._tone(540 * p, 0.07, 'triangle', vol(0.06), 0, 660 * p);
        break;
      }
      case 'pickup': {
        const p = vary();
        this._tone(480 * p, 0.09, 'sine', vol(0.08), 0, 740 * p);
        break;
      }
      case 'place': {
        const p = vary();
        this._tone(340 * p, 0.09, 'triangle', vol(0.07), 0, 260 * p);
        break;
      }
      case 'ready':
        this._tone(659, 0.12, 'sine', 0.075, 0);
        this._tone(880, 0.16, 'sine', 0.075, 0.07);
        break;
      case 'deliver':
        this.duckTimer = Math.max(this.duckTimer, 0.55);
        this._tone(523, 0.12, 'triangle', 0.095, 0);
        this._tone(659, 0.12, 'triangle', 0.095, 0.06);
        this._tone(784, 0.18, 'triangle', 0.095, 0.12);
        break;
      case 'buy':
        this._tone(587, 0.1, 'sine', 0.08, 0);
        this._tone(880, 0.18, 'sine', 0.08, 0.07);
        break;
      case 'error':
        this._tone(210, 0.14, 'sawtooth', 0.045, 0, 160);
        break;
      case 'win':
        this.duckTimer = Math.max(this.duckTimer, 1.4);
        [523, 659, 784, 1046].forEach((f, idx) => {
          this._tone(f, 0.22, 'triangle', 0.095, idx * 0.09);
        });
        break;
      case 'lose':
        this.duckTimer = Math.max(this.duckTimer, 1.2);
        [392, 349, 311, 261].forEach((f, idx) => {
          this._tone(f, 0.22, 'sine', 0.085, idx * 0.11);
        });
        break;
      default:
        break;
    }
  }
}
