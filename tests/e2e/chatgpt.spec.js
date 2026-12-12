import {test,expect,openApp,go,storedJournal} from './fixtures.js';
import {issuer,client,models,digest,stream} from '../chatgpt-fake.js';
import path from 'node:path';


test.describe('durable refresh',()=>{
  test.use({serviceWorkers:'allow'});
  test('a refresh outlives the initiating page and another tab reuses its replacement',async({page,context})=>{
    const fake=await service(context);
    await openApp(page,{hash:'#coach'});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.getByLabel(/ChatGPT \(Plus/).check();
    await page.getByText('Continue with ChatGPT').click();
    await page.getByRole('button',{name:'Got it'}).click();
    await submit(page);
    const other=await context.newPage();
    await other.goto('/#coach');
    let release;
    fake.hold=new Promise(resolve=>{release=resolve;});
    // A 401 triggers a refresh of a still-valid token. Hold the rotation until the tab reloads.
    await page.route('https://api.openai.com/v1/responses',r=>json(r,{detail:'check identity'},401),{times:1});
    await send(page,'First');
    try {
      await expect.poll(()=>fake.grants.length).toBe(2);
      expect(fake.grants[1].get('refresh_token')).toBe('fake-refresh-1');
      await page.reload();
      await send(other,'Second');
    }finally{release();}
    await expect(other.locator('.coach-reply')).toContainText('serving of beans');
    await settings(other);
    await other.getByRole('button',{name:'Sign out'}).click();
    await expect.poll(()=>fake.revoked.length).toBe(1);
    expect(fake.revoked[0].get('token')).toBe('fake-refresh-2');
    expect(fake.grants).toHaveLength(2);
  });
  test('refreshed tokens are used even while their file can’t be written',async({page,context})=>{
    const fake=await service(context);
    await openApp(page,{hash:'#coach'});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await signIn(page);
    await submit(page);
    const replies=page.locator('.coach-reply',{hasText:'serving of beans'});
    const [before]=fake.files.values();
    fake.full=true;
    await page.route('https://api.openai.com/v1/responses',r=>json(r,{detail:'check identity'},401),{times:1});
    await send(page,'First');
    await expect(replies).toHaveCount(1);
    await send(page,'Second');
    await expect(replies).toHaveCount(2);
    expect(fake.grants).toHaveLength(2);
    expect([...fake.files.values()]).toEqual([before]);
    fake.full=false;
    await send(page,'Third');
    await expect(replies).toHaveCount(3);
    expect([...fake.files.values()]).not.toEqual([before]);
    expect(fake.grants).toHaveLength(2);
  });
});

test('the wait for the ChatGPT window can be cancelled, and signing in then works',async({page,context})=>{
  const fake=await service(context);
  await openApp(page,{hash:'#coach'});
  const form=page.locator('#coach-settings-form');
  await form.getByLabel(/ChatGPT \(Plus/).check();
  await expect(form.getByRole('button',{name:'Cancel'})).toHaveCount(0);
  fake.stay=true;
  await form.getByText('Continue with ChatGPT').click();
  await expect(form.getByText('Waiting for ChatGPT…')).toBeDisabled();
  await expect.poll(()=>fake.urls.length).toBe(1);
  await form.getByRole('button',{name:'Cancel'}).click();
  await expect(form.getByText('Continue with ChatGPT')).toBeEnabled({timeout:1000});
  await expect(form.getByLabel('Anthropic API key')).toBeEnabled();
  await expect(form.getByRole('button',{name:'Cancel'})).toHaveCount(0);
  await expect(form.locator('.error')).toBeEmpty();
  fake.stay=false;
  await signIn(page);
  await expect(form.getByText('Signed in')).toBeVisible();
});

test('a refused request shows its code and request ID and keeps the sign-in',async({page,context})=>{
  const fake=await service(context);
  await openApp(page,{hash:'#coach'});
  await signIn(page);
  await submit(page);
  fake.refuse=true;
  await send(page,'Hello');
  const alert=page.locator('.coach-error');
  await expect(alert).toContainText('subscription_sharing_invalid_user');
  await expect(alert).toContainText('req_test');
  await expect(page.locator('#coach-form')).toBeVisible();
  fake.refuse=false;
  await alert.getByRole('button',{name:'Try again'}).click();
  await expect(page.locator('.coach-reply')).toContainText('serving of beans');
});

test('passphrase protects the local registration and deleting the journal removes it',async({page,context})=>{
  const fake=await service(context);
  await openApp(page,{hash:'#coach'});
  await signIn(page);
  const read=()=>page.evaluate(async()=>(await import('/store.js')).getRecord('state','ai-settings'));
  const settings=await read();
  expect(JSON.stringify(settings)).not.toMatch(/fake-access|fake-refresh|id_token/);
  expect(settings.chatgpt.accounts[0].key).toBeTruthy();
  expect([...fake.files.values()][0]).not.toMatch(/fake-access|fake-refresh/);
  await go(page,'settings');
  await page.getByRole('button',{name:/Enable/}).first().click();
  const d=page.locator('#modal');
  await d.getByLabel('Passphrase',{exact:true}).fill('a test passphrase');
  await d.getByLabel('Confirm passphrase').fill('a test passphrase');
  await d.getByRole('button',{name:'Save'}).click();
  await expect(d).not.toBeVisible();
  expect((await read()).encrypted).toBe(true);
  expect(JSON.stringify(await read())).not.toContain(settings.chatgpt.accounts[0].key);
  await go(page,'coach');
  await send(page,'After setting a passphrase');
  await expect(page.locator('.coach-reply')).toContainText('serving of beans');
  await go(page,'settings');
  // OpenAI never answers: the deletion doesn't wait for it.
  fake.silent=true;
  await page.locator('[data-action=reset-journal]').click();
  await d.locator('[name=confirm]').fill('DELETE');
  await d.getByRole('button',{name:'Delete everything'}).click();
  await expect(d).not.toBeVisible();
  expect(fake.files.size).toBe(0);
  await expect.poll(()=>fake.revoked.map(f=>f.get('token'))).toEqual(['fake-refresh-1']);
  await go(page,'coach');
  await expect(page.locator('#coach-settings-form')).toBeVisible();
});

test('a question stays with the provider it was sent to, and its replies keep their model’s name',async({page,context})=>{
  const fake=await service(context), body=text=>({contentType:'text/event-stream',headers:cors,body:stream(text)});
  await openApp(page,{hash:'#coach'});
  await page.getByLabel(/ChatGPT \(Plus/).check();
  await page.getByText('Continue with ChatGPT').click();
  await page.getByRole('button',{name:'Got it'}).click();
  await submit(page);
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  await page.route('https://api.openai.com/v1/responses',async r=>{
    await held;
    await r.fulfill(body('One moment.\n\n```kinetic-lookup\n{"requests":[{"what":"weight"}]}\n```'));
  },{times:1});
  const before=fake.requests.length;
  await send(page,'How is my weight?');
  await settings(page);
  await page.getByLabel('Anthropic API key').check();
  await page.getByLabel('API key',{exact:true}).fill('sk-ant-'+'a'.repeat(40));
  await submit(page);
  await expect(page.locator('#coach-form')).not.toContainText('Using ChatGPT plan');
  release();
  await expect(page.locator('.coach-reply').last()).toContainText('serving of beans');
  expect(fake.requests.slice(before)).toHaveLength(1);
  expect(JSON.stringify(fake.requests.at(-1).input)).toContain('Records looked up by the Kinetic app');
  expect(fake.anthropic.filter(x=>x.stream)).toEqual([]);
  await expect(page.locator('.coach-meta')).toHaveText(['GPT Test','GPT Test']);
  // The next question goes to the provider chosen since, and the names outlast the account.
  await send(page,'And my food?');
  await expect(page.locator('.coach-reply').last()).toContainText('lentils');
  await page.evaluate(async()=>(await import('/ai.js')).forgetPlan(null));
  await page.reload();
  await expect(page.locator('.coach-meta')).toContainText(['GPT Test','GPT Test','Claude Opus 5.5']);
});

test('a static server without the callback never offers ChatGPT',async({page})=>{
  await page.route('**/chatgpt/status',r=>r.fulfill({json:{}}));
  await openApp(page,{hash:'#coach'});
  await expect(page.locator('[name=apiKey]')).toBeVisible();
  await expect(page.locator('[value=chatgpt]')).toHaveCount(0);
});
const estimate = {is_food:true,name:'Eggs',note:'',confidence:'high',assumptions:[],questions:[],sources:[],
  items:[{name:'Boiled egg',portion:'2 eggs',grams:100,kcal:155,kcal_low:140,kcal_high:170,protein:13,carbs:1,fat:11,fiber:0,confidence:'high'}]};
const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST, GET, OPTIONS'};
const json = (route,value,status=200) => route.fulfill({status,headers:cors,json:value});
const settings = page => page.locator('#main').getByRole('button',{name:'Settings',exact:true}).click();
const submit = page => page.locator('#coach-settings-form').getByRole('button',{name:'Save',exact:true}).click();
const signIn = async page => {
  await page.getByLabel(/ChatGPT \(Plus/).check();
  await page.getByText('Continue with ChatGPT').click();
  await page.getByRole('button',{name:'Got it'}).click();
};
const send = async (page,text) => {
  await page.locator('#coach-input').fill(text);
  await page.locator('#coach-form [name=send]').click();
};

async function service(context) {
  const auth = issuer(), seen = {urls:[],requests:[],grants:[],revoked:[],anthropic:[],files:new Map()};
  await context.route('**/chatgpt/keys',r=>r.fulfill({json:{keys:auth.keys}}));
  // Browser tests never create real credential files. The real file endpoint is covered in the server tests.
  await context.route('**/chatgpt/file',r=>{
    const {id,op,data}=r.request().postDataJSON();
    if(op==='write' && seen.full) return r.fulfill({status:500,json:{}});
    if(op==='delete') seen.files.delete(id);
    if(op==='write') seen.files.set(id,data);
    return r.fulfill({json:op==='read'?{data:seen.files.get(id)}:{}});
  });
  await context.route('https://auth.openai.com/**',async r=>{
    const req=r.request(), url=new URL(req.url());
    if(req.method()==='OPTIONS') return r.fulfill({headers:cors,status:204});
    if(url.pathname==='/api/accounts/authorize'){
      const q=url.searchParams, callback=new URL(q.get('redirect_uri'));
      seen.urls.push(q);
      if(seen.stay) return r.fulfill({contentType:'text/html',body:'<title>Sign in</title>'});
      callback.searchParams.set('state',q.get('state'));
      callback.searchParams.set('code','test-code');
      if(q.get('client_id')==='dynamic_agent_client') callback.searchParams.set('client_id',client);
      return r.fulfill({status:302,headers:{location:callback.href}});
    }
    const form=new URLSearchParams(req.postData());
    if(url.pathname.endsWith('/revoke')){
      seen.revoked.push(form);
      if(seen.silent) return;
      return r.fulfill({status:200,headers:cors,body:''});
    }
    seen.grants.push(form);
    if(form.get('grant_type')==='refresh_token' && seen.hold) await seen.hold;
    return json(r,auth.grant({nonce:seen.urls.at(-1).get('nonce')},{expires_in:seen.expire ? 1 : 3600}));
  });
  await context.route('https://api.openai.com/**',async r=>{
    if(r.request().method()==='OPTIONS') return r.fulfill({status:204,headers:cors});
    if(r.request().url().endsWith('/models')) return json(r,models);
    const body=r.request().postDataJSON();
    seen.requests.push(body);
    if(seen.refuse) return r.fulfill({status:401,headers:{...cors,'access-control-expose-headers':'x-request-id','x-request-id':'req_test'},
      json:{error:{code:'subscription_sharing_invalid_user'}}});
    if(seen.limit) return json(r,{error:{code:'subscription_sharing_usage_limit_exceeded'}},429);
    return r.fulfill({contentType:'text/event-stream',headers:cors,body:stream(body.text?JSON.stringify(estimate):seen.replies?.shift()||'Add a serving of beans to your lunch.')});
  });
  await context.route('https://api.anthropic.com/**',async r=>{
    if(r.request().method()==='OPTIONS') return r.fulfill({status:204,headers:{...cors,'access-control-allow-headers':'*'}});
    const body=r.request().postDataJSON();
    seen.anthropic.push(body);
    const msg={id:'test',role:'assistant',type:'message',content:[],usage:{input_tokens:0,output_tokens:1},model:body.model,stop_reason:null};
    if(!body.stream) return json(r,msg);
    const events=[{type:'message_start',message:msg},{type:'content_block_start',index:0,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Try lentils too.'}},{type:'content_block_stop',index:0},
      {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:4}},{type:'message_stop'}];
    return r.fulfill({headers:cors,contentType:'text/event-stream',body:events.map(x=>'event: '+x.type+'\ndata: '+JSON.stringify(x)+'\n\n').join('')});
  });
  return seen;
}

test.use({allowedConsoleErrors:[/status of (429|401|500)/]});
for (const theme of ['dark','light']) test('ChatGPT sign-in, coach, meal, provider change, limit and sign-out · '+theme,async({page,context},info)=>{
  const phone=info.project.name==='phone', size=phone?'360x780':'1280x860';
  await page.setViewportSize(phone?{width:360,height:780}:{width:1280,height:860});
  const shot=async label=>{
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(process.env.KINETIC_PLAN_SHOTS) {
      await expect(page.locator('#toast')).toBeHidden({timeout:10000});
      await page.screenshot({path:path.join(process.env.KINETIC_PLAN_SHOTS,size+'-'+theme+'-'+label+'.png'),animations:'disabled',scale:'css'});
    }
  };
  const fake=await service(context);
  await openApp(page,{journal:{profile:{theme}},hash:'#coach'});
  const form=page.locator('#coach-settings-form');
  await expect(form).toBeVisible();
  await shot('settings');
  await form.getByLabel(/ChatGPT \(Plus/).check();
  await shot('signed-out');
  await form.getByText('Continue with ChatGPT').click();
  await page.getByRole('button',{name:'Got it'}).click();
  expect(fake.urls[0].get('client_id')).toBe('dynamic_agent_client');
  expect(fake.urls[0].get('agent_name_hint')).toBe('Kinetic');
  expect(fake.urls[0].get('code_challenge')).toBe(digest(fake.grants[0].get('code_verifier')));
  expect(fake.grants[0].get('client_id')).toBe(client);
  expect(fake.grants[0].get('redirect_uri')).toBe(fake.urls[0].get('redirect_uri'));
  await expect(form.getByLabel('Meal estimate model')).toHaveValue('gpt-test-mini');
  await expect(form.getByLabel('Meal estimate effort')).toHaveValue('high');
  await expect(form.getByLabel('Model',{exact:true}).locator('option')).toHaveText(['GPT Test','GPT Test mini']);
  await shot('signed-in');
  await submit(page);
  await expect(page.locator('#coach-form')).toContainText('Using ChatGPT plan');
  await send(page,'What could I add to lunch?');
  await expect(page.locator('.coach-reply')).toHaveText(/serving of beans/);
  await expect(page.locator('.coach-meta')).not.toContainText('$');
  await shot('composer');
  expect(fake.requests[0].input.some(x=>x.role==='developer')).toBe(true);
  await go(page,'calories');
  await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
  const d=page.locator('#modal');
  await d.getByLabel('What did you eat?').fill('two eggs');
  await d.getByRole('button',{name:'Estimate',exact:true}).click();
  await expect(d.locator('.meal-ai-kcal')).toContainText('155');
  expect(fake.requests.at(-1)).toMatchObject({model:'gpt-test-mini',reasoning:{effort:'high'},tools:[{type:'web_search'}],text:{format:{type:'json_schema',strict:true}}});
  expect(fake.requests.at(-1).input).toHaveLength(1);
  await d.locator('[data-close]').first().click();
  await go(page,'coach');
  await settings(page);
  await form.getByLabel('Anthropic API key').check();
  await form.getByLabel('API key',{exact:true}).fill('sk-ant-'+'a'.repeat(40));
  await submit(page);
  await send(page,'Any alternatives?');
  await expect(page.locator('.coach-reply').last()).toContainText('lentils');
  expect(JSON.stringify(fake.anthropic.at(-1).messages)).toContain('serving of beans');
  await settings(page);
  await form.getByLabel(/ChatGPT \(Plus/).check();
  await submit(page);
  fake.limit=true;
  await send(page,'What else?');
  const alert=page.locator('.coach-error');
  await expect(alert).toContainText('usage limit reached');
  await expect(alert.getByRole('link')).toHaveAttribute('href','https://chatgpt.com/settings/usage');
  await shot('limit');
  expect(JSON.stringify(fake.requests.at(-1).input)).toContain('lentils');
  const count=fake.requests.length,again=alert.getByRole('button',{name:'Try again'});
  await again.click();
  await expect(again).toBeVisible();
  expect(fake.requests,'the message goes out again').toHaveLength(count+1);
  // The limit has ended at OpenAI: the next try works, after a reload too.
  await page.reload();
  fake.limit=false;
  await send(page,'What else?');
  await expect(page.locator('.coach-reply').last()).toContainText('serving of beans');
  await expect(alert).toHaveCount(0);
  await settings(page);
  await form.getByText('Test connection').click();
  await expect(form.getByText('Sign out')).toBeEnabled();
  await form.getByText('Sign out').click();
  await expect(form.getByText('Continue with ChatGPT')).toBeEnabled();
  expect(fake.files.size).toBe(0);
  expect(fake.revoked[0].get('token')).toBe('fake-refresh-1');
  await form.getByText('Continue with ChatGPT').click();
  await expect(form.getByText('Sign out')).toBeEnabled();
  expect(fake.urls[1].get('client_id')).toBe(client);
  expect(fake.urls[1].has('agent_name_hint')).toBe(false);
  expect(fake.urls[1].get('ext_agent_host_id')).toBe(fake.urls[0].get('ext_agent_host_id'));
  await expect(d).not.toBeVisible();
  expect(JSON.stringify(await storedJournal(page))).not.toContain('fake-access');
  await form.getByText('Remove key and chats').click();
  await d.locator('[type=submit]').click();
  await expect(form.getByLabel('Anthropic API key')).toBeChecked();
  expect(fake.files.size).toBe(0);
  await expect.poll(()=>fake.revoked.length).toBe(2);
  expect(fake.revoked[1].get('token')).toBe('fake-refresh-2');
});

// The coach's change cards and its lookups are plain text in the reply, so they work on a ChatGPT plan as they do on Claude.
test('on a ChatGPT plan a proposed change is saved only when approved, and a lookup is answered by the app',async({page,context})=>{
  const fake=await service(context),day=new Date(Date.now()-864e5).toLocaleDateString('en-CA');
  const block=(type,o)=>'```kinetic-'+type+'\n'+JSON.stringify(o)+'\n```';
  await openApp(page,{journal:{calories:[{id:'lunch001-aaaa',date:day,kcal:820,protein:40,description:'Chicken wrap',meal:'lunch'}],calorieDays:[day]},hash:'#coach'});
  await page.getByLabel(/ChatGPT \(Plus/).check();
  await page.getByText('Continue with ChatGPT').click();
  await page.getByRole('button',{name:'Got it'}).click();
  await submit(page);
  fake.replies=[
    'Checking older records.\n\n'+block('lookup',{requests:[{what:'food',from:day,to:day}]}),
    'One fix.\n\n'+block('changes',{title:'Yesterday',changes:[{type:'food-edit',id:'lunch001',kcal:650,why:'You said it was 650 kcal.'}]})
  ];
  const before=fake.requests.length;
  await send(page,'My lunch yesterday was 650 kcal');
  const row=page.locator('.coach-change');
  await expect(row).toHaveCount(1);
  expect(fake.requests.length-before,'the lookup was answered and the coach continued').toBe(2);
  expect(JSON.stringify(fake.requests.at(-1).input)).toContain('Records looked up by the Kinetic app');
  expect((await storedJournal(page)).calories[0].kcal,'nothing is written by the reply').toBe(820);
  await row.getByRole('button',{name:'Approve: Chicken wrap'}).click();
  await expect(row.locator('.coach-done')).toHaveText('Applied');
  expect((await storedJournal(page)).calories[0].kcal).toBe(650);
  await row.getByRole('button',{name:/^Undo/}).click();
  await expect.poll(async()=>(await storedJournal(page)).calories[0].kcal).toBe(820);
});
