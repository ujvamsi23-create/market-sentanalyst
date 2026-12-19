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

async function inspectVcs({cwd=path.resolve(__dirname,'..'),revision=process.env.DESK_REVISION}={}){
  const git=async args=>{
    const {stdout}=await run('git',args,{cwd,encoding:'utf8',windowsHide:true,timeout:12000,maxBuffer:256*1024,
      env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
    return stdout.trim();
  };
  try{
    const branch=await git(['rev-parse','--abbrev-ref','HEAD']).catch(()=>'detached');
    const head=revision||await git(['rev-parse','HEAD']).catch(()=>null);
    const shortSha=head?head.slice(0,10):null;
    const statusRaw=await git(['status','--porcelain=v1']).catch(()=>'');
    const dirtyFiles=statusRaw?statusRaw.split(/\r?\n/).filter(Boolean).slice(0,15):[];
    const logRaw=await git(['log','-8','--format=%h%x09%s%x09%ar']).catch(()=>'');
    const commits=logRaw?logRaw.split(/\r?\n/).filter(Boolean).map(line=>{
      const [sha,subject,when]=line.split('\t');
      return {sha,subject,when};
    }):[];
    const tagsRaw=await git(['tag','-l','desk-checkpoint-*','--sort=-creatordate']).catch(()=>'');
    const checkpoints=tagsRaw?tagsRaw.split(/\r?\n/).filter(Boolean).slice(0,6):[];
    const stashRaw=await git(['stash','list']).catch(()=>'');
    const stashes=stashRaw?stashRaw.split(/\r?\n/).filter(Boolean).length:0;
    let ahead=0,behind=0;
    try{
      const ab=await git(['rev-list','--left-right','--count','HEAD...refs/desk/notifications']);
      const parts=ab.split(/\s+/).map(Number);
      if(parts.length===2){ahead=parts[0]||0;behind=parts[1]||0;}
    }catch{}
    return {
      ok:true,branch,head,shortSha,clean:dirtyFiles.length===0,dirtyCount:dirtyFiles.length,
      dirtyFiles,commits,checkpoints,stashes,ahead,behind,
      releaseNotesVersion:version,checkedAt:new Date().toISOString()
    };
  }catch(err){
    return {ok:false,error:err.message,checkedAt:new Date().toISOString()};
  }
}

async function createCheckpoint({cwd=path.resolve(__dirname,'..'),note='Parallax AI checkpoint'}={}){
  const git=async args=>{
    const {stdout}=await run('git',args,{cwd,encoding:'utf8',windowsHide:true,timeout:12000,maxBuffer:256*1024,
      env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
    return stdout.trim();
  };
  const d=new Date();
  const stamp=[d.getUTCFullYear(),String(d.getUTCMonth()+1).padStart(2,'0'),String(d.getUTCDate()).padStart(2,'0'),
    String(d.getUTCHours()).padStart(2,'0'),String(d.getUTCMinutes()).padStart(2,'0'),String(d.getUTCSeconds()).padStart(2,'0')].join('');
  const tag='desk-checkpoint-'+stamp;
  const msg=String(note||'Parallax AI checkpoint').replace(/[\r\n]+/g,' ').slice(0,120);
  await git(['tag','-a',tag,'-m',msg]);
  const head=await git(['rev-parse','--short','HEAD']).catch(()=>null);
  return {ok:true,tag,head,note:msg,createdAt:d.toISOString()};
}

module.exports={createReleaseMonitor,inspectVcs,createCheckpoint};
