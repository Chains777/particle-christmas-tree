import { THEMES } from './themes.js';
import { TreeScene } from './scene/treeScene.js';
import { loadPresetPhotos } from './scene/memoryCards.js';
import { HandController } from './gesture/handController.js';
import { MusicPlayer } from './audio/musicPlayer.js';

const container = document.getElementById('canvas-container');
const prologueOverlay = document.getElementById('prologue-overlay');
const btnStartSurprise = document.getElementById('btn-start-surprise');
const heroTitleEl = document.getElementById('hero-title');
const btnReplay = document.getElementById('btn-replay');
const btnCamera = document.getElementById('btn-camera');
const cameraStatusEl = document.getElementById('camera-status');
const btnMorph = document.getElementById('btn-morph');
const btnPulse = document.getElementById('btn-pulse');
const btnThemeMenu = document.getElementById('btn-theme-menu');
const themePopover = document.getElementById('theme-popover');
const themeNameEl = document.getElementById('theme-name');
const themeSwatchesEl = document.getElementById('theme-swatches');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnHideUi = document.getElementById('btn-hide-ui');
const btnRestoreUi = document.getElementById('btn-restore-ui');

const musicBarEl = document.getElementById('music-bar');
const btnMusicToggle = document.getElementById('btn-music-toggle');
const musicHintEl = document.getElementById('music-hint');
const musicProgressFill = document.getElementById('music-progress-fill');

const btnGuide = document.getElementById('btn-guide');
const guidePopover = document.getElementById('guide-popover');

const pipWrapper = document.getElementById('pip-wrapper');
const gestureBadgeEl = document.getElementById('gesture-badge');
const btnPipToggle = document.getElementById('btn-pip-toggle');
const webcamVideo = document.getElementById('webcam-video');
const handCanvas = document.getElementById('hand-canvas');

const photoModal = document.getElementById('photo-modal');
const photoModalImg = document.getElementById('photo-modal-img');
const photoModalCaption = document.getElementById('photo-modal-caption');
const btnModalClose = document.getElementById('btn-modal-close');
const toastEl = document.getElementById('toast');

let toastTimer = 0;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('visible');
  }, 2400);
}

let currentThemeIndex = 0;
const swatchButtons = [];

function openPhotoModal(item) {
  if (!item || !item.previewDataUrl) return;
  photoModalImg.src = item.previewDataUrl;
  photoModalCaption.textContent = item.caption || 'Merry Christmas';
  photoModal.classList.remove('hidden');
}

function closePhotoModal() {
  photoModal.classList.add('hidden');
}

const treeScene = new TreeScene(container, THEMES[0], {
  onCardSelect: (_idx, item) => {
    openPhotoModal(item);
  },
  onTitleReveal: (visible) => {
    heroTitleEl.classList.toggle('revealed', Boolean(visible));
  },
  onHudReveal: (visible) => {
    document.body.classList.toggle('opening-cinema', !visible);
  },
});

loadPresetPhotos((slotIndex, img, caption) => {
  treeScene.updateMemoryPhoto(slotIndex, img, caption);
});

function applyTheme(index, withToast = false) {
  currentThemeIndex = ((index % THEMES.length) + THEMES.length) % THEMES.length;
  const theme = THEMES[currentThemeIndex];

  treeScene.setTheme(theme);
  handController.setAccentColor(theme.accent);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent', theme.accent);
  rootStyle.setProperty('--accent-rgb', theme.accentRgb);
  rootStyle.setProperty('--accent-glow', theme.accentGlow);
  rootStyle.setProperty('--bg-top', theme.bgTop);
  rootStyle.setProperty('--bg-bottom', theme.bgBottom);

  themeNameEl.textContent = theme.name;
  swatchButtons.forEach((btn, idx) => {
    btn.classList.toggle('active', idx === currentThemeIndex);
  });

  if (withToast) {
    showToast(`已切换主题：${theme.name}`);
  }
}

function updateMorphButtonUI(targetMorph) {
  const isScattered = targetMorph >= 0.5;
  btnMorph.classList.toggle('active', isScattered);
  const label = btnMorph.querySelector('.btn-label');
  if (label) label.textContent = isScattered ? '聚拢' : '散开';
}

THEMES.forEach((theme, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'swatch-btn';
  btn.title = theme.name;
  btn.setAttribute('aria-label', `切换到${theme.name}主题`);
  btn.style.background = theme.swatchGradient;
  btn.style.setProperty('--swatch-glow', theme.accentGlow);
  btn.addEventListener('click', () => {
    applyTheme(idx, true);
    treeScene.triggerPulse();
  });
  themeSwatchesEl.appendChild(btn);
  swatchButtons.push(btn);
});

const handController = new HandController({
  videoEl: webcamVideo,
  canvasEl: handCanvas,
  onStatus: (msg) => {
    cameraStatusEl.textContent = msg;
  },
  onGestureLabel: (label) => {
    gestureBadgeEl.textContent = label;
  },
  onMorphChange: (target) => {
    if (Math.abs(treeScene.targetMorph - target) > 0.1) {
      treeScene.setTargetMorph(target);
      updateMorphButtonUI(target);
    }
  },
  onHandMove: (vx, vy) => {
    treeScene.applyGestureRotation(vx, vy);
  },
  onPinchStart: () => {
    // 仅在圣诞树散开态下触发：捏住召唤照片飞向镜头前（已移除手势换色与星光脉冲）
    if (treeScene.targetMorph >= 0.5) {
      const summoned = treeScene.summonNextMemoryToCamera();
      if (summoned && summoned.item) {
        showToast(`✨ ${summoned.item.caption || '圣诞回忆'}`);
      }
    }
  },
  onPinchEnd: () => {
    // 松开手指时照片平滑飞回星河原位
    treeScene.clearFocusedMemory();
  },
  getPinchLabel: () => (treeScene.targetMorph >= 0.5 ? '🤏 捏住 · 照片飞向镜头（松开飞回）' : '👋 移动手掌 · 旋转视角'),
});

applyTheme(0, false);

const musicPlayer = new MusicPlayer({
  barEl: musicBarEl,
  toggleBtn: btnMusicToggle,
  hintEl: musicHintEl,
  progressFillEl: musicProgressFill,
  onToast: showToast,
});
musicPlayer.preload();

let prologueDismissed = false;
function launchChristmasSurprise() {
  if (prologueDismissed) return;
  prologueDismissed = true;

  document.body.classList.remove('opening-prologue');
  document.body.classList.add('opening-cinema');

  if (prologueOverlay) {
    prologueOverlay.classList.add('leaving');
    setTimeout(() => {
      prologueOverlay.classList.add('hidden');
    }, 760);
  }

  // 在用户点击手势内同步淡入播放音乐，彻底避免浏览器自动播放拦截
  musicPlayer.playWithFadeIn(1400);
  treeScene.startOpening();
}

if (btnStartSurprise) {
  btnStartSurprise.addEventListener('click', (e) => {
    e.stopPropagation();
    launchChristmasSurprise();
  });
}

function closePopovers() {
  themePopover.classList.add('hidden');
  btnThemeMenu.setAttribute('aria-expanded', 'false');
  guidePopover.classList.add('hidden');
  btnGuide.setAttribute('aria-expanded', 'false');
}

btnThemeMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = themePopover.classList.contains('hidden');
  closePopovers();
  if (willOpen) {
    themePopover.classList.remove('hidden');
    btnThemeMenu.setAttribute('aria-expanded', 'true');
  }
});

btnGuide.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = guidePopover.classList.contains('hidden');
  closePopovers();
  if (willOpen) {
    guidePopover.classList.remove('hidden');
    btnGuide.setAttribute('aria-expanded', 'true');
  }
});

themePopover.addEventListener('click', (e) => e.stopPropagation());
guidePopover.addEventListener('click', (e) => e.stopPropagation());
window.addEventListener('click', closePopovers);

btnReplay.addEventListener('click', () => {
  closePopovers();
  treeScene.replayIntro();
  updateMorphButtonUI(0);
  showToast('正在重播极光拉幕开场动画');
});

btnCamera.addEventListener('click', async () => {
  if (handController.running) {
    handController.stop();
    treeScene.setGestureTracking(false);
    btnCamera.classList.remove('active');
    btnCamera.querySelector('.btn-label').textContent = '手势';
    cameraStatusEl.textContent = '鼠标交互就绪';
    pipWrapper.classList.add('hidden');
    return;
  }

  btnCamera.disabled = true;
  btnCamera.querySelector('.btn-label').textContent = '启动中';
  pipWrapper.classList.remove('hidden');

  const ok = await handController.start();
  btnCamera.disabled = false;

  if (ok) {
    treeScene.setGestureTracking(true);
    btnCamera.classList.add('active');
    btnCamera.querySelector('.btn-label').textContent = '关闭手势';
    showToast('AI 手势已开启：握拳聚拢 · 张掌散开 · 散开捏住看照片');
  } else {
    treeScene.setGestureTracking(false);
    btnCamera.classList.remove('active');
    btnCamera.querySelector('.btn-label').textContent = '手势';
    pipWrapper.classList.add('hidden');
    showToast(cameraStatusEl.textContent);
  }
});

btnMorph.addEventListener('click', () => {
  const target = treeScene.toggleMorph();
  updateMorphButtonUI(target);
});

btnPulse.addEventListener('click', () => {
  treeScene.triggerPulse();
});

btnModalClose.addEventListener('click', closePhotoModal);
photoModal.addEventListener('click', (e) => {
  if (e.target === photoModal) closePhotoModal();
});

btnPipToggle.addEventListener('click', () => {
  const minimized = pipWrapper.classList.toggle('minimized');
  btnPipToggle.textContent = minimized ? '+' : '−';
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function toggleUiVisibility() {
  closePopovers();
  document.body.classList.toggle('ui-hidden');
}

btnFullscreen.addEventListener('click', toggleFullscreen);
btnHideUi.addEventListener('click', toggleUiVisibility);
btnRestoreUi.addEventListener('click', toggleUiVisibility);

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

  // 序幕待启阶段：支持 Enter / Space 开启惊喜，屏蔽其余主场景快捷键防止误触
  if (!prologueDismissed) {
    if (e.key === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      launchChristmasSurprise();
    }
    return;
  }

  if (e.key === 'Escape') {
    closePhotoModal();
    closePopovers();
    treeScene.clearFocusedMemory();
  } else if (e.key === 'r' || e.key === 'R') {
    closePopovers();
    treeScene.replayIntro();
    updateMorphButtonUI(0);
    showToast('正在重播极光拉幕开场动画');
  } else if (e.code === 'Space') {
    e.preventDefault();
    const target = treeScene.toggleMorph();
    updateMorphButtonUI(target);
  } else if (e.key === 't' || e.key === 'T') {
    applyTheme(currentThemeIndex + 1, true);
    treeScene.triggerPulse();
  } else if (e.key === 'm' || e.key === 'M') {
    musicPlayer.toggle();
  } else if (e.key === 'h' || e.key === 'H') {
    toggleUiVisibility();
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
  }
});
