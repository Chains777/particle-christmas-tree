import * as THREE from 'three';

/**
 * 成品内置的 8 张专属记忆照片与对应拍立得标题
 * 直接随静态站点（如 GitHub Pages）托管，打开链接即自动加载展示，无需额外上传
 */
export const PRESET_MEMORIES = [
  { url: './photos/photo-01.jpg', caption: '掌心里的两张拍立得' },
  { url: './photos/photo-02.jpg', caption: '午后窗边的暖阳咖啡' },
  { url: './photos/photo-03.jpg', caption: '靠在肩头的暖金时光' },
  { url: './photos/photo-04.jpg', caption: '暖灯下俏皮戳脸瞬间' },
  { url: './photos/photo-05.jpg', caption: '晴空湖畔的温柔相拥' },
  { url: './photos/photo-06.jpg', caption: '搞怪与温柔同框时刻' },
  { url: './photos/photo-07.jpg', caption: '烛光里陪你许下心愿' },
  { url: './photos/photo-08.jpg', caption: '热乎汉堡与贪吃瞬间' },
];

/**
 * 将任意 Canvas 或 Image 渲染成一张真实奶白边框拍立得纹理
 */
export function createPolaroidTexture(source, caption = 'Merry Christmas') {
  const w = 512;
  const h = 620;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 奶白微暖相纸底色
  const paper = ctx.createLinearGradient(0, 0, w, h);
  paper.addColorStop(0, '#faf6ee');
  paper.addColorStop(1, '#ebe2d3');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  // 细微边框内阴影线
  ctx.strokeStyle = 'rgba(195, 178, 150, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // 居中裁切（cover 模式）填充照片区
  const pad = 28;
  const photoSize = w - pad * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, photoSize, photoSize);
  ctx.clip();

  if (source) {
    const sw = source.naturalWidth || source.videoWidth || source.width || 512;
    const sh = source.naturalHeight || source.videoHeight || source.height || 512;
    const scale = Math.max(photoSize / sw, photoSize / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, pad + (photoSize - dw) * 0.5, pad + (photoSize - dh) * 0.5, dw, dh);
  } else {
    // 图片加载完成前的极简暖调过渡底色
    const ph = ctx.createLinearGradient(pad, pad, pad + photoSize, pad + photoSize);
    ph.addColorStop(0, '#182438');
    ph.addColorStop(1, '#26344d');
    ctx.fillStyle = ph;
    ctx.fillRect(pad, pad, photoSize, photoSize);
  }
  ctx.restore();

  // 相片区内部极微弱内描边
  ctx.strokeStyle = 'rgba(40, 28, 18, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, photoSize, photoSize);

  // 拍立得底部留白手写体注脚
  ctx.fillStyle = '#473829';
  ctx.font = '600 26px "Songti SC", "STSong", "PingFang SC", "Microsoft YaHei", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption.slice(0, 24), w * 0.5, pad + photoSize + (h - pad - photoSize) * 0.52);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return { texture, previewDataUrl: canvas.toDataURL('image/jpeg', 0.92) };
}

/**
 * 构建首帧轻量化拍立得占位项（图片加载完成后立即无缝替换为高清成品照片）
 */
export function buildDefaultMemoryItems() {
  return PRESET_MEMORIES.map((item) => {
    const { texture, previewDataUrl } = createPolaroidTexture(null, item.caption);
    return { caption: item.caption, texture, previewDataUrl };
  });
}

/**
 * 并行直接加载 ./photos/photo-01.jpg ~ photo-08.jpg 成品照片
 */
export async function loadPresetPhotos(onPhotoLoaded) {
  const jobs = PRESET_MEMORIES.map(async (item, index) => {
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = item.url;
      });
      onPhotoLoaded(index, img, item.caption);
    } catch {
      // 单张加载异常时保留柔和占位框，不影响整体场景渲染
    }
  });
  await Promise.all(jobs);
}

/**
 * 构建半透明发光金线礼盒 3D 对象
 */
export function createWireframeGiftBox(colorHex = '#ffd573') {
  const group = new THREE.Group();
  const size = 0.74;

  // 极轻盈的微透明盒心，突出纯线框透明质感
  const boxGeo = new THREE.BoxGeometry(size, size * 0.9, size);
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fillMesh = new THREE.Mesh(boxGeo, fillMat);

  // 清晰锐利的外框金线
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.92,
  });
  const edges = new THREE.LineSegments(edgesGeo, lineMat);

  // 细腻线框十字缎带（两条交叉带略微错开厚度避免共面 z-fighting 闪烁）
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ribGeoA = new THREE.BoxGeometry(size * 1.012, size * 0.912, size * 0.14);
  const ribGeoB = new THREE.BoxGeometry(size * 0.14, size * 0.922, size * 1.02);
  const ribbonA = new THREE.Mesh(ribGeoA, ribbonMat);
  const ribbonB = new THREE.Mesh(ribGeoB, ribbonMat);
  const ribEdgeA = new THREE.LineSegments(new THREE.EdgesGeometry(ribGeoA), lineMat);
  const ribEdgeB = new THREE.LineSegments(new THREE.EdgesGeometry(ribGeoB), lineMat);

  // 顶部双环线框丝带蝴蝶结（略微抬升避免穿入盒顶）
  const bowMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#fff2c6'),
    transparent: true,
    opacity: 0.92,
  });
  const loopGeo = new THREE.TorusGeometry(0.135, 0.02, 5, 14);
  const bowEdgeLeft = new THREE.LineSegments(new THREE.EdgesGeometry(loopGeo), bowMat);
  bowEdgeLeft.position.set(-0.115, size * 0.545, 0);
  bowEdgeLeft.rotation.z = Math.PI * 0.2;
  bowEdgeLeft.rotation.y = Math.PI * 0.1;

  const bowEdgeRight = new THREE.LineSegments(new THREE.EdgesGeometry(loopGeo), bowMat);
  bowEdgeRight.position.set(0.115, size * 0.545, 0);
  bowEdgeRight.rotation.z = -Math.PI * 0.2;
  bowEdgeRight.rotation.y = -Math.PI * 0.1;

  group.add(fillMesh, edges, ribbonA, ribbonB, ribEdgeA, ribEdgeB, bowEdgeLeft, bowEdgeRight);
  group.userData = { fillMat, lineMat, ribbonMat, bowMat };
  return group;
}
