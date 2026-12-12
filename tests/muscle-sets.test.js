// Sets per muscle are counted one way on every page: 1 for an exercise's main muscles, half for muscles that assist.
import test from 'node:test';
import assert from 'node:assert/strict';
import {muscleStats} from '../dist/science.js';
import {muscleSets,volumeBars} from '../dist/progress.js';
import {muscleLoad} from '../dist/figure.js';
import {exercises,groups} from '../dist/data.js';
import {initialState,TODAY} from '../dist/store.js';

const set=(i,extra={})=>({id:'s'+i,done:true,warmup:false,load:60,reps:8,duration:0,distance:0,rir:2,rpe:null,...extra});
const day=TODAY(),sessions=[{id:'a',name:'Push',date:day,exercises:[{id:'i',exerciseId:'bench-press',sets:[set(1),set(2),set(3),set(4,{warmup:true}),set(5,{done:false})]}]}];

test('the atlas, Progress, the figure and the bars show the same number',()=>{
 const stats=muscleStats(sessions,exercises,groups,day,7),load=muscleLoad([{exerciseId:'bench-press',sets:3}]),bars=volumeBars({...initialState(),sessions},7);
 for(const [id,want] of [['chest',3],['triceps',1.5],['front-delts',1.5],['quads',0]]){
  assert.equal(stats[id].sets,want,id);assert.equal(muscleSets(sessions,id,day,day),want,id);assert.equal(load[id]||0,want,id);
  // A muscle with no sets has no bar.
  if(!want)assert.doesNotMatch(bars,new RegExp('atlas-group:'+id+'"'),id);else assert.match(bars,new RegExp('atlas-group:'+id+'"[^]*?class="mono">'+String(want).replace('.','\\.')+'<'),id);
 }
});

test('the bars offer to start a workout when the week has no sets',()=>{
 assert.match(volumeBars(initialState()),/No sets logged this week[^]*start-workout/);
});
