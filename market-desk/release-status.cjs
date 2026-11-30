'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const run=promisify(execFile);
const publishedNotes=require('./release-notes.json');
const version=require('./package.json').version;
const installed={version,highlights:publishedNotes.version===version?publishedNotes.highlights:[]};

function createReleaseMonitor({cwd=path.resolve(__dirname,'..'),revision=process.env.DESK_REVISION,now=Date.now,notes=installed}={}){
  let cached,pending,nextCheck=0;
  async function git(args){
    const {stdout}=await run('git',args,{cwd,encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:256*1024,
      env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
    return stdout.trim();
  }
  async function check(){
    const current={version:notes.version,highlights:notes.highlights,revision:revision||await git(['rev-parse','HEAD']).catch(()=>null)};
    const checkedAt=new Date(now()).toISOString();
    if(current.revision===cached?.current.revision)current.highlights=cached.current.highlights;
    else if(current.revision){
      try{
        const published=await git(['log','-1','--format=%H',current.revision,'--','market-desk/release-notes.json']);
        if(published!==current.revision){
          const subjects=await git(['log','-3','--format=%s',published?published+'..'+current.revision:current.revision]);
          if(subjects)current.highlights=[...subjects.split('\n'),...current.highlights].slice(0,8);
        }
      }catch{}
    }
    try{
      if(!current.revision)throw Error('Unknown checkout');
      await git(['-c','credential.helper=','fetch','--quiet','--no-write-fetch-head','--no-tags','origin','refs/heads/main:refs/desk/notifications']);
      const latest=await git(['rev-parse','refs/desk/notifications^{commit}']);
      if(latest===current.revision)return {state:'current',current,checkedAt};
      await git(['merge-base','--is-ancestor',current.revision,latest]);
      const version=JSON.parse(await git(['show',latest+':market-desk/package.json'])).version;
      let highlights=[];
      try{
        const published=JSON.parse(await git(['show',latest+':market-desk/release-notes.json']));
        if(published.version===version&&version!==current.version&&Array.isArray(published.highlights))
          highlights=published.highlights.filter(x=>typeof x==='string').slice(0,8);
      }catch{}
      if(!highlights.length)highlights=(await git(['log','-6','--format=%s',current.revision+'..'+latest])).split('\n').filter(Boolean);
      return {state:'available',current,latest:{revision:latest,version,highlights},checkedAt};
    }catch{return {state:'unavailable',current,latest:cached?.latest,checkedAt};}
  }
  return async function status(){
    if(cached&&now()<nextCheck)return cached;
    if(!pending)pending=check().then(result=>{cached=result;nextCheck=now()+(result.state==='unavailable'?60000:300000);return result;})
      .finally(()=>{pending=null;});
    return pending;
  };
}
module.exports={createReleaseMonitor};
