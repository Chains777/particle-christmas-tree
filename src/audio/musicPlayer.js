const CANDIDATE_AUDIO_FILES = [
  'christmas-knot.mp3',
  '圣诞结.mp3',
  '圣诞结.m4a',
  '圣诞结.flac',
  '圣诞结.wav',
  '圣诞结.ogg',
];

/**
 * 极简本地目录音乐播放器
 * 仅从 ./music/ 目录加载陈奕迅《圣诞结》，不含任何手势音效。
 */
export class MusicPlayer {
  constructor({ barEl, toggleBtn, hintEl, progressFillEl, onToast }) {
    this.barEl = barEl;
    this.toggleBtn = toggleBtn;
    this.hintEl = hintEl;
    this.progressFillEl = progressFillEl;
    this.onToast = onToast || (() => {});

    this.audio = new Audio();
    this.audio.loop = true;
    this.audio.preload = 'auto';
    this.audio.volume = 0.75;

    this.foundSrc = null;
    this.waitingInteraction = false;
    this._fadeRaf = 0;
    this._targetVolume = 0.75;

    this._bindEvents();
  }

  _bindEvents() {
    this.audio.addEventListener('play', () => {
      this.waitingInteraction = false;
      this.barEl.classList.add('playing');
      this.barEl.classList.remove('needs-tap');
      this.hintEl.textContent = '循环播放中';
    });

    this.audio.addEventListener('pause', () => {
      this.barEl.classList.remove('playing');
      if (this.foundSrc && !this.waitingInteraction) {
        this.hintEl.textContent = '已暂停';
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      if (!this.progressFillEl) return;
      const duration = this.audio.duration;
      if (duration && Number.isFinite(duration)) {
        const pct = Math.min(100, Math.max(0, (this.audio.currentTime / duration) * 100));
        this.progressFillEl.style.width = `${pct.toFixed(1)}%`;
      }
    });

    this.toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
  }

  async _findMusicFile() {
    for (const filename of CANDIDATE_AUDIO_FILES) {
      const url = `./music/${encodeURIComponent(filename)}`;
      try {
        const res = await fetch(url, { method: 'HEAD' });
        if (res.ok) {
          return url;
        }
      } catch {
        // 忽略探测异常并尝试下一个常见扩展名
      }
    }
    return null;
  }

  async preload() {
    const src = await this._findMusicFile();
    if (!src) {
      this.foundSrc = null;
      this.barEl.classList.remove('playing', 'needs-tap');
      this.hintEl.textContent = '待放 music/圣诞结.mp3';
      return false;
    }

    if (this.foundSrc !== src) {
      this.foundSrc = src;
      this.audio.src = src;
    }
    this.hintEl.textContent = '已就绪 · 待开启';
    return true;
  }

  async playWithFadeIn(durationMs = 1400) {
    // iOS Safari / 微信浏览器必须在用户点击同步调用栈内直接触发 audio.play()，不能先 await 网络探测
    if (!this.foundSrc) {
      const primaryUrl = `./music/${encodeURIComponent(CANDIDATE_AUDIO_FILES[0])}`;
      this.foundSrc = primaryUrl;
      this.audio.src = primaryUrl;
    }

    cancelAnimationFrame(this._fadeRaf);
    this.audio.volume = 0.01;
    const ok = await this._tryPlay(true);
    if (!ok) {
      this.audio.volume = this._targetVolume;
      // 若默认文件名不存在，再回退探测其他候选扩展名
      const detected = await this._findMusicFile();
      if (detected && detected !== this.foundSrc) {
        this.foundSrc = detected;
        this.audio.src = detected;
        return this._tryPlay(true);
      }
      return false;
    }

    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / Math.max(durationMs, 100));
      const eased = 1 - Math.pow(1 - p, 2);
      this.audio.volume = Math.min(this._targetVolume, 0.01 + (this._targetVolume - 0.01) * eased);
      if (p < 1 && !this.audio.paused) {
        this._fadeRaf = requestAnimationFrame(step);
      } else {
        this.audio.volume = this._targetVolume;
      }
    };
    this._fadeRaf = requestAnimationFrame(step);
    return true;
  }

  async initAndAutoPlay() {
    const ok = await this.preload();
    if (!ok) return false;
    this.audio.volume = this._targetVolume;
    return this._tryPlay(true);
  }

  async _tryPlay(bindUnlockOnBlock = false) {
    try {
      await this.audio.play();
      return true;
    } catch (err) {
      const isBlocked = err && (err.name === 'NotAllowedError' || err.name === 'AbortError');
      if (isBlocked) {
        this.waitingInteraction = true;
        this.barEl.classList.add('needs-tap');
        this.hintEl.textContent = '轻点画面开启';
        if (bindUnlockOnBlock) {
          this._bindOneShotUnlock();
        }
      } else {
        this.hintEl.textContent = '音频加载失败';
      }
      return false;
    }
  }

  _bindOneShotUnlock() {
    if (this._unlockBound) return;
    this._unlockBound = true;

    const unlock = async () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      this._unlockBound = false;
      if (this.foundSrc && this.audio.paused) {
        await this._tryPlay(false);
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
  }

  async toggle() {
    if (!this.foundSrc) {
      const ok = await this.initAndAutoPlay();
      if (!ok && !this.foundSrc) {
        this.onToast('请先将《圣诞结》放到项目 music/圣诞结.mp3');
      }
      return;
    }

    if (this.audio.paused) {
      await this._tryPlay(false);
    } else {
      this.audio.pause();
    }
  }
}
