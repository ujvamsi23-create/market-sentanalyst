'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {select}=require('./release.cjs');
const {windowRows,extent}=require('../market-desk/public/charts.js');
const {expiry}=require('../market-desk/public/analytics.js');
test('Price periods and expiry lines use recorded dates and exact strike knees',()=>{
  const rows=[{date:'2026-09-01',close:150},{date:'2026-11-01',close:154},{date:'2026-11-26',close:158}];
  assert.equal(windowRows(rows,30).length,2);assert.equal(windowRows(rows,0).length,3);
  assert.ok(extent([100,100]).high>100);
  const legs=[{type:'call',side:'buy',strike:103,premium:3,qty:1}];
  const data=expiry(legs,100,1).chart;
  assert.ok(data.some(p=>p.spot===103&&p.pnl===-3));assert.ok(data.some(p=>p.spot===106&&p.pnl===0));
});
test('Local Git origin handles healthy upgrades, bad releases, rollbacks, edits, rewrites and outage',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'desk-updates-')),publisher=path.join(tmp,'publisher'),repo=path.join(tmp,'client'),cache=path.join(tmp,'cache');
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150}));
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  fs.mkdirSync(publisher);git(publisher,'init','-b','main');git(publisher,'config','user.email','test@example.invalid');git(publisher,'config','user.name','Release tests');
  fs.mkdirSync(path.join(publisher,'market-desk'));
  function commit(value){
    fs.writeFileSync(path.join(publisher,'market-desk','start.cjs'),value);
    git(publisher,'add','.');git(publisher,'commit','-qm',value);git(publisher,'bundle','create',path.join(tmp,'origin.bundle'),'HEAD','refs/heads/main');return git(publisher,'rev-parse','HEAD');
  }
  const first=commit('first');git(tmp,'clone',path.join(tmp,'origin.bundle'),repo);
  const check=dir=>{if(fs.readFileSync(path.join(dir,'market-desk','start.cjs'),'utf8')==='bad')throw Error('bad candidate');};
  const run=rollback=>select({repo,cache,mode:'sqlite',verify:check,log:()=>{},rollback}).sha;
  const {createReleaseMonitor}=require('../market-desk/release-status.cjs');
  let time=0;
  const notes={version:'1.0.0',highlights:['Original release']};
  const monitor=createReleaseMonitor({cwd:repo,revision:first,now:()=>time,notes});
  assert.equal((await monitor()).state,'current');
  fs.writeFileSync(path.join(publisher,'market-desk','package.json'),JSON.stringify({version:'1.1.0'}));
  fs.writeFileSync(path.join(publisher,'market-desk','release-notes.json'),JSON.stringify({version:'1.1.0',highlights:['Charts and citations']}));
  assert.equal(run(),first);const second=commit('second');time+=300001;
  const notification=await monitor();
  assert.equal(notification.state,'available');assert.equal(notification.current.revision,first);
  assert.equal(notification.latest.revision,second);assert.deepEqual(notification.latest.highlights,['Charts and citations']);
  assert.equal(git(repo,'rev-parse','HEAD'),first);assert.equal(run(),second);
  commit('bad');assert.equal(run(),second);const third=commit('third');assert.equal(run(),third);
  assert.equal(run(true),second);assert.equal(run(),second);
  const fourth=commit('fourth');fs.writeFileSync(path.join(repo,'market-desk','start.cjs'),'local edit');assert.equal(run(),second);
  fs.writeFileSync(path.join(repo,'market-desk','start.cjs'),'first');assert.equal(run(),fourth);
  git(publisher,'checkout','--orphan','rewritten');git(publisher,'branch','-D','main');git(publisher,'branch','-m','main');commit('other history');
  assert.equal(run(),fourth);git(repo,'remote','set-url','origin',path.join(tmp,'missing'));assert.equal(run(),fourth);
});
