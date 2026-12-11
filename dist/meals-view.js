// Repeat logging (1.17): suggestions in the calorie dialog and Quick log, copying a meal or a day on the Calories page, the
// Saved meals card and its dialogs, and the Undo toast every one-tap log offers. Calculations live in meals.js.
import {TODAY,uid} from './store.js';
import {esc,btn,empty,field,select,num,dateLabel,modal,toast} from './ui.js';
import {MACROS,MEALS,MEAL_NAMES} from './nutrition.js';
import {addDays} from './science.js';
import {groupEntries,copyEntries,addEntries,mealEntries,mealTotals,saveMeal,mealName,mealSuggestions,yesterdayMeal,slotAt,undoAdds} from './meals.js';

const line=r=>`${num(r.kcal)} kcal${MACROS.filter(k=>r[k]!=null).map(k=>' · '+num(r[k],1)+' g '+k).join('')}`;
const when=d=>d===TODAY()?'today':dateLabel(d),on=d=>d===TODAY()?'today':'on '+dateLabel(d),lower=m=>m?MEAL_NAMES[m].toLowerCase():'';
const count=(n,one,many=one+'s')=>`${n} ${n===1?one:many}`;
const GROUPS=[...MEALS,'none'],groupName=g=>g==='none'?'No meal':MEAL_NAMES[g],
 /* The group as a button's name says it: "Save lunch as a meal", "Save the entries without a meal as a meal". */
 groupWhat=g=>g==='none'?'the entries without a meal':groupName(g).toLowerCase();
const mealOptions=(none='Not set')=>[['',none],...MEALS.map(m=>[m,MEAL_NAMES[m]])];

// ---------- Undo ----------
// Each one-tap log keeps what it added; the toast's Undo removes exactly that. Only the last few are kept.
const undos=new Map();
export function offerUndo(message,undo){
 if(!undo?.ids?.length)return;const token=uid();undos.set(token,undo);if(undos.size>10)undos.delete(undos.keys().next().value);
 toast(message,{action:'log-undo:'+token,label:'Undo'})}
async function runUndo(C,token){
 const undo=undos.get(token);undos.delete(token);const t=document.querySelector('#toast'),hadFocus=t?.contains(document.activeElement);
 if(!undo){toast('Nothing to undo');return}
 const n=undoAdds(C.state,undo);if(!n){toast('Already removed');return}
 /* A failed save puts the entries back (the last saved journal), so the same Undo can be tried again. */try{await C.save(`Undone · removed ${count(n,'entry','entries')}`)}catch(err){undos.set(token,undo);toast(err.message,{action:'log-undo:'+token,label:'Undo'});return}if(hadFocus)document.querySelector('#main')?.focus({preventScroll:true})}

// ---------- Suggestions ----------
const ago=(d,date)=>{const n=Math.round((Date.parse(date)-Date.parse(d))/864e5);return n<=0?'today':n===1?'yesterday':n+' days ago'};
function suggestList(C,date,meal){
 const s=C.state,y=yesterdayMeal(s,date,meal),list=mealSuggestions(s,{date,meal});
 const pick=(action,name,sub,why)=>`<button type="button" class="suggest-pick" data-action="${esc(action)}"><span class="suggest-main"><strong>${esc(name)}</strong><small>${esc(sub)}</small></span><small class="suggest-why">${esc(why)}</small></button>`;
 const rows=[...(y.length?[pick(`meal-yesterday:${meal}:${date}`,date===TODAY()?`Yesterday’s ${lower(meal)}`:`${MEAL_NAMES[meal]} on ${dateLabel(addDays(date,-1))}`,`${count(y.length,'item')} · ${num(y.reduce((a,e)=>a+e.kcal,0))} kcal`,y.map(e=>e.description||'Calorie entry').join(', '))]:[]),
  ...list.map(x=>x.type==='meal'?pick(`meal-suggest:meal:${x.key}:${meal}:${date}`,x.name,`Saved meal · ${count(x.meal.items.length,'item')} · ${num(mealTotals(x.meal.items).kcal)} kcal`,x.days?`All of it ${count(x.days,'day')} in the last 4 weeks · last ${ago(x.last,date)}`:`Saved for ${lower(meal)}`)
   :pick(`meal-suggest:entry:${x.key}:${meal}:${date}`,x.entry.description,line(x.entry),`${count(x.days,'day')} in the last 4 weeks · last ${ago(x.last,date)}`)).filter(Boolean)];
 return rows.length?rows.join(''):`<p class="meta suggest-empty">Nothing for ${lower(meal)} yet: foods logged as ${lower(meal)} on 2 days in 4 weeks, and saved meals, appear here.</p>`}

// Shown once there is something to learn from: a saved meal, or an entry with a meal in the last 4 weeks.
const hasHistory=(s,date)=>(s.savedMeals||[]).length>0||s.calories.some(c=>c.meal&&c.date<date&&c.date>=addDays(date,-28));

// The panel: meal buttons (the time of day picks the first one) and one-tap picks for that meal on `date`.
export function suggestPanel(C,date=TODAY(),meal=''){
 if(!hasHistory(C.state,date))return '';const m=MEALS.includes(meal)?meal:slotAt();
 return `<section class="suggest-panel" data-suggest data-date="${esc(date)}" data-meal="${m}" aria-labelledby="suggest-title"><div class="suggest-head"><h3 id="suggest-title">Usually at this meal</h3><div class="suggest-slots" role="group" aria-label="Meal to suggest for">${MEALS.map(x=>`<button type="button" class="btn small" data-suggest-slot="${x}" aria-pressed="${x===m}">${MEAL_NAMES[x]}</button>`).join('')}</div></div><p class="meta suggest-note">One tap logs it as ${lower(m)} ${on(date)}.</p><div class="suggest-list">${suggestList(C,date,m)}</div></section>`}

// Binds the meal buttons. date(): the date to log for (the calorie dialog's date field); follow: a meal select that moves the panel.
export function bindSuggest(root,C,{date=()=>TODAY(),follow=null}={}){
 const panel=root.querySelector('[data-suggest]');if(!panel)return;
 const paint=(meal,focus=false)=>{const d=date();const day=d&&d<=TODAY()?d:TODAY();panel.dataset.meal=meal;panel.dataset.date=day;for(const b of panel.querySelectorAll('[data-suggest-slot]'))b.setAttribute('aria-pressed',String(b.dataset.suggestSlot===meal));panel.querySelector('.suggest-note').textContent=`One tap logs it as ${lower(meal)} ${on(day)}.`;panel.querySelector('.suggest-list').innerHTML=suggestList(C,day,meal);if(focus)panel.querySelector(`[data-suggest-slot="${meal}"]`)?.focus()};
 panel.addEventListener('click',e=>{const b=e.target.closest('[data-suggest-slot]');if(b)paint(b.dataset.suggestSlot,true)});
 follow?.addEventListener('change',()=>{if(MEALS.includes(follow.value))paint(follow.value)});
 root.querySelector('[name=date]')?.addEventListener('change',()=>paint(panel.dataset.meal))}

// ---------- Calories page: copy and save ----------
// Under the day's entries: from today, yesterday's meals in one tap; on any day, each meal group to copy (past days) or save.
export function repeatBar(C,day){
 const s=C.state,today=TODAY(),entries=s.calories.filter(c=>c.date===day),groups=GROUPS.map(g=>[g,groupEntries(s,day,g)]).filter(([,l])=>l.length);
 const shortcuts=day===today?MEALS.map(m=>[m,yesterdayMeal(s,today,m)]).filter(([,l])=>l.length):[];
 if(!groups.length&&!shortcuts.length)return '';const past=day<today;
 return `<div class="repeat-box" id="repeat-meals"><h3 class="subsection">${past?'Copy or save':'Repeat'}</h3>${shortcuts.length?`<div class="quick-picks repeat-shortcuts"><span class="meta">From yesterday · one tap, with Undo</span>${shortcuts.map(([m,l])=>btn(`Copy yesterday’s ${lower(m)} · ${count(l.length,'item')} · ${num(l.reduce((a,e)=>a+e.kcal,0))} kcal`,'meal-yesterday:'+m+':'+today,'small')).join('')}</div>`:''}${groups.map(([g,l])=>`<div class="row repeat-group"><div class="entry-description"><strong>${groupName(g)}</strong><p>${count(l.length,'item')} · ${line(mealTotals(l))}</p></div><div class="row-actions">${past?`<button type="button" class="btn small" data-action="meal-copy:${day}:${g}" aria-label="Copy ${esc(groupWhat(g))} to another day">Copy…</button>`:''}<button type="button" class="btn small" data-action="meal-save:${day}:${g}" aria-label="Save ${esc(groupWhat(g))} as a meal">Save as meal</button></div></div>`).join('')}${past&&entries.length>1&&groups.length>1?`<div class="button-group repeat-day">${btn(`Copy the whole day (${count(entries.length,'entry','entries')})…`,'meal-copy:'+day+':all','small')}</div>`:''}</div>`}

// A checklist of entries or items with a live total. Returns the html; paintTotal(root) refreshes the total.
const checklist=(list,name='pick')=>`<fieldset class="repeat-list"><legend class="sr-only">Entries</legend>${list.map((e,i)=>`<label class="check repeat-item"><input type="checkbox" name="${name}" value="${i}" checked><span><strong>${esc(e.description||'Calorie entry')}</strong><small>${e.meal?MEAL_NAMES[e.meal]+' · ':''}${line(e)}</small></span></label>`).join('')}</fieldset><p class="meta repeat-total" aria-live="polite"></p>`;
function bindTotal(d,list,label){const total=d.querySelector('.repeat-total'),submit=d.querySelector('[type=submit]');const paint=()=>{const chosen=[...d.querySelectorAll('[name=pick]')].filter(x=>x.checked).map(x=>list[Number(x.value)]);total.textContent=chosen.length?`${count(chosen.length,'entry','entries')} · ${line(mealTotals(chosen))}`:'Nothing chosen';submit.textContent=label(chosen.length)};d.querySelector('.repeat-list').addEventListener('change',paint);paint()}
const chosenFrom=(fd,list)=>fd.getAll('pick').map(Number).map(i=>list[i]).filter(Boolean);

export function copyDialog(C,day,group){
 const all=group==='all',list=groupEntries(C.state,day,all?'':group);if(!list.length)throw Error('Those entries are no longer there.');
 const from=all?`Everything logged on ${dateLabel(day,{weekday:'short',month:'short',day:'numeric'})}`:`${groupName(group)} on ${dateLabel(day,{weekday:'short',month:'short',day:'numeric'})}`;
 const d=modal(all?'Copy a day':'Copy a meal',`<p class="meta">${esc(from)}. Copies are new entries; the day stays open until you mark it complete.</p><div class="form-grid">${field('date','Copy to date',TODAY(),'date','required max="'+TODAY()+'"')}${select('meal','As meal',all||group==='none'?'keep':group,[['keep','Keep each entry’s meal'],...MEALS.map(m=>[m,MEAL_NAMES[m]]),['','No meal']])}</div>${checklist(list)}`,async fd=>{
  const date=fd.get('date'),meal=fd.get('meal'),chosen=chosenFrom(fd,list);
  if(date===day&&meal==='keep')throw Error('These entries are already on that day. Choose another date or a meal.');
  if(!chosen.length)throw Error('Choose at least one entry to copy.');
  const undo=copyEntries(C.state,chosen,date,meal),msg=`Copied ${count(undo.ids.length,'entry','entries')} to ${meal&&meal!=='keep'?lower(meal)+' ':''}${on(date)}`;await C.save(msg);offerUndo(msg,undo)});
 bindTotal(d,list,n=>n?`Copy ${count(n,'entry','entries')}`:'Copy');return d}

export function saveMealDialog(C,day,group){
 const list=groupEntries(C.state,day,group);if(!list.length)throw Error('Those entries are no longer there.');
 const d=modal('Save as a meal',`<p class="meta">A saved meal logs these foods again as separate entries in one tap. To combine ingredients into one dish, use a recipe instead.</p><div class="form-grid"><div class="wide">${field('name','Meal name',mealName(list),'text','required maxlength="100"')}</div>${select('meal','Usually eaten as',MEALS.includes(group)?group:'',mealOptions())}</div>${checklist(list)}`,async fd=>{
  const chosen=chosenFrom(fd,list);if(!chosen.length)throw Error('Choose at least one entry for the meal.');
  const saved=saveMeal(C.state,{name:fd.get('name'),meal:fd.get('meal'),items:chosen});await C.save(`Saved ${saved.name} to Saved meals`)});
 bindTotal(d,list,()=>'Save meal');return d}

// ---------- Saved meals ----------
export function savedMealsCard(C,day){
 const list=[...(C.state.savedMeals||[])].sort((a,b)=>a.name.localeCompare(b.name)),shown=C.ui.allMeals?list:list.slice(0,8);
 return `<section class="card" id="saved-meals"><div class="card-head"><h2>Saved meals</h2></div><p class="meta saved-meals-intro">Foods you eat together, logged as separate entries in one tap. A recipe is different: one dish made from ingredients, logged as one entry.</p>${list.length?shown.map(m=>{const t=mealTotals(m.items);return `<div class="row food-row saved-meal-row"><div class="entry-description"><strong>${esc(m.name)}</strong><p>${m.meal?MEAL_NAMES[m.meal]+' · ':''}${count(m.items.length,'item')}: ${esc(m.items.map(i=>i.description||'Calorie entry').join(', '))}</p><p>${line(t)}</p></div><div class="row-actions"><button type="button" class="btn small primary" data-action="saved-meal-log:${esc(m.id)}" aria-label="Log ${esc(m.name)}">Log</button><button type="button" class="btn small" data-action="saved-meal-adjust:${esc(m.id)}" aria-label="Adjust and log ${esc(m.name)}">Adjust…</button><button type="button" class="btn small" data-action="saved-meal-edit:${esc(m.id)}" aria-label="Edit ${esc(m.name)}">Edit</button></div></div>`}).join('')+(list.length>8?btn(C.ui.allMeals?'Show fewer':'Show all '+list.length,'saved-meals-all','small'):''):empty('No saved meals yet','Under the day’s entries, tap “Save as meal” to keep a breakfast or lunch you repeat. Then it logs in one tap.')}${list.length?`<p class="meta">Log adds every item to ${when(day)}, as the meal it is saved for. Adjust… changes servings, the date or the meal first.</p>`:''}</section>`}

function logMealDialog(C,id){
 const m=(C.state.savedMeals||[]).find(x=>x.id===id);if(!m)throw Error('That meal is no longer saved.');
 const date=C.ui.calorieDate&&location.hash.slice(1)==='calories'?C.ui.calorieDate:TODAY();
 const d=modal(`Log ${m.name}`,`<div class="form-grid">${field('date','Date',date,'date','required max="'+TODAY()+'"')}${select('meal','Meal',m.meal||'',mealOptions())}</div><fieldset class="repeat-list"><legend>Servings of each item · 0 leaves it out</legend>${m.items.map((i,n)=>`<div class="row repeat-item"><div class="entry-description"><strong>${esc(i.description||'Calorie entry')}</strong><p>${line(i)}</p></div><input class="servings-input" type="number" name="serv-${n}" value="1" min="0" max="20" step="any" inputmode="decimal" aria-label="Servings of ${esc(i.description||'item '+(n+1))}"></div>`).join('')}</fieldset><p class="meta repeat-total" aria-live="polite"></p>`,async fd=>{
  const day=fd.get('date'),meal=fd.get('meal'),servings=m.items.map((_,n)=>fd.get('serv-'+n));
  for(const v of servings){const n=Number(v);if(v!==''&&(!Number.isFinite(n)||(n!==0&&(n<.1||n>20))))throw Error('Servings must be 0, or from 0.1 to 20.')}
  const undo=addEntries(C.state,mealEntries(m,day,meal,servings)),msg=`Logged ${m.name} (${count(undo.ids.length,'item')}) for ${meal?lower(meal)+' ':''}${on(day)}`;await C.save(msg);offerUndo(msg,undo)});
 const total=d.querySelector('.repeat-total'),submit=d.querySelector('[type=submit]');
 const paint=()=>{try{const list=mealEntries(m,TODAY(),'',m.items.map((_,n)=>d.querySelector(`[name=serv-${n}]`).value));total.textContent=`${count(list.length,'item')} · ${line(mealTotals(list))}`;submit.textContent=`Log ${count(list.length,'item')}`}catch{total.textContent='Check the servings';submit.textContent='Log'}};
 d.querySelector('.repeat-list').addEventListener('input',paint);paint();return d}

function editMealDialog(C,id){
 const m=(C.state.savedMeals||[]).find(x=>x.id===id);if(!m)throw Error('That meal is no longer saved.');let items=m.items.map(i=>({...i}));
 const d=modal('Edit saved meal',`<div class="form-grid"><div class="wide">${field('name','Meal name',m.name,'text','required maxlength="100"')}</div>${select('meal','Usually eaten as',m.meal||'',mealOptions())}</div><h3 class="subsection">Items</h3><div class="repeat-items"></div><p class="meta repeat-total" aria-live="polite"></p><p class="meta">To add a food, log the meal, add the food to that day, then save the day’s meal again under a new name.</p>${btn('Delete saved meal','saved-meal-delete:'+m.id,'small danger recipe-delete')}`,async fd=>{
  saveMeal(C.state,{name:fd.get('name'),meal:fd.get('meal'),items},id);await C.save('Saved meal updated')});
 const box=d.querySelector('.repeat-items'),total=d.querySelector('.repeat-total');
 const paint=()=>{box.innerHTML=items.map((i,n)=>`<div class="row repeat-item"><div class="entry-description"><strong>${esc(i.description||'Calorie entry')}</strong><p>${line(i)}</p></div>${items.length>1?`<button type="button" class="btn small danger" data-remove="${n}" aria-label="Remove ${esc(i.description||'item '+(n+1))}">Remove</button>`:''}</div>`).join('');total.textContent=`${count(items.length,'item')} · ${line(mealTotals(items))}`};
 box.addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b)return;const n=Number(b.dataset.remove);items=items.filter((_,i)=>i!==n);paint();(box.querySelector(`[data-remove="${Math.min(n,items.length-1)}"]`)||d.querySelector('[name=name]')).focus()});
 paint();return d}

// ---------- One-tap logging ----------
async function logSuggestion(C,type,key,meal,date){
 const s=C.state;let undo,msg;
 if(type==='meal'){const m=(s.savedMeals||[]).find(x=>x.id===key);if(!m)throw Error('That meal is no longer saved.');undo=addEntries(s,mealEntries(m,date,meal));msg=`Logged ${m.name} (${count(undo.ids.length,'item')}) for ${lower(meal)} ${on(date)}`}
 else{const e=s.calories.find(x=>x.id===key);if(!e)throw Error('That entry is no longer in your journal.');undo=copyEntries(s,[e],date,meal);msg=`Logged ${e.description||'the entry'} for ${lower(meal)} ${on(date)}`}
 await C.save(msg);offerUndo(msg,undo)}

let busy=false;
export async function mealsAction(a,id,C){
 if(a==='log-undo'){await runUndo(C,id);return true}
 if(a==='meal-copy'||a==='meal-save'){const [day,group]=id.split(':');(a==='meal-copy'?copyDialog:saveMealDialog)(C,day,group);return true}
 if(a==='saved-meal-adjust'){logMealDialog(C,id);return true}
 if(a==='saved-meal-edit'){editMealDialog(C,id);return true}
 if(a==='saved-meals-all'){C.ui.allMeals=!C.ui.allMeals;C.render();return true}
 if(a==='saved-meal-delete'){const m=(C.state.savedMeals||[]).find(x=>x.id===id);C.confirm('Delete this saved meal?',`${m?m.name+' is':'It is'} removed from Saved meals. Entries you already logged stay.`,async()=>{C.state.savedMeals=(C.state.savedMeals||[]).filter(x=>x.id!==id);await C.save('Saved meal deleted')});return true}
 if(!['meal-suggest','meal-yesterday','saved-meal-log'].includes(a))return false;
 /* One log per press: a double tap would otherwise log twice. */if(busy)return true;busy=true;
 try{
  const dialog=document.querySelector('#modal');if(dialog?.open&&a!=='saved-meal-log')dialog.close();
  if(a==='meal-suggest'){const [type,key,meal,date]=id.split(':');await logSuggestion(C,type,key,meal,date)}
  if(a==='meal-yesterday'){const [meal,date]=id.split(':'),list=yesterdayMeal(C.state,date,meal);if(!list.length)throw Error(`Nothing to copy: ${lower(meal)} is already logged, or yesterday had none.`);const undo=copyEntries(C.state,list,date,meal),msg=`Copied yesterday’s ${lower(meal)} to ${when(date)} (${count(undo.ids.length,'entry','entries')})`;await C.save(msg);offerUndo(msg,undo)}
  if(a==='saved-meal-log'){const m=(C.state.savedMeals||[]).find(x=>x.id===id);if(!m)throw Error('That meal is no longer saved.');const date=C.ui.calorieDate||TODAY(),undo=addEntries(C.state,mealEntries(m,date,m.meal||'')),msg=`Logged ${m.name} (${count(undo.ids.length,'item')}) for ${m.meal?lower(m.meal)+' ':''}${on(date)}`;await C.save(msg);offerUndo(msg,undo)}
 }finally{busy=false}
 return true}

