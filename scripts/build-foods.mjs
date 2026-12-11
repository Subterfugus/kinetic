// Builds dist/assets/foods.json, the offline food database, from USDA FoodData Central (public domain, CC0 1.0).
// Usage: node scripts/build-foods.mjs [--cache <folder>] [--dump]
// The three official bulk JSON downloads are pinned by file name and SHA-256 below. They are saved in the cache folder
// (default: kinetic-fdc in the system temp folder), never in the repository, and are read as data only.
// Output: per 100 g kcal, protein, carbs, fat and fiber, a ranking prior, the FDC id and up to 5 household portions; and in a
// second file, fetched only when extended nutrients are switched on, per 100 g sodium, sugars, saturated fat and six more.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import zlib from 'node:zlib';import crypto from 'node:crypto';

const BASE='https://fdc.nal.usda.gov/fdc-datasets/';
const SOURCES={
 foundation:{file:'FoodData_Central_foundation_food_json_2026-10-29.zip',sha256:'dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579',label:'Foundation Foods, October 2026 release (2026-10-29)'},
 sr:{file:'FoodData_Central_sr_legacy_food_json_2018-04.zip',sha256:'0fe8ae486a2c8eb42cb96413f058deb51863a46c8fb8eeb4b1fb45006dd338ef',label:'SR Legacy, April 2018 (final release)'},
 survey:{file:'FoodData_Central_survey_food_json_2024-10-31.zip',sha256:'dfb06ae7ddc397ccd570b91c14b75438ab2ba39f64f22d321f61d4a52a77f3eb',label:'FNDDS 2021–2023 survey foods (2024-10-31)'}};
const arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>0?process.argv[i+1]:d};
const CACHE=path.resolve(arg('cache',path.join(os.tmpdir(),'kinetic-fdc'))),DUMP=process.argv.includes('--dump'),OUT=new URL('../dist/assets/foods.json',import.meta.url),OUT_NUTRIENTS=new URL('../dist/assets/foods-nutrients.json',import.meta.url);
if(path.resolve(CACHE).startsWith(path.resolve(new URL('..',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'))))throw Error('Keep the download cache outside the repository.');

// Minimal ZIP reader (stored or deflated entries, no ZIP64): the FDC archives each hold one JSON file under 4 GB.
function unzip(buf){const out={};let e=buf.length-22;while(e>=0&&buf.readUInt32LE(e)!==0x06054b50)e--;if(e<0)throw Error('Not a ZIP file.');let n=buf.readUInt16LE(e+10),p=buf.readUInt32LE(e+16);
 for(let i=0;i<n;i++){const method=buf.readUInt16LE(p+10),size=buf.readUInt32LE(p+20),nl=buf.readUInt16LE(p+28),xl=buf.readUInt16LE(p+30),cl=buf.readUInt16LE(p+32),off=buf.readUInt32LE(p+42),name=buf.toString('utf8',p+46,p+46+nl);p+=46+nl+xl+cl;
  const start=off+30+buf.readUInt16LE(off+26)+buf.readUInt16LE(off+28),data=buf.subarray(start,start+size);if(method!==0&&method!==8)throw Error('Unsupported ZIP compression in '+name);out[name]=method===0?data:zlib.inflateRawSync(data)}
 return out}

async function load(key){
 const s=SOURCES[key],file=path.join(CACHE,s.file);fs.mkdirSync(CACHE,{recursive:true});
 if(!fs.existsSync(file)){console.log('Downloading '+s.file);const res=await fetch(BASE+s.file);if(!res.ok)throw Error(`Download failed (${res.status}): ${s.file}`);fs.writeFileSync(file,Buffer.from(await res.arrayBuffer()))}
 const buf=fs.readFileSync(file),hash=crypto.createHash('sha256').update(buf).digest('hex');
 if(s.sha256&&hash!==s.sha256)throw Error(`${s.file} has SHA-256 ${hash}, not the pinned ${s.sha256}. Delete it from ${CACHE} and download again, or update the pin after checking the new release.`);
 s.hash=hash;const entries=Object.entries(unzip(buf)).filter(([n])=>n.endsWith('.json'));if(entries.length!==1)throw Error('Expected one JSON file in '+s.file);
 const json=JSON.parse(entries[0][1].toString('utf8')),list=Object.values(json)[0];if(!Array.isArray(list))throw Error('Unexpected layout in '+s.file);return list}

// Nutrients by FDC nutrient id, with fallbacks for Foundation Foods, which report energy and carbohydrate differently.
const NUT={kcal:[1008,2048,2047],protein:[1003],fat:[1004,1085],carbs:[1005,1050],fiber:[1079,2033]};
// Extended nutrients (opt-in in the app), per 100 g, in the units the app stores: sodium, potassium, calcium, iron and vitamin C
// in mg, vitamin D and B12 in µg, sugars and saturated fat in g. Total sugars: 2000 (NLEA), else 1063 (Foundation Foods); vitamin D:
// D2 + D3 in µg (1114), else IU (1110) ÷ 40. Added sugars (1235) are left out: none of the three datasets has them for the kept foods.
// [key, FDC ids, decimals], in foods-nutrients.json's column order.
const EXTRA=[['sodium',[1093],0],['sugars',[2000,1063],1],['satFat',[1258],1],['potassium',[1092],0],['calcium',[1087],0],['iron',[1089],1],['vitD',[1114],1],['vitC',[1162],1],['b12',[1178],2]];
function nutrients(f){const by=new Map();for(const n of f.foodNutrients||[]){const id=n.nutrient?.id,a=n.amount;if(typeof a!=='number'||!Number.isFinite(a)||a<0)continue;if(id===1062&&!by.has('kj'))by.set('kj',a);if(!by.has(id))by.set(id,a)}
 const pick=ids=>{for(const id of ids)if(by.has(id))return by.get(id);return null};
 let kcal=pick(NUT.kcal);if(kcal===null&&by.has('kj'))kcal=by.get('kj')/4.184;
 const extra={};for(const [k,ids,dp] of EXTRA){let v=pick(ids);if(v===null&&k==='vitD'&&by.has(1110))v=by.get(1110)/40;extra[k]=v===null?null:Math.round(v*10**dp)/10**dp}
 return {kcal,protein:pick(NUT.protein),carbs:pick(NUT.carbs),fat:pick(NUT.fat),fiber:pick(NUT.fiber),extra}}
// Extended values that can't be right per 100 g are left unknown: sugars above the carbohydrate they belong to, saturated fat above
// total fat (each with 0.5 g for rounding), sodium above pure salt's 39,300 mg.
function plausible(n){const e={...n.extra};if(e.sugars!==null&&e.sugars>n.carbs+.5)e.sugars=null;if(e.satFat!==null&&e.satFat>n.fat+.5)e.satFat=null;if(e.sodium!==null&&e.sodium>39300)e.sodium=null;return e}

// ---- Selection ----
const SURVEY_SKIP=/^(Baby |Formula|Human milk|Tap water|Bottled water|Baby water)/;
// Mixed-dish codes that differ only by which vegetables they include, and sodium or caffeine variants of a food kept anyway.
const SURVEY_SKIP_NAME=/\b(baby|infant|toddler)\b|excluding carrots|including carrots|dark-green leafy|reduced sodium|low sodium|decaffeinated|reconsitituted|school|as ingredient|for use (with|on|in) /i;
const SR_SKIP_CATEGORY=new Set(['Baby Foods','American Indian/Alaska Native Foods','Fast Foods','Restaurant Foods']);
// Categories where a food FNDDS used only once or twice is still a likely recipe ingredient. Elsewhere (meat cuts, sweets,
// snacks, drinks) FNDDS has its own, better named entries.
const SR_BASICS=new Set(['Spices and Herbs','Fats and Oils','Nut and Seed Products','Vegetables and Vegetable Products','Fruits and Fruit Juices','Legumes and Legume Products','Cereal Grains and Pasta','Dairy and Egg Products','Finfish and Shellfish Products','Poultry Products']);
// SR Legacy names brands in capitals (KELLOGG'S, McDONALD'S); generic foods only.
const branded=d=>/\b[A-Z][A-Z'&.-]{2,}\b/.test(d.replace(/\b(USDA|NFS|NS|RTE|UHT|NLEA|RACC|II|III|USA|PSE|DHA|ARA|USDA's)\b/g,''));
const SR_SKIP=/\b(infant|toddler|babyfood|baby food|formula|Alaska Native|Navajo|Hopi|Apache|Shoshone|Northern Plains Indians|Southwest|Inupiat|Yupik|Eskimo|whale|seal|walrus|caribou|moose|bear|beaver|muskrat|squirrel|opossum|raccoon|armadillo|bison|elk|deer|antelope|boar|horse|frog legs|turtle|emu|ostrich|squab|pheasant|quail|goose|guinea|separable fat|variety meats|by-products|mechanically|imitation|with salt|industrial|USDA Commodity|school lunch|for school|Child Nutrition|National School|commodity)\b/i;
// FNDDS lists most cooked vegetables, breads, potatoes and meats several times (fat added, no fat added, not known, toasted,
// from fresh or frozen). One per group is kept, under its own full name, so a "fat added" entry never looks like the plain food.
const VARIANT=/, (fat added|no added fat|fat not added in cooking|NS as to fat (added|type)[^,]*|made with (oil|butter|margarine|cooking spray)|toasted|NS as to fat eaten|from (raw|pre-cooked|fresh|frozen|canned))(?=,|$)/g;
// Which variant stands for its group: the food cooked without fat (fat can be logged on its own), else FNDDS's "not known" default.
const plain=d=>/no added fat|fat not added/.test(d)?3:/NS as to/.test(d)?2:/from (raw|fresh)/.test(d)?1:0;

// ---- Names ----
// Turns SR Legacy's index-style names into readable ones: "Chicken, broilers or fryers, breast, meat only, cooked, roasted"
// becomes "Chicken breast, meat only, roasted", "Cheese, cheddar" "Cheddar cheese". FNDDS names are mostly readable already
// and only lose "NFS" style notes.
const PARTS=/^(breast|thigh|drumstick|wing|leg|back|neck|giblets|liver|tenderloin|loin|shoulder|rib|ribs|brisket|chuck|flank|round|sirloin|shank|plate|short loin|bacon)$/i;
const FLIP=/^(Cheese|Oil|Yogurt|Margarine|Sauce|Soup|Flour|Rice|Bread|Salad dressing|Syrups|Vinegar|Pasta|Noodles|Crackers|Cookies|Rolls|Muffins|Tortillas|Mushrooms|Lettuce|Squash|Beans|Lentils|Peas)$/;
const NOT_A_KIND=/^(raw|cooked|dry|canned|frozen|whole|low|reduced|fat|light|lowfat|nonfat|plain|mature|immature|regular|prepared|ready|dehydrated|sliced|grated|shredded|baked|boiled|commercial|home|from|with|without|made)/i;
const NOISE=[/ \(Includes foods for USDA's Food Distribution Program\)/gi,/ \(includes[^)]*\)/gi,/ \([^)]*(may contain|%|;)[^)]*\)/gi,/, broilers? or fryers/gi,/, all grades/gi,/, year round average/gi,/, without (added )?salt( added)?/gi,/, without added sodium/gi,/, NFS\b/g,/, NS as to [^,]+/g,/, fresh(?=,|$)/g,/, ready-to-serve(?=,|$)/gi,/,? enriched(?=,|$)/gi,/, unenriched/gi,/, commercially prepared/gi,/, prepared(?=,|$)/gi,/, regular(?=,|$)/gi];
function cleanName(raw,sr=true){
 let s=String(raw).replace(/\s+/g,' ').trim();for(const re of NOISE)s=s.replace(re,'');
 s=s.replace(/\bseparable lean and fat\b/gi,'lean and fat').replace(/\bseparable lean only\b/gi,'lean only').replace(/, cooked,? (roasted|broiled|braised|boiled|baked|grilled|fried|pan-fried|stewed|simmered|steamed|microwaved|scrambled|poached|hard-boiled|stir-fried|rotisserie)/gi,', $1').replace(/\bdrained solids\b/g,'drained');
 if(sr){
  s=s.replace(/^Alcoholic beverages?, distilled, all/,'Spirits, distilled').replace(/^(Alcoholic beverages?|Beverages|Spices|Leavening agents|Crustaceans|Mollusks|Nuts|Seeds), /,'').replace(/^Fish, (?=\w)/,'').replace(/^Cereals ready-to-eat, /,'Cereal, ').replace(/^Cereals, /,'');
  let parts=s.split(', ');const [head,kind]=parts;
  if(kind&&FLIP.test(head)&&kind.split(' ').length<=2&&!NOT_A_KIND.test(kind)){
   const noun=head.replace(/^Syrups$/,'syrup').toLowerCase(),mod=kind.replace(/ seeds?$/,'');
   // "Cookies, animal crackers" → "Animal crackers"; "Salad dressing, italian dressing" → "Italian dressing".
   parts=[cap(/s$|dressing$/.test(mod)&&!/^(Beans|Peas|Lentils)$/.test(head)?mod:mod+' '+noun),...parts.slice(2)]}
  else if(kind&&/^(Beef|Pork|Lamb|Turkey|Chicken)$/.test(head)&&kind==='ground')parts=['Ground '+head.toLowerCase(),...parts.slice(2)];
  else if(kind&&/^(Chicken|Turkey|Beef|Pork|Lamb|Veal|Duck)$/.test(head)&&PARTS.test(kind))parts=[head+' '+kind.toLowerCase(),...parts.slice(2)];
  else if(kind&&/^(Chicken|Turkey|Pork|Beef)$/.test(head)&&kind==='fresh'){parts=[head,...parts.slice(2)];if(parts[1]&&PARTS.test(parts[1]))parts=[head+' '+parts[1],...parts.slice(2)]}
  s=parts.join(', ')}
 s=s.replace(/, ,/g,',').replace(/\s+,/g,',').replace(/,\s*$/,'').replace(/\s{2,}/g,' ').trim();
 return cap(s)}
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);

// ---- Portions ----
const FRACTIONS={0.125:'⅛',0.25:'¼',0.333:'⅓',0.33:'⅓',0.5:'½',0.667:'⅔',0.67:'⅔',0.75:'¾',1.5:'1½',2.5:'2½'};
const amount=v=>{const r=Math.round(v*1000)/1000;return FRACTIONS[r]||String(r)};
function portions(f,kind){
 const out=[],seen=new Set();
 for(const p of [...(f.foodPortions||[])].sort((a,b)=>(a.sequenceNumber??0)-(b.sequenceNumber??0))){
  const g=p.gramWeight;if(!(g>0&&g<=5000))continue;let label;
  if(kind==='survey'){label=String(p.portionDescription||'').trim();if(!label||/Quantity not specified|Guideline amount|NFS|^\d+ (g|gram)/i.test(label))continue}
  else{const unit=p.measureUnit?.name&&p.measureUnit.name!=='undetermined'?p.measureUnit.name:'',mod=String(p.modifier||'').trim(),n=p.value??p.amount??1;if(/RACC|NLEA|^\d+$/.test(mod+' '+unit)&&!unit)continue;if(/RACC|NLEA/.test(unit+mod))continue;label=`${amount(n)} ${[unit,mod].filter(Boolean).join(' ')}`.trim();if(/^\d+(\.\d+)? (g|oz|lb)$/.test(label))continue}
  label=label.replace(/\s+/g,' ').replace(/ ,/g,',').slice(0,48);const k=label.toLowerCase();if(seen.has(k))continue;seen.add(k);if(Math.round(g*10)<1)continue;out.push([label,Math.round(g*10)/10]);if(out.length>=5)break}
 return out}

const r1=v=>v===null?null:Math.round(v*10)/10;
function record(f,kind,prior){
 const n=nutrients(f);if(n.kcal===null||n.protein===null||n.fat===null||n.carbs===null)return null;if(n.kcal>902||n.protein+n.fat+n.carbs>105)return null;
 const name=cleanName(f.description,kind!=='survey');if(name.length>100)return null;
 return {name,kcal:Math.round(n.kcal),protein:r1(n.protein),carbs:r1(n.carbs),fat:r1(n.fat),fiber:r1(n.fiber),extra:plausible(n),prior,fdcId:f.fdcId,portions:portions(f,kind),kind,raw:f.description}}

const [foundation,sr,survey]=[await load('foundation'),await load('sr'),await load('survey')];
// How often FNDDS recipes use each SR Legacy food as an ingredient: a measure of how common it is in what people eat.
const uses=new Map();for(const s of survey)for(const i of s.inputFoods||[])uses.set(i.ingredientCode,(uses.get(i.ingredientCode)||0)+1);
const priorFromUses=u=>u>=100?5:u>=30?4:u>=10?3:u>=3?2:u>=1?1:0;
const srByNdb=new Map(sr.map(x=>[Number(x.ndbNumber),x]));
const out=[],names=new Map(),key=name=>name.toLowerCase().replace(/[^a-z0-9%]+/g,' ').trim().split(' ').sort().join(' ');
// The same food from two datasets (or "Cheddar cheese" and "Cheese, cheddar") is kept once: the first added, with the higher prior.
const add=r=>{if(!r||!r.name)return;const k=key(r.name),old=names.get(k);if(old){if(!old.portions.length&&r.portions.length)old.portions=r.portions;old.prior=Math.max(old.prior,r.prior);return}names.set(k,r);out.push(r)};
// FNDDS first: the foods people report eating, with everyday portions. "NFS" (not further specified) items are the generic ones.
const groups=new Map();
for(const f of survey){const cat=f.wweiaFoodCategory?.wweiaFoodCategoryDescription||'',d=f.description;if(SURVEY_SKIP.test(cat)||SURVEY_SKIP.test(d)||SURVEY_SKIP_NAME.test(d)||(d.match(/,/g)||[]).length>4)continue;
 const g=d.replace(VARIANT,''),old=groups.get(g);if(!old||plain(d)>plain(old.description))groups.set(g,f)}
for(const f of groups.values()){const commas=(f.description.replace(VARIANT,'').match(/,/g)||[]).length;add(record(f,'survey',/, NFS\b/.test(f.description)?3:commas<=1?2:1))}
// Foundation Foods: newer laboratory values for basic foods; household portions come from the matching SR Legacy food when it has them.
for(const f of foundation){const old=srByNdb.get(Number(f.ndbNumber)),r=record(f,'foundation',priorFromUses(uses.get(Number(f.ndbNumber))||0)+1);if(!r)continue;if(!r.portions.length&&old)r.portions=portions(old,'sr');if(old)old.taken=true;add(r)}
// SR Legacy: the foods FNDDS uses as ingredients (raw meat, flour, oils, spices), skipping brands, baby foods and rare game.
for(const f of sr){if(f.taken)continue;const u=uses.get(Number(f.ndbNumber))||0,cat=f.foodCategory?.description;if(!u||(u<3&&!SR_BASICS.has(cat))||SR_SKIP_CATEGORY.has(cat)||SR_SKIP.test(f.description)||branded(f.description))continue;add(record(f,'sr',priorFromUses(u)))}

out.sort((a,b)=>a.name.localeCompare(b.name,'en'));
if(DUMP){for(const r of out)console.log(`${r.kind.padEnd(10)} ${r.prior} ${r.name}   <= ${r.raw} | ${r.portions.map(p=>p.join('=')).join('; ')}`)}
const data={source:'USDA FoodData Central',license:'Public domain (CC0 1.0)',url:'https://fdc.nal.usda.gov/',datasets:Object.values(SOURCES).map(s=>s.label),per:'100 g',fields:['name','kcal','protein','carbs','fat','fiber','prior','fdcId','portions'],foods:out.map(r=>[r.name,r.kcal,r.protein,r.carbs,r.fat,r.fiber,r.prior,r.fdcId,...(r.portions.length?[r.portions]:[])])};
// The two files are linked by a short hash of the food list, so the app never pairs nutrient rows with another version's foods.
data.id=crypto.createHash('sha256').update(data.foods.map(r=>r[7]).join(',')).digest('hex').slice(0,12);
const text=JSON.stringify(data);
fs.writeFileSync(OUT,text+'\n');
// One row per food, in foods.json's order: the values in EXTRA's order, null when FDC has none, trailing nulls left off.
const rows=out.map(r=>{const v=EXTRA.map(([k])=>r.extra[k]);while(v.length&&v.at(-1)===null)v.pop();return v});
const ntext=JSON.stringify({source:data.source,license:data.license,foods:data.id,per:'100 g',units:Object.fromEntries(EXTRA.map(([k])=>[k,/^(vitD|b12)$/.test(k)?'µg':/^(sugars|addedSugars|satFat)$/.test(k)?'g':'mg'])),fields:EXTRA.map(([k])=>k),rows});
fs.writeFileSync(OUT_NUTRIENTS,ntext+'\n');
console.log(`dist/assets/foods-nutrients.json: ${(ntext.length/1024).toFixed(0)} KB, ${(zlib.gzipSync(ntext).length/1024).toFixed(0)} KB gzipped. Foods with a value: ${EXTRA.map(([k])=>k+' '+out.filter(r=>r.extra[k]!==null).length).join(', ')}.`);
console.log(`dist/assets/foods.json: ${out.length} foods (${out.filter(r=>r.kind==='survey').length} FNDDS, ${out.filter(r=>r.kind==='foundation').length} Foundation, ${out.filter(r=>r.kind==='sr').length} SR Legacy), ${(text.length/1024).toFixed(0)} KB, ${(zlib.gzipSync(text).length/1024).toFixed(0)} KB gzipped.`);
for(const s of Object.values(SOURCES))console.log(`${s.file} sha256 ${s.hash}`);
