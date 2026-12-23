'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAutonomousDesk}=require('../autonomous-agents.cjs');
const {createBoundedSources}=require('../bounded-sources.cjs');

test('morning brief returns coverage when public sources never finish',async()=>{
 const stalled=()=>new Promise(()=>{});
 const desk=createAutonomousDesk({sourceTimeoutMs:20,nseInsights:{insights:stalled},marketContext:{indices:stalled},shortlistFn:stalled,usMarket:{indices:stalled}});
 const started=Date.now();
 const report=await desk.getMorningBrief({withAI:false});
 assert.ok(Date.now()-started<1000);
 assert.equal(report.plan.actions.length,4);
 assert.equal(report.plan.niftySpot,null);
 assert.equal(report.coverage.nse.pending,true);
 assert.equal(report.coverage.nse.available,false);
});

test('bounded sources deduplicate hung reads and retain the last observation',async()=>{
 const sources=createBoundedSources({timeoutMs:10});
 assert.deepEqual(await sources.read('quote',async()=>({price:100})),{price:100});
 let calls=0,resolve;
 const stalled=()=>{calls++;return new Promise(r=>{resolve=r;});};
 const result=await Promise.all([sources.read('quote',stalled),sources.read('quote',stalled)]);
 assert.equal(calls,1);
 assert.equal(result[0].price,100);
 resolve({price:105});await new Promise(r=>setImmediate(r));
 assert.equal(sources.status().quote.pending,false);
 assert.equal((await sources.read('quote',stalled)).price,105);
});
