// Charts drawn by ui.js.
import test from 'node:test';
import {chart} from '../dist/ui.js';
import assert from 'node:assert/strict';

test('Bar charts keep the first and last bars inside the plot',()=>{
 const svg=chart([{date:'2026-12-01',value:1800},{date:'2026-12-04',value:1500},{date:'2026-12-07',value:900}],{unit:'ml',bars:true});
 const xs=[...svg.matchAll(/<rect class="bar[^"]*" x="([\d.]+)"[^>]* width="([\d.]+)"/g)].map(m=>[Number(m[1]),Number(m[2])]);
 const left=Number(svg.match(/<line[^>]*x1="([\d.]+)"/)?.[1]??52),right=640-20;
 assert.equal(xs.length,3);
 assert.ok(xs[0][0]>=left-0.01,`first bar starts at ${xs[0][0]}, plot at ${left}`);
 assert.ok(xs[2][0]+xs[2][1]<=right+0.01,`last bar ends at ${xs[2][0]+xs[2][1]}, plot at ${right}`);
});

test('Inspectable weight and calorie charts expose secondary readings and completion status',()=>{
 const html=chart([{date:'2026-10-01',value:80.5}],{secondary:[{date:'2026-10-01',value:81}],unit:'kg',seriesLabel:'7-day mean'});
 assert.ok(html.includes('Raw reading'));assert.ok(html.includes('<td>81</td>'));assert.ok(html.includes('data-chart-tip'));
 const calorie=chart([{date:'2026-10-01',value:700,complete:false},{date:'2026-10-02',value:2000,complete:true}],{unit:'kcal',bars:true});
 assert.ok(calorie.includes('<td>Partial</td>'));assert.ok(calorie.includes('<td>Complete</td>'));
});

test('a chart’s end dates follow every series, so a projection past the data gets its own date',async()=>{
 const {chart}=await import('../dist/ui.js');
 const svg=chart([{date:'2026-12-01',value:80},{date:'2026-12-08',value:79}],{secondary:[{date:'2026-12-08',value:79},{date:'2026-12-30',value:77}]});
 // Readable dates; the year shows only once the chart is outside the current year.
 assert.match(svg,/from Dec 1(, 2026)? to Dec 30(, 2026)?\./);
 assert.doesNotMatch(svg,/<td>2026-/);
 assert.match(svg,/text-anchor="end">Dec 30</);
});

test('a chart can format its values, as the pace chart does with m:ss',async()=>{
 const {chart}=await import('../dist/ui.js'),{pace}=await import('../dist/journal.js');
 const svg=chart([{date:'2026-12-01',value:5.4},{date:'2026-12-08',value:5.2}],{format:pace});
 assert.match(svg,/Dec 1(, 2026)?: 5:24/);
 assert.match(svg,/<td>5:24<\/td>/);
});
