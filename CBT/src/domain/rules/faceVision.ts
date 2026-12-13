const DEFAULT_FACE_EMBEDDING_DIM = 192;
const ROI_SIZE = 64;
const GRID_CELLS = 4; // 4x4 = 16 cells x 12 features = 192-D
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function l2Normalize(vector: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vector.length; i++) sumSq += vector[i] * vector[i];
  const norm = Math.sqrt(sumSq) || 1;
  return vector.map((v) => v / norm);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Math.max(-1, Math.min(1, dot / denom));
}

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** Normalized 0..1 bounding box of the detected face inside the captured frame */
export interface NormalizedFaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FacePixelAnalysis {
  valid: boolean;
  faceDetected: boolean;
  reason?: string;
  brightnessScore: number; // 0..1
  contrastScore: number; // 0..1
  sharpnessScore: number; // 0..1
  skinRatio: number; // 0..1 inside detected face oval
  symmetryScore: number; // 0..1 bilateral face symmetry
  faceBox: NormalizedFaceBox | null;
  embedding: number[]; // L2-normalized 192-D HOG + local appearance descriptor
}

interface ResampledFaceRoi {
  y: Float32Array;
  cb: Float32Array;
  cr: Float32Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

function isSkinPixel(r: number, g: number, b: number, y: number, cb: number, cr: number): boolean {
  // Generous YCbCr skin gamut covering diverse skin tones under warm LED, daylight & fluorescent light
  const ycbcrMatch = y >= 28 && y <= 248 && cb >= 70 && cb <= 138 && cr >= 126 && cr <= 185;
  const rgbMatch = r > 45 && g > 28 && b > 16 && r >= g && r > b && r - Math.min(g, b) >= 10;
  return ycbcrMatch || (rgbMatch && cb >= 66 && cb <= 142 && cr >= 122 && cr <= 188);
}

/**
 * Automatically localizes the human face region using center-weighted skin-cluster centroid & spread.
 * Allows real-world tolerance when the proctor holds the phone slightly off-center or at varied distance.
 */
export function locateFaceBoundingBox(image: RgbaImage): {
  box: NormalizedFaceBox;
  globalSkinRatio: number;
} {
  const { width, height, data } = image;
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));

  let weightSum = 0;
  let cxSum = 0;
  let cySum = 0;
  let totalSampled = 0;
  let skinHits = 0;

  // Pass 1: find center-prior-weighted skin centroid (ignores far-corner background clutter)
  for (let y = 0; y < height; y += stepY) {
    const ny = y / height;
    if (ny < 0.08 || ny > 0.92) continue;
    for (let x = 0; x < width; x += stepX) {
      const nx = x / width;
      if (nx < 0.08 || nx > 0.92) continue;
      totalSampled++;

      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      if (isSkinPixel(r, g, b, lum, cb, cr)) {
        skinHits++;
        // Soft Gaussian prior favoring the central framing area
        const dx = (nx - 0.5) / 0.34;
        const dy = (ny - 0.48) / 0.36;
        const prior = Math.exp(-0.5 * (dx * dx + dy * dy));
        weightSum += prior;
        cxSum += nx * prior;
        cySum += ny * prior;
      }
    }
  }

  const globalSkinRatio = totalSampled > 0 ? skinHits / totalSampled : 0;
  if (weightSum < 1e-3 || globalSkinRatio < 0.04) {
    // Default centered portrait oval box when no skin cluster found
    const defW = 0.56;
    const defH = 0.68;
    return {
      box: { x: 0.5 - defW / 2, y: 0.48 - defH / 2, width: defW, height: defH },
      globalSkinRatio,
    };
  }

  const cx = Math.max(0.26, Math.min(0.74, cxSum / weightSum));
  const cy = Math.max(0.24, Math.min(0.74, cySum / weightSum));

  // Pass 2: measure skin spread around centroid to estimate face size
  let varX = 0;
  let varY = 0;
  let w2 = 0;
  for (let y = 0; y < height; y += stepY) {
    const ny = y / height;
    if (Math.abs(ny - cy) > 0.36) continue;
    for (let x = 0; x < width; x += stepX) {
      const nx = x / width;
      if (Math.abs(nx - cx) > 0.34) continue;
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (isSkinPixel(r, g, b, lum, cb, cr)) {
        varX += (nx - cx) * (nx - cx);
        varY += (ny - cy) * (ny - cy);
        w2++;
      }
    }
  }

  const stdX = w2 > 0 ? Math.sqrt(varX / w2) : 0.15;
  const stdY = w2 > 0 ? Math.sqrt(varY / w2) : 0.18;

  // Clamp face box to realistic portrait proportions (3.2 * std covers full head/chin/forehead)
  const rawW = Math.max(0.36, Math.min(0.76, stdX * 3.3));
  const rawH = Math.max(0.42, Math.min(0.84, Math.max(stdY * 3.3, rawW * 1.12)));

  const boxX = Math.max(0.02, Math.min(1 - rawW - 0.02, cx - rawW / 2));
  const boxY = Math.max(0.02, Math.min(1 - rawH - 0.02, cy - rawH / 2));

  return {
    box: {
      x: Number(boxX.toFixed(4)),
      y: Number(boxY.toFixed(4)),
      width: Number(rawW.toFixed(4)),
      height: Number(rawH.toFixed(4)),
    },
    globalSkinRatio,
  };
}

/**
 * Crops the localized face ROI (with optional normalized shift for alignment tolerance)
 * and resamples bilinearly to a 64x64 YCbCr + RGB matrix.
 */
function extractResampledFaceRoi(
  image: RgbaImage,
  box: NormalizedFaceBox,
  shiftXFrac = 0,
  shiftYFrac = 0,
): ResampledFaceRoi {
  const { width, height, data } = image;
  const cropW = Math.max(16, Math.min(width, Math.round(box.width * width)));
  const cropH = Math.max(16, Math.min(height, Math.round(box.height * height)));
  const startX = Math.max(
    0,
    Math.min(width - cropW, Math.round((box.x + shiftXFrac * box.width) * width)),
  );
  const startY = Math.max(
    0,
    Math.min(height - cropH, Math.round((box.y + shiftYFrac * box.height) * height)),
  );

  const total = ROI_SIZE * ROI_SIZE;
  const yArr = new Float32Array(total);
  const cbArr = new Float32Array(total);
  const crArr = new Float32Array(total);
  const rArr = new Uint8Array(total);
  const gArr = new Uint8Array(total);
  const bArr = new Uint8Array(total);

  for (let dstY = 0; dstY < ROI_SIZE; dstY++) {
    const srcYf = startY + ((dstY + 0.5) * cropH) / ROI_SIZE - 0.5;
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(srcYf)));
    const y1 = Math.max(0, Math.min(height - 1, y0 + 1));
    const wy = srcYf - y0;

    for (let dstX = 0; dstX < ROI_SIZE; dstX++) {
      const srcXf = startX + ((dstX + 0.5) * cropW) / ROI_SIZE - 0.5;
      const x0 = Math.max(0, Math.min(width - 1, Math.floor(srcXf)));
      const x1 = Math.max(0, Math.min(width - 1, x0 + 1));
      const wx = srcXf - x0;

      const idx00 = (y0 * width + x0) * 4;
      const idx10 = (y0 * width + x1) * 4;
      const idx01 = (y1 * width + x0) * 4;
      const idx11 = (y1 * width + x1) * 4;

      const w00 = (1 - wx) * (1 - wy);
      const w10 = wx * (1 - wy);
      const w01 = (1 - wx) * wy;
      const w11 = wx * wy;

      const r = data[idx00] * w00 + data[idx10] * w10 + data[idx01] * w01 + data[idx11] * w11;
      const g =
        data[idx00 + 1] * w00 +
        data[idx10 + 1] * w10 +
        data[idx01 + 1] * w01 +
        data[idx11 + 1] * w11;
      const b =
        data[idx00 + 2] * w00 +
        data[idx10 + 2] * w10 +
        data[idx01 + 2] * w01 +
        data[idx11 + 2] * w11;

      const outIdx = dstY * ROI_SIZE + dstX;
      rArr[outIdx] = Math.round(r);
      gArr[outIdx] = Math.round(g);
      bArr[outIdx] = Math.round(b);

      yArr[outIdx] = 0.299 * r + 0.587 * g + 0.114 * b;
      cbArr[outIdx] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      crArr[outIdx] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    }
  }

  return { y: yArr, cb: cbArr, cr: crArr, r: rArr, g: gArr, b: bArr };
}

function isInsideOval(x: number, y: number): boolean {
  const nx = (x - (ROI_SIZE - 1) / 2) / 26;
  const ny = (y - (ROI_SIZE - 1) / 2) / 29;
  return nx * nx + ny * ny <= 1;
}

function extractDescriptorFromRoi(roi: ResampledFaceRoi, meanY: number, stdY: number, meanCb: number, meanCr: number): number[] {
  const normY = new Float32Array(ROI_SIZE * ROI_SIZE);
  const safeStd = Math.max(stdY, 6);
  for (let i = 0; i < normY.length; i++) {
    normY[i] = Math.max(-3, Math.min(3, (roi.y[i] - meanY) / safeStd));
  }

  const cellSize = ROI_SIZE / GRID_CELLS; // 16px
  const rawVector: number[] = [];

  for (let cy = 0; cy < GRID_CELLS; cy++) {
    for (let cx = 0; cx < GRID_CELLS; cx++) {
      const bins = new Float32Array(8);
      let cellYSum = 0;
      let cellYSqSum = 0;
      let cellCbSum = 0;
      let cellCrSum = 0;
      let cellCount = 0;

      const yStart = cy * cellSize;
      const xStart = cx * cellSize;

      for (let py = yStart; py < yStart + cellSize; py++) {
        for (let px = xStart; px < xStart + cellSize; px++) {
          const i = py * ROI_SIZE + px;
          const v = normY[i];
          cellYSum += v;
          cellYSqSum += v * v;
          cellCbSum += roi.cb[i] - meanCb;
          cellCrSum += roi.cr[i] - meanCr;
          cellCount++;

          const xm = Math.max(0, px - 1);
          const xp = Math.min(ROI_SIZE - 1, px + 1);
          const ym = Math.max(0, py - 1);
          const yp = Math.min(ROI_SIZE - 1, py + 1);

          const gx = normY[py * ROI_SIZE + xp] - normY[py * ROI_SIZE + xm];
          const gy = normY[yp * ROI_SIZE + px] - normY[ym * ROI_SIZE + px];
          const mag = Math.hypot(gx, gy);
          if (mag > 1e-4) {
            let angle = Math.atan2(gy, gx);
            if (angle < 0) angle += Math.PI;
            const binPos = (angle / Math.PI) * 8;
            const b0 = Math.floor(binPos) % 8;
            const b1 = (b0 + 1) % 8;
            const frac = binPos - Math.floor(binPos);
            bins[b0] += mag * (1 - frac);
            bins[b1] += mag * frac;
          }
        }
      }

      const isInner = (cx === 1 || cx === 2) && (cy === 1 || cy === 2);
      const spatialWeight = isInner ? 1.25 : 0.8;

      let hogMean = 0;
      for (let b = 0; b < 8; b++) hogMean += bins[b];
      hogMean /= 8;
      let hogNorm = 0;
      for (let b = 0; b < 8; b++) {
        const centered = bins[b] - hogMean;
        hogNorm += centered * centered;
      }
      hogNorm = Math.sqrt(hogNorm) + 1e-5;
      for (let b = 0; b < 8; b++) {
        rawVector.push(((bins[b] - hogMean) / hogNorm) * spatialWeight);
      }

      const cMean = cellCount > 0 ? cellYSum / cellCount : 0;
      const cStd = cellCount > 0 ? Math.sqrt(Math.max(0, cellYSqSum / cellCount - cMean * cMean)) : 0;
      const cCb = cellCount > 0 ? cellCbSum / (cellCount * 24) : 0;
      const cCr = cellCount > 0 ? cellCrSum / (cellCount * 24) : 0;

      rawVector.push(
        (cMean / 2.0) * spatialWeight,
        ((cStd - 0.8) / 1.4) * spatialWeight * 0.9,
        Math.max(-1.5, Math.min(1.5, cCb)) * spatialWeight * 0.55,
        Math.max(-1.5, Math.min(1.5, cCr)) * spatialWeight * 0.55,
      );
    }
  }

  if (rawVector.length !== DEFAULT_FACE_EMBEDDING_DIM) {
    throw new Error(`Invalid descriptor dim: ${rawVector.length}`);
  }
  return l2Normalize(rawVector);
}

/**
 * Pure on-device computer vision pipeline (v4):
 * 1. Localizes the face bounding box automatically (handles natural handheld framing shifts).
 * 2. Measures brightness, contrast, Laplacian sharpness, skin ratio, and bilateral symmetry.
 * 3. Extracts an illumination-normalized 192-D HOG + appearance + chrominance descriptor.
 */
export function analyzeFacePixels(image: RgbaImage): FacePixelAnalysis {
  if (
    !image ||
    image.width < 32 ||
    image.height < 32 ||
    image.data.length < image.width * image.height * 4
  ) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Resolusi frame kamera terlalu kecil atau tidak valid.',
      brightnessScore: 0,
      contrastScore: 0,
      sharpnessScore: 0,
      skinRatio: 0,
      symmetryScore: 0,
      faceBox: null,
      embedding: [],
    };
  }

  const { box } = locateFaceBoundingBox(image);
  const roi = extractResampledFaceRoi(image, box);

  let ovalCount = 0;
  let ySum = 0;
  let cbSum = 0;
  let crSum = 0;
  let skinCount = 0;

  for (let py = 0; py < ROI_SIZE; py++) {
    for (let px = 0; px < ROI_SIZE; px++) {
      if (!isInsideOval(px, py)) continue;
      const i = py * ROI_SIZE + px;
      ovalCount++;
      ySum += roi.y[i];
      cbSum += roi.cb[i];
      crSum += roi.cr[i];
      if (isSkinPixel(roi.r[i], roi.g[i], roi.b[i], roi.y[i], roi.cb[i], roi.cr[i])) {
        skinCount++;
      }
    }
  }

  const meanY = ovalCount > 0 ? ySum / ovalCount : 0;
  const meanCb = ovalCount > 0 ? cbSum / ovalCount : 128;
  const meanCr = ovalCount > 0 ? crSum / ovalCount : 128;

  let varY = 0;
  for (let py = 0; py < ROI_SIZE; py++) {
    for (let px = 0; px < ROI_SIZE; px++) {
      if (!isInsideOval(px, py)) continue;
      const d = roi.y[py * ROI_SIZE + px] - meanY;
      varY += d * d;
    }
  }
  const stdY = ovalCount > 0 ? Math.sqrt(varY / ovalCount) : 0;

  let lapSum = 0;
  let lapCount = 0;
  for (let py = 1; py < ROI_SIZE - 1; py++) {
    for (let px = 1; px < ROI_SIZE - 1; px++) {
      if (!isInsideOval(px, py)) continue;
      const i = py * ROI_SIZE + px;
      const lap = Math.abs(
        4 * roi.y[i] -
          roi.y[i - 1] -
          roi.y[i + 1] -
          roi.y[i - ROI_SIZE] -
          roi.y[i + ROI_SIZE],
      );
      lapSum += lap;
      lapCount++;
    }
  }
  const sharpnessScore = Math.min(1, lapCount > 0 ? lapSum / (lapCount * 40) : 0);

  const safeStd = Math.max(stdY, 6);
  let symDiffSum = 0;
  let symPairs = 0;
  for (let py = 6; py < ROI_SIZE - 6; py++) {
    for (let px = 6; px < ROI_SIZE / 2; px++) {
      if (!isInsideOval(px, py)) continue;
      const left = Math.max(-3, Math.min(3, (roi.y[py * ROI_SIZE + px] - meanY) / safeStd));
      const right = Math.max(
        -3,
        Math.min(3, (roi.y[py * ROI_SIZE + (ROI_SIZE - 1 - px)] - meanY) / safeStd),
      );
      symDiffSum += Math.abs(left - right);
      symPairs++;
    }
  }
  const symmetryScore = Math.max(
    0,
    Math.min(1, 1 - (symPairs > 0 ? symDiffSum / (symPairs * 2.2) : 1)),
  );

  const brightnessScore = Number((meanY / 255).toFixed(3));
  const contrastScore = Number(Math.min(1, stdY / 85).toFixed(3));
  const skinRatio = Number((ovalCount > 0 ? skinCount / ovalCount : 0).toFixed(3));
  const sharpnessNorm = Number(sharpnessScore.toFixed(3));
  const symmetryNorm = Number(symmetryScore.toFixed(3));

  if (brightnessScore < 0.12) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Frame terlalu gelap atau lensa tertutup. Pindah ke tempat lebih terang.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: null,
      embedding: [],
    };
  }
  if (brightnessScore > 0.94) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Pencahayaan terlalu silau (overexposed). Hindari lampu langsung ke kamera.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: null,
      embedding: [],
    };
  }
  if (contrastScore < 0.065) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Kamera mengarah ke bidang polos/tertutup. Hadapkan wajah ke bingkai oval.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: null,
      embedding: [],
    };
  }
  if (skinRatio < 0.14) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Wajah tidak terdeteksi di kamera. Posisikan wajah jelas di dalam bingkai oval.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: null,
      embedding: [],
    };
  }
  if (sharpnessNorm < 0.015) {
    return {
      valid: false,
      faceDetected: true,
      reason: 'Gambar terlalu buram. Tahan perangkat diam sebentar lalu ulangi.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: box,
      embedding: [],
    };
  }
  if (symmetryNorm < 0.3) {
    return {
      valid: false,
      faceDetected: false,
      reason: 'Posisi wajah terlalu miring. Hadapkan wajah lurus menghadap kamera.',
      brightnessScore,
      contrastScore,
      sharpnessScore: sharpnessNorm,
      skinRatio,
      symmetryScore: symmetryNorm,
      faceBox: box,
      embedding: [],
    };
  }

  const embedding = extractDescriptorFromRoi(roi, meanY, stdY, meanCb, meanCr);

  return {
    valid: true,
    faceDetected: true,
    brightnessScore,
    contrastScore,
    sharpnessScore: sharpnessNorm,
    skinRatio,
    symmetryScore: symmetryNorm,
    faceBox: box,
    embedding,
  };
}

/**
 * Extracts 5 micro-aligned embeddings around the detected face box (center + ±4% shifts)
 * so slight handheld framing differences don't cause false rejections during verification.
 */
export function extractAlignmentTolerantEmbeddings(
  image: RgbaImage,
  baseAnalysis: FacePixelAnalysis,
): number[][] {
  if (!baseAnalysis.valid || !baseAnalysis.faceBox) return [];
  const results: number[][] = [baseAnalysis.embedding];
  const shifts: Array<[number, number]> = [
    [-0.04, 0],
    [0.04, 0],
    [0, -0.04],
    [0, 0.04],
  ];

  for (const [sx, sy] of shifts) {
    const roi = extractResampledFaceRoi(image, baseAnalysis.faceBox, sx, sy);
    let ySum = 0;
    let cbSum = 0;
    let crSum = 0;
    for (let i = 0; i < roi.y.length; i++) {
      ySum += roi.y[i];
      cbSum += roi.cb[i];
      crSum += roi.cr[i];
    }
    const n = roi.y.length;
    const meanY = ySum / n;
    let varY = 0;
    for (let i = 0; i < n; i++) {
      const d = roi.y[i] - meanY;
      varY += d * d;
    }
    results.push(
      extractDescriptorFromRoi(roi, meanY, Math.sqrt(varY / n), cbSum / n, crSum / n),
    );
  }
  return results;
}

export function buildCentroidEmbedding(samples: number[][]): number[] {
  if (samples.length === 0) {
    throw new Error('Minimal 1 sampel embedding wajah diperlukan.');
  }
  const dim = samples[0].length;
  const acc = new Array<number>(dim).fill(0);
  for (const s of samples) {
    if (s.length !== dim) throw new Error('Dimensi sampel wajah tidak konsisten.');
    for (let i = 0; i < dim; i++) acc[i] += s[i];
  }
  return l2Normalize(acc.map((v) => v / samples.length));
}

export function computeMultiSampleSimilarity(
  liveEmbedding: number[],
  centroidEmbedding: number[],
  sampleEmbeddings?: number[][],
): number {
  const centroidSim = cosineSimilarity(liveEmbedding, centroidEmbedding);
  if (!sampleEmbeddings || sampleEmbeddings.length === 0) {
    return centroidSim;
  }
  let bestSampleSim = -1;
  for (const s of sampleEmbeddings) {
    const sim = cosineSimilarity(liveEmbedding, s);
    if (sim > bestSampleSim) bestSampleSim = sim;
  }
  return Math.max(-1, Math.min(1, 0.55 * centroidSim + 0.45 * bestSampleSim));
}

export function computeFramePixelDelta(frameA: RgbaImage, frameB: RgbaImage): number {
  const defaultBox: NormalizedFaceBox = { x: 0.18, y: 0.14, width: 0.64, height: 0.72 };
  const roiA = extractResampledFaceRoi(frameA, defaultBox);
  const roiB = extractResampledFaceRoi(frameB, defaultBox);
  let diffSum = 0;
  for (let i = 0; i < roiA.y.length; i++) {
    diffSum += Math.abs(roiA.y[i] - roiB.y[i]);
  }
  return Number((diffSum / (roiA.y.length * 255)).toFixed(5));
}

/**
 * Quantizes an L2-normalized embedding vector into compact Int8 Base64 (~260 chars for 192-D)
 * so templates fit safely under Android SecureStore's 2,048-byte Keystore limit!
 */
export function quantizeEmbeddingToBase64(vector: number[]): string {
  const bytes = new Uint8Array(vector.length);
  let maxAbs = 0;
  for (let i = 0; i < vector.length; i++) {
    const a = Math.abs(vector[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs > 1e-6 ? 127 / maxAbs : 1;
  for (let i = 0; i < vector.length; i++) {
    const q = Math.max(-127, Math.min(127, Math.round(vector[i] * scale)));
    bytes[i] = (q + 128) & 0xff;
  }

  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triple >> 18) & 63];
    out += B64_ALPHABET[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64_ALPHABET[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_ALPHABET[triple & 63] : '=';
  }
  return out;
}

export function dequantizeBase64ToEmbedding(encoded: string): number[] {
  const clean = encoded.replace(/[^A-Za-z0-9+/=]/g, '');
  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) {
    lookup[B64_ALPHABET.charCodeAt(i)] = i;
  }
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((clean.length * 3) / 4) - padding;
  const values: number[] = [];

  for (let i = 0; i < clean.length; i += 4) {
    const c1 = lookup[clean.charCodeAt(i)] ?? 0;
    const c2 = lookup[clean.charCodeAt(i + 1)] ?? 0;
    const c3 = lookup[clean.charCodeAt(i + 2)] ?? 0;
    const c4 = lookup[clean.charCodeAt(i + 3)] ?? 0;
    const triple = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    if (values.length < outLen) values.push(((triple >> 16) & 0xff) - 128);
    if (values.length < outLen) values.push(((triple >> 8) & 0xff) - 128);
    if (values.length < outLen) values.push((triple & 0xff) - 128);
  }
  return l2Normalize(values);
}
