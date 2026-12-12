// First run: setup on a fresh journal, skipping it, and starting the recommended program from Plan.
import {test,expect,openApp,ready,storedJournal,PREFS_KEY} from './fixtures.js';

test('first-run setup saves choices, starts the recommended program and lands on Today',async({page})=>{
 await page.goto('/');
 const setup=page.locator('#modal');
 await expect(setup.getByRole('heading',{name:'Set up Kinetic'})).toBeVisible();
 await expect(setup.getByText('Step 1 of 4 · Units')).toBeVisible();
 await setup.getByRole('radio',{name:/^Imperial/}).check();
 await setup.getByRole('button',{name:'Next'}).click();

 await expect(setup.getByText('Step 2 of 4 · Equipment')).toBeVisible();
 // Bodyweight is always included and cannot be unticked.
 await expect(setup.getByRole('checkbox',{name:'Bodyweight'})).toBeDisabled();
 await setup.getByRole('checkbox',{name:'Barbell'}).check();
 await setup.getByRole('button',{name:'Next'}).click();

 await expect(setup.getByText('Step 3 of 4 · Training days')).toBeVisible();
 await setup.getByRole('radiogroup',{name:'Training days per week'}).getByRole('radio',{name:'4',exact:true}).check();
 await setup.getByRole('button',{name:'Next'}).click();

 await expect(setup.getByText('Step 4 of 4 · Your program')).toBeVisible();
 const heading=setup.getByRole('heading',{name:/^We recommend /});
 await expect(heading).toBeVisible();
 const programName=(await heading.textContent()).replace('We recommend ','');
 await setup.getByRole('button',{name:'Start this program'}).click();

 await expect(setup).toHaveJSProperty('open',false);
 await expect(page).toHaveTitle('Kinetic · Today');
 await expect(page.locator('#main [data-action="program-workout"]')).toBeVisible();

 const saved=await storedJournal(page);
 expect(saved.profile).toMatchObject({units:'imperial',days:4});
 expect(saved.profile.equipment).toEqual(expect.arrayContaining(['bodyweight','barbell']));
 expect(saved.program).toMatchObject({next:0,completed:0});

 // The program survives a reload, and setup does not come back.
 await page.reload();
 await ready(page);
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 await page.evaluate(()=>{location.hash='plan'});
 await expect(page.getByText('Your program',{exact:true})).toBeVisible();
 await expect(page.locator('#main .program h2')).toHaveText(programName);
});

test('skipping setup closes it for good and leaves the journal empty',async({page})=>{
 await page.goto('/');
 const setup=page.locator('#modal');
 await expect(setup.getByRole('heading',{name:'Set up Kinetic'})).toBeVisible();
 await setup.getByRole('button',{name:'Skip setup'}).click();
 await expect(setup).toHaveJSProperty('open',false);
 await expect(page.locator('#main h1')).toHaveText('Today');
 // Focus returns to the page, not to the top of the document.
 await expect(page.locator('#main')).toBeFocused();
 expect(JSON.parse(await page.evaluate(k=>localStorage.getItem(k),PREFS_KEY)).tourSeen).toBe(true);

 await page.reload();
 await ready(page);
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 // Nothing was saved: the journal is still the untouched initial state (or not written at all).
 const saved=await storedJournal(page);
 expect(saved?.program??null).toBeNull();
});

test('closing setup with Escape dismisses it',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Set up Kinetic'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 await expect(page.locator('#main h1')).toHaveText('Today');
});

test('a returning device with records gets the welcome tour instead of setup',async({page})=>{
 await openApp(page,{journal:{weights:[{id:'w1',date:new Date().toLocaleDateString('en-CA'),kg:70,note:''}]},prefs:{tourSeen:false}});
 const tour=page.locator('#modal');
 await expect(tour.getByRole('heading',{name:'Welcome tour'})).toBeVisible();
 await tour.getByRole('button',{name:'Next'}).click();
 await expect(tour.getByRole('heading',{name:'Today',level:3})).toBeVisible();
 await tour.getByRole('button',{name:'Back'}).click();
 await tour.getByRole('button',{name:'Skip'}).click();
 await expect(tour).toHaveJSProperty('open',false);
});

test('Plan starts the recommended program',async({page})=>{
 await openApp(page,{hash:'#plan'});
 const card=page.locator('#main .program');
 await expect(card.getByText('Recommended program')).toBeVisible();
 const name=await card.locator('h2').first().textContent();
 await card.getByRole('button',{name:'Start this program'}).click();
 await expect(card.getByText('Your program',{exact:true})).toBeVisible();
 await expect(card.locator('h2').first()).toHaveText(name);
 await expect(card.getByText(/Week 1 · session 1 of \d/)).toBeVisible();

 // Starting the first session loads its exercises into a workout.
 await card.locator('[data-action="program-workout"]').click();
 await expect(page).toHaveTitle('Kinetic · Training');
 await expect(page.locator('#main h1')).toHaveText('Workout');
 await expect(page.locator('[data-exercise-editor]').first()).toBeVisible();
 expect((await storedJournal(page)).draft.program).toMatchObject({day:0});
});

test('closing setup part-way keeps the answers already given',async({page})=>{
 await page.goto('/');
 const setup=page.locator('#modal');
 await expect(setup.getByText('Step 1 of 4 · Units')).toBeVisible();
 // Closed before any answer: setup is offered again next time.
 await page.keyboard.press('Escape');
 await expect(setup).toHaveJSProperty('open',false);
 expect(JSON.parse(await page.evaluate(k=>localStorage.getItem(k),PREFS_KEY))?.tourSeen).toBeFalsy();
 await page.reload();
 await expect(setup.getByText('Step 1 of 4 · Units')).toBeVisible();
 await setup.getByRole('radio',{name:/^Imperial/}).check();
 await setup.getByRole('button',{name:'Next'}).click();
 await setup.getByRole('checkbox',{name:'Barbell'}).check();
 await setup.getByRole('button',{name:'Next'}).click();
 await expect(setup.getByText('Step 3 of 4 · Training days')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(setup).toHaveJSProperty('open',false);
 const saved=await storedJournal(page);
 expect(saved.profile.units).toBe('imperial');
 expect(saved.profile.equipment).toEqual(expect.arrayContaining(['bodyweight','barbell']));
});

// On a touch screen the sheet opens with the focus on its title, with no ring; with a keyboard it is on the first choice. Never the X.
test('setup opens with the focus on its title on a phone and on the chosen unit on desktop',async({page,isMobile})=>{
 await page.goto('/');
 const setup=page.locator('#modal');
 await expect(setup.getByRole('heading',{name:'Set up Kinetic'})).toBeVisible();
 await expect(isMobile?setup.locator('#modal-title'):setup.locator('input[name=setup-units]:checked')).toBeFocused();
 if(isMobile)await expect(setup.locator('#modal-title')).toHaveCSS('outline-style','none');
});
