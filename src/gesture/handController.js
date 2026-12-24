const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const REMOTE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LOCAL_MODEL_URL = './models/hand_landmarker.task';

// MediaPipe 21 关键点标准手部骨骼连线
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * 摄像头 AI 手势控制器
 * 基于 @mediapipe/tasks-vision 的 HandLandmarker 懒加载识别 4 种核心手势，
 * 并在右下角画中画 Canvas 上镜像绘制实时画面与 21 点发光骨骼。
 */
export class HandController {
  constructor({
    videoEl,
    canvasEl,
    onStatus,
    onGestureLabel,
    onMorphChange,
    onHandMove,
    onPinchStart,
    onPinchEnd,
    getPinchLabel,
  }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.onStatus = onStatus || (() => {});
    this.onGestureLabel = onGestureLabel || (() => {});
    this.onMorphChange = onMorphChange || (() => {});
    this.onHandMove = onHandMove || (() => {});
    this.onPinchStart = onPinchStart || (() => {});
    this.onPinchEnd = onPinchEnd || (() => {});
    this.getPinchLabel = getPinchLabel || (() => '🤏 捏住 · 照片飞向镜头');

    this.isMobile =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && Math.min(window.innerWidth, window.innerHeight) <= 1024));
    this._lastInferMs = 0;
    this._lastResults = null;

    this.handLandmarker = null;
    this.stream = null;
    this.running = false;
    this._rafId = 0;
    this._lastVideoTime = -1;
    this.accentColor = '#ffd166';

    // 平滑与防抖状态
    this.smoothPalmX = null;
    this.smoothPalmY = null;
    this.lastGesture = null;
    this.gestureFrames = 0;
    this.wasPinching = false;
    this._pinchEnterFrames = 0;
    this._pinchExitFrames = 0;
  }

  setAccentColor(color) {
    this.accentColor = color || '#ffd166';
  }

  async _resolveModelUrl() {
    try {
      const resp = await fetch(LOCAL_MODEL_URL, { method: 'HEAD' });
      if (resp.ok) return LOCAL_MODEL_URL;
    } catch {
      // 忽略本地探测错误，回退远程模型
    }
    return REMOTE_MODEL_URL;
  }

  async _ensureModel() {
    if (this.handLandmarker) return;

    this.onStatus('正在加载 AI 手势模型...');
    const visionModule = await import('@mediapipe/tasks-vision');
    const { FilesetResolver, HandLandmarker } = visionModule;

    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    const modelAssetPath = await this._resolveModelUrl();

    try {
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    } catch {
      // 部分设备不支持 WebGL Delegate 时降级到 CPU
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    }
  }

  async start() {
    if (this.running) return true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('当前环境不支持摄像头（请使用 HTTPS 或 localhost），可用鼠标交互');
      return false;
    }

    try {
      this.onStatus('正在请求摄像头权限...');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: this.isMobile ? 320 : 640 },
          height: { ideal: this.isMobile ? 240 : 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      await this._ensureModel();

      this.running = true;
      this._lastVideoTime = -1;
      this.smoothPalmX = null;
      this.smoothPalmY = null;
      this.lastGesture = null;
      this.gestureFrames = 0;
      this.wasPinching = false;
      this._pinchEnterFrames = 0;
      this._pinchExitFrames = 0;

      this.onStatus('AI 手势识别运行中');
      this.onGestureLabel('请将手掌置于镜头前');
      this._loop();
      return true;
    } catch (err) {
      this.stop();
      const msg = this._formatError(err);
      this.onStatus(msg);
      return false;
    }
  }

  _formatError(err) {
    const name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return '摄像头权限被拒绝，已保持鼠标/触控交互';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '未检测到可用摄像头，已保持鼠标/触控交互';
    }
    if (name === 'NotReadableError') {
      return '摄像头正被其他程序占用，可用鼠标交互';
    }
    return '手势模型加载受限（可继续使用鼠标与按钮交互）';
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._rafId);

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }

    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }

    if (this.wasPinching) {
      this.wasPinching = false;
      this.onPinchEnd();
    }
    this._pinchEnterFrames = 0;
    this._pinchExitFrames = 0;
    this.smoothPalmX = null;
    this.smoothPalmY = null;
    this.onGestureLabel('手势已关闭');
  }

  _loop() {
    if (!this.running) return;
    this._rafId = requestAnimationFrame(() => this._loop());

    if (this.videoEl.readyState < 2) return;

    const nowMs = performance.now();
    const minInterval = this.isMobile ? 55 : 0;
    let results = null;
    if (this.videoEl.currentTime !== this._lastVideoTime && nowMs - this._lastInferMs >= minInterval) {
      this._lastVideoTime = this.videoEl.currentTime;
      this._lastInferMs = nowMs;
      results = this.handLandmarker.detectForVideo(this.videoEl, nowMs);
      this._lastResults = results;
    }

    this._drawPipFrame(results || this._lastResults);
    if (results) {
      this._processResults(results, nowMs);
    }
  }

  _drawPipFrame(results) {
    const { width, height } = this.canvasEl;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    // 镜像绘制摄像头视频
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.globalAlpha = 0.72;
    ctx.drawImage(this.videoEl, 0, 0, width, height);
    ctx.restore();

    const landmarks = results && results.landmarks && results.landmarks[0];
    if (!landmarks) return;

    // 绘制镜像后的 21 点骨骼连线
    const mirrorX = (x) => (1 - x) * width;
    const mapY = (y) => y * height;

    ctx.lineWidth = 2;
    ctx.strokeStyle = this.accentColor;
    ctx.shadowColor = this.accentColor;
    ctx.shadowBlur = 8;

    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(mirrorX(landmarks[a].x), mapY(landmarks[a].y));
      ctx.lineTo(mirrorX(landmarks[b].x), mapY(landmarks[b].y));
    }
    ctx.stroke();

    // 捏合高亮拇指与食指指尖连线
    if (this.wasPinching) {
      ctx.beginPath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.moveTo(mirrorX(landmarks[4].x), mapY(landmarks[4].y));
      ctx.lineTo(mirrorX(landmarks[8].x), mapY(landmarks[8].y));
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    for (let i = 0; i < landmarks.length; i++) {
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.fillStyle = isTip ? '#ffffff' : this.accentColor;
      ctx.beginPath();
      ctx.arc(mirrorX(landmarks[i].x), mapY(landmarks[i].y), isTip ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _processResults(results, nowMs) {
    const lm = results.landmarks && results.landmarks[0];
    if (!lm) {
      this.smoothPalmX = null;
      this.smoothPalmY = null;
      if (this.wasPinching) {
        this.wasPinching = false;
        this.onPinchEnd();
      }
      this._pinchEnterFrames = 0;
      this._pinchExitFrames = 0;
      this.gestureFrames = 0;
      this.onGestureLabel('未检测到手部');
      return;
    }

    const wrist = lm[0];
    const midMcp = lm[9];
    const palmScale = Math.max(dist2D(wrist, midMcp), 0.04);

    // 1. 捏合状态机（双阈值迟滞 + 2 帧防抖）：捏住触发 onPinchStart，松开触发 onPinchEnd
    const pinchRatio = dist2D(lm[4], lm[8]) / palmScale;
    const otherTipsAvg =
      (dist2D(wrist, lm[12]) + dist2D(wrist, lm[16]) + dist2D(wrist, lm[20])) / (3 * palmScale);

    if (!this.wasPinching) {
      const enterRaw = pinchRatio < 0.36 && otherTipsAvg > 1.05;
      this._pinchEnterFrames = enterRaw ? this._pinchEnterFrames + 1 : 0;
      this._pinchExitFrames = 0;
      if (this._pinchEnterFrames >= 2) {
        this.wasPinching = true;
        this._pinchEnterFrames = 0;
        this.onPinchStart();
      }
    } else {
      // 松开判定放宽到 > 0.48，避免捏住时轻微手抖导致照片来回闪跳；握拳时亦视为松开捏合
      const exitRaw = pinchRatio > 0.48 || otherTipsAvg < 0.92;
      this._pinchExitFrames = exitRaw ? this._pinchExitFrames + 1 : 0;
      this._pinchEnterFrames = 0;
      if (this._pinchExitFrames >= 2) {
        this.wasPinching = false;
        this._pinchExitFrames = 0;
        this.onPinchEnd();
      }
    }
    const isPinching = this.wasPinching;

    // 2. 四指伸展平均归一化距离，判定握拳 / 张掌
    const fourTipsAvg =
      (dist2D(wrist, lm[8]) + dist2D(wrist, lm[12]) + dist2D(wrist, lm[16]) + dist2D(wrist, lm[20])) /
      (4 * palmScale);

    let detected = 'move';
    if (isPinching) {
      detected = 'pinch';
    } else if (fourTipsAvg < 1.18) {
      detected = 'fist';
    } else if (fourTipsAvg > 1.62) {
      detected = 'open';
    }

    if (detected === this.lastGesture) {
      this.gestureFrames++;
    } else {
      this.lastGesture = detected;
      this.gestureFrames = 1;
    }

    if (detected === 'fist' && this.gestureFrames >= 4) {
      this.onMorphChange(0);
      this.onGestureLabel('✊ 握拳 · 聚拢圣诞树');
    } else if (detected === 'open' && this.gestureFrames >= 4) {
      this.onMorphChange(1);
      this.onGestureLabel('🖐️ 张掌 · 漫天星河');
    } else if (detected === 'pinch') {
      this.onGestureLabel(this.getPinchLabel());
    } else {
      this.onGestureLabel('👋 移动手掌 · 旋转视角');
    }

    // 3. EMA 平滑追踪掌心位置控制视角旋转
    const alpha = 0.22;
    if (this.smoothPalmX === null) {
      this.smoothPalmX = midMcp.x;
      this.smoothPalmY = midMcp.y;
    } else {
      const prevX = this.smoothPalmX;
      this.smoothPalmX += (midMcp.x - this.smoothPalmX) * alpha;
      this.smoothPalmY += (midMcp.y - this.smoothPalmY) * alpha;

      // 镜像方向：向右移动手掌时，树向右自然旋转
      const dx = -(this.smoothPalmX - prevX);
      const tiltY = (0.5 - this.smoothPalmY) * 0.75;
      if (Math.abs(dx) > 0.0008) {
        this.onHandMove(dx * 6.2, tiltY);
      } else {
        this.onHandMove(0, tiltY);
      }
    }
  }
}
