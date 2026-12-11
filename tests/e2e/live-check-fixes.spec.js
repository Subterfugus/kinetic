// Fixes from the live check: a meal estimate with no name gets one that follows the items, and food search reads a typed
// amount ("2 eggs", "150 g chicken breast") and shows ounces to imperial users. Each test fails on the code before the fix.
import {test,expect,openApp,go,storedJournal,sampleJournal} from './fixtures.js';

const KEY='sk-ant-api03-'+'m'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
// The development bridge ignores the schema; in the live check the model then left out the meal's name.
const UNNAMED={is_food:true,note:'',confidence:'medium',assumptions:[],questions:[],items:[
 {name:'Fried egg',portion:'2 large (100 g)',grams:100,kcal:180,kcal_low:150,kcal_high:220,protein:12.6,carbs:.8,fat:14,fiber:0,confidence:'medium'},
 {name:'Toast',portion:'2 slices (70 g)',grams:70,kcal:190,kcal_low:170,kcal_high:210,protein:6.5,carbs:34,fat:2.3,fiber:2.8,confidence:'medium'},
 {name:'Flat white',portion:'1 cup (200 ml)',grams:200,kcal:110,kcal_low:90,kcal_high:130,protein:6,carbs:9,fat:6,fiber:0,confidence:'medium'}]};
function sse(text,model){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 return ev('message_start',{message:{id:'msg_x',type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:2400,output_tokens:0,cache_creation_input_tokens:0,cache_read_input_tokens:0}}})+
  ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+ev('content_block_delta',{index:0,delta:{type:'text_delta',text}})+ev('content_block_stop',{index:0})+
  ev('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:700}})+ev('message_stop',{});
}

test('an estimate without a meal name is described by its items, follows removals, and keeps a typed description',async({page})=>{
 await page.route('https://api.anthropic.com/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});const body=JSON.parse(req.postData()||'{}');return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse(JSON.stringify(UNNAMED),body.model)})});
 await openApp(page,{journal:sampleJournal(),hash:'#calories'});
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();
 await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('What did you eat?').fill('2 eggs, toast, flat white');
 await d.getByRole('button',{name:'Estimate'}).click();
 const desc=d.getByLabel('Description');
 await expect(desc).toHaveValue('Fried egg, Toast, Flat white');
 await d.getByRole('button',{name:'Remove Flat white'}).click();
 // Before the fix the description still named the removed item.
 await expect(desc).toHaveValue('Fried egg, Toast');
 await d.locator('.meal-ai-item').nth(1).getByLabel('Item 2 name').fill('Sourdough toast');
 await expect(desc).toHaveValue('Fried egg, Sourdough toast');
 // Once the person types a description, it is theirs.
 await desc.fill('Breakfast at home');
 await d.getByRole('button',{name:'Remove Fried egg'}).click();
 await expect(desc).toHaveValue('Breakfast at home');
 await d.getByRole('button',{name:/^Log 190 kcal/}).click();
 await expect(d).not.toBeVisible();
 const j=await storedJournal(page);
 expect(j.calories.at(-1)).toMatchObject({description:'Breakfast at home',kcal:190});
});

test('a typed amount starts the portion picker: "2 eggs" as two eggs, "150 g chicken breast" in grams',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal'),search=d.getByLabel('Search foods'),pick=d.locator('.food-pick');
 await search.fill('2 eggs');
 // Before the fix: "No matches".
 await expect(d.locator('.food-result').first()).toContainText(/^Eggs?\b/);
 await d.locator('.food-result').first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('2');
 const unit=await pick.getByLabel('Unit',{exact:true}).evaluate(s=>s.selectedOptions[0].textContent);
 expect(unit).toMatch(/egg/i);
 await pick.getByRole('button',{name:'Back'}).click();
 await search.fill('150 g chicken breast');
 // Wait for the new query's results: under load the previous list can still be showing, and a click on it gets replaced.
 await d.locator('.food-result').filter({hasText:/^Chicken breast/}).filter({hasText:'per 100 g'}).first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('150');
 await expect(pick.getByLabel('Unit',{exact:true})).toHaveValue(await pick.getByLabel('Unit',{exact:true}).evaluate(s=>String([...s.options].findIndex(o=>o.textContent==='g'))));
 await expect(pick.locator('.food-total')).toContainText(/^150 g · /);
});

test('imperial units show portion and total weights in ounces',async({page})=>{
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#calories'});
 await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal'),pick=d.locator('.food-pick');
 await d.getByLabel('Search foods').fill('5 oz chicken breast');
 await d.locator('.food-result').filter({hasText:'per 100 g'}).first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('5');
 // Before the fix: "142 g · …" for 5 oz, and portions such as "1 breast · 130 g".
 await expect(pick.locator('.food-total')).toContainText(/^5 oz · /);
 await expect(pick.locator('.food-portions button').first()).toContainText(/ oz$/);
});
