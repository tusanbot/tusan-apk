import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const root=process.cwd(), androidRoot=path.join(root,"android"), source=path.join(root,"assets/brand"), res=path.join(androidRoot,"app/src/main/res");
const sizes={mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192};
let cmd="magick";try{execFileSync(cmd,["-version"],{stdio:"ignore"});}catch{cmd="convert";execFileSync(cmd,["-version"],{stdio:"ignore"});}
await mkdir(path.join(res,"drawable-nodpi"),{recursive:true});
await cp(path.join(source,"tosan-logo.jpg"),path.join(res,"drawable-nodpi/tosan_logo_foreground.jpg"));
await cp(path.join(source,"tosan-splash.webp"),path.join(res,"drawable/splash.webp"));
for(const [density,size] of Object.entries(sizes)){
 const dir=path.join(res,"mipmap-"+density);await mkdir(dir,{recursive:true});
 for(const name of ["ic_launcher.png","ic_launcher_round.png","ic_launcher.webp","ic_launcher_round.webp"])await rm(path.join(dir,name),{force:true});
 for(const name of ["ic_launcher.png","ic_launcher_round.png"])execFileSync(cmd,[path.join(source,"tosan-logo.jpg"),"-resize",size+"x"+size+"!",path.join(dir,name)],{stdio:"inherit"});
}
const inset="<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\n<scale xmlns:android=\\"http://schemas.android.com/apk/res/android\\" android:drawable=\\"@drawable/tosan_logo_foreground\\" android:level=\\"10000\\" android:scaleGravity=\\"center\\" android:scaleWidth=\\"72%\\" android:scaleHeight=\\"72%\\" />\n";
await writeFile(path.join(res,"drawable/tosan_logo_inset.xml"),inset);
const splash="<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\n<layer-list xmlns:android=\\"http://schemas.android.com/apk/res/android\\"><item><shape android:shape=\\"oval\\"><solid android:color=\\"@color/tosan_icon_background\\" /></shape></item><item android:drawable=\\"@drawable/tosan_logo_inset\\" /></layer-list>\n";
await writeFile(path.join(res,"drawable/tosan_splash_icon.xml"),splash);await rm(path.join(res,"drawable/splash.png"),{force:true});
const adaptive="<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\n<adaptive-icon xmlns:android=\\"http://schemas.android.com/apk/res/android\\"><background android:drawable=\\"@color/tosan_icon_background\\" /><foreground android:drawable=\\"@drawable/tosan_logo_foreground\\" /></adaptive-icon>\n";
const ad=path.join(res,"mipmap-anydpi-v26");await mkdir(ad,{recursive:true});await writeFile(path.join(ad,"ic_launcher.xml"),adaptive);await writeFile(path.join(ad,"ic_launcher_round.xml"),adaptive);
const values=path.join(res,"values");await mkdir(values,{recursive:true});const colorsPath=path.join(values,"colors.xml");let colors="";try{colors=await readFile(colorsPath,"utf8");}catch{}
const color="<color name=\\"tosan_icon_background\\">#FFFFFF</color>";
if(!colors.includes('name="tosan_icon_background"')){colors=colors.includes("</resources>")?colors.replace("</resources>"," "+color+"\n</resources>"):"<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\n<resources>\n "+color+"\n</resources>\n";await writeFile(colorsPath,colors);}
const night=path.join(androidRoot,"app/src/main/res/values-night");await mkdir(night,{recursive:true});await writeFile(path.join(night,"colors.xml"),"<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\n<resources><color name=\\"tosan_icon_background\\">#FFFFFF</color></resources>\n");
const sp=path.join(values,"styles.xml");let styles=await readFile(sp,"utf8");const re=/(<style\b[^>]*name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;const m=styles.match(re);if(!m)throw Error("Launch style missing");let items=m[2];
for(const [name,value] of [["windowSplashScreenBackground","@color/tosan_icon_background"],["windowSplashScreenAnimatedIcon","@drawable/tosan_splash_icon"],["android:windowBackground","@color/tosan_icon_background"]]){const ir=new RegExp('<item\\s+name="'+name+'">[\\s\\S]*?<\\/item>'),replacement='<item name="'+name+'">'+value+'</item>';items=ir.test(items)?items.replace(ir,replacement):items+"\n <item name=\\""+name+"\\">"+value+"</item>";}
styles=styles.replace(re,"$1"+items+"\n $3");await writeFile(sp,styles);
const mp=path.join(androidRoot,"app/src/main/AndroidManifest.xml");let manifest=await readFile(mp,"utf8");const at=/<application\b[^>]*>/;if(!at.test(manifest))throw Error("application tag missing");
manifest=manifest.replace(at,tag=>{let next=tag;for(const [name,value] of [["android:icon","@mipmap/ic_launcher"],["android:roundIcon","@mipmap/ic_launcher_round"]]){const attr=new RegExp(name+'="[^"]*"');next=attr.test(next)?next.replace(attr,name+'="'+value+'"'):next.replace(/>$/, ' '+name+'="'+value+'">');}return next;});
await writeFile(mp,manifest);console.log("Installed the supplied full-canvas Tosan launcher artwork without a second adaptive-icon inset.");
