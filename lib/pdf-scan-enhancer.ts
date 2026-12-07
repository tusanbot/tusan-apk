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


// Finds the largest connected bright region, which is usually the paper sheet
// against a darker scanner bed or desk. Coordinates are returned in source pixels.
export function detectPaperBounds(canvas: HTMLCanvasElement): { x: number; y: number; width: number; height: number } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("تشخیص محدوده کاغذ ممکن نیست.");
  const scale = Math.min(1, 420 / Math.max(canvas.width, canvas.height));
  const sw = Math.max(1, Math.round(canvas.width * scale));
  const sh = Math.max(1, Math.round(canvas.height * scale));
  const sample = document.createElement("canvas");
  sample.width = sw; sample.height = sh;
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  if (!sctx) throw new Error("نمونه‌برداری صفحه ممکن نیست.");
  sctx.drawImage(canvas, 0, 0, sw, sh);
  const data = sctx.getImageData(0, 0, sw, sh).data;
  const corners = [
    0, (sw - 1) * 4, ((sh - 1) * sw) * 4, (sh * sw - 1) * 4,
  ].map(i => data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114).sort((a,b)=>a-b);
  const cornerMedian = (corners[1] + corners[2]) / 2;
  const threshold = Math.max(135, Math.min(225, cornerMedian + 18));
  const total = sw * sh;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let best: { minX:number; minY:number; maxX:number; maxY:number; count:number } | null = null;
  const isPaper = (i:number) => {
    const p=i*4, lum=data[p]*.299+data[p+1]*.587+data[p+2]*.114;
    return lum >= threshold;
  };
  for (let start=0; start<total; start++) {
    if (seen[start] || !isPaper(start)) continue;
    let head=0, tail=0, minX=sw, minY=sh, maxX=0, maxY=0;
    queue[tail++]=start; seen[start]=1;
    while(head<tail) {
      const index=queue[head++], x=index%sw, y=Math.floor(index/sw);
      minX=Math.min(minX,x); maxX=Math.max(maxX,x); minY=Math.min(minY,y); maxY=Math.max(maxY,y);
      const neighbors=[x>0?index-1:-1,x+1<sw?index+1:-1,y>0?index-sw:-1,y+1<sh?index+sw:-1];
      for(const next of neighbors) if(next>=0&&!seen[next]&&isPaper(next)){seen[next]=1;queue[tail++]=next;}
    }
    if(!best||tail>best.count) best={minX,minY,maxX,maxY,count:tail};
  }
  sample.width=1; sample.height=1;
  if(!best || best.count < total*.08) return {x:0,y:0,width:canvas.width,height:canvas.height};
  const padX=Math.round((best.maxX-best.minX+1)*.008), padY=Math.round((best.maxY-best.minY+1)*.008);
  const x=Math.max(0,Math.floor((best.minX-padX)/scale)), y=Math.max(0,Math.floor((best.minY-padY)/scale));
  const right=Math.min(canvas.width,Math.ceil((best.maxX+1+padX)/scale));
  const bottom=Math.min(canvas.height,Math.ceil((best.maxY+1+padY)/scale));
  const area=(right-x)*(bottom-y);
  if(area<canvas.width*canvas.height*.08 || right-x<100 || bottom-y<100) return {x:0,y:0,width:canvas.width,height:canvas.height};
  return {x,y,width:right-x,height:bottom-y};
}
