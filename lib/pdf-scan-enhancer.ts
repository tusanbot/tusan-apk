"use client";

export type ScanPreset = "original" | "auto" | "light" | "bw" | "text" | "color" | "negative";
export type ScanEnhanceOptions = {
  backgroundStrength: number;
  textStrength: number;
  noiseReduction: number;
  preset?: ScanPreset;
};
export type PaperQuad = { tl:{x:number;y:number}; tr:{x:number;y:number}; br:{x:number;y:number}; bl:{x:number;y:number} };

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

/** Detects the dominant paper region and estimates its four corners. */
export function detectPaperQuad(canvas: HTMLCanvasElement): PaperQuad | null {
  const scale=Math.min(1,520/Math.max(canvas.width,canvas.height));
  const sw=Math.max(2,Math.round(canvas.width*scale)), sh=Math.max(2,Math.round(canvas.height*scale));
  const sample=document.createElement("canvas"); sample.width=sw; sample.height=sh;
  const sctx=sample.getContext("2d",{willReadFrequently:true}); if(!sctx) return null;
  sctx.drawImage(canvas,0,0,sw,sh);
  const data=sctx.getImageData(0,0,sw,sh).data;
  const lum=new Uint8Array(sw*sh);
  for(let i=0;i<lum.length;i++){const p=i*4;lum[i]=Math.round(data[p]*.299+data[p+1]*.587+data[p+2]*.114);}
  const border:number[]=[];
  const band=Math.max(2,Math.floor(Math.min(sw,sh)*.035));
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)if(x<band||y<band||x>=sw-band||y>=sh-band)border.push(lum[y*sw+x]);
  border.sort((a,b)=>a-b);
  const bg=border[Math.floor(border.length*.5)];
  const inner:number[]=[];
  for(let y=Math.floor(sh*.2);y<Math.ceil(sh*.8);y+=2)for(let x=Math.floor(sw*.2);x<Math.ceil(sw*.8);x+=2)inner.push(lum[y*sw+x]);
  inner.sort((a,b)=>a-b);
  const center=inner[Math.floor(inner.length*.5)];
  const darkObject=center<bg-12;
  const difference=Math.abs(bg-center);
  if(difference<12){sample.width=1;sample.height=1;return null;}
  const threshold=clamp(Math.round(bg+(center-bg)*.34),35,248);
  const mask=new Uint8Array(sw*sh);
  for(let i=0;i<mask.length;i++)mask[i]=darkObject?+(lum[i]<threshold):+(lum[i]>threshold);
  // Close small gaps caused by printed lines, shadows and paper texture.
  const closed=new Uint8Array(mask.length);
  for(let y=1;y<sh-1;y++)for(let x=1;x<sw-1;x++){
    let count=0;for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++)count+=mask[(y+oy)*sw+x+ox];
    closed[y*sw+x]=count>=3?1:0;
  }
  const seen=new Uint8Array(mask.length), queue=new Int32Array(mask.length);
  let best:{count:number;indices:number[]}|null=null;
  for(let start=0;start<closed.length;start++){
    if(!closed[start]||seen[start])continue;
    let head=0,tail=0;queue[tail++]=start;seen[start]=1;
    const points:number[]=[];
    while(head<tail){
      const idx=queue[head++];points.push(idx);const x=idx%sw,y=Math.floor(idx/sw);
      const ns=[x?idx-1:-1,x+1<sw?idx+1:-1,y?idx-sw:-1,y+1<sh?idx+sw:-1];
      for(const n of ns)if(n>=0&&closed[n]&&!seen[n]){seen[n]=1;queue[tail++]=n;}
    }
    if(!best||points.length>best.count)best={count:points.length,indices:points};
  }
  sample.width=1;sample.height=1;
  if(!best||best.count<sw*sh*.12||best.count>sw*sh*.96)return null;
  let tl=best.indices[0],tr=tl,br=tl,bl=tl;
  let minSum=Infinity,maxSum=-Infinity,minDiff=Infinity,maxDiff=-Infinity;
  for(const idx of best.indices){const x=idx%sw,y=Math.floor(idx/sw),sum=x+y,diff=x-y;
    if(sum<minSum){minSum=sum;tl=idx;}if(sum>maxSum){maxSum=sum;br=idx;}
    if(diff>maxDiff){maxDiff=diff;tr=idx;}if(diff<minDiff){minDiff=diff;bl=idx;}
  }
  const point=(idx:number)=>({x:(idx%sw)/scale,y:Math.floor(idx/sw)/scale});
  const quad={tl:point(tl),tr:point(tr),br:point(br),bl:point(bl)};
  const area=Math.abs((quad.tl.x*quad.tr.y+quad.tr.x*quad.br.y+quad.br.x*quad.bl.y+quad.bl.x*quad.tl.y-quad.tl.y*quad.tr.x-quad.tr.y*quad.br.x-quad.br.y*quad.bl.x-quad.bl.y*quad.tl.x)/2);
  if(!Number.isFinite(area)||area<canvas.width*canvas.height*.08)return null;
  return quad;
}

function solveLinear(a:number[][],b:number[]):number[]|null{
  const n=b.length,m=a.map((row,i)=>[...row,b[i]]);
  for(let col=0;col<n;col++){
    let pivot=col;for(let r=col+1;r<n;r++)if(Math.abs(m[r][col])>Math.abs(m[pivot][col]))pivot=r;
    if(Math.abs(m[pivot][col])<1e-9)return null;
    [m[col],m[pivot]]=[m[pivot],m[col]];
    const div=m[col][col];for(let c=col;c<=n;c++)m[col][c]/=div;
    for(let r=0;r<n;r++)if(r!==col){const factor=m[r][col];for(let c=col;c<=n;c++)m[r][c]-=factor*m[col][c];}
  }
  return m.map(row=>row[n]);
}

/** Perspective-corrects the detected quadrilateral and fits it to an A4 canvas. */
export function warpPaperToA4(source:HTMLCanvasElement,quad:PaperQuad,quality:"preview"|"export"="preview"):HTMLCanvasElement{
  const points=[quad.tl,quad.tr,quad.br,quad.bl];
  if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>source.width||p.y>source.height))throw new Error("گوشه‌های برش خارج از محدوده صفحه هستند.");
  const crosses=points.map((p,i)=>{const a=points[(i+1)%4],b=points[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x);});
  const convex=crosses.every(v=>v>0)||crosses.every(v=>v<0);
  const area=Math.abs(points.reduce((sum,p,i)=>{const n=points[(i+1)%4];return sum+p.x*n.y-p.y*n.x;},0)/2);
  if(!convex||!Number.isFinite(area)||area<source.width*source.height*.01)throw new Error("چهار گوشه برش باید یک چهارضلعی معتبر و بدون تقاطع بسازند.");
  const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
  const w=(distance(quad.tl,quad.tr)+distance(quad.bl,quad.br))/2;
  const h=(distance(quad.tl,quad.bl)+distance(quad.tr,quad.br))/2;
  const landscape=w>h;
  const long=quality==="preview"?900:1754, short=quality==="preview"?636:1240;
  const out=document.createElement("canvas");out.width=landscape?long:short;out.height=landscape?short:long;
  const dw=out.width,dh=out.height;
  const dst=[{x:0,y:0},{x:dw-1,y:0},{x:dw-1,y:dh-1},{x:0,y:dh-1}];
  const src=[quad.tl,quad.tr,quad.br,quad.bl];
  const rows:number[][]=[],values:number[]=[];
  for(let i=0;i<4;i++){const {x:u,y:v}=dst[i],{x,y}=src[i];rows.push([u,v,1,0,0,0,-u*x,-v*x]);values.push(x);rows.push([0,0,0,u,v,1,-u*y,-v*y]);values.push(y);}
  const H=solveLinear(rows,values);if(!H){out.width=1;out.height=1;throw new Error("اصلاح زاویه سند ممکن نشد؛ برش دستی را تنظیم کنید.");}
  const ctx=out.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("ساخت تصویر خروجی ممکن نیست.");
  const srcCtx=source.getContext("2d",{willReadFrequently:true});if(!srcCtx)throw new Error("خواندن تصویر اصلی ممکن نیست.");
  const srcData=srcCtx.getImageData(0,0,source.width,source.height).data;
  const image=ctx.createImageData(dw,dh),target=image.data;
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
    const den=H[6]*x+H[7]*y+1,sx=(H[0]*x+H[1]*y+H[2])/den,sy=(H[3]*x+H[4]*y+H[5])/den;
    const tx=(y*dw+x)*4;
    if(!Number.isFinite(den)||Math.abs(den)<1e-8||!Number.isFinite(sx)||!Number.isFinite(sy)||sx<0||sy<0||sx>=source.width-1||sy>=source.height-1){target[tx]=target[tx+1]=target[tx+2]=255;target[tx+3]=255;continue;}
    const x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0;
    for(let ch=0;ch<3;ch++){const a=srcData[(y0*source.width+x0)*4+ch],b=srcData[(y0*source.width+x0+1)*4+ch],c=srcData[((y0+1)*source.width+x0)*4+ch],d=srcData[((y0+1)*source.width+x0+1)*4+ch];target[tx+ch]=Math.round((a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy);}
    target[tx+3]=255;
  }
  ctx.putImageData(image,0,0);return out;
}

/** Applies a selected scanner look; strength controls have a visible tonal range. */
export function enhanceScannedCanvas(canvas:HTMLCanvasElement,options:ScanEnhanceOptions):void{
  const preset=options.preset??"auto";if(preset==="original")return;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("خواندن پیکسل‌های صفحه ممکن نیست.");
  const {width,height}=canvas,image=ctx.getImageData(0,0,canvas.width,canvas.height),p=image.data;
  if(preset==="negative"){for(let i=0;i<p.length;i+=4){p[i]=255-p[i];p[i+1]=255-p[i+1];p[i+2]=255-p[i+2];}ctx.putImageData(image,0,0);return;}
  const grid=32,cw=width/grid,ch=height/grid,hist=new Uint32Array(grid*grid*256),counts=new Uint32Array(grid*grid);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,g=Math.round(p[i]*.299+p[i+1]*.587+p[i+2]*.114),cell=Math.min(grid-1,Math.floor(y/ch))*grid+Math.min(grid-1,Math.floor(x/cw));hist[cell*256+g]++;counts[cell]++;}
  const bg=new Float32Array(grid*grid);
  for(let cell=0;cell<bg.length;cell++){const target=Math.max(1,Math.floor(counts[cell]*.94));let sum=0,v=235;for(let n=0;n<256;n++){sum+=hist[cell*256+n];if(sum>=target){v=n;break;}}bg[cell]=Math.max(90,v);}
  const b=clamp(options.backgroundStrength/100,0,1),t=clamp(options.textStrength/100,0,1),noise=clamp(options.noiseReduction/100,0,1);
  const presetBg=preset==="light"?.96:preset==="bw"?.9:preset==="text"?.86:preset==="color"?.5:.82;
  const presetText=preset==="light"?.45:preset==="bw"?.82:preset==="text"?.98:preset==="color"?.35:.72;
  const bgPower=preset==="auto"?b:clamp(presetBg*(.35+b*.65),0,1),textPower=preset==="auto"?t:clamp(presetText*(.35+t*.65),0,1);
  const color=preset==="color";
  const original=new Uint8ClampedArray(p);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,cell=Math.min(grid-1,Math.floor(y/ch))*grid+Math.min(grid-1,Math.floor(x/cw)),local=bg[cell];
    const lum=original[i]*.299+original[i+1]*.587+original[i+2]*.114;
    const ratio=local>0?lum/local:1;const low=0.54+bgPower*0.08,high=0.84;const corrected=clamp((ratio-low)/(high-low),0,1)*255;
    let value=lum*(1-bgPower)+corrected*bgPower;
    const gamma=1+textPower*1.05;value=255*Math.pow(clamp(value/255,0,1),gamma);
    if(value>218)value=255-(255-value)*(1-noise*.88);
    if(preset==="bw"||preset==="text")value=value<150?0:value>232?255:clamp((value-150)*3.1,0,255);
    if(color){const ratio=lum>0?value/lum:1;p[i]=clamp(original[i]*ratio,0,255);p[i+1]=clamp(original[i+1]*ratio,0,255);p[i+2]=clamp(original[i+2]*ratio,0,255);}
    else p[i]=p[i+1]=p[i+2]=Math.round(value);
  }
  // Remove isolated bright specks without applying a global blur.
  // Require most neighbours to be darker so fine Persian dots and edges survive.
  if(noise>0){
    const toned=new Uint8ClampedArray(p);
    const strength=noise*.9;
    for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
      const i=(y*width+x)*4;
      const center=original[i]*.299+original[i+1]*.587+original[i+2]*.114;
      // Dark ink, Persian dots, stamps and signature strokes are deliberately excluded.
      if(center<190)continue;
      let darker=0,sum=0;
      for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
        if(ox===0&&oy===0)continue;
        const ni=((y+oy)*width+x+ox)*4;
        const neighbour=original[ni]*.299+original[ni+1]*.587+original[ni+2]*.114;
        if(center-neighbour>28){darker++;sum+=neighbour;}
      }
      // Four darker neighbours identify an isolated bright speck without blurring edges.
      if(darker>=4){
        const localMean=sum/darker;
        const tonedLum=toned[i]*.299+toned[i+1]*.587+toned[i+2]*.114;
        if(center-localMean<28||tonedLum<1)continue;
        const target=Math.min(center,localMean+8);
        const corrected=tonedLum+(target-tonedLum)*strength;
        const factor=corrected/tonedLum;
        p[i]=clamp(Math.round(toned[i]*factor),0,255);
        p[i+1]=clamp(Math.round(toned[i+1]*factor),0,255);
        p[i+2]=clamp(Math.round(toned[i+2]*factor),0,255);
      }
    }
  }
  ctx.putImageData(image,0,0);
}
