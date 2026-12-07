"use client";

export type ScanEnhanceOptions = {
  backgroundStrength: number;
  textStrength: number;
  noiseReduction: number;
};

/**
 * Removes uneven paper illumination using a locally estimated background field.
 * The field is estimated from per-cell luminance histograms so dark text and
 * table lines do not pull the paper estimate down.
 */
export function enhanceScannedCanvas(
  canvas: HTMLCanvasElement,
  options: ScanEnhanceOptions,
): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("خواندن پیکسل‌های صفحه ممکن نیست.");

  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const pixels = image.data;
  const gridSize = 48;
  const cellW = width / gridSize;
  const cellH = height / gridSize;
  const histograms = new Uint32Array(gridSize * gridSize * 256);
  const counts = new Uint32Array(gridSize * gridSize);

  for (let y = 0; y < height; y++) {
    const gy = Math.min(gridSize - 1, Math.floor(y / cellH));
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const gray = Math.max(0, Math.min(255, Math.round(
        pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114,
      )));
      const gx = Math.min(gridSize - 1, Math.floor(x / cellW));
      const cell = gy * gridSize + gx;
      histograms[cell * 256 + gray]++;
      counts[cell]++;
    }
  }

  const background = new Float32Array(gridSize * gridSize);
  for (let cell = 0; cell < background.length; cell++) {
    const target = Math.max(1, Math.floor(counts[cell] * 0.82));
    let total = 0;
    let value = 220;
    const offset = cell * 256;
    for (let v = 0; v < 256; v++) {
      total += histograms[offset + v];
      if (total >= target) { value = v; break; }
    }
    background[cell] = Math.max(105, value);
  }

  // Smooth the estimated illumination field to avoid visible grid boundaries.
  const smooth = new Float32Array(background.length);
  for (let gy = 0; gy < gridSize; gy++) {
    for (let gx = 0; gx < gridSize; gx++) {
      let sum = 0, weight = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = Math.max(0, Math.min(gridSize - 1, gx + ox));
          const ny = Math.max(0, Math.min(gridSize - 1, gy + oy));
          const w = ox === 0 && oy === 0 ? 4 : 1;
          sum += background[ny * gridSize + nx] * w;
          weight += w;
        }
      }
      smooth[gy * gridSize + gx] = sum / weight;
    }
  }

  const bgAmount = Math.max(0, Math.min(1, options.backgroundStrength / 100));
  const textAmount = Math.max(0, Math.min(1, options.textStrength / 100));
  const noiseAmount = Math.max(0, Math.min(1, options.noiseReduction / 100));

  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(gridSize - 1, (y + 0.5) / cellH - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(gridSize - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(gridSize - 1, (x + 0.5) / cellW - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(gridSize - 1, x0 + 1);
      const tx = fx - x0;
      const top = smooth[y0 * gridSize + x0] * (1 - tx) + smooth[y0 * gridSize + x1] * tx;
      const bottom = smooth[y1 * gridSize + x0] * (1 - tx) + smooth[y1 * gridSize + x1] * tx;
      const localBg = Math.max(105, top * (1 - ty) + bottom * ty);
      const i = (y * width + x) * 4;
      const original = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
      const normalized = Math.min(255, original * (255 / localBg));
      let value = original * (1 - bgAmount) + normalized * bgAmount;

      // A restrained tonal curve darkens ink while keeping paper highlights white.
      const gamma = 1 + textAmount * 0.9;
      value = 255 * Math.pow(Math.max(0, value / 255), gamma);
      const threshold = 205 + noiseAmount * 28;
      if (value > threshold) {
        const fade = noiseAmount * Math.min(1, (value - threshold) / 35);
        value = value * (1 - fade) + 255 * fade;
      }

      const out = Math.max(0, Math.min(255, Math.round(value)));
      pixels[i] = out;
      pixels[i + 1] = out;
      pixels[i + 2] = out;
    }
  }
  ctx.putImageData(image, 0, 0);
}
