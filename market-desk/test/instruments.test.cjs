'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createDirectory}=require('../instruments.cjs');
const {assess}=require('../patterns.cjs');
const {regression,indicators,trendline}=require('../public/equity-chart.js');
const {metrics}=require('../public/analytics.js');
test('AMFI filters combine plan, payout and scheme words and paginate all matches',()=>{
  const directory=createDirectory();
  const all=directory.find({kind:'fund',q:'Kotak banking'});
  const only=directory.find({kind:'fund',q:'banking kotak',plan:'Direct',option:'Growth'});
  assert.ok(all.total>only.total&&only.total>0);
  assert.ok(only.items.every(r=>r.plan==='Direct'&&r.option==='Growth'));
  assert.ok(only.items.some(r=>r.code==='151384'));
  assert.equal(only.facets.plan.find(r=>r.value==='Direct').count,only.total);
  assert.ok(only.facets.category.every(r=>r.count>0));
  assert.equal(only.facets.category.reduce((sum,r)=>sum+r.count,0),only.total);
  assert.deepEqual(only.facets.amc.map(r=>r.value),['Kotak Mahindra Mutual Fund']);
  const category=only.items[0].category;
  const restricted=directory.find({kind:'fund',q:'banking kotak',plan:'Direct',option:'Growth',category,amc:only.items[0].amc});
  assert.ok(restricted.total>0&&restricted.items.every(r=>r.category===category&&r.amc===only.items[0].amc));
  assert.equal(restricted.facets.category.find(r=>r.value===category).count,restricted.total);
  const amc=directory.find({kind:'fund',q:'Kotak'});
  const next=directory.find({kind:'fund',q:'Kotak',offset:amc.next});
  assert.ok(amc.next&&next.items.length>0&&!next.items.some(r=>amc.items.some(a=>a.code===r.code)));
  assert.equal(directory.find({kind:'stock',q:'tata consultancy'}).items[0].code,'TCS');
  assert.equal(directory.find({kind:'stock',q:'TCS'}).items[0].code,'TCS');
});
test('chart indicators match Wilder RSI and the regression fits closes in session order',()=>{
  const bars=Array.from({length:60},(_,i)=>({close:100+i+Math.sin(i)*4}));
  const chart=indicators(bars);
  assert.equal(chart[13].rsi,null);
  assert.equal(chart.at(-1).rsi,metrics(bars).rsi);
  assert.ok(Math.abs(chart.at(-1).sma50-metrics(bars).sma50)<1e-10);
  const fit=regression(Array.from({length:10},(_,i)=>({close:50+i*3})));
  assert.equal(fit.slope,3);assert.equal(fit.r2,1);assert.equal(fit.deviation,0);
});
test('two-date trendlines follow trading sessions and require distinct visible dates',()=>{
  const rows=[{date:'2026-11-20',close:100},{date:'2026-11-23',close:104},{date:'2026-11-24',close:106}];
  const dates=[rows[2].date,rows[0].date];
  assert.deepEqual(trendline(rows,dates),{start:0,end:2,from:rows[0],to:rows[2],slope:3});
  assert.equal(trendline(rows,[dates[0],dates[0]]),null);
  assert.equal(trendline(rows,[dates[0],'2026-11-21']),null);
});
test('the scan requires current coverage and counts breakouts with volume separately',()=>{
  const dates=Array.from({length:31},(_,i)=>new Date(Date.UTC(2026,9,23+i))).filter(d=>d.getUTCDay()>0&&d.getUTCDay()<6).map(d=>d.toISOString().slice(0,10)).slice(-21);
  const data=dates.map(date=>[date,100,103,96,101,1000]);
  data[19]=[data[19][0],100,102,99,101,1000];
  data[20]=[data[20][0],103,106,102,105,1600];
  const archive={through:data.at(-1)[0],expectedSessions:dates,sessions:dates,histories:{TCS:data,INFY:data.slice(1)}};
  const current=assess(archive,data.at(-1)[0],Date.parse('2026-11-22T08:00:00+05:30'));
  assert.equal(current.assessed,1);assert.equal(current.triggered,1);assert.equal(current.breakouts,1);assert.equal(current.volumeConfirmed,1);
  assert.deepEqual(current.models.map(m=>m.count),[1,1,1]);
  assert.equal(assess({...archive,sessions:dates.slice(1)},archive.through,Date.now()).complete,false);
  const stale=assess(archive,'2026-11-24',Date.now());
  assert.equal(stale.complete,false);assert.equal(stale.assessed,0);assert.equal(stale.items.length,0);
});

test('Fund screener intersects numeric bounds, exact fund houses, coverage and search without changing category ranks',()=>{
  const {combine,matches,houseNames,delta}=require('../public/fund-filter.js');
  const row=(code,amc,metrics,extra={})=>({code,name:amc+' Mid Cap Direct Growth',amc,metrics,navDate:'2026-12-04',categoryReturn:10,...extra});
  const a=row('120403','Invesco Mutual Fund',{return3y:15,aum:601,ter:.8});
  const b=row('131666','Other Mutual Fund',{return3y:14,aum:700,ter:.9});
  const c=row('123456','Invesco Mutual Fund',{return3y:null,aum:990,ter:.5},{status:'unverified'});
  const d=row('125555','Invesco Mutual Fund',{return3y:13,aum:680,ter:1.2});
  const list=combine([{name:'Mid Cap',ranked:[a,b],others:[c]},{name:'Flexi Cap',ranked:[d],others:[]}]);
  assert.deepEqual(houseNames(list),['Invesco Mutual Fund','Other Mutual Fund']);
  assert.deepEqual(list.map(r=>r.rank),[1,2,undefined,1]);
  assert.equal(list[0].next.code,'131666');
  const criteria={query:'Direct 120403',coverage:'ranked',amc:'Invesco Mutual Fund',minAum:'601',minReturn:'15',maxTer:'.8'};
  assert.deepEqual(list.filter(r=>matches(r,criteria)).map(r=>r.code),['120403']);
  assert.equal(matches(c,{coverage:'unverified',minReturn:'0'}),false);
  assert.equal(matches(c,{coverage:'unverified',maxTer:'.5'}),true);
  assert.equal(matches(a,{...criteria,minAum:'601.01'}),false);
  assert.equal(matches(d,{...criteria,query:'',minReturn:'',maxTer:'1'}),false);
  assert.equal(delta(a,b,'excess'),-1);
  assert.equal(delta(a,{...b,navDate:'2026-12-03'},'return3y'),null);
  assert.equal(delta(a,c,'return3y'),null);
});

test('Bundled fund directory includes exact Direct Growth codes with dates and no invented ranks or metrics',()=>{
  const {bundledCatalogue}=require('../fund-starter.cjs');
  const data=bundledCatalogue(),mid=data.segments.find(s=>s.name==='Mid Cap');
  assert.ok(data.starter);assert.match(data.asOf,/^\d{4}-\d\d-\d\d$/);
  assert.ok(mid.total>0);assert.equal(mid.covered,0);assert.deepEqual(mid.ranked,[]);
  assert.ok(mid.others.some(row=>row.code==='120403'&&row.name.includes('Invesco')&&row.navDate===null));
  assert.ok(mid.others.every(row=>!Object.keys(row.metrics).length&&row.status==='unverified'));
});
