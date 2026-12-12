// What is typed and attached in the coach: photos stay with their chat, and a suggested question neither sends nor loses a draft.
import {test,expect,openApp,go,sampleJournal} from './fixtures.js';

const KEY='sk-ant-api03-'+'q'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
function sse(text){const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 return ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:'claude-opus-5-5',content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:10,output_tokens:0}}})+ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+ev('content_block_delta',{index:0,delta:{type:'text_delta',text}})+ev('content_block_stop',{index:0})+ev('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:5}})+ev('message_stop',{})}
async function start(page,{failFirst=false}={}){
 const sent=[];
 await page.route('https://api.anthropic.com/**',route=>{const r=route.request();if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});const body=JSON.parse(r.postData());sent.push(body.messages.filter(m=>m.role==='user').at(-1).content);
  if(failFirst&&sent.length===1)return route.fulfill({status:401,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'authentication_error',message:'mock'}})});
  return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse('Fine.')})});
 await openApp(page,{journal:sampleJournal()});
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();await go(page,'coach');return sent}
async function attach(page){
 const jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;c.getContext('2d').fillRect(0,0,64,48);return c.toDataURL('image/jpeg').split(',')[1]});
 await page.locator('#coach-file').setInputFiles({name:'meal.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')});await expect(page.locator('.coach-thumb')).toHaveCount(1)}
const text=content=>typeof content==='string'?content:content.map(b=>b.text||b.type).join('|');

test('New chat drops the photo and keeps the text; a suggested question sends only itself',async({page})=>{
 const sent=await start(page),box=page.getByLabel('Message the coach');
 await box.fill('Hello');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-msg.assistant')).toContainText('Fine.');
 await attach(page);await box.fill('Half a thought');
 await page.getByRole('button',{name:'New chat'}).first().click();
 await expect(page.locator('.coach-thumb')).toHaveCount(0);await expect(box).toHaveValue('Half a thought');
 await page.locator('.coach-idea').first().click();
 await expect(page.locator('.coach-msg.assistant')).toContainText('Fine.');
 expect(sent).toHaveLength(2);expect(text(sent[1])).not.toContain('image');expect(text(sent[1])).not.toContain('Half a thought');
 await expect(box).toHaveValue('Half a thought');
});

test('a photo attached before a suggested question stays in the box',async({page})=>{
 const sent=await start(page);await attach(page);
 await page.locator('.coach-idea').first().click();
 await expect(page.locator('.coach-msg.assistant')).toContainText('Fine.');
 expect(text(sent[0])).not.toContain('image');
 await expect(page.locator('.coach-thumb')).toHaveCount(1);
});

test.describe('errors',()=>{
 test.use({allowedConsoleErrors:[/status of 401/]});
 test('a suggested question that fails keeps the draft, and Try again resends the question',async({page})=>{
  const sent=await start(page,{failFirst:true}),box=page.getByLabel('Message the coach');
  await box.fill('My draft');
  await page.locator('.coach-idea').first().click();
  await expect(page.locator('.coach-error')).toBeVisible();await expect(box).toHaveValue('My draft');
  await page.getByRole('button',{name:'Try again'}).click();
  await expect(page.locator('.coach-msg.assistant')).toContainText('Fine.');
  expect(text(sent[1])).toBe(text(sent[0]));await expect(box).toHaveValue('My draft');
 });
});

test('the coach does not offer to plan meals',async({page})=>{await start(page);await expect(page.locator('.coach-ideas')).not.toContainText('Plan my meals')});
