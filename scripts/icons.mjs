// From the project root run node scripts/icons.mjs. The web manifest uses the SVG directly.
import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';

const svg=await readFile('dist/favicon.svg','utf8'),res='android/app/src/main/res';
const browser=await chromium.launch();
try{
 const page=await browser.newPage();
 for(const [density,factor] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})){
  for(const variant of ['','_round','_foreground']){
   const size=(variant==='_foreground'?108:48)*factor;
   const png=await page.evaluate(async({svg,size,variant})=>{
    const icon=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
    icon.setAttribute('width',size);icon.setAttribute('height',size);
    // Keep the round mark inside the circle and the adaptive foreground inside the launcher's safe area.
    if(variant==='_round')icon.querySelector('rect').setAttribute('rx',16);
    if(variant==='_foreground')icon.querySelector('rect').remove();
    if(variant)icon.querySelector('path').setAttribute('transform',`translate(16 16) scale(${variant==='_round' ? .8 : 2/3}) translate(-16 -16)`);
    const img=new Image();img.src='data:image/svg+xml,'+encodeURIComponent(icon.outerHTML);await img.decode();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    canvas.getContext('2d').drawImage(img,0,0);
    return canvas.toDataURL().split(',')[1];
   },{svg,size,variant});
   await writeFile(`${res}/mipmap-${density}/ic_launcher${variant}.png`,Buffer.from(png,'base64'));
  }
 }
}finally{await browser.close()}
