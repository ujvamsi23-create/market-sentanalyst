'use strict';
const MarketChat=(()=>{
  const h=React.createElement,{useEffect,useRef,useState}=React;
  const examples=['Score WSTCSTPAPR & explain partial cells', 'Score TCS from Growth & Trend presets', 'Best entry point for TCS right now?', '2% monthly options setup for NIFTY', 'Compare NVDA entry & India-US LTCG tax'];
  const providerNames={local:'Local AI',gemini:'Gemini backup',desk:'Desk sources'};
  const defaultGeminiModels=['gemini-4-hydrogen','gemini-3.8-flash','gemini-3.6-flash','gemini-3.5-flash','gemini-3.5-flash-lite','gemini-3-flash-preview','gemini-2.5-flash'];
  const stamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

  function BackupDialog({enabled,mode,model,geminiModels,preferPro,save,close}){
    const dialog=useRef(null),[key,setKey]=useState(''),[nextMode,setNextMode]=useState(mode||'auto'),[nextModel,setNextModel]=useState(model||'auto'),[keyError,setKeyError]=useState('');
    const [pro,setPro]=useState(preferPro);
    useEffect(()=>{dialog.current.showModal();},[]);
    const models=Array.isArray(geminiModels)&&geminiModels.length?geminiModels:defaultGeminiModels;
    const trimmed=key.trim();
    const hasKey=enabled||Boolean(trimmed);
    function onSubmit(event){
      event.preventDefault();
      if(trimmed&&!/^[A-Za-z0-9_-]{20,512}$/.test(trimmed)){
        setKeyError('Enter a valid Gemini API key (20–512 characters: letters, numbers, _ or -).');
        return;
      }
      save({key:trimmed,providerMode:nextMode,geminiModel:nextModel,preferPro:pro});
      close();
    }
    return h('dialog',{ref:dialog,className:'key-dialog market-chat-dialog','aria-labelledby':'market-chat-backup-title',onClose:close},
      h('h2',{id:'market-chat-backup-title'},'Open-source AI & provider routing'),
      h('p',null,'Market Chat defaults to local Ollama models and uses public Indian and US market feeds.'),
      h('form',{className:'model-settings-form',onSubmit},
        h('label',null,'Chat provider routing',
          h('select',{value:nextMode,onChange:event=>setNextMode(event.target.value)},
            h('option',{value:'auto'},'Local AI first'),
            h('option',{value:'local'},'Local AI and desk sources only'),
            h('option',{value:'gemini',disabled:!hasKey},'Use Gemini directly'))),
        h('details',{open:true},
          h('summary',null,'Optional Gemini backup'),
          h('p',null,'When Gemini handles a question, the desk sends Google your current question and relevant public market evidence. Avoid entering sensitive information in chat. Google API quotas or charges may apply.'),
          h('p',null,'Your API key stays in memory until you sign out, reload, or clear the key. In Local AI first mode, Gemini is used only when Local AI cannot answer.'),
          h('label',null,'Gemini model',
            h('select',{value:nextModel,onChange:event=>setNextModel(event.target.value)},
              h('option',{value:'auto'},'Auto (best available)'),
              models.map(id=>h('option',{key:id,value:id},id)))),
          h('label',{className:'check'},h('input',{type:'checkbox',checked:pro,disabled:nextModel!=='auto',onChange:event=>setPro(event.target.checked)}),'Prefer Gemini Pro if available'),
          h('p',{className:'muted'},'Auto uses Flash by default and falls back to Flash if Pro is unavailable. Pro may cost more.'),
          h('label',null,enabled?'Replace Gemini API key':'Gemini API key',
            h('input',{type:'password',value:key,onChange:event=>{setKey(event.target.value);setKeyError('');},autoComplete:'off',spellCheck:false,maxLength:512}))),
        keyError&&h('p',{className:'msg',role:'alert'},keyError),
        h('div',{className:'tools'},
          h('button',{type:'submit',className:'btn',disabled:!enabled&&!trimmed&&nextMode==='gemini'},'Save routing'),
          enabled&&h('button',{type:'button',className:'ghost',onClick:()=>{save({clearKey:true,providerMode:nextMode==='gemini'?'auto':nextMode,geminiModel:nextModel});close();}},'Clear optional key'),
          h('button',{type:'button',className:'ghost',onClick:close},'Close'))));
  }

  function copyFallback(text){
    const area=document.createElement('textarea');
    area.value=text;
    area.setAttribute('readonly','');
    area.style.cssText='position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(area);
    area.select();
    let ok=false;
    try{ok=document.execCommand('copy');}finally{area.remove();}
    return ok?Promise.resolve():Promise.reject();
  }

  function Reply({question,report,onFeedback}){
    const date=new Date(report.generatedAt);
    const [copied,setCopied]=useState(false);
    const [rated,setRated]=useState(''),[editing,setEditing]=useState(false),[note,setNote]=useState(''),[saving,setSaving]=useState(false);
    const [feedbackError,setFeedbackError]=useState('');
    const plain=(report.blocks||[]).map(({text})=>{
      const i=text.indexOf(' | ');
      return i>0?text.slice(0,i)+':\n'+text.slice(i+3):text;
    }).join('\n\n');
    function copyReply(){
      const write=navigator.clipboard?.writeText?navigator.clipboard.writeText(plain).catch(()=>copyFallback(plain)):copyFallback(plain);
      write.then(()=>{
        setCopied(true);
        setTimeout(()=>setCopied(false),1800);
      }).catch(()=>{});
    }
    async function sendRating(rating,correction=''){
      if(!onFeedback||saving)return;
      setSaving(true);
      setFeedbackError('');
      try{
        await onFeedback({turnId:report.turnId,question,answer:plain.slice(0,420),rating,correction});
        setRated(rating);
        setEditing(false);
        setNote('');
      }catch(err){setFeedbackError(err.message);}finally{setSaving(false);}
    }
    return h('article',{className:'market-chat-reply','aria-label':'Desk response'},
      h('div',{className:'market-chat-reply-meta'},
        h('strong',null,providerNames[report.provider]||'Desk response'),
        report.model&&h('span',null,report.model),
        Number.isFinite(date.getTime())&&h('time',{dateTime:report.generatedAt},stamp.format(date)+' IST'),
        h('button',{type:'button',className:'market-chat-copy',onClick:copyReply},copied?'Copied':'Copy')),
      report.notice&&h('p',{className:'market-chat-notice'},report.notice),
      (report.blocks||[]).map(({text,citations=[]},index)=>{
        const divider=text.indexOf(' | ');
        const sources=citations.filter(({url})=>/^https:\/\//i.test(url||''));
        return h('section',{key:index,className:'market-chat-block'},
          divider>0&&h('h3',null,text.slice(0,divider)),
          h('p',null,divider>0?text.slice(divider+3):text),
          sources.length>0&&h('ul',{className:'market-chat-sources','aria-label':'Sources'},sources.map(({title,url},i)=>h('li',{key:i},
            h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},title||'Source')))));
      }),
      onFeedback&&h('div',{className:'market-chat-feedback'},
        rated
          ? h('span',{className:'market-chat-learned'},rated==='helpful'?'Marked helpful · learned':'Correction saved for future chats')
          : h(React.Fragment,null,
              h('button',{type:'button',className:'market-chat-fb',disabled:saving,onClick:()=>sendRating('helpful')},'Helpful'),
              h('button',{type:'button',className:'market-chat-fb',disabled:saving,onClick:()=>setEditing(v=>!v)},editing?'Cancel':'Teach / improve')),
        editing&&h('form',{className:'market-chat-teach',onSubmit:e=>{e.preventDefault();if(note.trim())sendRating('corrected',note);}},
          h('input',{type:'text',value:note,maxLength:240,placeholder:'e.g. Keep answers shorter, or Zomato means ETERNAL',onChange:e=>setNote(e.target.value)}),
          h('button',{type:'submit',className:'pill',disabled:saving||!note.trim()},'Save'))),
      feedbackError&&h('p',{className:'market-chat-error',role:'alert'},feedbackError));
  }

  return function MarketChat(){
    const {status,open,chat}=Research.useSession();
    const {turns,pending,error,lastFailed,backupEnabled,providerMode,geminiModel,preferPro,send,stop,clear,setBackup,feedback}=chat;
    const [question,setQuestion]=useState(''),[backupOpen,setBackupOpen]=useState(false);
    const log=useRef(null), input=useRef(null);
    useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[turns,pending]);
    async function submit(event){
      event.preventDefault();
      const text=question.trim();
      if(!text||pending)return;
      setQuestion('');
      const ok=await send(text);
      if(!ok)setQuestion(prev=>prev||text);
    }
    function handleKeyDown(event){
      if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent?.isComposing){
        event.preventDefault();
        submit(event);
      }
    }
    const statusText=status.connected?'Local AI · '+status.model:/low memory/i.test(status.message)?'Local AI paused · low memory':status.message?'Local AI unavailable':'Checking Local AI…';
    const backupLabel=providerMode==='local'?'Strictly local':providerMode==='gemini'&&backupEnabled?'Gemini direct':backupEnabled?'Gemini backup on':'Gemini backup';
    return h('section',{className:'card market-chat','aria-labelledby':'market-chat-heading'},
      h('header',{className:'market-chat-header'},
        h('div',null,h('h2',{id:'market-chat-heading'},'Market chat'),h('p',null,'Ask about Indian NSE/BSE stocks, mutual funds, indices, US stocks & cross-border taxes. Free open-source Local AI · Enter to send.')),
        h('div',{className:'market-chat-actions'},
          h('button',{type:'button',className:'pill market-chat-status','data-ready':Boolean(status.connected),onClick:open,'aria-haspopup':'dialog',title:'Configure local model settings'},statusText),
          h('button',{type:'button',className:'pill',onClick:()=>setBackupOpen(true),'aria-haspopup':'dialog'},backupLabel),
          h('button',{type:'button',className:'ghost',onClick:()=>{clear();setQuestion('');input.current.focus();},disabled:!turns.length&&!pending&&!error},'Clear chat'))),
      !turns.length&&!pending&&h('div',{className:'market-chat-examples',role:'group','aria-label':'Example questions'},examples.map(example=>
        h('button',{type:'button',className:'pill',key:example,onClick:()=>{setQuestion(example);input.current.focus();}},example))),
      h('div',{ref:log,className:'market-chat-log',role:'log','aria-label':'Market conversation',tabIndex:turns.length||pending?0:undefined},
        turns.map(({question,report},i)=>h('div',{className:'market-chat-turn',key:report.turnId||report.generatedAt+'-'+i},h('p',{className:'market-chat-question'},h('strong',null,'You'),question),h(Reply,{question,report,onFeedback:status.learning?.enabled!==false?feedback:null}))),
        pending&&h('div',{className:'market-chat-turn'},h('p',{className:'market-chat-question'},h('strong',null,'You'),pending),h('p',{className:'market-chat-notice'},'Checking market sources…'))),
      error&&h('div',{className:'market-chat-error-row',role:'alert'},
        h('p',{className:'market-chat-error'},error),
        lastFailed&&!pending&&h('button',{type:'button',className:'pill',onClick:()=>send(lastFailed)},'Retry')),
      h('form',{className:'market-chat-composer',onSubmit:submit},
        h('label',null,'Market question',h('textarea',{ref:input,value:question,onChange:event=>setQuestion(event.target.value),onKeyDown:handleKeyDown,rows:2,maxLength:600,placeholder:'Ask about NSE stocks, mutual funds, news or calculations (Shift+Enter for new line)'})),
        pending
          ? h('button',{type:'button',className:'pill market-chat-stop',onClick:stop},'Stop')
          : h('button',{type:'submit',className:'pill',disabled:!question.trim()},'Send question')),
      backupOpen&&h(BackupDialog,{enabled:backupEnabled,mode:providerMode,model:geminiModel,geminiModels:status.geminiModels,preferPro,save:setBackup,close:()=>setBackupOpen(false)}));
  };
})();
