import * as THREE from 'three';

/**
 * 统一螺旋盘旋路径函数：自右下方起飞，沿螺旋向右上方盘旋收束至树顶
 * 注意：屏幕右侧即 +X 方向，前侧 +Z；随着 t 增加，位置向右侧 (+X) 与上方 (+Y) 盘旋上升
 */
export function sampleSpiralPoint(t, treeBaseY, treeHeight) {
  const clamped = Math.max(0, Math.min(1, t));
  const turns = 4.2;
  const startAngle = -Math.PI * 0.65;
  const angle = startAngle + clamped * Math.PI * 2 * turns;
  const maxR = 4.65;
  const r = maxR * (1.0 - clamped * 0.96);
  const y = treeBaseY + 0.35 + clamped * (treeHeight + 0.08);
  return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
}

/**
 * 方案 4 对称双流星对旋路径：
 * strand = 0（金色流星）：右侧起飞顺时针盘旋上升 (+3.6 圈)
 * strand = 1（银白流星）：左侧对称起飞逆时针盘旋上升 (-3.6 圈)
 * 两者在 t = 1.0 时精准交汇于树顶中心
 */
export function sampleTwinSpiralPoint(t, treeBaseY, treeHeight, strand = 0) {
  const clamped = Math.max(0, Math.min(1, t));
  const dir = strand === 0 ? 1.0 : -1.0;
  const turns = 3.6;
  const startAngle = strand === 0 ? 0.15 : Math.PI + 0.15;
  const angle = startAngle + dir * clamped * Math.PI * 2 * turns;
  // 起飞时略宽，临近树顶平滑收束至 0 精准交汇
  const taper = Math.pow(1.0 - clamped, 1.04);
  const maxR = 4.55;
  const r = maxR * taper;
  const y = treeBaseY + 0.28 + clamped * (treeHeight - 0.02);
  return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
}

/**
 * 方案 4 苍穹俯冲路径：
 * 金/银双流星自高空极光深处划破夜空斜掠俯冲，终点精确衔接 sampleTwinSpiralPoint(0, ...) 实现无缝接力
 */
export function sampleDivePoint(t, treeBaseY, treeHeight, strand = 0) {
  const p = Math.max(0, Math.min(1, t));
  const u = 1.0 - p;
  const end = sampleTwinSpiralPoint(0, treeBaseY, treeHeight, strand);
  const sign = strand === 0 ? 1.0 : -1.0;
  const startX = sign * 16.5;
  const startY = strand === 0 ? 14.6 : 15.1;
  const startZ = -13.5;
  const ctrlX = sign * 10.6;
  const ctrlY = 3.6;
  const ctrlZ = -2.8;

  const x = u * u * startX + 2 * u * p * ctrlX + p * p * end.x;
  const y = u * u * startY + 2 * u * p * ctrlY + p * p * end.y;
  const z = u * u * startZ + 2 * u * p * ctrlZ + p * p * end.z;
  return new THREE.Vector3(x, y, z);
}

/**
 * 1. 创建 360° 无缝全景极光幕帘（多层环形苍穹，拉远或任意角度旋转均无边界）
 */
export function createAuroraCurtains(auroraColors, options = {}) {
  const isMobile = Boolean(options.mobile);
  const group = new THREE.Group();
  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uAlphaBoost: { value: isMobile ? 1.15 : 1.0 },
    uColorA: { value: new THREE.Color(auroraColors[0]) },
    uColorB: { value: new THREE.Color(auroraColors[1]) },
    uColorC: { value: new THREE.Color(auroraColors[2]) },
  };

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform float uIntensity;
    uniform float uAlphaBoost;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec3 uColorC;
    uniform float uLayerOffset;
    varying vec2 vUv;

    void main() {
      // 使用 2π 周期角度确保 360° 接缝处 100% 连续无缝
      float ang = vUv.x * 6.2831853 + uLayerOffset;
      float t = uTime * 0.36 + uLayerOffset * 2.1;

      // 舞动极光弧线：下缘高度沿全景平滑波浪起伏
      float arcY = 0.22 + 0.11 * sin(ang * 2.0 + t * 0.65)
                 + 0.06 * cos(ang * 4.0 - t * 0.45)
                 + 0.03 * sin(ang * 7.0 + t * 0.3);

      // 倾斜极光丝缕射线（整数倍频保证 0 与 2π 无接缝）
      float slant = ang + vUv.y * 0.65;
      float rays = 0.5 + 0.5 * sin(slant * 11.0 + sin(ang * 3.0 - t) * 1.8 + t * 0.75);
      float softBands = 0.5 + 0.5 * sin(slant * 5.0 - t * 0.5 + 1.2);
      float curtain = pow(rays * 0.55 + softBands * 0.45, 1.75);

      // 沿 360° 形成多段错落光幕，避免单调环带
      float sectionMask = 0.42 + 0.58 * pow(0.5 + 0.5 * sin(ang * 2.0 - t * 0.18 + uLayerOffset), 1.3);

      float dy = vUv.y - arcY;
      float vertMask = smoothstep(-0.08, 0.07, dy) * exp(-max(0.0, dy) * 3.2) * smoothstep(1.0, 0.78, vUv.y);

      vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.34, dy));
      col = mix(col, uColorC, smoothstep(0.24, 0.68, dy) * 0.72);

      float alpha = curtain * vertMask * sectionMask * 0.42 * uIntensity * uAlphaBoost;
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const layerConfigs = isMobile
    ? [
        { rTop: 86, rBottom: 90, height: 44, y: 18.5, offset: 0.0 },
        { rTop: 106, rBottom: 110, height: 48, y: 21.0, offset: 3.1 },
      ]
    : [
        { rTop: 84, rBottom: 88, height: 42, y: 18.0, offset: 0.0 },
        { rTop: 96, rBottom: 100, height: 46, y: 20.0, offset: 2.1 },
        { rTop: 110, rBottom: 114, height: 50, y: 22.0, offset: 4.2 },
      ];

  const radialSegs = isMobile ? 64 : 96;
  const heightSegs = isMobile ? 6 : 10;
  for (const cfg of layerConfigs) {
    const geo = new THREE.CylinderGeometry(cfg.rTop, cfg.rBottom, cfg.height, radialSegs, heightSegs, true);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uLayerOffset: { value: cfg.offset },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, cfg.y, 0);
    group.add(mesh);
  }

  return { group, uniforms };
}

/**
 * 2. 创建 360° 环湖连绵远山剪影（双层无缝环形山脉，拉远与环绕旋转绝不露边）
 */
export function createMountainSilhouette(lakeY) {
  const group = new THREE.Group();

  const buildMountainRing = (radius, baseH, amp, freqPhase, colorHex, opacity) => {
    const segs = 180;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const angle = u * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // 整数倍频三角波叠加，保证 0° 与 360° 高度 100% 连续无缝
      const ridge =
        Math.abs(Math.sin(angle * 3.0 + freqPhase)) * 1.15 +
        Math.abs(Math.sin(angle * 7.0 + freqPhase * 1.7)) * 0.55 +
        Math.abs(Math.cos(angle * 13.0 - freqPhase * 0.9)) * 0.28 +
        (0.5 + 0.5 * Math.sin(angle * 2.0 + 0.6)) * 0.55;

      const yTop = lakeY - 0.1 + baseH + ridge * amp;
      const yBottom = lakeY - 1.2;

      positions.push(x, yTop, z);
      positions.push(x, yBottom, z);

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // 面向环内（观察者）
        indices.push(a, c, b, c, d, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: false,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    return new THREE.Mesh(geo, mat);
  };

  // 严格位于极光幕（r = 86~114）内侧，且均为不透明实体，杜绝深度错乱与层间穿插
  const backMountains = buildMountainRing(74, 2.1, 4.4, 0.8, '#091529', 1.0);
  const frontMountains = buildMountainRing(62, 0.9, 3.0, 2.4, '#040a16', 1.0);
  group.add(backMountains, frontMountains);
  return group;
}

/**
 * 3. 创建 360° 物理法线真实夜湖水面 + 自然波纹反射高光
 */
export function createNightLake(lakeY, auroraColors, options = {}) {
  const isMobile = Boolean(options.mobile);
  const uniforms = {
    uTime: { value: 0 },
    uAuroraIntensity: { value: 1.0 },
    uRippleActive: { value: 0 },
    uBurstRipple: { value: 0 },
    uBurstProgress: { value: 0 },
    uGrowth: { value: 0 },
    uAuroraColor: { value: new THREE.Color(auroraColors[0]) },
    uTreeGlowColor: { value: new THREE.Color('#ffd98c') },
    uRingColor: { value: new THREE.Color('#c8f4ff') },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform float uAuroraIntensity;
    uniform float uRippleActive;
    uniform float uBurstRipple;
    uniform float uBurstProgress;
    uniform float uGrowth;
    uniform vec3 uAuroraColor;
    uniform vec3 uTreeGlowColor;
    uniform vec3 uRingColor;
    varying vec3 vWorldPos;

    // 6 组非正交方向自然风浪叠加，解析求梯度 (dh/dx, dh/dz) —— 彻底无方格感
    vec2 computeWindSlope(vec2 p, float t, float dist) {
      // 远景衰减高频细浪，避免掠角闪烁摩尔纹
      float hfAtten = 1.0 / (1.0 + dist * 0.055);
      vec2 grad = vec2(0.0);

      // 轻微域扭曲增加液体流动自然度
      vec2 pw = p + vec2(
        sin(p.y * 0.35 + t * 0.42),
        cos(p.x * 0.31 - t * 0.38)
      ) * 0.45;

      vec2 d1 = vec2(0.848, 0.530);
      grad += d1 * cos(dot(pw, d1) * 0.95 + t * 0.92) * 0.036;

      vec2 d2 = vec2(-0.616, 0.788);
      grad += d2 * cos(dot(pw, d2) * 1.48 - t * 1.15) * 0.032;

      vec2 d3 = vec2(0.276, -0.961);
      grad += d3 * cos(dot(pw, d3) * 2.35 + t * 1.45) * 0.025 * (0.45 + 0.55 * hfAtten);

      vec2 d4 = vec2(-0.927, -0.375);
      grad += d4 * cos(dot(pw, d4) * 3.85 - t * 1.85) * 0.019 * hfAtten;

      vec2 d5 = vec2(0.515, -0.857);
      grad += d5 * cos(dot(p, d5) * 6.4 + t * 2.35) * 0.014 * hfAtten;

      vec2 d6 = vec2(-0.342, -0.940);
      grad += d6 * cos(dot(p, d6) * 10.5 - t * 2.9) * 0.009 * hfAtten * hfAtten;

      return grad;
    }

    void main() {
      vec2 p = vWorldPos.xz;
      float dist = length(p);
      vec2 radDir = p / max(dist, 0.0001);

      // 1. 自然风浪法线斜率
      vec2 windGrad = computeWindSlope(p, uTime, dist);

      // 2. 真实物理环形水波涟漪（直接扰动水面法线斜率而非硬画白圈）
      float organicWarp = (windGrad.x * 1.8 + windGrad.y * 1.8);
      float rOrganic = dist + organicWarp * 0.65;

      // 常驻树底轻柔扩散涟漪（多谐波液体波包，随距离自然衰减）
      float rippleEnv = exp(-dist * 0.20) * smoothstep(0.4, 1.5, dist) * (1.0 - smoothstep(10.5, 16.5, dist));
      float phase1 = rOrganic * 2.55 - uTime * 2.05;
      float phase2 = rOrganic * 4.35 - uTime * 2.85 + 1.3;
      float ambientRippleSlope = (cos(phase1) * 0.115 + cos(phase2) * 0.042) * rippleEnv * uRippleActive;

      // 开场唤醒 & 登顶冲击波物理水波峰
      float shockR = 0.8 + uBurstProgress * 12.5;
      float dr = rOrganic - shockR;
      float shockEnv = exp(-dr * dr * 1.45) * uBurstRipple * (1.0 - smoothstep(11.0, 17.5, dist));
      // 波包导数产生真实前倾/后倾法线坡度
      float shockSlope = (-dr * 2.1 * shockEnv) * 0.24;

      vec2 totalGrad = windGrad + radDir * (ambientRippleSlope + shockSlope);
      vec3 N = normalize(vec3(-totalGrad.x, 1.0, -totalGrad.y));

      // 3. 视线向量、Schlick Fresnel 与反射方向
      vec3 V = normalize(cameraPosition - vWorldPos);
      float NdotV = max(dot(N, V), 0.001);
      float fresnel = 0.035 + 0.965 * pow(1.0 - NdotV, 4.4);
      vec3 R = reflect(-V, N);

      // 4. 深邃夜湖底色（俯视可见深海靛黑水体，掠角平滑过渡为镜面反射）
      vec3 deepWater = vec3(0.006, 0.014, 0.030);
      vec3 skyNight = mix(vec3(0.012, 0.025, 0.052), vec3(0.028, 0.056, 0.105), clamp(R.y * 2.2, 0.0, 1.0));

      // 5. 极光天幕在波面上的自然碎影反射（在山脚线前渐入山影暗区）
      float rAng = atan(R.z, R.x);
      float auroraElev = smoothstep(0.01, 0.24, R.y) * exp(-max(0.0, R.y - 0.12) * 4.2);
      float auroraCurtain = 0.45 + 0.55 * sin(rAng * 3.0 + uTime * 0.25 + sin(rAng * 7.0 - uTime * 0.35) * 0.7);
      float mountainShadow = 1.0 - smoothstep(42.0, 60.0, dist);
      vec3 auroraSkyRefl = mix(uAuroraColor, uRingColor, 0.2) * auroraElev * auroraCurtain * 0.5 * mountainShadow * uAuroraIntensity;

      vec3 envRefl = skyNight + auroraSkyRefl;
      vec3 color = mix(deepWater, envRefl, fresnel * 0.86);

      // 6. 圣诞树三段虚拟光源的真实水面碎金倒影 + 波峰镜面高光
      //    完全依靠物理法线 N 折射产生波纹明暗与碎光，不做人工描边白环
      float growthLum = (0.18 + 0.82 * uGrowth) * uAuroraIntensity;

      // 下层暖金光倒影（收敛宽泛白斑，突出碎波金色高光，保留底部花体字清晰对比）
      vec3 L1 = normalize(vec3(0.0, -1.6, 0.0) - vWorldPos);
      vec3 H1 = normalize(L1 + V);
      float spec1Sharp = pow(max(dot(N, H1), 0.0), 135.0);
      float spec1Mid = pow(max(dot(N, H1), 0.0), 34.0);
      float atten1 = exp(-dist * 0.17);
      vec3 treeLowerRefl = uTreeGlowColor * (spec1Sharp * 1.35 + spec1Mid * 0.22) * atten1 * growthLum;

      // 中层树冠翡翠流光倒影
      vec3 L2 = normalize(vec3(0.0, 1.3, 0.0) - vWorldPos);
      vec3 H2 = normalize(L2 + V);
      float spec2Sharp = pow(max(dot(N, H2), 0.0), 160.0);
      float spec2Mid = pow(max(dot(N, H2), 0.0), 42.0);
      float atten2 = exp(-dist * 0.13);
      vec3 treeMidCol = mix(uAuroraColor, uTreeGlowColor, 0.55);
      vec3 treeMidRefl = treeMidCol * (spec2Sharp * 1.05 + spec2Mid * 0.16) * atten2 * growthLum;

      // 树顶六角星银白碎星高光（锐利星光在水波峰间跳跃）
      vec3 L3 = normalize(vec3(0.0, 5.2, 0.0) - vWorldPos);
      vec3 H3 = normalize(L3 + V);
      float spec3Sharp = pow(max(dot(N, H3), 0.0), 260.0);
      float spec3Rim = pow(max(dot(N, H3), 0.0), 54.0);
      float atten3 = exp(-dist * 0.11);
      vec3 starRefl = uRingColor * (spec3Sharp * 1.65 + spec3Rim * 0.12) * atten3 * (0.2 + 0.8 * uGrowth);

      // 树底近水极柔和暗金浸润倒影
      float nearBaseGlow = exp(-dist * 0.52) * (0.04 + 0.11 * uGrowth);
      vec3 baseBounce = mix(uTreeGlowColor, uAuroraColor, 0.35) * nearBaseGlow;

      vec3 finalColor = color + treeLowerRefl + treeMidRefl + starRefl + baseBounce;

      // 远岸平滑融入山脚暗雾色，湖面改为不透明实体写入深度缓冲，杜绝透明排序穿模
      float shoreFog = smoothstep(52.0, 74.0, dist);
      vec3 fogColor = vec3(0.015, 0.032, 0.068);
      vec3 outColor = mix(finalColor, fogColor, shoreFog);
      gl_FragColor = vec4(outColor, 1.0);
    }
  `;

  const geo = new THREE.CircleGeometry(120, isMobile ? 64 : 96);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: false,
    depthWrite: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, lakeY, 0);
  return { mesh, uniforms };
}

function createHexStarHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cx = 128;

  const grad = ctx.createRadialGradient(cx, cx, 3, cx, cx, 122);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.18, 'rgba(224, 244, 255, 0.78)');
  grad.addColorStop(0.5, 'rgba(170, 215, 255, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // 六角星芒放射射线
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 3; i++) {
    ctx.rotate(Math.PI / 3);
    const ray = ctx.createLinearGradient(0, -118, 0, 118);
    ray.addColorStop(0, 'rgba(255,255,255,0)');
    ray.addColorStop(0.5, 'rgba(240,250,255,0.75)');
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ray;
    ctx.fillRect(-2.5, -118, 5, 236);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 4. 创建呼吸闪烁的立体银白六角星
 */
export function createSilverSixPointStar() {
  const group = new THREE.Group();

  // 两个错开 60° 叠加的三棱八面双锥体构成立体六角星
  const buildTriStar = () => {
    const r = 0.56;
    const h = 0.22;
    const pts = [];
    const verts = [];
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      const b = a + Math.PI / 3;
      verts.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
      verts.push([Math.cos(b) * (r * 0.42), Math.sin(b) * (r * 0.42), 0]);
    }
    for (let i = 0; i < 6; i++) {
      const p1 = verts[i];
      const p2 = verts[(i + 1) % 6];
      pts.push(0, 0, h, ...p1, ...p2);
      pts.push(0, 0, -h, ...p2, ...p1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.computeVertexNormals();
    return geo;
  };

  const starMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef7ff'),
    emissive: new THREE.Color('#b8dcff'),
    emissiveIntensity: 0.78,
    metalness: 0.85,
    roughness: 0.14,
  });

  const triA = new THREE.Mesh(buildTriStar(), starMat);
  const triB = new THREE.Mesh(buildTriStar(), starMat);
  triB.rotation.z = Math.PI / 3;

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );

  const haloMat = new THREE.SpriteMaterial({
    map: createHexStarHaloTexture(),
    color: new THREE.Color('#eef7ff'),
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(2.8, 2.8, 1);

  group.add(haloSprite, triA, triB, core);
  return { group, starMat, haloMat, haloSprite };
}

function createMeteorGlowTexture(innerRgba, midRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const cx = 64;
  const grad = ctx.createRadialGradient(cx, cx, 2, cx, cx, 60);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.22, innerRgba);
  grad.addColorStop(0.55, midRgba);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // 十字星芒高光
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI / 2);
    const ray = ctx.createLinearGradient(0, -56, 0, 56);
    ray.addColorStop(0, 'rgba(255,255,255,0)');
    ray.addColorStop(0.5, innerRgba);
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ray;
    ctx.fillRect(-2, -56, 4, 112);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 5. 创建方案 4「金银双流星对旋编织」动态彗尾与溅射星火系统
 *    包含：金/银双流星发光星核 + 2,600 颗随流星移动衰减的流体彗尾与飞溅星火粒子
 */
export function createTwinMeteorSystem(treeBaseY, treeHeight, options = {}) {
  const isMobile = Boolean(options.mobile);
  const group = new THREE.Group();

  // 1. 金、银双流星头
  const buildHead = (innerRgba, midRgba, coreColor) => {
    const head = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshBasicMaterial({ color: coreColor })
    );
    const haloMat = new THREE.SpriteMaterial({
      map: createMeteorGlowTexture(innerRgba, midRgba),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(1.65, 1.65, 1);
    head.add(halo, core);
    return { group: head, haloMat };
  };

  const goldHead = buildHead('rgba(255, 224, 130, 0.92)', 'rgba(255, 178, 72, 0.25)', 0xfff8dc);
  const silverHead = buildHead('rgba(205, 240, 255, 0.92)', 'rgba(120, 200, 255, 0.25)', 0xffffff);
  group.add(goldHead.group, silverHead.group);

  // 2. 动态窗口双色彗尾 + 溅射火花粒子
  const perStrand = isMobile ? 650 : 1300;
  const total = perStrand * 2;
  const positions = new Float32Array(total * 3);
  const sparkDirs = new Float32Array(total * 3);
  const progress = new Float32Array(total);
  const strands = new Float32Array(total);
  const sizes = new Float32Array(total);
  const phases = new Float32Array(total);

  let idx = 0;
  for (let strand = 0; strand < 2; strand++) {
    for (let i = 0; i < perStrand; i++, idx++) {
      const t = i / (perStrand - 1);
      const p = sampleTwinSpiralPoint(t, treeBaseY, treeHeight, strand);
      // 约 35% 为向外溅射的小火花，65% 紧贴流体彗尾主干
      const isSpark = i % 3 === 0;
      const spread = isSpark ? 0.16 : 0.055;
      positions[idx * 3] = p.x + (Math.random() - 0.5) * spread;
      positions[idx * 3 + 1] = p.y + (Math.random() - 0.5) * spread;
      positions[idx * 3 + 2] = p.z + (Math.random() - 0.5) * spread;

      // 火花飘散方向：沿径向略微外扬并缓慢下坠
      const outLen = Math.hypot(p.x, p.z) || 1.0;
      const sparkMag = isSpark ? 0.85 + Math.random() * 1.15 : 0.12 + Math.random() * 0.22;
      sparkDirs[idx * 3] = ((p.x / outLen) * 0.7 + (Math.random() - 0.5) * 1.1) * sparkMag;
      sparkDirs[idx * 3 + 1] = (-0.55 - Math.random() * 0.85) * sparkMag;
      sparkDirs[idx * 3 + 2] = ((p.z / outLen) * 0.7 + (Math.random() - 0.5) * 1.1) * sparkMag;

      progress[idx] = t;
      strands[idx] = strand;
      sizes[idx] = isSpark ? 0.55 + Math.random() * 0.85 : 0.95 + Math.random() * 1.15;
      phases[idx] = Math.random() * Math.PI * 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSparkDir', new THREE.BufferAttribute(sparkDirs, 3));
  geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
  geo.setAttribute('aStrand', new THREE.BufferAttribute(strands, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uFlightProgress: { value: 0 },
    uTrailFade: { value: 1 },
    uDiveProgress: { value: 0 },
    uDiveFade: { value: 0 },
    uPixelRatio: { value: 1 },
    uGoldColor: { value: new THREE.Color('#ffd46e') },
    uSilverColor: { value: new THREE.Color('#cfeaff') },
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uFlightProgress;
    uniform float uTrailFade;
    uniform float uPixelRatio;

    attribute vec3 aSparkDir;
    attribute float aProgress;
    attribute float aStrand;
    attribute float aSize;
    attribute float aPhase;

    varying float vVis;
    varying float vHeadGlow;
    varying float vStrand;

    void main() {
      vStrand = aStrand;

      // 动态滑动彗尾窗口：仅在流星头后约 0.34 轨迹段内发光并自然衰减
      float behind = uFlightProgress - aProgress;
      float active = step(0.0, behind) * step(aProgress, uFlightProgress) * step(0.002, uFlightProgress);
      float tailDecay = exp(-max(0.0, behind) * 7.6);
      float headGlow = exp(-max(0.0, behind) * 26.0);
      vHeadGlow = headGlow;

      float twinkle = 0.78 + 0.22 * sin(uTime * 8.0 + aPhase);
      vVis = active * tailDecay * uTrailFade * twinkle;

      // 随着落后流星头的距离增加，火花顺着 aSparkDir 飘散下坠，并约束不穿入湖面以下
      vec3 pos = position + aSparkDir * min(behind * 2.8, 0.95);
      pos.y += sin(uTime * 3.2 + aPhase) * 0.03;
      pos.y = max(pos.y, -4.22);

      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPos;

      float s = aSize * (0.55 + tailDecay * 0.8 + headGlow * 0.95) * step(0.02, vVis);
      gl_PointSize = clamp(s * uPixelRatio * (108.0 / max(-mvPos.z, 2.0)), 0.0, 26.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uGoldColor;
    uniform vec3 uSilverColor;

    varying float vVis;
    varying float vHeadGlow;
    varying float vStrand;

    void main() {
      if (vVis <= 0.015) discard;
      vec2 uv = gl_PointCoord - vec2(0.5);
      float d = length(uv);
      if (d > 0.5) discard;

      float glow = pow(max(0.0, 1.0 - d * 2.0), 2.5);
      vec3 baseCol = mix(uGoldColor, uSilverColor, vStrand);
      vec3 col = mix(baseCol, vec3(1.0, 1.0, 1.0), clamp(vHeadGlow * 0.85, 0.0, 1.0));
      gl_FragColor = vec4(col * 1.2, clamp(glow * vVis, 0.0, 1.0));
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const trailPoints = new THREE.Points(geo, mat);
  group.add(trailPoints);

  // 3. 苍穹俯冲阶段专属长彗尾与微火花粒子（无缝衔接双螺旋起点）
  const divePerStrand = isMobile ? 320 : 600;
  const diveTotal = divePerStrand * 2;
  const divePos = new Float32Array(diveTotal * 3);
  const diveDirs = new Float32Array(diveTotal * 3);
  const diveProg = new Float32Array(diveTotal);
  const diveStrands = new Float32Array(diveTotal);
  const diveSizes = new Float32Array(diveTotal);
  const divePhases = new Float32Array(diveTotal);

  let dIdx = 0;
  for (let strand = 0; strand < 2; strand++) {
    for (let i = 0; i < divePerStrand; i++, dIdx++) {
      const t = i / (divePerStrand - 1);
      const p = sampleDivePoint(t, treeBaseY, treeHeight, strand);
      const isSpark = i % 3 === 0;
      const spread = isSpark ? 0.22 : 0.075;
      divePos[dIdx * 3] = p.x + (Math.random() - 0.5) * spread;
      divePos[dIdx * 3 + 1] = p.y + (Math.random() - 0.5) * spread;
      divePos[dIdx * 3 + 2] = p.z + (Math.random() - 0.5) * spread;

      const sparkMag = isSpark ? 0.9 + Math.random() * 1.1 : 0.14 + Math.random() * 0.22;
      diveDirs[dIdx * 3] = (Math.random() - 0.5) * 1.3 * sparkMag;
      diveDirs[dIdx * 3 + 1] = (0.35 + Math.random() * 0.75) * sparkMag;
      diveDirs[dIdx * 3 + 2] = (Math.random() - 0.5) * 1.3 * sparkMag;

      diveProg[dIdx] = t;
      diveStrands[dIdx] = strand;
      diveSizes[dIdx] = isSpark ? 0.65 + Math.random() * 0.9 : 1.15 + Math.random() * 1.25;
      divePhases[dIdx] = Math.random() * Math.PI * 2;
    }
  }

  const diveGeo = new THREE.BufferGeometry();
  diveGeo.setAttribute('position', new THREE.BufferAttribute(divePos, 3));
  diveGeo.setAttribute('aSparkDir', new THREE.BufferAttribute(diveDirs, 3));
  diveGeo.setAttribute('aProgress', new THREE.BufferAttribute(diveProg, 1));
  diveGeo.setAttribute('aStrand', new THREE.BufferAttribute(diveStrands, 1));
  diveGeo.setAttribute('aSize', new THREE.BufferAttribute(diveSizes, 1));
  diveGeo.setAttribute('aPhase', new THREE.BufferAttribute(divePhases, 1));

  const diveVertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uDiveProgress;
    uniform float uDiveFade;
    uniform float uPixelRatio;

    attribute vec3 aSparkDir;
    attribute float aProgress;
    attribute float aStrand;
    attribute float aSize;
    attribute float aPhase;

    varying float vVis;
    varying float vHeadGlow;
    varying float vStrand;

    void main() {
      vStrand = aStrand;
      float behind = uDiveProgress - aProgress;
      float active = step(0.0, behind) * step(aProgress, uDiveProgress) * step(0.002, uDiveProgress);
      float tailDecay = exp(-max(0.0, behind) * 5.2);
      float headGlow = exp(-max(0.0, behind) * 22.0);
      vHeadGlow = headGlow;

      float twinkle = 0.78 + 0.22 * sin(uTime * 8.5 + aPhase);
      vVis = active * tailDecay * uDiveFade * twinkle;

      vec3 pos = position + aSparkDir * min(behind * 2.4, 0.95);
      pos.y = max(pos.y, -4.22);

      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPos;

      float s = aSize * (0.6 + tailDecay * 0.85 + headGlow * 1.05) * step(0.02, vVis);
      gl_PointSize = clamp(s * uPixelRatio * (112.0 / max(-mvPos.z, 2.0)), 0.0, 28.0);
    }
  `;

  const diveMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: diveVertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const diveTrailPoints = new THREE.Points(diveGeo, diveMat);
  group.add(diveTrailPoints);

  return { group, goldHead, silverHead, trailPoints, diveTrailPoints, uniforms };
}

/**
 * 6. 创建螺旋缠绕树身的白色霓虹灯带
 */
export function createWhiteNeonRibbon(treeBaseY, treeHeight) {
  const pts = [];
  const segCount = 220;
  const turns = 4.2;
  for (let i = 0; i <= segCount; i++) {
    const t = i / segCount;
    const y = treeBaseY + 0.48 + t * (treeHeight - 0.55);
    const radius = (1.0 - t * 0.95) * 3.92 + 0.12;
    const angle = -Math.PI * 0.65 + t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, 260, 0.032, 8, false);

  const uniforms = {
    uTime: { value: 0 },
    uGrowth: { value: 0 },
    uMorph: { value: 0 },
  };

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormalView;
    void main() {
      vUv = uv;
      vNormalView = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform float uGrowth;
    uniform float uMorph;
    varying vec2 vUv;
    varying vec3 vNormalView;

    void main() {
      // 随树木逐层向上生长绘制白色霓虹灯带，两端柔化过渡
      float visible = 1.0 - smoothstep(uGrowth - 0.03, uGrowth + 0.005, vUv.x);
      float endFade = smoothstep(0.0, 0.05, vUv.x);
      if (visible <= 0.01) discard;

      // 爆散成星河时柔和淡隐
      float morphFade = 1.0 - smoothstep(0.0, 0.55, uMorph);
      float pulse = 0.86 + 0.14 * sin(uTime * 2.8 - vUv.x * 26.0);
      float rim = 0.65 + 0.35 * abs(vNormalView.z);

      vec3 neonColor = mix(vec3(0.82, 0.94, 1.0), vec3(1.0, 1.0, 1.0), rim);
      float alpha = visible * endFade * morphFade * pulse * 0.9;
      gl_FragColor = vec4(neonColor * 1.15, alpha);
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(tubeGeo, mat);
  return { mesh, uniforms };
}

function createSnowflakeOrnamentTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.translate(64, 64);

  ctx.strokeStyle = '#ffffff';
  ctx.shadowColor = '#bfe8ff';
  ctx.shadowBlur = 10;
  ctx.lineCap = 'round';

  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -52);
    ctx.stroke();

    ctx.lineWidth = 2.6;
    [22, 36].forEach((d) => {
      ctx.beginPath();
      ctx.moveTo(0, -d);
      ctx.lineTo(-10, -d - 9);
      ctx.moveTo(0, -d);
      ctx.lineTo(10, -d - 9);
      ctx.stroke();
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 7. 创建树身挂饰：金色铃铛、红绿金三色圆球、精致雪花挂饰
 */
export function createTreeOrnaments(treeBaseY, treeHeight) {
  const group = new THREE.Group();
  const items = []; // { obj, hNorm, baseScale, phase }

  const placeOnTree = (index, total, hMin = 0.08, hMax = 0.92, extraR = 0.08) => {
    const hNorm = hMin + ((index + 0.35) / total) * (hMax - hMin);
    const y = treeBaseY + hNorm * treeHeight;
    const tierWave = (hNorm * 7.5) % 1;
    const tierProfile = 0.78 + 0.3 * Math.pow(1.0 - tierWave, 0.85);
    const radius = (1.0 - hNorm * 0.93) * 4.18 * tierProfile + extraR;
    const angle = index * 2.39996 + hNorm * 4.0; // 黄金角均匀错落分布
    return {
      hNorm,
      pos: new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
      angle,
    };
  };

  // A. 金色铃铛（24 个）
  const bellProfile = [
    new THREE.Vector2(0.01, 0.16),
    new THREE.Vector2(0.06, 0.15),
    new THREE.Vector2(0.09, 0.06),
    new THREE.Vector2(0.13, -0.08),
    new THREE.Vector2(0.16, -0.14),
    new THREE.Vector2(0.12, -0.15),
  ];
  const bellGeo = new THREE.LatheGeometry(bellProfile, 16);
  const bellMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffd369'),
    emissive: new THREE.Color('#d48e22'),
    emissiveIntensity: 0.38,
    metalness: 0.88,
    roughness: 0.22,
  });
  const clapperGeo = new THREE.SphereGeometry(0.045, 8, 8);
  const bellCount = 24;
  for (let i = 0; i < bellCount; i++) {
    const { hNorm, pos, angle } = placeOnTree(i, bellCount, 0.12, 0.86, 0.1);
    const bellHolder = new THREE.Group();
    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    const clapper = new THREE.Mesh(clapperGeo, bellMat);
    clapper.position.y = -0.15;
    bellHolder.add(bellMesh, clapper);
    bellHolder.position.copy(pos);
    bellHolder.rotation.y = -angle;
    bellHolder.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
    bellHolder.scale.setScalar(0.001);
    group.add(bellHolder);
    items.push({ obj: bellHolder, hNorm, baseScale: 1.05, phase: i * 0.9, basePos: pos.clone() });
  }

  // B. 红、绿、金三色立体圆球（78 个）
  const baubleGeo = new THREE.SphereGeometry(0.145, 16, 16);
  const baublePalette = [
    { color: '#e63946', emissive: '#941422' }, // 圣诞正红
    { color: '#24c77c', emissive: '#0c6b42' }, // 翡翠亮绿
    { color: '#ffd166', emissive: '#b87d1a' }, // 香槟亮金
  ];
  const baubleMats = baublePalette.map(
    (p) =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.color),
        emissive: new THREE.Color(p.emissive),
        emissiveIntensity: 0.42,
        metalness: 0.75,
        roughness: 0.18,
      })
  );

  const baubleCount = 78;
  for (let i = 0; i < baubleCount; i++) {
    const { hNorm, pos } = placeOnTree(i + 3, baubleCount, 0.11, 0.92, 0.04);
    const mesh = new THREE.Mesh(baubleGeo, baubleMats[i % 3]);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.001);
    group.add(mesh);
    items.push({
      obj: mesh,
      hNorm,
      baseScale: 0.82 + (i % 3) * 0.14,
      phase: i * 0.7,
      basePos: pos.clone(),
    });
  }

  // C. 晶莹雪花挂饰（32 个）
  const flakeTex = createSnowflakeOrnamentTexture();
  const flakeGeo = new THREE.PlaneGeometry(0.42, 0.42);
  const flakeMat = new THREE.MeshBasicMaterial({
    map: flakeTex,
    color: new THREE.Color('#eef8ff'),
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const flakeCount = 32;
  for (let i = 0; i < flakeCount; i++) {
    const { hNorm, pos, angle } = placeOnTree(i + 7, flakeCount, 0.1, 0.94, 0.18);
    const mesh = new THREE.Mesh(flakeGeo, flakeMat);
    mesh.position.copy(pos);
    mesh.lookAt(pos.x * 2, pos.y, pos.z * 2);
    mesh.rotation.z = angle;
    mesh.scale.setScalar(0.001);
    group.add(mesh);
    items.push({ obj: mesh, hNorm, baseScale: 1.0, phase: i * 1.15, basePos: pos.clone(), isFlake: true });
  }

  return { group, items };
}
