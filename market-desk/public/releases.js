'use strict';
function ReleaseNotice({user}){
  const h=React.createElement,{useState,useEffect,useRef}=React;
  const [status,setStatus]=useState(null),[open,setOpen]=useState(false),[seen,setSeen]=useState('');
  const ref=useRef(null),loaded=useRef(null),key='parallax.release.seen.'+user.username;
  useEffect(()=>{
    let live=true,pending=false;
    const abort=new AbortController();
    try{setSeen(localStorage.getItem(key)||'');}catch{}
    async function update(){
      if(pending||document.hidden)return;
      pending=true;
      try{
        const r=await fetch('/api/releases',{signal:abort.signal,headers:{'X-Desk-Poll':'1'}});
        if(r.ok){
          const next=await r.json();
          loaded.current ||= next.current.revision;
          if(live)setStatus(next);
        }
      }catch{}finally{pending=false;}
    }
    update();const timer=setInterval(update,60000);
    let lastInput=0;
    function active(){
      if(Date.now()-lastInput<30000)return;
      lastInput=Date.now();
      fetch('/api/me',{signal:abort.signal}).catch(()=>{});
    }
    const events=['keydown','pointerdown','wheel','touchstart'];
    for(const name of events)window.addEventListener(name,active,{passive:true});
    document.addEventListener('visibilitychange',update);
    return ()=>{
      live=false;abort.abort();clearInterval(timer);
      document.removeEventListener('visibilitychange',update);
      for(const name of events)window.removeEventListener(name,active);
    };
  },[key]);
  useEffect(()=>{if(open)ref.current?.showModal();},[open]);
  if(!status)return null;
  const current=status.current,latest=status.latest,item=latest||current;
  const id=(latest?'available/':'installed/')+(item.revision||item.version);
  function read(){
    try{localStorage.setItem(key,id);}catch{}
    setSeen(id);
  }
  const hash=release=>(release.revision||'').slice(0,8);
  const updated=loaded.current&&current.revision&&loaded.current!==current.revision;
  const label=updated?'Reload for v'+current.version:latest?'Update available · v'+latest.version:seen!==id?'New in v'+current.version:'v'+current.version;
  return h('div',{className:'release-notice'},h('button',{className:'release-link','aria-haspopup':'dialog',onClick:()=>{read();setOpen(true);}},h('i',{className:latest?'available':seen!==id?'unread':''}),label,h('span',{'aria-hidden':true},' ↗')),
    open&&h('dialog',{ref,className:'key-dialog release-dialog','aria-labelledby':'release-heading',onClose:()=>setOpen(false)},
      h('small',{className:'kicker'},latest?'Update available':'Installed release'),h('h2',{id:'release-heading'},'What’s new in v'+item.version),
      h('p',{className:'muted'},'Running v'+current.version+' · '+hash(current)+(latest?' / Available '+hash(latest):'')),
      h('ul',null,item.highlights.map((line,i)=>h('li',{key:i},line))),
      latest&&h('p',null,status.managed?
        'The startup manager tests the release and applies it when the desk is idle. Your current tab can stay open while you finish.':
        'Restart with the same launch command to install the tested update.'),
      h('small',null,status.state==='unavailable'?'The latest main update could not be verified. The desk will check again automatically.':(latest?'Update found on main':'Up to date with main')+' · Checked '+new Date(status.checkedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})+' IST'),
      updated&&h('p',null,'The server updated while this tab was open. Save any edits before reloading.'),
      h('div',{className:'tools'},updated&&h('button',{className:'btn',onClick:()=>location.reload()},'Reload desk'),
        h('button',{className:updated?'ghost':'btn',onClick:()=>ref.current.close()},'Close'))));
}
