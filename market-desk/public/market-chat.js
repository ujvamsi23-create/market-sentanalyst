'use strict';
const MarketChat=(()=>{
  const h=React.createElement,{useEffect,useRef,useState}=React;
  const examples=['What is moving NIFTY 50?', 'Latest NSE announcements', 'Check INFY RSI', 'CAGR from 100 to 150 in 3 years'];
  const providerNames={local:'Local AI',gemini:'Gemini backup',desk:'Desk sources'};
  const stamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

  function BackupDialog({enabled,save,close,preferPro}){
    const [pro,setPro]=useState(preferPro);
    const dialog=useRef(null),[key,setKey]=useState('');
    useEffect(()=>{dialog.current.showModal();},[]);
    return h('dialog',{ref:dialog,className:'key-dialog market-chat-dialog','aria-labelledby':'market-chat-backup-title',onClose:close},
      h('h2',{id:'market-chat-backup-title'},'Gemini backup'),
      h('p',null,'If Local AI is unavailable or fails to answer, the desk sends your current question, up to three recent exchanges and relevant public market context to Google Gemini.'),
      h('p',null,'The desk does not automatically send your private account, watchlist or journal data. Avoid entering sensitive information in chat. Google API quotas or charges may apply.'),
      h('p',null,'Your API key stays in memory until you sign out, reload or turn off backup.'),
      h('form',{onSubmit:event=>{event.preventDefault();if(enabled||key.trim()){save(key.trim()||null,pro);close();}}},
        h('label',{className:'check'},h('input',{type:'checkbox',checked:pro,onChange:e=>setPro(e.target.checked)}),'Prefer Gemini Pro if available'),
        h('p',{className:'muted'},'Pro may cost more. Flash is the default. If your project has no Pro model, the desk uses Flash.'),
        h('label',null,enabled?'Replace Gemini API key':'Gemini API key',
          h('input',{type:'password',value:key,onChange:event=>setKey(event.target.value),autoComplete:'off',spellCheck:false,maxLength:256})),
        h('div',{className:'tools'},
          h('button',{type:'submit',className:'pill',disabled:!enabled&&!key.trim()},enabled?'Save changes':'Enable backup'),
          enabled&&h('button',{type:'button',className:'ghost',onClick:()=>{save('');close();}},'Turn off backup'),
          h('button',{type:'button',className:'ghost',onClick:close},'Close'))));
  }

  function Reply({report}){
    const date=new Date(report.generatedAt);
    return h('article',{className:'market-chat-reply','aria-label':'Desk response'},
      h('div',{className:'market-chat-reply-meta'},
        h('strong',null,providerNames[report.provider]||'Desk response'),
        report.model&&h('span',null,report.model),
        Number.isFinite(date.getTime())&&h('time',{dateTime:report.generatedAt},stamp.format(date)+' IST')),
      report.notice&&h('p',{className:'market-chat-notice'},report.notice),
      (report.blocks||[]).map(({text,citations=[]},index)=>{
        const divider=text.indexOf(' | ');
        const sources=citations.filter(({url})=>/^https:\/\//i.test(url||''));
        return h('section',{key:index,className:'market-chat-block'},
          divider>0&&h('h3',null,text.slice(0,divider)),
          h('p',null,divider>0?text.slice(divider+3):text),
          sources.length>0&&h('ul',{className:'market-chat-sources','aria-label':'Sources'},sources.map(({title,url},i)=>h('li',{key:i},
            h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},title||'Source')))));
      }));
  }

  return function MarketChat(){
    const {status,chat}=Research.useSession();
    const {turns,pending,error,backupEnabled,send,clear,setBackup}=chat;
    const [question,setQuestion]=useState(''),[backupOpen,setBackupOpen]=useState(false);
    const log=useRef(null), input=useRef(null);
    useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[turns,pending]);
    function submit(event){
      event.preventDefault();
      if(!question.trim()||pending)return;
      send(question);setQuestion('');
    }
    return h('section',{className:'card market-chat','aria-labelledby':'market-chat-heading'},
      h('header',{className:'market-chat-header'},
        h('div',null,h('h2',{id:'market-chat-heading'},'Market chat'),h('p',null,'Ask about Indian markets, NSE headlines and the desk’s latest data.')),
        h('div',{className:'market-chat-actions'},
          h('span',{className:'market-chat-status','data-ready':Boolean(status.connected),title:status.message||status.model},status.connected?'Local AI ready':/low memory/.test(status.message)?'Local AI paused · low memory':status.message?'Local AI unavailable':'Checking Local AI…'),
          h('button',{type:'button',className:'pill',onClick:()=>setBackupOpen(true),'aria-haspopup':'dialog'},backupEnabled?'Gemini backup on':'Gemini backup'),
          h('button',{type:'button',className:'ghost',onClick:()=>{clear();setQuestion('');input.current.focus();},disabled:!turns.length&&!pending&&!error},'Clear chat'))),
      !turns.length&&!pending&&h('div',{className:'market-chat-examples',role:'group','aria-label':'Example questions'},examples.map(example=>
        h('button',{type:'button',className:'pill',key:example,onClick:()=>{setQuestion(example);input.current.focus();}},example))),
      h('div',{ref:log,className:'market-chat-log',role:'log','aria-label':'Market conversation',tabIndex:turns.length||pending?0:undefined},
        turns.map(({question,report},i)=>h('div',{className:'market-chat-turn',key:i},h('p',{className:'market-chat-question'},h('strong',null,'You'),question),h(Reply,{report}))),
        pending&&h('div',{className:'market-chat-turn'},h('p',{className:'market-chat-question'},h('strong',null,'You'),pending),h('p',{className:'market-chat-notice'},'Checking market sources…'))),
      error&&h('p',{className:'market-chat-error',role:'alert'},error),
      h('form',{className:'market-chat-composer',onSubmit:submit},
        h('label',null,'Market question',h('textarea',{ref:input,value:question,onChange:event=>setQuestion(event.target.value),rows:2,maxLength:600,placeholder:'Ask a market or NSE news question'})),
        h('button',{type:'submit',className:'pill',disabled:!question.trim()||Boolean(pending)},'Send question')),
      backupOpen&&h(BackupDialog,{enabled:backupEnabled,preferPro:chat.preferPro,save:setBackup,close:()=>setBackupOpen(false)}));
  };
})();
