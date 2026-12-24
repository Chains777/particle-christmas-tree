import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  buildDefaultMemoryItems,
  createPolaroidTexture,
  createWireframeGiftBox,
} from './memoryCards.js';
import {
  sampleTwinSpiralPoint,
  sampleDivePoint,
  createAuroraCurtains,
  createMountainSilhouette,
  createNightLake,
  createSilverSixPointStar,
  createTwinMeteorSystem,
  createWhiteNeonRibbon,
  createTreeOrnaments,
} from './nightEnvironment.js';

const LAKE_Y = -4.35;
const TREE_BASE_Y = -4.25;
const TREE_HEIGHT = 9.2;
const TREE_TOP_Y = TREE_BASE_Y + TREE_HEIGHT; // +4.95

// 移动端与 iPad 触屏设备检测：仅对移动端自动启用流畅画质档位，PC 保持满血渲染
const IS_MOBILE_GPU =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && Math.min(window.innerWidth, window.innerHeight) <= 1024));

// 方案 4 五段式电影感开场时间轴（点击「开启惊喜」后约 6.25s）
const INTRO_DIVE_START = 0.45;   // 苍穹双流星划破极光开始俯冲
const INTRO_DIVE_END = 1.65;     // 俯冲结束，双流星精准触及湖面并完成镜头下摇
const INTRO_IMPACT_END = 1.95;   // 湖心水波激荡与短暂反弹蓄力（1.65 - 1.95s）
const INTRO_WEAVE_SEC = 2.80;    // 双流星对旋编织圣诞树（1.95 - 4.75s）
const INTRO_CLIMAX_SEC = INTRO_IMPACT_END + INTRO_WEAVE_SEC; // 4.75s 树顶超新星绽放
const ORBIT_REVEAL_START = 4.95; // 8 组拍立得与金线礼盒顺时针依次展开（4.95 - 6.25s）
const HUD_REVEAL_TIME = 5.45;    // 四周极简控制栏与音乐条轻柔淡入

// 三段电影运镜关键帧：仰望极暗星空 -> 俯冲观湖位（与 OrbitControls 极角连续无跳变）-> 标准观演位
const CAM_SKY_POS = new THREE.Vector3(0, 2.2, 23.5);
const CAM_SKY_TARGET = new THREE.Vector3(0, 12.2, 0);
const CAM_PRE_TREE_POS = new THREE.Vector3(0, 1.05, 20.6);
const CAM_PRE_TREE_TARGET = new THREE.Vector3(0, 0.15, 0);
const CAM_END_POS = new THREE.Vector3(0, 1.2, 17.8);
const CAM_END_TARGET = new THREE.Vector3(0, 0.3, 0);

function easeOutBackJS(x) {
  const t = Math.max(0, Math.min(1, x));
  const c1 = 1.65;
  const c3 = c1 + 1.0;
  const xm = t - 1.0;
  return 1.0 + c3 * xm * xm * xm + c1 * xm * xm;
}

function easeOutCubicJS(x) {
  const t = Math.max(0, Math.min(1, x));
  return 1.0 - Math.pow(1.0 - t, 3);
}

/**
 * 电影级三段变速螺旋上升曲线：轻盈起势 -> 中段加速对旋 -> 临顶短暂蓄力收束
 */
function sampleWeaveCurve(raw) {
  const t = Math.max(0, Math.min(1, raw));
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const accel = Math.pow(t, 1.12);
  return cubic * 0.72 + accel * 0.28;
}

const TREE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uGrowth;
  uniform float uMorph;
  uniform float uMorphDir;
  uniform float uPixelRatio;
  uniform float uPulseProgress;
  uniform float uPulseStrength;

  attribute vec3 aScatterPos;
  attribute float aRole;
  attribute float aSize;
  attribute float aPhase;
  attribute float aMix;
  attribute float aHeightNorm;
  attribute float aSeed;
  attribute float aDir;

  varying float vRole;
  varying float vPhase;
  varying float vMix;
  varying float vPulse;
  varying float vHeightNorm;
  varying float vSnapFlash;
  varying float vVis;
  varying float vDir;

  mat2 rot2D(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat2(c, -s, s, c);
  }

  // 轻盈弹性过冲回弹曲线（到位微震）
  float easeOutBack(float x) {
    float t = clamp(x, 0.0, 1.0);
    float c1 = 1.62;
    float c3 = c1 + 1.0;
    float xm = t - 1.0;
    return 1.0 + c3 * xm * xm * xm + c1 * xm * xm;
  }

  void main() {
    vRole = aRole;
    vPhase = aPhase;
    vMix = aMix;
    vHeightNorm = aHeightNorm;
    vDir = aDir;

    // =====================================================================
    // 1. 开场汇聚（质感 A）：干净起手 + 双涡流错峰弧线吸入 + 到位弹性闪耀
    // =====================================================================
    float delay = aHeightNorm * 0.80 + aSeed * 0.22;
    float prog = clamp((uGrowth * 1.28 - delay) / 0.28, 0.0, 1.0);
    float visOpen = smoothstep(0.0, 0.24, prog);

    float rTarget = length(position.xz);
    float baseAng = atan(position.z, position.x);
    float eSpring = easeOutBack(prog);

    // 从双流星外缘沿三维弯曲弧线与对旋涡流吸入树冠，带弹性回弹
    float rStart = rTarget * (2.35 + aSeed * 0.85) + 1.15;
    float rCur = mix(rStart, rTarget, eSpring);
    float vortexSpin = aDir * pow(1.0 - prog, 1.55) * (3.0 + aSeed * 1.35);
    float angCur = baseAng + vortexSpin;

    vec3 assembledPos;
    assembledPos.x = cos(angCur) * rCur;
    assembledPos.z = sin(angCur) * rCur;
    assembledPos.y = position.y - pow(1.0 - prog, 1.4) * 0.95 + sin(prog * 3.14159265) * 0.42;

    // 树体成型后的常驻微呼吸
    float breath = sin(uTime * 1.35 + aPhase) * 0.03 * smoothstep(0.85, 1.0, prog);
    assembledPos.y += breath;

    // 到位瞬间（prog ≈ 0.88）锐利银金闪耀，完结时精准归零
    float openSnap = exp(-pow((prog - 0.88) * 13.0, 2.0))
                   * smoothstep(1.0, 0.985, prog)
                   * step(0.05, prog);

    // =====================================================================
    // 2. 交互「星河爆散 <-> 聚拢」错峰双涡流弧线与聚拢回弹
    // =====================================================================
    vec3 finalPos = assembledPos;
    float morphSnap = 0.0;

    if (uMorph > 0.0005) {
      float mSeedDelay = aSeed * 0.26;
      float mLocal;
      float easeM;
      float swirlAng;
      float archY;

      if (uMorphDir > 0.5) {
        // 爆散：错峰加速沿对旋弧线飞向星河
        mLocal = clamp((uMorph * 1.26 - mSeedDelay), 0.0, 1.0);
        easeM = smoothstep(0.0, 1.0, mLocal);
        swirlAng = aDir * sin(easeM * 3.14159265) * (2.1 + aMix * 1.2);
        archY = sin(easeM * 3.14159265) * 0.55;
        finalPos = mix(assembledPos, aScatterPos, easeM);
      } else {
        // 聚拢：从星河错峰磁吸回归，带 easeOutBack 弹性微震与到位闪耀
        float gProg = clamp(((1.0 - uMorph) * 1.26 - mSeedDelay), 0.0, 1.0);
        float gSpring = easeOutBack(gProg);
        easeM = 1.0 - gProg;
        swirlAng = aDir * pow(1.0 - gProg, 1.45) * (2.8 + aSeed * 1.25);
        archY = sin(gProg * 3.14159265) * 0.48;
        finalPos = mix(aScatterPos, assembledPos, gSpring);
        morphSnap = exp(-pow((gProg - 0.88) * 13.0, 2.0))
                  * smoothstep(1.0, 0.985, gProg)
                  * step(0.05, gProg);
      }

      finalPos.xz = rot2D(swirlAng * 0.68) * finalPos.xz;
      finalPos.y += archY;
      finalPos.x += sin(uTime * 0.45 + aPhase * 1.7) * 0.18 * easeM;
      finalPos.y += cos(uTime * 0.38 + aPhase * 1.3) * 0.18 * easeM;
    }

    // 防止开场弧线或星河爆散粒子穿入湖面以下
    finalPos.y = max(finalPos.y, -4.18);

    // =====================================================================
    // 3. 星光脉冲波纹（树顶交汇光浪 / 手势脉冲）
    // =====================================================================
    float mAmt = smoothstep(0.0, 1.0, uMorph);
    float radialNorm = clamp(length(aScatterPos) / 14.0, 0.0, 1.0);
    float waveCoord = mix(1.0 - aHeightNorm, radialNorm, mAmt);
    float distToWave = abs(waveCoord - uPulseProgress);
    float pulse = exp(-pow(distToWave * 9.0, 2.0)) * uPulseStrength;

    vPulse = pulse;
    vSnapFlash = max(openSnap, morphSnap);
    vVis = visOpen;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float flicker = 0.82 + 0.24 * sin(uTime * (2.0 + aMix * 2.5) + aPhase);
    float sizeFactor = aSize * mix(0.55, 1.0, visOpen) * flicker * (1.0 + pulse * 0.9 + vSnapFlash * 0.72);
    gl_PointSize = visOpen > 0.005
      ? clamp(sizeFactor * uPixelRatio * (104.0 / max(-mvPosition.z, 2.0)), 1.2, 32.0)
      : 0.0;
  }
`;

const TREE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorTreeDeep;
  uniform vec3 uColorTree;
  uniform vec3 uColorRibbon;
  uniform vec3 uColorOrnament;
  uniform vec3 uColorStar;

  varying float vRole;
  varying float vPhase;
  varying float vMix;
  varying float vPulse;
  varying float vHeightNorm;
  varying float vSnapFlash;
  varying float vVis;
  varying float vDir;

  void main() {
    if (vVis <= 0.01) discard;

    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = smoothstep(0.45, 0.03, d);
    float glow = pow(max(0.0, 1.0 - d * 2.0), 3.0);

    float sparkleWeight = step(0.5, vRole);
    float crossRay = exp(-abs(uv.x) * 20.0) * exp(-abs(uv.y) * 5.5)
                   + exp(-abs(uv.y) * 20.0) * exp(-abs(uv.x) * 5.5);
    float shape = glow + crossRay * (0.35 * sparkleWeight + vSnapFlash * 0.45);

    vec3 baseColor;
    float roleAlpha;
    if (vRole < 0.5) {
      baseColor = mix(uColorTreeDeep, uColorTree, clamp(vMix * 0.84 + vHeightNorm * 0.26, 0.0, 1.0));
      roleAlpha = 0.25 + vMix * 0.23;
    } else if (vRole < 1.5) {
      float flow = 0.5 + 0.5 * sin(uTime * 2.6 - vHeightNorm * 14.0 + vPhase);
      baseColor = mix(uColorRibbon, uColorStar, flow * 0.45);
      roleAlpha = 0.5 + flow * 0.24;
    } else {
      float lamp = 0.5 + 0.5 * sin(uTime * 3.0 + vPhase * 2.0);
      baseColor = mix(uColorOrnament, uColorStar, lamp * 0.32);
      roleAlpha = 0.82;
    }

    // 到位瞬间依涡流归属泛起金 / 银双色星芒闪耀
    vec3 snapTint = vDir > 0.0 ? mix(uColorRibbon, vec3(1.0, 0.96, 0.84), 0.55) : mix(uColorStar, vec3(1.0), 0.5);
    vec3 finalColor = mix(baseColor, snapTint * 1.38, clamp(vSnapFlash * 0.88, 0.0, 1.0));
    finalColor = mix(finalColor, uColorStar * 1.32, clamp(vPulse * 0.8, 0.0, 1.0));
    finalColor += baseColor * 0.36 * pow(core, 4.0) + vec3(0.15) * pow(core, 6.0) * sparkleWeight;

    float twinkleAlpha = 0.72 + 0.28 * sin(uTime * (2.2 + vMix * 2.3) + vPhase);
    float alpha = shape * twinkleAlpha * roleAlpha * vVis + (vPulse * 0.26 + vSnapFlash * 0.32) * core;

    gl_FragColor = vec4(finalColor, clamp(alpha, 0.0, 1.0));
  }
`;

const SNOW_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aFlake;

  varying float vAlpha;
  varying float vFlake;
  varying float vPhase;

  void main() {
    vec3 pos = position;
    float spanY = 34.0;
    pos.y = mod(pos.y - uTime * aSpeed + 22.0, spanY) - 6.0;
    pos.x += sin(uTime * 0.5 + aPhase) * 1.05;
    pos.z += cos(uTime * 0.44 + aPhase * 1.3) * 1.05;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeScale = mix(82.0, 148.0, aFlake);
    // 雪花触及湖面后自然消融，绝不穿透水面
    float aboveLake = step(-4.28, pos.y);
    gl_PointSize = aboveLake * clamp(aSize * uPixelRatio * (sizeScale / max(-mvPosition.z, 3.0)), 1.2, 22.0);

    float bottomFade = smoothstep(-4.28, -2.9, pos.y);
    float topFade = smoothstep(27.0, 21.0, pos.y);
    float radialFade = 1.0 - smoothstep(24.0, 42.0, length(pos.xz));
    vAlpha = bottomFade * topFade * radialFade * (0.3 + 0.24 * sin(uTime * 1.3 + aPhase));
    vFlake = aFlake;
    vPhase = aPhase;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSnowColor;
  uniform float uTime;

  varying float vAlpha;
  varying float vFlake;
  varying float vPhase;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    if (vFlake > 0.5) {
      float rot = uTime * 0.35 + vPhase;
      float c = cos(rot);
      float s = sin(rot);
      vec2 p = mat2(c, -s, s, c) * uv;
      float a = atan(p.y, p.x);
      float hex = abs(cos(a * 3.0));
      float arms = pow(hex, 8.0) * smoothstep(0.48, 0.08, d);
      float center = pow(max(0.0, 1.0 - d * 2.8), 2.5);
      float mask = clamp(arms * 0.85 + center * 0.7, 0.0, 1.0);
      gl_FragColor = vec4(uSnowColor, mask * vAlpha * 1.25);
    } else {
      float soft = pow(max(0.0, 1.0 - d * 2.0), 2.3);
      gl_FragColor = vec4(uSnowColor, soft * vAlpha);
    }
  }
`;

function createCardBackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 310;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#142036';
  ctx.fillRect(0, 0, 256, 310);
  ctx.strokeStyle = 'rgba(245, 210, 132, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 232, 286);

  ctx.fillStyle = 'rgba(245, 210, 132, 0.78)';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Merry Christmas', 128, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 极光夜湖 3D 记忆粒子圣诞树场景引擎
 */
export class TreeScene {
  constructor(container, initialTheme, options = {}) {
    this.container = container;
    this.onCardSelect = options.onCardSelect || (() => {});
    this.onTitleReveal = options.onTitleReveal || (() => {});
    this.onHudReveal = options.onHudReveal || (() => {});
    this.clock = new THREE.Clock();
    this.disposed = false;

    // 方案 4 开场状态机：'prologue'（极暗星空序幕） -> 'playing'（五段式拉幕俯冲成树） -> 'settled'（自由交互）
    this.introStage = 'prologue';
    this.introElapsed = 0;
    this.introSettled = false;
    this.hudRevealed = false;
    this.impactTriggered = false;
    this.auroraIntensity = 0.2;
    this.growth = 0;
    this.rippleActive = 0;
    this.lakeBurstStrength = 0;
    this.lakeBurstProgress = 0;
    this.climaxElapsed = -1;
    this.userTookCamera = false;
    this._camLookAt = CAM_SKY_TARGET.clone();

    this.targetMorph = 0;
    this.currentMorph = 0;
    this.morphDir = 1; // 1 = 爆散, 0 = 聚拢
    this.gestureActive = false;
    this.gestureVelX = 0;
    this.gestureVelY = 0;
    this.pulseProgress = -0.3;
    this.pulseStrength = 0;

    this.cardEntries = [];
    this.giftEntries = [];
    this.cardMeshes = [];
    this.memoryItems = [];
    this.hoveredCardIndex = -1;
    this.focusedCardIndex = -1;
    this._lastSummonedIndex = -1;

    // 复用临时向量与四元数，避免逐帧 GC 抖动
    this._tmpCamDir = new THREE.Vector3();
    this._tmpCamUp = new THREE.Vector3();
    this._tmpHeroWorldPos = new THREE.Vector3();
    this._tmpHeroLocalPos = new THREE.Vector3();
    this._tmpOrbitPos = new THREE.Vector3();
    this._tmpCardWorldPos = new THREE.Vector3();
    this._tmpOrbitWorldQuat = new THREE.Quaternion();
    this._tmpFocusLocalQuat = new THREE.Quaternion();

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(-9, -9);
    this._downPos = null;

    this.themeColors = {
      tree: new THREE.Color(initialTheme.tree),
      treeDeep: new THREE.Color(initialTheme.treeDeep),
      ornament: new THREE.Color(initialTheme.ornament),
      ribbon: new THREE.Color(initialTheme.ribbon),
      star: new THREE.Color(initialTheme.star),
      gift: new THREE.Color(initialTheme.giftColor || initialTheme.ribbon),
      auroraA: new THREE.Color((initialTheme.auroraColors && initialTheme.auroraColors[0]) || '#1de89c'),
      auroraB: new THREE.Color((initialTheme.auroraColors && initialTheme.auroraColors[1]) || '#38b6ff'),
      auroraC: new THREE.Color((initialTheme.auroraColors && initialTheme.auroraColors[2]) || '#8b5cf6'),
    };
    this.targetThemeColors = {
      tree: this.themeColors.tree.clone(),
      treeDeep: this.themeColors.treeDeep.clone(),
      ornament: this.themeColors.ornament.clone(),
      ribbon: this.themeColors.ribbon.clone(),
      star: this.themeColors.star.clone(),
      gift: this.themeColors.gift.clone(),
      auroraA: this.themeColors.auroraA.clone(),
      auroraB: this.themeColors.auroraB.clone(),
      auroraC: this.themeColors.auroraC.clone(),
    };

    this._initRenderer();
    this._initPostProcessing();
    this._initControls();
    this._buildNightEnvironment(initialTheme);
    this._buildParticleTree();
    this._buildNeonAndOrnaments();
    this._buildSilverStarAndTrail();
    this._buildMemoryOrbit(initialTheme);
    this._buildSnowAndStars();
    this._bindEvents();

    this.setTheme(initialTheme, true);
    this._animate();
  }

  _initRenderer() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x061022, 0.0044);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 360);
    this._syncResponsiveCameras(width / Math.max(height, 1));
    this.camera.position.copy(this.camSkyPos);
    this.camera.lookAt(CAM_SKY_TARGET);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !IS_MOBILE_GPU,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE_GPU ? 1.25 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xd8e8ff, 0.95);
    const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.2);
    keyLight.position.set(5, 9, 10);
    const rimLight = new THREE.DirectionalLight(0x66c4ff, 1.25);
    rimLight.position.set(-7, 4, -6);
    this.scene.add(ambient, keyLight, rimLight);

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);
  }

  _initPostProcessing() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const bloomScale = IS_MOBILE_GPU ? 0.5 : 1.0;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * bloomScale)), Math.max(1, Math.floor(height * bloomScale))),
      0.38,
      0.44,
      0.52
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 9.5;
    this.controls.maxDistance = 44;
    this.controls.minPolarAngle = Math.PI * 0.18;
    // 严格限制极角略高于水平面（87.8°），无论拉远多远相机都不会沉入湖面穿模
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.target.copy(CAM_PRE_TREE_TARGET);
    // 序幕与俯冲前半程先锁定轨道交互，俯冲到位后无缝启用
    this.controls.enabled = false;

    // 用户一旦拖拽/滚轮交互，立即交出开场自动运镜控制权
    this.controls.addEventListener('start', () => {
      this.userTookCamera = true;
    });
  }

  _buildNightEnvironment(initialTheme) {
    const auroraColors = initialTheme.auroraColors || ['#1de89c', '#38b6ff', '#8b5cf6'];

    this.auroraObj = createAuroraCurtains(auroraColors, { mobile: IS_MOBILE_GPU });
    this.scene.add(this.auroraObj.group);

    this.mountains = createMountainSilhouette(LAKE_Y);
    this.scene.add(this.mountains);

    this.lakeObj = createNightLake(LAKE_Y, auroraColors, { mobile: IS_MOBILE_GPU });
    this.scene.add(this.lakeObj.mesh);
  }

  _buildParticleTree() {
    const foliageCount = IS_MOBILE_GPU ? 6000 : 12500;
    const ribbonCount = IS_MOBILE_GPU ? 1300 : 2500;
    const accentCount = IS_MOBILE_GPU ? 380 : 650;
    const sizeBoost = IS_MOBILE_GPU ? 1.18 : 1.0;
    const totalCount = foliageCount + ribbonCount + accentCount;

    const treePositions = new Float32Array(totalCount * 3);
    const scatterPositions = new Float32Array(totalCount * 3);
    const roles = new Float32Array(totalCount);
    const sizes = new Float32Array(totalCount);
    const phases = new Float32Array(totalCount);
    const mixes = new Float32Array(totalCount);
    const heights = new Float32Array(totalCount);
    const seeds = new Float32Array(totalCount);
    const dirs = new Float32Array(totalCount);

    const setScatterAndMeta = (idx) => {
      const u = Math.random();
      const arm = idx % 3;
      const armAngle = (arm * Math.PI * 2) / 3;
      const dist = 2.5 + Math.pow(Math.random(), 0.75) * 13.0;
      const spiralAngle = armAngle + dist * 0.42 + (Math.random() - 0.5) * 0.95;

      scatterPositions[idx * 3] = Math.cos(spiralAngle) * dist + (Math.random() - 0.5) * 1.5;
      scatterPositions[idx * 3 + 1] = 0.6 + (Math.random() - 0.5) * (6.2 + (1.0 - u) * 4.5);
      scatterPositions[idx * 3 + 2] = Math.sin(spiralAngle) * dist + (Math.random() - 0.5) * 1.5;

      seeds[idx] = Math.random();
      dirs[idx] = idx % 2 === 0 ? 1.0 : -1.0;
    };

    let idx = 0;
    const tierCount = 8;

    // 1. 高密度立体分层松枝树冠（底部加重粒子密度，立体感饱满不漏底）
    for (let i = 0; i < foliageCount; i++, idx++) {
      const hNorm = Math.pow(Math.random(), 1.18);
      const y = TREE_BASE_Y + 0.12 + hNorm * (TREE_HEIGHT - 0.12);
      const tierWave = (hNorm * tierCount) % 1;
      const tierProfile = 0.74 + 0.36 * Math.pow(1.0 - tierWave, 0.82);
      const maxRadius = (1.0 - hNorm * 0.95) * 4.1 * tierProfile;
      const radialBias = 0.28 + 0.72 * Math.pow(Math.random(), 0.42);
      const r = maxRadius * radialBias;
      const theta = Math.random() * Math.PI * 2;

      treePositions[idx * 3] = Math.cos(theta) * r;
      treePositions[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.14;
      treePositions[idx * 3 + 2] = Math.sin(theta) * r;

      setScatterAndMeta(idx);
      roles[idx] = 0;
      sizes[idx] = (0.6 + Math.random() * 1.05) * sizeBoost;
      phases[idx] = Math.random() * Math.PI * 2;
      mixes[idx] = radialBias;
      heights[idx] = hNorm;
    }

    // 2. 树身内部微光星尘带
    const turns = 4.6;
    for (let i = 0; i < ribbonCount; i++, idx++) {
      const strand = i % 2;
      const hNorm = i / ribbonCount;
      const y = TREE_BASE_Y + 0.15 + hNorm * (TREE_HEIGHT - 0.35);
      const radius = (1.0 - hNorm * 0.94) * 4.18 + 0.12;
      const angle = hNorm * Math.PI * 2 * turns + strand * Math.PI + (Math.random() - 0.5) * 0.14;

      treePositions[idx * 3] = Math.cos(angle) * radius;
      treePositions[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.12;
      treePositions[idx * 3 + 2] = Math.sin(angle) * radius;

      setScatterAndMeta(idx);
      roles[idx] = 1;
      sizes[idx] = (0.85 + Math.random() * 1.0) * sizeBoost;
      phases[idx] = Math.random() * Math.PI * 2;
      mixes[idx] = Math.random();
      heights[idx] = hNorm;
    }

    // 3. 树身细碎点缀星光
    for (let i = 0; i < accentCount; i++, idx++) {
      const hNorm = 0.04 + Math.random() * 0.9;
      const y = TREE_BASE_Y + hNorm * TREE_HEIGHT;
      const tierWave = (hNorm * tierCount) % 1;
      const tierProfile = 0.78 + 0.32 * Math.pow(1.0 - tierWave, 0.82);
      const radius = (1.0 - hNorm * 0.93) * 4.22 * tierProfile * (0.9 + Math.random() * 0.12);
      const theta = Math.random() * Math.PI * 2;

      treePositions[idx * 3] = Math.cos(theta) * radius;
      treePositions[idx * 3 + 1] = y;
      treePositions[idx * 3 + 2] = Math.sin(theta) * radius;

      setScatterAndMeta(idx);
      roles[idx] = 2;
      sizes[idx] = (1.4 + Math.random() * 1.3) * sizeBoost;
      phases[idx] = Math.random() * Math.PI * 2;
      mixes[idx] = Math.random();
      heights[idx] = hNorm;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(treePositions, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPositions, 3));
    geometry.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aMix', new THREE.BufferAttribute(mixes, 1));
    geometry.setAttribute('aHeightNorm', new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aDir', new THREE.BufferAttribute(dirs, 1));

    this.treeUniforms = {
      uTime: { value: 0 },
      uGrowth: { value: 0 },
      uMorph: { value: 0 },
      uMorphDir: { value: 1 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uPulseProgress: { value: -0.3 },
      uPulseStrength: { value: 0 },
      uColorTreeDeep: { value: this.themeColors.treeDeep.clone() },
      uColorTree: { value: this.themeColors.tree.clone() },
      uColorRibbon: { value: this.themeColors.ribbon.clone() },
      uColorOrnament: { value: this.themeColors.ornament.clone() },
      uColorStar: { value: this.themeColors.star.clone() },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.treeUniforms,
      vertexShader: TREE_VERTEX_SHADER,
      fragmentShader: TREE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.treePoints = new THREE.Points(geometry, material);
    this.treeGroup.add(this.treePoints);
  }

  _buildNeonAndOrnaments() {
    this.whiteNeonObj = createWhiteNeonRibbon(TREE_BASE_Y, TREE_HEIGHT);
    this.treeGroup.add(this.whiteNeonObj.mesh);

    this.ornamentsObj = createTreeOrnaments(TREE_BASE_Y, TREE_HEIGHT);
    this.treeGroup.add(this.ornamentsObj.group);
  }

  _buildSilverStarAndTrail() {
    // 树顶六角星：交汇瞬间在树尖弹性绽放
    this.silverStarObj = createSilverSixPointStar();
    this.silverStarObj.group.position.set(0, TREE_TOP_Y + 0.24, 0);
    this.silverStarObj.group.visible = false;
    this.silverStarObj.group.scale.setScalar(0.001);
    this.treeGroup.add(this.silverStarObj.group);

    // 方案 4 金银双流星对旋编织 + 动态彗尾溅射星火系统
    this.twinMeteorObj = createTwinMeteorSystem(TREE_BASE_Y, TREE_HEIGHT, { mobile: IS_MOBILE_GPU });
    this.twinMeteorObj.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.treeGroup.add(this.twinMeteorObj.group);
  }

  _buildMemoryOrbit(initialTheme) {
    this.orbitGroup = new THREE.Group();
    this.orbitGroup.position.set(0, -0.35, 0);
    this.orbitGroup.rotation.z = 0.06;
    this.orbitGroup.rotation.x = 0.035;
    this.treeGroup.add(this.orbitGroup);

    this.memoryItems = buildDefaultMemoryItems();
    const backTexture = createCardBackTexture();

    // 使用带真实厚度（0.045）的实体 3D 拍立得卡板，彻底消除正反面 z-fighting 与树体粒子/灯带透穿问题
    const cardSlabGeo = new THREE.BoxGeometry(1.36, 1.64, 0.045);
    const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd8cfc0) });
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.385, 1.665, 0.056));

    const orbitRadius = 5.75;

    for (let i = 0; i < 8; i++) {
      const cardAngle = (i * Math.PI) / 4;
      const cardWaveY = Math.sin(cardAngle * 2.0) * 0.42;

      const cardHolder = new THREE.Group();
      const item = this.memoryItems[i];
      const frontMat = new THREE.MeshBasicMaterial({
        map: item.texture,
        color: new THREE.Color(0xe6dfd2),
        transparent: false,
        depthWrite: true,
      });
      const backMat = new THREE.MeshBasicMaterial({
        map: backTexture,
        color: new THREE.Color(0xdad4c8),
        transparent: false,
        depthWrite: true,
      });

      // BoxGeometry 6 面材质顺序: +X, -X, +Y, -Y, +Z(正面照片), -Z(背面纹样)
      const cardMesh = new THREE.Mesh(cardSlabGeo, [
        edgeMat,
        edgeMat,
        edgeMat,
        edgeMat,
        frontMat,
        backMat,
      ]);
      cardMesh.userData.memoryIndex = i;

      const borderEdges = new THREE.LineSegments(
        borderGeo,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(initialTheme.giftColor || '#ffd982'),
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      );

      cardHolder.add(cardMesh, borderEdges);

      const basePos = new THREE.Vector3(
        Math.cos(cardAngle) * orbitRadius,
        cardWaveY,
        Math.sin(cardAngle) * orbitRadius
      );
      cardHolder.position.copy(basePos);
      cardHolder.lookAt(basePos.x * 2, basePos.y * 0.4, basePos.z * 2);
      cardHolder.rotateZ((i % 2 === 0 ? 1 : -1) * 0.055);

      this.orbitGroup.add(cardHolder);
      this.cardMeshes.push(cardMesh);
      this.cardEntries.push({
        group: cardHolder,
        frontMat,
        backMat,
        borderMat: borderEdges.material,
        baseQuat: cardHolder.quaternion.clone(),
        baseAngle: cardAngle,
        baseRadius: orbitRadius,
        baseY: cardWaveY,
        scatterRadius: orbitRadius * 1.72 + (i % 2) * 0.9,
        scatterY: (i - 3.5) * 0.58 + 0.6,
        phase: i * 0.85,
        hoverScale: 1,
        focusWeight: 0,
      });

      const giftAngle = cardAngle + Math.PI / 8;
      const giftWaveY = Math.sin(giftAngle * 2.0) * 0.42 - 0.1;
      const giftBox = createWireframeGiftBox(initialTheme.giftColor || '#ffd982');
      giftBox.position.set(
        Math.cos(giftAngle) * (orbitRadius - 0.12),
        giftWaveY,
        Math.sin(giftAngle) * (orbitRadius - 0.12)
      );
      this.orbitGroup.add(giftBox);
      this.giftEntries.push({
        group: giftBox,
        baseAngle: giftAngle,
        baseRadius: orbitRadius - 0.12,
        baseY: giftWaveY,
        scatterRadius: (orbitRadius + 0.45) * 1.66,
        scatterY: ((i + 0.5) - 4) * 0.6 + 0.55,
        phase: i * 1.1 + 0.4,
      });
    }
  }

  _buildSnowAndStars() {
    // 1. 大空间 360° 持续漂浮六角冰晶雪花与微尘雪花
    const snowCount = IS_MOBILE_GPU ? 820 : 1850;
    const snowPos = new Float32Array(snowCount * 3);
    const snowSizes = new Float32Array(snowCount);
    const snowPhases = new Float32Array(snowCount);
    const snowSpeeds = new Float32Array(snowCount);
    const snowFlakes = new Float32Array(snowCount);

    for (let i = 0; i < snowCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 40;
      snowPos[i * 3] = Math.cos(a) * r;
      snowPos[i * 3 + 1] = -4.2 + Math.random() * 32;
      snowPos[i * 3 + 2] = Math.sin(a) * r;
      snowSizes[i] = 0.65 + Math.random() * 1.25;
      snowPhases[i] = Math.random() * Math.PI * 2;
      snowSpeeds[i] = 0.4 + Math.random() * 0.72;
      snowFlakes[i] = i % 5 === 0 ? 1.0 : 0.0;
    }

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
    snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(snowPhases, 1));
    snowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(snowSpeeds, 1));
    snowGeo.setAttribute('aFlake', new THREE.BufferAttribute(snowFlakes, 1));

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uSnowColor: { value: new THREE.Color(0xeaf5ff) },
    };

    const snowMat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: SNOW_VERTEX_SHADER,
      fragmentShader: SNOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.scene.add(this.snowPoints);

    // 2. 宏大 360° 深空繁星穹顶（位于极光幕后方，拉远绝不露边）
    const starCount = IS_MOBILE_GPU ? 900 : 1700;
    const starPos = new Float32Array(starCount * 3);
    const starCols = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 128 + Math.random() * 64;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.94 + 0.02); // 全方位覆盖极光幕之外的完整夜空半球
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = LAKE_Y + r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      const col = tint > 0.7 ? [0.95, 0.92, 0.82] : tint > 0.35 ? [0.82, 0.91, 1.0] : [1.0, 1.0, 1.0];
      starCols[i * 3] = col[0];
      starCols[i * 3 + 1] = col[1];
      starCols[i * 3 + 2] = col[2];
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCols, 3));
    this.bgStars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.32,
        vertexColors: true,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );
    this.scene.add(this.bgStars);
  }

  /**
   * 针对手机与 iPad 竖屏自动按纵横比略微拉远相机距离，确保整棵树与环绕拍立得完整入画；PC 横屏保持 1.0 原比例不变
   */
  _syncResponsiveCameras(aspect) {
    const zScale = aspect < 1.0 ? Math.min(1.58, Math.max(1.0, 0.92 / Math.max(aspect, 0.42))) : 1.0;
    this.camSkyPos = new THREE.Vector3(CAM_SKY_POS.x, CAM_SKY_POS.y, CAM_SKY_POS.z * zScale);
    this.camPreTreePos = new THREE.Vector3(CAM_PRE_TREE_POS.x, CAM_PRE_TREE_POS.y + (zScale - 1.0) * 0.6, CAM_PRE_TREE_POS.z * zScale);
    this.camEndPos = new THREE.Vector3(CAM_END_POS.x, CAM_END_POS.y + (zScale - 1.0) * 0.55, CAM_END_POS.z * zScale);
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.disposed) return;
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      const pr = Math.min(window.devicePixelRatio || 1, IS_MOBILE_GPU ? 1.25 : 2);
      const bloomScale = IS_MOBILE_GPU ? 0.5 : 1.0;

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this._syncResponsiveCameras(this.camera.aspect);
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(pr);
      this.composer.setSize(width, height);
      this.bloomPass.setSize(
        Math.max(1, Math.floor(width * bloomScale)),
        Math.max(1, Math.floor(height * bloomScale))
      );

      this.treeUniforms.uPixelRatio.value = pr;
      this.snowUniforms.uPixelRatio.value = pr;
      this.twinMeteorObj.uniforms.uPixelRatio.value = pr;
    };

    const dom = this.renderer.domElement;
    this._onPointerDown = (e) => {
      this._downPos = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMove = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.cardMeshes, false).filter((h) => h.object.parent?.visible);
      if (hits.length > 0) {
        this.hoveredCardIndex = hits[0].object.userData.memoryIndex;
        dom.style.cursor = 'pointer';
      } else {
        this.hoveredCardIndex = -1;
        dom.style.cursor = 'grab';
      }
    };
    this._onPointerUp = (e) => {
      if (!this._downPos) return;
      const dist = Math.hypot(e.clientX - this._downPos.x, e.clientY - this._downPos.y);
      this._downPos = null;
      if (dist > 6) return;

      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.cardMeshes, false).filter((h) => h.object.parent?.visible);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.memoryIndex;
        const item = this.memoryItems[idx];
        if (item) {
          this.onCardSelect(idx, item);
        }
      } else if (this.focusedCardIndex !== -1) {
        // 点击星河空白处时，让悬浮在镜头前的照片轻柔飞回星河轨道
        this.clearFocusedMemory();
      }
    };

    window.addEventListener('resize', this._onResize);
    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
  }

  /**
   * 由序幕点击「✦ 开启惊喜」触发：从极暗星空仰视进入五段式极光拉幕俯冲开场
   */
  startOpening() {
    this.introStage = 'playing';
    this._resetOpeningTimeline();
  }

  /**
   * 重播开场：按用户设定直接从「极光拉幕俯冲 + 苍穹双流星入湖编织成树」流畅重播
   */
  replayIntro() {
    this.introStage = 'playing';
    this._resetOpeningTimeline();
  }

  _resetOpeningTimeline() {
    this.introElapsed = 0;
    this.introSettled = false;
    this.hudRevealed = false;
    this.impactTriggered = false;
    this.auroraIntensity = 0.2;
    this.growth = 0;
    this.rippleActive = 0;
    this.lakeBurstStrength = 0;
    this.lakeBurstProgress = 0;
    this.climaxElapsed = -1;
    this.userTookCamera = false;
    this.targetMorph = 0;
    this.currentMorph = 0;
    this.morphDir = 1;
    this.focusedCardIndex = -1;
    this.pulseStrength = 0;
    this.pulseProgress = -0.3;

    this.controls.enabled = false;
    this.camera.position.copy(this.camSkyPos);
    this._camLookAt.copy(CAM_SKY_TARGET);
    this.camera.lookAt(this._camLookAt);
    this.controls.target.copy(CAM_PRE_TREE_TARGET);

    this.silverStarObj.group.visible = false;
    this.silverStarObj.group.scale.setScalar(0.001);
    this.twinMeteorObj.goldHead.group.visible = false;
    this.twinMeteorObj.silverHead.group.visible = false;
    this.twinMeteorObj.uniforms.uTrailFade.value = 1;
    this.twinMeteorObj.uniforms.uFlightProgress.value = 0;
    this.twinMeteorObj.uniforms.uDiveProgress.value = 0;
    this.twinMeteorObj.uniforms.uDiveFade.value = 0;

    this.onTitleReveal(false);
    this.onHudReveal(false);
  }

  updateMemoryPhoto(index, imageSource, caption) {
    if (index < 0 || index >= this.cardEntries.length) return;
    const entry = this.cardEntries[index];
    const oldTex = this.memoryItems[index]?.texture;
    const { texture, previewDataUrl } = createPolaroidTexture(imageSource, caption);

    entry.frontMat.map = texture;
    entry.frontMat.needsUpdate = true;
    this.memoryItems[index] = { caption, texture, previewDataUrl };

    if (oldTex && oldTex.dispose) oldTex.dispose();
  }

  setTargetMorph(value) {
    const next = Math.max(0, Math.min(1, value));
    if (next !== this.targetMorph) {
      this.morphDir = next > this.targetMorph ? 1 : 0;
    }
    if (next < 0.5 && this.focusedCardIndex !== -1) {
      this.focusedCardIndex = -1;
    }
    this.targetMorph = next;
  }

  /**
   * 圣诞树散开态下由手指捏合触发：召唤距离镜头最近的拍立得照片飞到镜头正前方悬浮；
   * 若未旋转视角且刚松开同一张照片后再次捏合，则自动顺延至下一张，方便连续翻阅。
   */
  summonNextMemoryToCamera() {
    if (!this.introSettled || this.cardEntries.length === 0) return null;

    let bestIndex = 0;
    let bestDist = Infinity;
    this.orbitGroup.updateMatrixWorld(true);
    for (let i = 0; i < this.cardEntries.length; i++) {
      const c = this.cardEntries[i];
      if (!c.group.visible) continue;
      c.group.getWorldPosition(this._tmpCardWorldPos);
      const d = this._tmpCardWorldPos.distanceTo(this.camera.position);
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }

    const nextIndex =
      bestIndex === this._lastSummonedIndex
        ? (bestIndex + 1) % this.cardEntries.length
        : bestIndex;

    this.focusedCardIndex = nextIndex;
    this._lastSummonedIndex = nextIndex;
    return { index: nextIndex, item: this.memoryItems[nextIndex] };
  }

  clearFocusedMemory() {
    this.focusedCardIndex = -1;
  }

  toggleMorph() {
    this.setTargetMorph(this.targetMorph < 0.5 ? 1 : 0);
    return this.targetMorph;
  }

  triggerPulse() {
    this.pulseProgress = -0.15;
    this.pulseStrength = 1.25;
  }

  setTheme(theme, immediate = false) {
    this.targetThemeColors.tree.set(theme.tree);
    this.targetThemeColors.treeDeep.set(theme.treeDeep);
    this.targetThemeColors.ornament.set(theme.ornament);
    this.targetThemeColors.ribbon.set(theme.ribbon);
    this.targetThemeColors.star.set(theme.star);
    this.targetThemeColors.gift.set(theme.giftColor || theme.ribbon);
    if (theme.auroraColors) {
      this.targetThemeColors.auroraA.set(theme.auroraColors[0]);
      this.targetThemeColors.auroraB.set(theme.auroraColors[1]);
      this.targetThemeColors.auroraC.set(theme.auroraColors[2]);
    }

    if (immediate) {
      for (const key of Object.keys(this.themeColors)) {
        this.themeColors[key].copy(this.targetThemeColors[key]);
      }
      this._syncThemeUniforms();
    }
  }

  setGestureTracking(active) {
    this.gestureActive = active;
    if (!active) {
      this.gestureVelX = 0;
      this.gestureVelY = 0;
    }
  }

  applyGestureRotation(vx, vy) {
    this.gestureVelX = vx;
    this.gestureVelY = vy;
  }

  _syncThemeUniforms() {
    this.treeUniforms.uColorTree.value.copy(this.themeColors.tree);
    this.treeUniforms.uColorTreeDeep.value.copy(this.themeColors.treeDeep);
    this.treeUniforms.uColorOrnament.value.copy(this.themeColors.ornament);
    this.treeUniforms.uColorRibbon.value.copy(this.themeColors.ribbon);
    this.treeUniforms.uColorStar.value.copy(this.themeColors.star);

    this.auroraObj.uniforms.uColorA.value.copy(this.themeColors.auroraA);
    this.auroraObj.uniforms.uColorB.value.copy(this.themeColors.auroraB);
    this.auroraObj.uniforms.uColorC.value.copy(this.themeColors.auroraC);

    this.lakeObj.uniforms.uAuroraColor.value.copy(this.themeColors.auroraA);
    this.lakeObj.uniforms.uTreeGlowColor.value.copy(this.themeColors.ribbon);
    this.lakeObj.uniforms.uRingColor.value.copy(this.themeColors.star);

    this.silverStarObj.haloMat.color.copy(this.themeColors.star);
    this.twinMeteorObj.uniforms.uGoldColor.value.copy(this.themeColors.ribbon);
    this.twinMeteorObj.uniforms.uSilverColor.value.copy(this.themeColors.star);

    for (const entry of this.cardEntries) {
      entry.borderMat.color.copy(this.themeColors.gift);
    }
    for (const g of this.giftEntries) {
      const { fillMat, lineMat } = g.group.userData;
      fillMat.color.copy(this.themeColors.gift);
      lineMat.color.copy(this.themeColors.gift);
    }
  }

  _animate() {
    if (this.disposed) return;
    this._rafId = requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();

    // 1. 方案 4 状态机与五段式电影开场时间轴推进
    let diveT = 0;
    let diveFade = 0;
    let flightT = 0;
    let meteorMode = 'hidden'; // 'hidden' | 'dive' | 'impact' | 'weave'

    if (this.introStage === 'prologue') {
      // 极暗星空序幕：轻柔呼吸仰望苍穹繁星与雪花，极光微亮克制，树体与流星全隐
      this.auroraIntensity = 0.2 + 0.04 * Math.sin(elapsed * 0.7);
      this.growth = 0;
      this.rippleActive = 0;
      this.lakeBurstStrength = 0;
      this.bloomPass.strength = 0.34;
      this.twinMeteorObj.uniforms.uTrailFade.value = 0;
      this.twinMeteorObj.uniforms.uDiveFade.value = 0;

      this.camera.position.set(
        this.camSkyPos.x + Math.sin(elapsed * 0.22) * 0.45,
        this.camSkyPos.y + Math.sin(elapsed * 0.32) * 0.14,
        this.camSkyPos.z
      );
      this._camLookAt.set(
        CAM_SKY_TARGET.x + Math.sin(elapsed * 0.18) * 0.35,
        CAM_SKY_TARGET.y + Math.cos(elapsed * 0.26) * 0.22,
        CAM_SKY_TARGET.z
      );
      this.camera.lookAt(this._camLookAt);
    } else {
      this.introElapsed += delta;

      // 极光拉幕苏醒（0.00 - 1.55s，由 0.20 舒展拉满至 1.0）
      const curtainT = Math.min(1, this.introElapsed / 1.55);
      this.auroraIntensity = 0.2 + 0.8 * easeOutCubicJS(curtainT);

      if (this.introElapsed < INTRO_DIVE_START) {
        // Phase 1 前段：极光拉幕初启与镜头开始下摇（0.00 - 0.45s）
        meteorMode = 'hidden';
        this.growth = 0;
      } else if (this.introElapsed < INTRO_DIVE_END) {
        // Phase 2：苍穹金银双流星划破极光俯冲入湖（0.45 - 1.65s）
        const rawDive = (this.introElapsed - INTRO_DIVE_START) / (INTRO_DIVE_END - INTRO_DIVE_START);
        // 柔和加速俯冲落水
        diveT = rawDive * rawDive * (1.8 - 0.8 * rawDive);
        diveT = Math.max(0, Math.min(1, diveT));
        diveFade = 1.0;
        meteorMode = 'dive';
        this.growth = 0;
      } else if (this.introElapsed < INTRO_IMPACT_END) {
        // Phase 3：触水激荡涟漪与反弹蓄力（1.65 - 1.95s）
        if (!this.impactTriggered) {
          this.impactTriggered = true;
          this.lakeBurstStrength = 1.15;
          this.lakeBurstProgress = 0;
        }
        const impactT = (this.introElapsed - INTRO_DIVE_END) / (INTRO_IMPACT_END - INTRO_DIVE_END);
        diveT = 1.0;
        diveFade = Math.max(0, 1.0 - impactT * 1.15);
        meteorMode = 'impact';
        this.growth = 0;
      } else if (this.introElapsed < INTRO_CLIMAX_SEC) {
        // Phase 4：金银双流星反弹对旋编织圣诞树（1.95 - 4.75s）
        const raw = (this.introElapsed - INTRO_IMPACT_END) / INTRO_WEAVE_SEC;
        flightT = sampleWeaveCurve(raw);
        this.growth = flightT;
        diveT = 1.0;
        diveFade = Math.max(0, 1.0 - (this.introElapsed - INTRO_IMPACT_END) * 2.2);
        meteorMode = 'weave';
      } else {
        // Phase 5：树顶交汇超新星爆闪 + 记忆轨道顺时针绽放 + HUD 淡入
        flightT = 1;
        this.growth = 1;
        diveT = 1.0;
        diveFade = 0;
        meteorMode = 'weave';
        if (!this.introSettled) {
          this.introSettled = true;
          this.introStage = 'settled';
          this.climaxElapsed = 0;
          this.lakeBurstStrength = 1.05;
          this.lakeBurstProgress = 0;
          this.triggerPulse();
          this.onTitleReveal(true);
        } else {
          this.climaxElapsed += delta;
        }
      }

      if (!this.hudRevealed && this.introElapsed >= HUD_REVEAL_TIME) {
        this.hudRevealed = true;
        this.onHudReveal(true);
      }

      // 触水冲击波 & 登顶超新星冲击波推演
      if (this.lakeBurstStrength > 0.004) {
        this.lakeBurstProgress = Math.min(1.45, this.lakeBurstProgress + delta * 0.92);
        this.lakeBurstStrength *= Math.exp(-delta * 1.85);
      }

      if (this.introSettled) {
        const bloomBoost = Math.exp(-this.climaxElapsed * 2.8) * 0.34;
        this.bloomPass.strength = 0.38 + bloomBoost;
        this.twinMeteorObj.uniforms.uTrailFade.value = Math.max(
          0,
          Math.exp(-this.climaxElapsed * 2.2)
        );
      } else if (this.impactTriggered && this.introElapsed < INTRO_IMPACT_END + 0.35) {
        const impactAge = Math.max(0, this.introElapsed - INTRO_DIVE_END);
        this.bloomPass.strength = 0.38 + Math.exp(-impactAge * 5.2) * 0.22;
        this.twinMeteorObj.uniforms.uTrailFade.value = 1;
      } else {
        this.bloomPass.strength = 0.38;
        this.twinMeteorObj.uniforms.uTrailFade.value = 1;
      }

      // 两段电影运镜：
      // 段 1（0.00 - 1.65s）：自仰望星空平滑俯冲下摇至观湖位，俯冲终点无缝启用 OrbitControls
      // 段 2（1.65 - 5.15s）：轻柔推近至标准观演位（用户一旦拖拽/滚轮即刻交权）
      if (this.introElapsed < INTRO_DIVE_END) {
        const diveCamRaw = this.introElapsed / INTRO_DIVE_END;
        // 缓启缓止 S 曲线，像真实电影摇臂镜头
        const camEase = diveCamRaw < 0.5
          ? 2 * diveCamRaw * diveCamRaw
          : 1 - Math.pow(-2 * diveCamRaw + 2, 2) / 2;
        this.camera.position.lerpVectors(this.camSkyPos, this.camPreTreePos, camEase);
        this._camLookAt.lerpVectors(CAM_SKY_TARGET, CAM_PRE_TREE_TARGET, camEase);
        this.camera.lookAt(this._camLookAt);
        this.controls.target.copy(CAM_PRE_TREE_TARGET);
      } else {
        if (!this.controls.enabled) {
          this.camera.position.copy(this.camPreTreePos);
          this.controls.target.copy(CAM_PRE_TREE_TARGET);
          this.controls.enabled = true;
          this.controls.update();
        }
        if (!this.userTookCamera && this.introElapsed <= INTRO_CLIMAX_SEC + 0.55) {
          const pushRaw = Math.max(
            0,
            Math.min(1, (this.introElapsed - INTRO_DIVE_END) / (INTRO_CLIMAX_SEC + 0.4 - INTRO_DIVE_END))
          );
          const pushEase = easeOutCubicJS(pushRaw);
          this.camera.position.lerpVectors(this.camPreTreePos, this.camEndPos, pushEase);
          this.controls.target.lerpVectors(CAM_PRE_TREE_TARGET, CAM_END_TARGET, pushEase);
        }
      }

      // 湖面常驻细波纹随双流星入湖与成树柔和渐显
      const targetRipple = this.introElapsed < INTRO_DIVE_END
        ? 0.25 * curtainT
        : this.introSettled
          ? 1.0
          : 0.72;
      this.rippleActive += (targetRipple - this.rippleActive) * Math.min(1, delta * 3.0);
    }

    // 2. 聚散形态插值（稍缓阻尼让错峰弧线与回弹充分展现）
    const morphRate = this.morphDir > 0.5 ? 2.4 : 2.1;
    const morphSpeed = 1.0 - Math.exp(-delta * morphRate);
    this.currentMorph += (this.targetMorph - this.currentMorph) * morphSpeed;
    if (Math.abs(this.targetMorph - this.currentMorph) < 0.0004) {
      this.currentMorph = this.targetMorph;
    }

    // 3. 更新环境与树体着色器 uniforms
    this.treeUniforms.uTime.value = elapsed;
    this.treeUniforms.uGrowth.value = this.growth;
    this.treeUniforms.uMorph.value = this.currentMorph;
    this.treeUniforms.uMorphDir.value = this.morphDir;

    this.auroraObj.uniforms.uTime.value = elapsed;
    this.auroraObj.uniforms.uIntensity.value = this.auroraIntensity;
    this.lakeObj.uniforms.uTime.value = elapsed;
    this.lakeObj.uniforms.uAuroraIntensity.value = this.auroraIntensity;
    this.lakeObj.uniforms.uGrowth.value = this.growth;
    this.lakeObj.uniforms.uRippleActive.value = this.rippleActive;
    this.lakeObj.uniforms.uBurstRipple.value = this.lakeBurstStrength;
    this.lakeObj.uniforms.uBurstProgress.value = this.lakeBurstProgress;

    this.whiteNeonObj.uniforms.uTime.value = elapsed;
    this.whiteNeonObj.uniforms.uGrowth.value = this.growth;
    this.whiteNeonObj.uniforms.uMorph.value = this.currentMorph;

    this.twinMeteorObj.uniforms.uTime.value = elapsed;
    this.twinMeteorObj.uniforms.uFlightProgress.value = flightT;
    this.twinMeteorObj.uniforms.uDiveProgress.value = diveT;
    this.twinMeteorObj.uniforms.uDiveFade.value = diveFade;
    this.snowUniforms.uTime.value = elapsed;

    // 4. 主题色平滑渐变
    const colorFactor = 1.0 - Math.exp(-delta * 4.2);
    for (const key of Object.keys(this.themeColors)) {
      this.themeColors[key].lerp(this.targetThemeColors[key], colorFactor);
    }
    this._syncThemeUniforms();

    // 5. 星光脉冲波纹
    if (this.pulseStrength > 0.005) {
      this.pulseProgress += delta * 0.95;
      this.pulseStrength *= Math.exp(-delta * 1.4);
      if (this.pulseProgress > 1.35) this.pulseStrength = 0;
    }
    this.treeUniforms.uPulseProgress.value = this.pulseProgress;
    this.treeUniforms.uPulseStrength.value = this.pulseStrength;

    // 6. 金银双流星位置更新（苍穹俯冲 -> 触水蓄力 -> 对旋攀升）& 交汇瞬间点亮树顶六角星
    const showMeteors =
      meteorMode === 'dive' ||
      meteorMode === 'impact' ||
      (meteorMode === 'weave' && (!this.introSettled || this.climaxElapsed < 0.22));
    this.twinMeteorObj.goldHead.group.visible = showMeteors;
    this.twinMeteorObj.silverHead.group.visible = showMeteors;

    if (showMeteors) {
      let pGold;
      let pSilver;
      let headScale = 1.0;

      if (meteorMode === 'dive') {
        pGold = sampleDivePoint(diveT, TREE_BASE_Y, TREE_HEIGHT, 0);
        pSilver = sampleDivePoint(diveT, TREE_BASE_Y, TREE_HEIGHT, 1);
        headScale = (0.35 + 0.85 * easeOutCubicJS(Math.min(1, diveT * 2.2))) * (1.0 + 0.12 * Math.sin(elapsed * 12.0));
      } else if (meteorMode === 'impact') {
        const impactT = (this.introElapsed - INTRO_DIVE_END) / (INTRO_IMPACT_END - INTRO_DIVE_END);
        pGold = sampleTwinSpiralPoint(0, TREE_BASE_Y, TREE_HEIGHT, 0);
        pSilver = sampleTwinSpiralPoint(0, TREE_BASE_Y, TREE_HEIGHT, 1);
        headScale = 1.25 + 0.45 * Math.sin(impactT * Math.PI);
      } else {
        pGold = sampleTwinSpiralPoint(flightT, TREE_BASE_Y, TREE_HEIGHT, 0);
        pSilver = sampleTwinSpiralPoint(flightT, TREE_BASE_Y, TREE_HEIGHT, 1);
        headScale = this.introSettled
          ? Math.max(0.01, 1.0 - this.climaxElapsed / 0.22)
          : 1.0 + 0.14 * Math.sin(elapsed * 9.0);
      }

      this.twinMeteorObj.goldHead.group.position.copy(pGold);
      this.twinMeteorObj.silverHead.group.position.copy(pSilver);
      this.twinMeteorObj.goldHead.group.scale.setScalar(headScale);
      this.twinMeteorObj.silverHead.group.scale.setScalar(headScale);
    }

    if (this.introSettled) {
      this.silverStarObj.group.visible = true;
      const popT = Math.min(1, this.climaxElapsed / 0.45);
      const starPop = easeOutBackJS(popT);
      const climaxFlare = Math.exp(-this.climaxElapsed * 2.5) * 0.55;
      const breathPulse = 0.9 + 0.15 * Math.sin(elapsed * 3.2);

      this.silverStarObj.group.position.set(0, TREE_TOP_Y + 0.24 + this.currentMorph * 1.2, 0);
      this.silverStarObj.group.scale.setScalar(
        Math.max(0.001, starPop * (1.22 + climaxFlare + this.pulseStrength * 0.3) * breathPulse * (1.0 - this.currentMorph * 0.25))
      );
      this.silverStarObj.group.rotation.y = elapsed * 0.62;
      this.silverStarObj.haloMat.opacity = Math.min(1.0, (0.76 + 0.22 * Math.sin(elapsed * 3.0) + climaxFlare * 0.5));
      this.silverStarObj.starMat.emissiveIntensity = 0.68 + 0.26 * Math.sin(elapsed * 3.2) + climaxFlare * 0.9;
    }

    // 7. 铃铛 / 红绿金圆球 / 雪花挂饰随双流星弹性弹出
    const morphHide = 1.0 - THREE.MathUtils.smoothstep(this.currentMorph, 0.0, 0.55);
    for (const item of this.ornamentsObj.items) {
      const rawPop = THREE.MathUtils.clamp((this.growth * 1.18 - (item.hNorm - 0.02)) / 0.14, 0, 1);
      const pop = rawPop <= 0.001 ? 0 : easeOutBackJS(rawPop);
      const twinkle = 0.92 + 0.12 * Math.sin(elapsed * 2.4 + item.phase);
      const s = Math.max(0.001, item.baseScale * pop * twinkle * morphHide);
      item.obj.scale.setScalar(s);
      if (item.isFlake) {
        item.obj.rotation.z = elapsed * 0.4 + item.phase;
      }
    }

    // 8. 树群轻柔自转 + 手势旋转
    const spinWeight = this.introSettled ? 1.0 : 0.12;
    const baseAutoSpin = 0.13 * spinWeight * (1.0 - this.currentMorph * 0.25);
    const rotStep = (this.gestureActive ? this.gestureVelX : 0) + baseAutoSpin * delta;
    this.treeGroup.rotation.y += rotStep;

    if (this.gestureActive) {
      const targetTiltX = THREE.MathUtils.clamp(this.gestureVelY, -0.07, 0.07);
      this.treeGroup.rotation.x += (targetTiltX - this.treeGroup.rotation.x) * (1.0 - Math.exp(-delta * 4.5));
      this.gestureVelX *= Math.exp(-delta * 5.0);
    } else {
      this.treeGroup.rotation.x *= Math.exp(-delta * 3.0);
    }

    // 先更新轨道控制与相机矩阵，确保飞到镜头前的照片与当前帧镜头位置 100% 同步无抖动
    if (this.controls.enabled) {
      this.controls.update();
    }
    // 双重保护：确保任何缩放或拖拽下相机都不穿入湖面以下
    if (this.camera.position.y < LAKE_Y + 1.35) {
      this.camera.position.y = LAKE_Y + 1.35;
    }
    this.camera.updateMatrixWorld();

    // 9. Phase 4：登顶后 8 张拍立得照片与 8 个金线礼盒顺时针依次弹性绽放
    const orbitRot = elapsed * 0.085;
    this.orbitGroup.rotation.y = orbitRot;
    this.treeGroup.updateMatrixWorld(true);

    // 计算「飞到镜头正前方」在 orbitGroup 局部坐标系中的目标位置与正面朝向
    let hasAnyFocus = this.focusedCardIndex !== -1;
    if (!hasAnyFocus) {
      for (let i = 0; i < this.cardEntries.length; i++) {
        if (this.cardEntries[i].focusWeight > 0.002) {
          hasAnyFocus = true;
          break;
        }
      }
    }
    if (hasAnyFocus) {
      const aspect = this.camera.aspect || 1;
      const heroDist = aspect < 1.0
        ? 5.4 * Math.min(1.45, Math.max(1.0, 0.78 / Math.max(aspect, 0.42)))
        : 5.4;
      this.camera.getWorldDirection(this._tmpCamDir);
      this._tmpCamUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this._tmpHeroWorldPos
        .copy(this.camera.position)
        .addScaledVector(this._tmpCamDir, heroDist)
        .addScaledVector(this._tmpCamUp, -0.06 + Math.sin(elapsed * 2.1) * 0.045);
      this._tmpHeroWorldPos.y = Math.max(this._tmpHeroWorldPos.y, LAKE_Y + 1.55);

      this._tmpHeroLocalPos.copy(this._tmpHeroWorldPos);
      this.orbitGroup.worldToLocal(this._tmpHeroLocalPos);

      this.orbitGroup.getWorldQuaternion(this._tmpOrbitWorldQuat);
      this._tmpFocusLocalQuat.copy(this._tmpOrbitWorldQuat).invert().multiply(this.camera.quaternion);
    }

    const focusEaseRate = 1.0 - Math.exp(-delta * 6.5);
    for (let i = 0; i < this.cardEntries.length; i++) {
      const c = this.cardEntries[i];
      const revealRaw = (this.introElapsed - (ORBIT_REVEAL_START + i * 0.11)) / 0.52;
      if (revealRaw <= 0) {
        c.group.visible = false;
        continue;
      }
      c.group.visible = true;
      const revealT = Math.min(1, revealRaw);
      const revealScale = easeOutBackJS(revealT);
      const revealEase = easeOutCubicJS(revealT);

      // 交互散开/聚拢时略带错峰滞后，更自然灵动
      const cardMorph = THREE.MathUtils.clamp((this.currentMorph * 1.18 - i * 0.022), 0, 1);
      const slideInR = THREE.MathUtils.lerp(c.baseRadius + 1.5, c.baseRadius, revealEase);
      const r = THREE.MathUtils.lerp(slideInR, c.scatterRadius, cardMorph);
      const y = THREE.MathUtils.lerp(c.baseY + (1.0 - revealEase) * 0.55, c.scatterY, cardMorph)
        + Math.sin(elapsed * 1.3 + c.phase) * 0.15;

      this._tmpOrbitPos.set(Math.cos(c.baseAngle) * r, y, Math.sin(c.baseAngle) * r);

      const targetFocus = this.focusedCardIndex === i ? 1.0 : 0.0;
      c.focusWeight += (targetFocus - c.focusWeight) * focusEaseRate;
      if (c.focusWeight < 0.001 && targetFocus === 0) c.focusWeight = 0;

      const targetHover = this.hoveredCardIndex === i ? 1.16 : 1.0;
      c.hoverScale += (targetHover - c.hoverScale) * Math.min(1, delta * 10);

      if (c.focusWeight > 0.001) {
        const fw = c.focusWeight;
        c.group.position.lerpVectors(this._tmpOrbitPos, this._tmpHeroLocalPos, fw);
        c.group.quaternion.slerpQuaternions(c.baseQuat, this._tmpFocusLocalQuat, fw);
        const baseScale = revealScale * c.hoverScale;
        const focusScale = THREE.MathUtils.lerp(baseScale, 1.58, fw);
        c.group.scale.setScalar(Math.max(0.001, focusScale));
        c.borderMat.opacity = THREE.MathUtils.lerp(0.45 * revealEase, 0.94, fw);
      } else {
        c.group.position.copy(this._tmpOrbitPos);
        c.group.quaternion.copy(c.baseQuat);
        c.group.scale.setScalar(Math.max(0.001, revealScale * c.hoverScale));
        c.borderMat.opacity = 0.45 * revealEase;
      }
    }

    for (let i = 0; i < this.giftEntries.length; i++) {
      const g = this.giftEntries[i];
      const revealRaw = (this.introElapsed - (ORBIT_REVEAL_START + i * 0.11 + 0.055)) / 0.48;
      if (revealRaw <= 0) {
        g.group.visible = false;
        continue;
      }
      g.group.visible = true;
      const revealT = Math.min(1, revealRaw);
      const revealScale = easeOutBackJS(revealT);
      const revealEase = easeOutCubicJS(revealT);

      const giftMorph = THREE.MathUtils.clamp((this.currentMorph * 1.18 - i * 0.022), 0, 1);
      const slideInR = THREE.MathUtils.lerp(g.baseRadius + 1.35, g.baseRadius, revealEase);
      const r = THREE.MathUtils.lerp(slideInR, g.scatterRadius, giftMorph);
      const y = THREE.MathUtils.lerp(g.baseY + (1.0 - revealEase) * 0.45, g.scatterY, giftMorph)
        + Math.cos(elapsed * 1.15 + g.phase) * 0.16;

      g.group.position.set(Math.cos(g.baseAngle) * r, y, Math.sin(g.baseAngle) * r);
      g.group.scale.setScalar(Math.max(0.001, revealScale));
      g.group.rotation.y = elapsed * 0.45 + g.phase;
      g.group.rotation.x = Math.sin(elapsed * 0.8 + g.phase) * 0.12;
    }

    this.bgStars.rotation.y = elapsed * 0.008;
    this.composer.render();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
