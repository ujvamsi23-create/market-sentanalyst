'use strict';

function createUpdateGate({jobsIdle, now=Date.now, quietMs=300000}) {
  let lastActivity=now(), active=0, draining=false, generation=0;
  function enter(res) {
    if(draining)return false;
    active++;
    let released=false;
    function release(){
      if(!released){released=true;active--;}
    }
    res.once('finish',release);
    res.once('close',release);
    return true;
  }
  async function prepare() {
    if(draining||active||now()-lastActivity<quietMs)return false;
    draining=true;
    const mine=++generation;
    let idle=false;
    try{
      idle=await jobsIdle();
    }catch{}
    if(mine!==generation)return false;
    if(idle)return true;
    draining=false;
    return false;
  }
  return {enter, prepare, cancel:()=>{generation++;draining=false;}, activity:()=>{lastActivity=now();}, paused:()=>draining};
}
module.exports = {createUpdateGate};
