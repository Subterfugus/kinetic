// Nutrition screens (1.15): the calorie dialog with macros and meals, My foods, macro bars and targets on the Calories page,
// and the saved foods in the quick-log chooser. Calculations live in nutrition.js.
import {TODAY,uid} from './store.js';
import {esc,btn,empty,field,select,num,dateLabel,modal,toast,formData} from './ui.js';
import {currentWeight} from './science.js';
import {MACROS,MACRO_NAMES,MEALS,MEAL_NAMES,dayMacros,periodMacros,macroSuggestion,proteinByMeal,referenceWeight,cleanEntry,addCalorieEntry,foodToEntry,saveFood,entryToFood,foodsByUse} from './nutrition.js';
import {MACRO_TARGETS} from './validation.js';
import {barcodePanel,bindBarcode} from './barcode.js';
import {foodSearchPanel,bindFoodSearch} from './food-search.js';
import {nutrientFields,nutrientInput,fillNutrients} from './nutrients-view.js';
import {trackAdds} from './meals.js';
import {suggestPanel,bindSuggest,offerUndo} from './meals-view.js';

const TARGET={protein:'proteinTarget',carbs:'carbTarget',fat:'fatTarget',fiber:'fiberTarget'},EXTRA=['carbs','fat','fiber'];
const STEP='min="0" step="any"',MAX={protein:1000,carbs:2000,fat:1000,fiber:300};
const macroField=(k,value,optional=false)=>field(k,MACRO_NAMES[k]+' (g)'+(optional?' · optional':''),value??'','number',`${STEP} max="${MAX[k]}"`);
// Carbs, fat and fiber sit in one compact row under the main fields, easy to skip.
const extraRow=r=>`<fieldset class="macro-row"><legend>Carbs, fat and fiber · optional</legend>${EXTRA.map(k=>macroField(k,r[k])).join('')}</fieldset>`;
// "640 kcal · 42 g protein · 60 g carbs", the order the Calories page has always used.
export const macroLine=r=>`${num(r.kcal)} kcal${MACROS.filter(k=>r[k]!=null).map(k=>' · '+num(r[k],1)+' g '+k).join('')}`;

// Add or edit a calorie entry. New entries offer My foods (scaled by servings) and the last few distinct entries to log again.
export function calorieDialog(C,id='',day=''){
 const s=C.state,c=s.calories.find(x=>x.id===id)||{date:day||TODAY(),description:'',kcal:''},key=x=>[x.description.toLowerCase(),x.kcal,...MACROS.map(k=>x[k]??'')].join('|');
 /* Newest first, and the newest of each distinct food wins (a Map would keep the last, oldest, one with its old meal). */
 const recent=[],seen=new Set();if(!id)for(const x of [...s.calories].sort((a,b)=>b.date.localeCompare(a.date)))if(x.description&&!seen.has(key(x))&&recent.length<6){seen.add(key(x));recent.push(x)}
 const foods=id?[]:foodsByUse(s).slice(0,8);
 const d=modal(id?'Edit calorie entry':'Add calories',`${id?'':suggestPanel(C,c.date)+foodSearchPanel()+(C.aiFoodButton?.('meal-ai-entry')||'')+barcodePanel()}<div class="form-grid">${field('date','Date',c.date,'date','required max="'+TODAY()+'"')}${field('kcal','Calories (kcal)',c.kcal,'number','required min="1" max="20000" step="1"')}${macroField('protein',c.protein,true)}${select('meal','Meal · optional',c.meal||'',[['','Not set'],...MEALS.map(m=>[m,MEAL_NAMES[m]])])}</div>${extraRow(c)}${nutrientFields(s,c)}<div class="form-grid"><div class="wide">${field('description','Description · optional',c.description,'text','maxlength="160"')}</div></div><label class="check"><input type="checkbox" name="saveFood"> Save to My foods</label>${foods.length?`<div class="quick-picks food-picks"><span class="meta">My foods</span><label class="servings">Servings <input name="servings" form="servings-none" type="number" value="1" min="0.1" max="20" step="any" inputmode="decimal"></label>${foods.map(f=>`<button type="button" class="btn small" data-food="${esc(f.id)}">${esc(f.name)} · ${num(f.kcal)} kcal</button>`).join('')}</div>`:''}${recent.length?`<div class="quick-picks"><span class="meta">Log again</span>${recent.map((r,i)=>`<button type="button" class="btn small" data-fill="${i}">${esc(r.description)} · ${num(r.kcal)} kcal${r.protein!=null?' · '+num(r.protein,1)+' g protein':''}</button>`).join('')}</div>`:''}`,async fd=>{
  // A picked food's servings box sits outside the form, so the form's own checks skip it, and an empty, zero or out-of-range
  // amount leaves the last calculation in the fields: refuse to save that. A valid amount has already been applied as typed.
  if(chosen){const n=servings.value.trim()===''?NaN:Number(servings.value);if(!Number.isFinite(n)||n<.1||n>20){badServings(true);servings.focus();throw Error('Servings: enter a number from 0.1 to 20, or pick another food.')}badServings(false)}
  // Read now, not when the dialog opened: a failed save replaces C.state with the last good journal while the dialog stays open.
  const s=C.state,v={id:id||uid(),...cleanEntry({date:fd.get('date'),kcal:fd.get('kcal'),description:fd.get('description'),meal:fd.get('meal'),...Object.fromEntries(MACROS.map(k=>[k,fd.get(k)])),...nutrientInput(fd,c)})};let keep=fd.has('saveFood');
  if(keep){if(!v.description)throw Error('Add a description to save this to My foods.');if(v.description.length>100)throw Error('To save it to My foods, keep the description to 100 characters (it becomes the food’s name).');const prior=(s.foods||[]).find(x=>x.name.toLowerCase()===v.description.toLowerCase());if(prior){const {id:_,date:__,...known}=prior;saveFood(s,{...known,...entryToFood(v)})}else saveFood(s,entryToFood(v));keep=prior?'updated':'added'}
  s.calories=id?s.calories.map(x=>x.id===id?v:x):[...s.calories,v];s.calorieDays=s.calorieDays.filter(x=>x!==v.date&&(!id||x!==c.date));
  await C.save((v.date===TODAY()?'Calories saved for today':'Calories saved for '+dateLabel(v.date))+(keep==='updated'?' and updated in My foods':keep?' and added to My foods':''))});
 // The meal comes along when the source has one (a Log again entry). Focus goes to the amount to check, not straight to Save:
 // the servings box for My foods, else calories.
 const fill=(e,focus=true)=>{d.querySelector('[name=kcal]').value=e.kcal;d.querySelector('[name=description]').value=e.description;for(const k of MACROS)d.querySelector(`[name=${k}]`).value=e[k]??'';meal(e);fillNutrients(d,e);if(focus)(chosen&&d.querySelector('[name=servings]')||d.querySelector('[name=kcal]')).focus()};
 // A source with a meal sets it; one without clears a meal the previous source set (not one the person chose), so a Log again
 // dinner followed by a My foods pick doesn't stay filed as dinner.
 let filledMeal=null;const meal=e=>{const m=d.querySelector('[name=meal]');if(e.meal){m.value=e.meal;filledMeal=e.meal}else if(filledMeal&&m.value===filledMeal){m.value=c.meal||'';filledMeal=null}};
 let chosen=null;const servings=d.querySelector('[name=servings]'),error=d.querySelector('.error'),
  badServings=bad=>{if(!servings)return;if(bad){servings.setAttribute('aria-invalid','true');servings.setAttribute('aria-describedby',error.id)}else if(servings.getAttribute('aria-invalid')){servings.removeAttribute('aria-invalid');servings.removeAttribute('aria-describedby');if(error.dataset.servings)error.textContent=''}if(bad)error.dataset.servings='1';else delete error.dataset.servings},
  fromFood=focus=>{try{fill(foodToEntry(chosen,TODAY(),Number(servings.value||1)),focus);badServings(false)}catch(err){badServings(true);error.textContent=err.message}};
 d.querySelectorAll('[data-fill]').forEach(b=>b.onclick=()=>{chosen=null;badServings(false);fill(recent[Number(b.dataset.fill)])});
 d.querySelectorAll('[data-food]').forEach(b=>b.onclick=()=>{chosen=s.foods.find(f=>f.id===b.dataset.food);if(chosen)fromFood(true)});
 servings?.addEventListener('input',()=>{if(!chosen)return;if(servings.value.trim()!==''&&Number(servings.value)>0)fromFood(false);else badServings(true)});
 // Enter in the servings box saves, as in the form's own fields.
 servings?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();d.querySelector('form').requestSubmit()}});
 bindBarcode(d,e=>{chosen=null;badServings(false);fill(e,false)});
 bindFoodSearch(d,C,{onPick:({entry})=>{chosen=null;badServings(false);fill(entry)}});
 if(!id)bindSuggest(d,C,{date:()=>d.querySelector('[name=date]').value,follow:d.querySelector('[name=meal]')});
 return d}

// Carbs, fat and fiber for one day, shown under the protein meter. A macro with a target gets a bar.
export function macroMeters(C,day){
 const p=C.state.profile,m=dayMacros(C.state,day),partial=EXTRA.some(k=>m.recorded[k]&&m.recorded[k]<m.entries);
 return `<div class="macro-meters">${EXTRA.map(k=>{const t=p[TARGET[k]],g=m[k];return `<div class="macro-meter"><div class="meter-head"><span>${MACRO_NAMES[k]}</span><span class="mono">${g===null?'—'+(t?' / '+num(t)+' g':''):num(g)+(t?' / '+num(t):'')+' g'}</span></div>${t?`<div class="progress ${k}" aria-hidden="true"><span style="width:${Math.min(100,(g||0)/t*100)}%"></span></div>`:''}</div>`}).join('')}</div>${partial?'<p class="meta macro-note">Some entries have no amount for a macro, so its total may be low.</p>':''}${EXTRA.some(k=>p[TARGET[k]])?'':'<p class="meta macro-note">No carb, fat or fiber targets yet. Set them under Macro targets.</p>'}${mealProtein(C,day)}`}

// Protein spread over the day's meals, once two or more meals have protein logged. With a weight, the per-meal amount a review
// suggests (about 0.4 g/kg over at least four meals, schoenfeld2018meal); the spread matters less than the daily total.
function mealProtein(C,day){
 const by=proteinByMeal(C.state,day);if(by.length<2)return '';
 const kg=currentWeight(C.state)?.kg,per=kg?Math.round(.4*(referenceWeight(C.state.profile,kg)??kg)):null;
 return `<p class="meta macro-note meal-protein">Protein by meal: ${by.map(x=>`${MEAL_NAMES[x.meal]} ${num(x.protein)} g`).join(' · ')}.${per?` A review suggests about ${num(per)} g a meal for you (0.4 g/kg) over at least four meals; the daily total matters most. ${C.sourceLinks(['schoenfeld2018meal'])}`:''}</p>`}

// A suggestion within the limits a target may take, so what is shown is what gets stored (a very low calorie target can leave 0 g of carbohydrate).
const TARGET_LIMITS={proteinTarget:[20,500],...MACRO_TARGETS},fitTarget=(k,v)=>v===null?null:Math.min(TARGET_LIMITS[TARGET[k]][1],Math.max(TARGET_LIMITS[TARGET[k]][0],v));
function suggestion(C){const p=C.state.profile,sug=macroSuggestion(p,currentWeight(C.state)?.kg??null,p.calorieTarget);for(const k of MACROS)sug[k]=fitTarget(k,sug[k]);return sug}

// Targets form, plus the suggested split with its reasons and sources.
export function macroTargetsCard(C){
 bind(C);const p=C.state.profile,sug=suggestion(C),any=MACROS.some(k=>sug[k]!==null),same=MACROS.every(k=>sug[k]===null||sug[k]===p[TARGET[k]]);
 return `<section class="card" id="macro-targets"><h2>Macro targets</h2><form id="macro-target-form"><div class="form-grid macro-targets">${EXTRA.map(k=>field(k+'-target',MACRO_NAMES[k]+' (g/day)',p[TARGET[k]]??'','number',`min="${MACRO_TARGETS[TARGET[k]][0]}" max="${MACRO_TARGETS[TARGET[k]][1]}" step="1"`)).join('')}</div><p class="meta macro-note">Leave a box empty for no target. Protein is set under Daily targets.</p><div class="button-group"><button class="btn" type="submit">Update macro targets</button></div></form><div class="macro-suggest"><h3>Suggested for you</h3><p class="meta">From your ${num(p.calorieTarget)} kcal target${currentWeight(C.state)?'':' (add a weight for protein and carbs)'}.</p>${MACROS.map(k=>`<div class="suggest-item"><div class="row"><span>${MACRO_NAMES[k]}</span><strong>${sug[k]===null?'—':num(sug[k])+' g'}${sug.share[k]?` <small>${sug.share[k]}%</small>`:''}</strong></div><p class="meta">${esc(sug.why[k])} ${sug[k]===null?'':C.sourceLinks(sug.sources[k])}</p></div>`).join('')}${any&&!same?btn('Use suggested targets','macro-suggest','small'):''}</div><details class="fine"><summary>About this</summary><p>Starting points for healthy adults who lift, not a dietary prescription. Grams turn into calories at 4 kcal per gram of protein or carbohydrate and 9 per gram of fat, so the split adds up to your calorie target. Applying it also sets the protein target. It does not cover kidney disease, diabetes, pregnancy or other medical conditions.</p></details></section>`}

// Average intake per logged day over the 7 days ending on the selected date.
export function weekMacrosCard(C,day){
 const p=C.state.profile,w=periodMacros(C.state,day,7),row=(label,v,unit,t)=>`<div class="row"><span>${label}</span><strong>${v===null?'—':num(v)+' '+unit}${t&&v!==null?` <small>of ${num(t)}</small>`:''}</strong></div>`;
 return `<section class="card"><h2>Average per day</h2><p class="meta">Last 7 days to ${day===TODAY()?'today':dateLabel(day)} · ${w.days} ${w.days===1?'day':'days'} with entries${w.days?`, ${w.complete} marked complete`:''}</p>${w.days?row('Calories',w.kcal,'kcal',p.calorieTarget)+MACROS.map(k=>row(MACRO_NAMES[k],w[k],'g',p[TARGET[k]])).join(''):empty('Nothing logged in these 7 days','Averages appear once you log food.')}<details class="fine"><summary>About this</summary><p>Each figure averages the days that recorded it. A day you only partly logged pulls the average down; marking full days complete keeps track of which ones count.</p></details></section>`}

// My foods on the Calories page: log with servings, edit, delete.
export function myFoodsCard(C,day){
 const foods=[...C.state.foods].sort((a,b)=>a.name.localeCompare(b.name)),shown=C.ui.allFoods?foods:foods.slice(0,12);
 return `<section class="card" id="my-foods"><div class="card-head"><h2>My foods</h2>${btn('Add food','food-add','small','plus')}</div>${foods.length?shown.map(f=>`<div class="row food-row"><div class="entry-description"><strong>${esc(f.name)}</strong><p>${f.serving?esc(f.serving)+' · ':''}${macroLine(f)}</p></div><div class="row-actions"><label class="servings">Servings <input class="servings-input" type="number" name="servings-${esc(f.id)}" value="1" min="0.1" max="20" step="any" inputmode="decimal" aria-label="Servings of ${esc(f.name)}"></label>${btn('Log','food-log:'+f.id,'small primary','','Log '+f.name)}${btn('Edit','food-edit:'+f.id,'small','','Edit '+f.name)}${btn('Delete','food-delete:'+f.id,'small danger','','Delete '+f.name)}</div></div>`).join('')+(foods.length>12?btn(C.ui.allFoods?'Show fewer':'Show all '+foods.length,'foods-all','small'):''):empty('No saved foods yet','Tick “Save to My foods” when you log something you eat often, or add a food here. Then it logs in one tap.')}<p class="meta">Log adds the servings to ${day===TODAY()?'today':dateLabel(day)}.</p></section>`}

export function foodDialog(C,id=''){
 const f=C.state.foods.find(x=>x.id===id)||{name:'',kcal:''};
 const d=modal(id?'Edit food':'Add a food',`<div class="form-grid"><div class="wide">${field('name','Name',f.name,'text','required maxlength="100"')}</div>${field('serving','Serving · optional',f.serving||'','text','maxlength="60" placeholder="1 bowl, 350 g"')}${field('kcal','Calories (kcal)',f.kcal,'number','required min="1" max="20000" step="1"')}${macroField('protein',f.protein,true)}</div>${extraRow(f)}${nutrientFields(C.state,f)}<p class="meta">Amounts are for one serving.</p>`,async fd=>{/* Adding a food under a saved food's name would replace that food. */const same=!id&&C.state.foods.find(x=>x.name.toLowerCase()===String(fd.get('name')).trim().toLowerCase());if(same)throw Error(`You already have a food called ${same.name}. Edit it in My foods, or use another name.`);saveFood(C.state,{...Object.fromEntries(['name','serving','kcal',...MACROS].map(k=>[k,fd.get(k)])),...nutrientInput(fd,id?f:{})},id);await C.save(id?'Food updated':'Saved to My foods')});
 queueMicrotask(()=>d.querySelector('[name=name]')?.focus({preventScroll:true}));return d}

export async function logFood(C,id,date=TODAY(),servings=1){
 const f=C.state.foods.find(x=>x.id===id);if(!f)throw Error('That food is no longer in My foods.');
 const undo=trackAdds(C.state,()=>addCalorieEntry(C.state,foodToEntry(f,date,servings))),msg=`Logged ${f.name} for ${date===TODAY()?'today':dateLabel(date)}`;await C.save(msg);offerUndo(msg,undo)}

// Saved foods in the quick-log chooser: one tap logs one serving for today.
export function quickFoods(C){const foods=foodsByUse(C.state).slice(0,8);return foods.length?`<div class="quick-foods"><p class="meta">My foods · one tap logs one serving for today</p><div class="quick-picks">${foods.map(f=>`<button type="button" class="btn small" data-action="quick-log:food:${esc(f.id)}">${esc(f.name)} · ${num(f.kcal)} kcal</button>`).join('')}</div></div>`:''}

let foodLogging=false;
export async function nutritionAction(a,id,C){
 if(a==='food-add'||a==='food-edit'){foodDialog(C,a==='food-edit'?id:'');return true}
 if(a==='food-log'){/* One entry per press: a double tap would otherwise log the food twice. */if(foodLogging)return true;foodLogging=true;try{const input=document.querySelector(`[name="servings-${CSS.escape(id)}"]`),v=String(input?.value??'1').trim(),n=Number(v);/* An empty box is a slip, not one serving. */if(v===''||!(n>0))throw Error('Enter a number of servings above 0 to log.');await logFood(C,id,C.ui.calorieDate||TODAY(),n)}finally{foodLogging=false}return true}
 if(a==='food-delete'){C.confirm('Delete this food?','It is removed from My foods. Entries you already logged stay.',async()=>{C.state.foods=C.state.foods.filter(f=>f.id!==id);await C.save('Food deleted')});return true}
 if(a==='foods-all'){C.ui.allFoods=!C.ui.allFoods;C.render();return true}
 if(a==='macro-suggest'){const p=C.state.profile,sug=suggestion(C);
  for(const k of MACROS)if(sug[k]!==null)p[TARGET[k]]=sug[k]
  await C.save('Suggested targets applied');return true}
 return false}

// The macro-target form is not bound by app.js, so one document listener handles it, with the context from the last render.
let ctx=null;
function bind(C){if(ctx)return;ctx=C;document.addEventListener('submit',async e=>{if(e.target.id!=='macro-target-form'||!ctx.state)return;e.preventDefault();const fd=formData(e.target);try{for(const k of EXTRA){const v=fd.get(k+'-target');ctx.state.profile[TARGET[k]]=v===''||v===null?null:Number(v)}await ctx.save('Macro targets updated')}catch(err){toast(err.message)}})}
