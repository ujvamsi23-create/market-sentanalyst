'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createTracking,extract}=require('../passive-tracking.cjs');

const fund='Baroda BNP Paribas Nifty 50 Index Fund';
const row={kind:'Index fund',name:fund+' Direct Plan Growth Option',plan:'Direct',amc:'Baroda BNP Paribas Mutual Fund'};
const error={Scheme_Name:fund,RegularPercent:.31,DirectPercent:.12,date:'08-dec-2026',mfId:'4'};
const difference={Scheme_Name:fund,Y1_R:-.57,Y1_D:-.23,Y3_D:0,date:'01-Nov-2026',mfId:'4'};

test('AMFI tracking retains published month, dates and signed exact-plan differences',()=>{
  const direct=extract(row,[error],[difference]);
  assert.deepEqual(direct.trackingError,{value:.12,asOf:'2026-12-08'});
  assert.deepEqual(direct.trackingDifference,{asOf:'2026-11-01',periods:[{label:'1Y',value:-.23},{label:'3Y',value:0}]});
  assert.equal(extract({...row,plan:'Regular'},[error],[difference]).trackingError.value,.31);
  assert.equal(extract({...row,plan:'Regular'},[error],[difference]).trackingDifference.periods[0].value,-.57);
});

test('unknown observations, duplicate scheme names, wrong plans and invalid dates remain absent',()=>{
  assert.equal(extract(row,[{...error,DirectPercent:null}],[{...difference,Y1_D:null,Y3_D:null}]).trackingError,null);
  assert.equal(extract(row,[error,error],[]).trackingError,null);
  assert.equal(extract(row,[{...error,date:'31-Nov-2026'}],[]).trackingError,null);
  assert.equal(extract(row,[],[{...difference,date:'29-Feb-2026'}]).trackingDifference,null);
  assert.equal(extract({...row,name:'Unmapped scheme'},[error],[difference]).trackingDifference,null);
});

test('latest successful fund-house publications survive an outage and reject wrongly keyed rows',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'passive-tracking-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const bootstrap='5:'+JSON.stringify(['$','$L19',null,{initialMutualFunds:[{mfId:'4',mfName:row.amc}],initialMonthOptions:[{Month_Date:'01-Nov-2026'}]}]);
  const request=async url=>({ok:true,text:async()=>`<script>self.__next_f.push(${JSON.stringify([1,bootstrap])})</script>`,
    json:async()=>({data:url.includes('tracking-difference')?[difference]:[{...error,mfId:'7'},error]})});
  const current=await createTracking({root,request}).find(row,'2026-12-08');
  assert.equal(current.trackingError.value,.12);
  const cached=await createTracking({root,request:async()=>{throw Error('offline');}}).find(row,'2026-12-09');
  assert.deepEqual(cached,current);
});
