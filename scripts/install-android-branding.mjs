import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const root=process.cwd(), androidRoot=path.join(root,"android"), source=path.join(root,"assets/brand"), res=path.join(androidRoot,"app/src/main/res");
const sizes={mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192};
async function copyAsset(from,to){await mkdir(path.dirname(to),{recursive:true});await cp(path.join(source,from),to);}
let cmd="magick";try{execFileSync(cmd,["-version"],{stdio:"ignore"});}catch{cmd="convert";execFileSync(cmd,["-version"],{stdio:"ignore"});}
await copyAsset("tosan-logo.webp",path.join(res,"drawable-nodpi/tosan_logo.webp"));await copyAsset("tosan-splash.webp",path.join(res,"drawable/splash.webp"));
const fg=path.join(res,"drawable-nodpi/tosan_logo_foreground.png");await mkdir(path.dirname(fg),{recursive:true});
execFileSync(cmd,[path.join(source,"tosan-logo.webp"),"-alpha","on","-fuzz","14%","-fill","none","-draw","color 15,128 floodfill",fg],{stdio:"inherit"});
const bytes=await readFile(fg);if(bytes.length<100||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error("Transparent logo foreground generation failed");
for(const [density,size] of Object.entries(sizes)){const dir=path.join(res,`mipmap-${density}`);await mkdir(dir,{recursive:true});for(const n of ["ic_launcher.png","ic_launcher_round.png","ic_launcher.webp","ic_launcher_round.webp"])await rm(path.join(dir,n),{force:true});for(const n of ["ic_launcher.png","ic_launcher_round.png"])execFileSync(cmd,[fg,"-resize",`${Math.round(size*.48)}x${Math.round(size*.48)}!`,"-background","#117C76","-gravity","center","-extent",`${size}x${size}`,path.join(dir,n)],{stdio:"inherit"});}
const inset=`<?xml version="1.0" encoding="utf-8"?>
<scale xmlns:android="http://schemas.android.com/apk/res/android" android:drawable="@drawable/tosan_logo_foreground" android:level="10000" android:scaleGravity="center" android:scaleWidth="48%" android:scaleHeight="48%" />
`;
await writeFile(path.join(res,"drawable/tosan_logo_inset.xml"),inset);
const splash=`<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item><shape android:shape="oval"><solid android:color="@color/tosan_icon_background" /></shape></item><item android:drawable="@drawable/tosan_logo_inset" /></layer-list>
`;
await writeFile(path.join(res,"drawable/tosan_splash_icon.xml"),splash);await rm(path.join(res,"drawable/splash.png"),{force:true});
const adaptive=`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/tosan_icon_background" /><foreground android:drawable="@drawable/tosan_logo_inset" /></adaptive-icon>
`;
const ad=path.join(res,"mipmap-anydpi-v26");await mkdir(ad,{recursive:true});await writeFile(path.join(ad,"ic_launcher.xml"),adaptive);await writeFile(path.join(ad,"ic_launcher_round.xml"),adaptive);
const vd=path.join(res,"values");await mkdir(vd,{recursive:true});const colorsPath=path.join(vd,"colors.xml");let colors="";try{colors=await readFile(colorsPath,"utf8");}catch{}const color='<color name="tosan_icon_background">#117C76</color>';if(!colors.includes('name="tosan_icon_background"')){colors=colors.includes("</resources>")?colors.replace("</resources>",` ${color}\n</resources>`):`<?xml version="1.0" encoding="utf-8"?>\n<resources>\n ${color}\n</resources>\n`;await writeFile(colorsPath,colors);}
const nightDir=path.join(res,"values-night");await mkdir(nightDir,{recursive:true});await writeFile(path.join(nightDir,"colors.xml"),`<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="tosan_icon_background">#117C76</color></resources>\n`);
const sp=path.join(vd,"styles.xml");let styles=await readFile(sp,"utf8");const re=/(<style\b[^>]*name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;const m=styles.match(re);if(!m)throw Error("Launch style missing");let items=m[2];for(const [name,value] of [["windowSplashScreenBackground","@color/tosan_icon_background"],["windowSplashScreenAnimatedIcon","@drawable/tosan_splash_icon"],["android:windowBackground","@color/tosan_icon_background"]]){const ir=new RegExp(`<item\\s+name="${name}">[\\s\\S]*?<\\/item>`),replacement=`<item name="${name}">${value}</item>`;items=ir.test(items)?items.replace(ir,replacement):items+`\n <item name="${name}">${value}</item>`;}styles=styles.replace(re,`$1${items}\n $3`);await writeFile(sp,styles);
const mp=path.join(androidRoot,"app/src/main/AndroidManifest.xml");let manifest=await readFile(mp,"utf8");const at=/<application\b[^>]*>/;if(!at.test(manifest))throw Error("application tag missing");manifest=manifest.replace(at,tag=>{let v=tag;for(const [n,x] of [["android:icon","@mipmap/ic_launcher"],["android:roundIcon","@mipmap/ic_launcher_round"]]){const a=new RegExp(n+'="[^"]*"');v=a.test(v)?v.replace(a,n+'="'+x+'"'):v.replace(/>$/, ` ${n}="${x}">`);}return v;});await writeFile(mp,manifest);
console.log("Installed inset launcher icons and a theme-independent teal Android splash background.");
