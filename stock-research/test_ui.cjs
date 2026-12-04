const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'stock-scorer.html'),'utf8'),scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const elements=new Map(),element=()=>({value:'',innerHTML:'',textContent:'',classList:{toggle(){}},addEventListener(){},click(){}});
const requests=[];
const context={console,structuredClone,Intl,Date,Map,Set,Blob,URL,setTimeout,location:{protocol:'http:'},document:{getElementById(id){if(!elements.has(id))elements.set(id,element());return elements.get(id)},querySelectorAll(){return []},addEventListener(){},createElement:element},localStorage:{getItem(){return null},setItem(){}},fetch:async(url,opts)=>{requests.push({url,opts});return {ok:true,json:async()=>url==='/api/status'?{csrfToken:'test-token',job:{running:false,done:0,total:0,message:'Ready',errors:[]}}:url==='/api/dataset'?context.dataset:{ok:true}}}};
vm.createContext(context);const run=s=>vm.runInContext(s,context);
(async()=>{
  scripts.forEach((source,index)=>new vm.Script(source,{filename:'script-'+index}));
  run(scripts[0]);
  context.dataset=run('structuredClone(SAMPLE)');
  run(scripts[1]);
  await run('connection');
  assert.match(elements.get('serviceState').textContent,/ready/);
  assert.match(elements.get('quotesBody').innerHTML,/No quotes/);
  await run("requestAPI('/api/stop',{})");
  assert.equal(requests.at(-1).opts.headers['X-Research-Token'],'test-token');
  assert.equal(requests.at(-1).opts.method,'POST');
  context.location.protocol='file:';
  await assert.rejects(()=>run("requestAPI('/api/status')"),/desktop connection/);
  context.location.protocol='http:';
  context.fetch=async()=>({ok:false,json:async()=>({error:'Provider offline'})});
  await assert.rejects(()=>run("requestAPI('/api/diagnose')"),/Provider offline/);

  const ticker='WSTCSTPAPR';
  const source='https://www.screener.in/company/WSTCSTPAPR/consolidated/';
  const company={symbol:ticker,name:'West Coast Paper Mills Ltd',source,capturedAt:'2026-12-04',marketCapCr:4200,
    financials:Array.from({length:9},(_,index)=>({year:2018+index,sales:100+index*16,pat:40+index*5,opm:22,roce:17,tax:20+index,dividend:2+index,price:null})),
    providerErrors:['Historical prices unavailable']};
  let count=0;
  context.fetch=async(url, options)=>{
    count++;
    assert.equal(url,'/api/score');
    assert.equal(options.headers['X-Research-Token'],'test-token');
    assert.deepEqual(JSON.parse(options.body),{symbol:ticker});
    return {ok:true,json:async()=>({company,asOf:'2026-12-04'})};
  };
  elements.get('growthCompany').value=ticker;
  elements.get('trendCompany').value=ticker;
  elements.get('period').value='10';
  await Promise.all([elements.get('scoreGrowth').onclick(),elements.get('scoreTrend').onclick()]);
  assert.equal(count,1);
  assert.equal(run("data.companies.find(company=>company.symbol==='WSTCSTPAPR').financials.length"),9);
  assert.match(elements.get('growthResult').innerHTML,/West Coast Paper Mills Ltd/);
  assert.match(elements.get('growthResult').innerHTML,/2026/);
  assert.ok(elements.get('growthResult').innerHTML.includes(`href="${source}"`));
  assert.match(elements.get('trendResult').innerHTML,/Missing values for 2018/);
  assert.match(elements.get('message').textContent,/Historical prices unavailable/);
  context.fetch=async()=>({ok:false,json:async()=>({error:'Provider offline'})});
  await elements.get('scoreGrowth').onclick();
  assert.match(elements.get('growthResult').innerHTML,/West Coast Paper Mills Ltd/);
  assert.match(elements.get('message').textContent,/Showing saved financials/);
  elements.get('growthCompany').value='NOANNUAL';
  await elements.get('scoreGrowth').onclick();
  assert.match(elements.get('growthResult').textContent,/No annual financials available for NOANNUAL/);
  console.log('Connected scorer click, shared fetch, source evidence, and offline fallback checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
