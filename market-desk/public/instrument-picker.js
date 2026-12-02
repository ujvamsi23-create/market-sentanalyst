'use strict';
function InstrumentPicker({kind='stock',label,value='',onChange,onPick,filters=false,privateSearch=false}){
  const h=React.createElement,{useState,useEffect,useRef,useId}=React;
  const [open,O]=useState(false),[text,T]=useState(value),[filter,F]=useState({plan:'',option:'',category:'',amc:''}),[result,R]=useState(null),[active,A]=useState(-1);
  const [metadata,M]=useState({categories:[],amcs:[]});
  const [error,E]=useState(''),[busy,B]=useState(false),[thinking,G]=useState(false),[assisted,I]=useState(null);
  const ctx=Research.useSession(),id=useId(),ref=useRef(null),version=useRef(0),moreBusy=useRef(false);
  useEffect(()=>{T(value);},[value]);
  const query=assisted?.codes?'':assisted?.terms||text;
  const params=new URLSearchParams({q:query,kind,...filter,...(assisted?.codes?{codes:assisted.codes}:{})}).toString();
  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();let live=true;
    R(null);A(-1);E('');B(true);
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch('/api/instruments?'+params,{signal:abort.signal}),data=await res.json();
        if(!res.ok)throw Error(data.error||'Search failed.');
        if(live){R(data);M({categories:data.categories,amcs:data.amcs});}
      }catch(e){if(live)E(e.message);}finally{if(live)B(false);}
    },100);
    return ()=>{live=false;clearTimeout(timer);abort.abort();};
  },[open,params]);
  async function more(){
    if(moreBusy.current||result?.next==null)return;
    const first=result;moreBusy.current=true;
    try{const next=await api('/api/instruments?'+params+'&offset='+first.next);
      R(old=>old===first?{...next,items:[...old.items,...next.items]}:old);
    }catch(e){E(e.message);}finally{moreBusy.current=false;}
  }
  function enter(row){
    version.current++;T(row.code);onChange?.(row.code);O(false);I(null);onPick?.(row);
  }
  function key(e){
    if(e.key==='Escape'){O(false);return;}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();O(true);
      const idx=Math.max(0,Math.min((result?.items.length||1)-1,active+(e.key==='ArrowDown'?1:-1)));
      A(idx);document.getElementById(id+'-'+idx)?.scrollIntoView({block:'nearest'});return;
    }
    if(e.key==='Enter'){
      e.preventDefault();
      if(!open){O(true);return;}
      const row=result?.items[active>=0?active:0];
      if(row)enter(row);
      else if(!busy&&text.trim()&&(kind==='stock'?/^[A-Z0-9&_.-]{1,32}$/i:/^\d{5,7}$/).test(text.trim()))enter({code:text.trim().toUpperCase(),name:text.trim(),kind});
    }
  }
  async function ask(){
    if(thinking)return;
    if(!ctx.status.connected){ctx.open();return;}
    const v=++version.current;G(true);E('');
    try{const out=await ctx.request('search',{kind,query:text});if(v===version.current){if(out.codes?.length)I({codes:out.codes.join(',')});else if(out.terms)I({terms:out.terms});else E('Gemini found no matching public identifiers.');}}
    catch(e){if(v===version.current)E(e.message);}finally{G(false);}
  }
  const filterNames={plan:'Plan',option:'Payout',category:'Category',amc:'Fund house'};
  return h('div',{className:'instrument-picker',ref,onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))O(false);}},
    h('label',{htmlFor:id+'-input'},label),
    h('div',{className:'picker-input'},h('input',{role:'combobox',id:id+'-input',value:text,autoComplete:'off','aria-expanded':open,'aria-autocomplete':'list','aria-controls':id,'aria-activedescendant':active>=0?id+'-'+active:undefined,
      placeholder:kind==='fund'?'Scheme name, fund house or AMFI code':'Company name or NSE ticker',onChange:e=>{T(e.target.value);onChange?.(e.target.value);version.current++;I(null);O(true);},onFocus:e=>{O(true);e.target.select();},onKeyDown:key}),
      h('button',{type:'button','aria-label':open?'Close suggestions':'Browse instruments',onClick:()=>O(!open)},open?'▴':'▾')),
    open&&h('div',{className:'picker-menu'},filters&&h('div',{className:'picker-filters'},Object.entries({plan:['Direct','Regular','Other'],option:['Growth','IDCW','Other'],category:metadata.categories,amc:metadata.amcs}).map(([k,options])=>h('label',{key:k},filterNames[k],h('select',{'aria-label':filterNames[k],value:filter[k],onChange:e=>{const val=e.target.value;F(old=>({...old,[k]:val}));}},h('option',{value:''},'All'),[...new Set([...options,filter[k]].filter(Boolean))].map(v=>h('option',{key:v,value:v},v)))))),
      h('div',{className:'picker-meta'},h('span',{role:'status'},error|| (busy?'Searching…':(result?.total||0).toLocaleString('en-IN')+' matches'+(assisted?' · Gemini assisted':''))),
        !privateSearch&&text.trim().length>=2&&h('button',{type:'button',className:'wire-action','aria-disabled':thinking,onClick:ask},thinking?'Searching with Gemini…':'Search with Gemini')),
      h('ul',{role:'listbox',id,'aria-label':label+' matches'},result?.items.map((r,i)=>h('li',{id:id+'-'+i,key:r.code,role:'option','aria-selected':i===active,onMouseDown:e=>e.preventDefault(),onClick:()=>enter(r)},h('b',null,r.name),h('small',null,[r.code,kind==='fund'?r.plan:'NSE',kind==='fund'?r.option:'',r.category].filter(Boolean).join(' · '))))),
      result?.next!=null&&h('button',{type:'button',className:'wire-action',onClick:more},'More matches · '+result.items.length+' of '+result.total)));
}
