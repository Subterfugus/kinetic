// The Android home-screen widget: the summary the web app pushes, what the lock lets through, and the native pieces it relies on.
// The bridge itself (pushes after saves, taps on + Water and + Food, Delete all) is covered with a mocked plugin in tests/e2e/widget.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initialState} from '../dist/store.js';
import {widgetSummary,widgetFor,syncWidget,clearWidget,widgetSetting,bindWidget,WIDGET_ACTIONS} from '../dist/widget.js';

const T='2026-12-10',read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
function journal(){const s=initialState();Object.assign(s.profile,{calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000,units:'metric'});
 s.calories=[{id:'a',date:T,kcal:640,protein:42.25,description:'Chicken rice bowl'},{id:'b',date:T,kcal:600.4,description:'No protein noted'},{id:'c',date:'2026-12-09',kcal:900,protein:60,description:'Yesterday'}];
 s.water=[{id:'w1',date:T,ml:250,at:1},{id:'w2',date:T,ml:500,at:2},{id:'w3',date:'2026-12-09',ml:1000,at:0}];return s}

test('the summary holds only today’s totals and targets',()=>{
 assert.deepEqual(widgetSummary(journal(),T),{date:T,locked:false,kcal:1240,kcalTarget:2300,protein:42.3,proteinTarget:140,waterOn:true,water:750,waterTarget:2000,units:'metric'});
 const s=journal();s.profile.units='imperial';s.profile.proteinTarget=null;s.profile.trackWater=false;
 assert.deepEqual(widgetSummary(s,T),{date:T,locked:false,kcal:1240,kcalTarget:2300,protein:42.3,proteinTarget:0,waterOn:false,water:750,waterTarget:0,units:'imperial'},'no water target is sent while tracking is off');
 assert.deepEqual(widgetSummary(s,'2026-12-11'),{...widgetSummary(s,T),date:'2026-12-11',kcal:0,protein:0,water:0},'a new day starts at zero');
});

test('locked: only the date, never a number or a description',()=>{
 for(const s of [widgetSummary(journal(),T,{locked:true}),widgetSummary(null,T)]){assert.deepEqual(s,{date:T,locked:true});assert.doesNotMatch(JSON.stringify(s),/1240|Chicken|640/)}
});

test('the passphrase lock hides the totals unless this device opted in',()=>{
 const prefs={},C=(state,vault)=>({state,vault,prefs});
 assert.equal(widgetFor(C(journal(),null),T).locked,false,'no lock: totals');
 assert.deepEqual(widgetFor(C(journal(),{key:1}),T),{date:T,locked:true},'lock on, unlocked now: still hidden by default');
 assert.deepEqual(widgetFor(C(null,null),T),{date:T,locked:true},'locked screen');
 prefs.widgetLocked=true;
 assert.equal(widgetFor(C(journal(),{key:1}),T).kcal,1240,'opted in: totals while unlocked');
 assert.equal(widgetFor(C(null,null),T),null,'opted in and locked: the widget keeps what it had; nothing new can be read');
});

test('in a browser everything is inert',async()=>{
 assert.equal(globalThis.Capacitor,undefined);
 const C={state:journal(),vault:{key:1},prefs:{}};
 assert.doesNotThrow(()=>{syncWidget(C);bindWidget(C)});await clearWidget();
 assert.equal(widgetSetting(C),'','no opt-in switch outside the Android app');
 assert.deepEqual(WIDGET_ACTIONS,['today','food','water']);
});

test('the app pushes after saves, renders and the locked screen, and clears on Delete all',()=>{
 const app=read('dist/app.js'),settings=read('dist/settings.js');
 assert.match(app,/function announceSave\(\)\{syncWidget\(C\);/);
 assert.match(app,/function renderLocked\(\)\{resetCoach\(\);syncWidget\(C\);/);
 assert.match(app,/refreshFocus\(\);syncWidget\(C\)\}/);
 assert.match(app,/bindWidget\(C\)/);
 assert.match(settings,/await clearWidget\(\);await C\.restore\(initialState\(\),C\.vault\)/);
});

test('Android: the widget is declared, its launch alias is private, and the plugin has the three methods',()=>{
 const manifest=read('android/app/src/main/AndroidManifest.xml'),plugin=read('android/app/src/main/java/io/github/subterfugus/kinetic/KineticNativePlugin.java'),info=read('android/app/src/main/res/xml/kinetic_widget_info.xml');
 assert.match(manifest,/<activity-alias\s+android:name="\.WidgetLaunch"\s+android:exported="false"\s+android:targetActivity="\.MainActivity"/);
 assert.match(manifest,/<receiver\s+android:name="\.KineticWidget"\s+android:exported="false"/);
 assert.match(manifest,/android\.appwidget\.provider/);
 assert.doesNotMatch(manifest,/SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM|RECEIVE_BOOT_COMPLETED/,'no new permissions');
 for(const m of ['updateWidget','clearWidget','takeWidgetAction'])assert.match(plugin,new RegExp('@PluginMethod\\s+public void '+m+'\\('));
 assert.match(plugin,/WidgetActions\.accept\(/,'only the alias may hand over an action');
 assert.match(info,/android:targetCellWidth="4"/);assert.match(info,/android:minResizeWidth="100dp"/);assert.match(info,/android:updatePeriodMillis="0"/);
 assert.match(read('.github/workflows/android.yml'),/testReleaseUnitTest assembleRelease/,'CI runs the widget’s JVM tests');
});
