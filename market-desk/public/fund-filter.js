'use strict';
const FundFilter=(()=>{
  const ALL='*';
  const empty=()=>({amc:'',minAum:'',minReturn:'',maxTer:''});
  const thresholds=[['minAum','Minimum AUM (₹ crore)','aum',false],
    ['minReturn','Minimum 3-year CAGR (%)','return3y',false],['maxTer','Maximum expense ratio (%)','ter',true]];
  const combine=segments=>segments.flatMap(segment=>[
    ...segment.ranked.map((row,index)=>({...row,rank:index+1,category:segment.name,next:segment.ranked[index+1]})),
    ...segment.others.map(row=>({...row,category:segment.name}))
  ]);
  const screenMetric=(row,key)=>row.metrics[key]??(key==='aum'||key==='return3y'?row.preview?.[key]:undefined);
  function matches(row,{query='',coverage='all',...filters}){
    const queryMatch=query.trim().toLowerCase().split(/\s+/).filter(Boolean).every(word=>
      [row.code,row.name,row.amc].join(' ').toLowerCase().includes(word));
    const statusMatch=coverage==='all'||(coverage==='ranked'?row.rank!=null:row.status==='unverified');
    return queryMatch&&statusMatch&&(!filters.amc||filters.amc===row.amc)&&
      thresholds.every(([key,,metric,max])=>{
        if(filters[key]===''||filters[key]===undefined)return true;
        const bound=Number(filters[key]),value=screenMetric(row,metric);
        return Number.isFinite(bound)&&Number.isFinite(value)&&(max?value<=bound:value>=bound);
      });
  }
  const houseNames=rows=>[...new Set(rows.map(row=>row.amc).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const excess=row=>Number.isFinite(row.metrics.return3y)&&Number.isFinite(row.categoryReturn)?row.metrics.return3y-row.categoryReturn:null;
  const metrics=[['3-year CAGR','return3y','%',' pp'],['Peer average','peer','%',' pp'],['Peer excess','excess',' pp',' pp'],
    ['AUM','aum',' crore',' crore'],['Expense ratio','ter','%',' pp'],['Alpha','alpha','%',' pp'],['Sortino','sortino','','']];
  const field=(row,key)=>key==='peer'?row.categoryReturn:key==='excess'?excess(row):row.metrics[key];
  const delta=(base,current,key)=>base.navDate&&base.navDate===current.navDate&&Number.isFinite(field(base,key))&&Number.isFinite(field(current,key))?
    field(current,key)-field(base,key):null;
  function Filters({filters,houses,onChange}){
    const h=React.createElement;
    return h('div',{className:'fund-filters fund-metric-filters'},
      h('label',null,'Fund house',h('select',{value:filters.amc,onChange:e=>onChange('amc',e.target.value)},
        h('option',{value:''},'All fund houses'),houses.map(house=>h('option',{key:house,value:house},house)))),
      thresholds.map(([key,label,,max])=>h('label',{key},label,h('input',{type:'number',step:'any',inputMode:'decimal',
        min:key==='minReturn'?undefined:0,max:max?100:undefined,value:filters[key],onChange:e=>onChange(key,e.target.value),placeholder:'Any'}))));
  }
  function Comparison({selected,selectCode,remove,index,reason,inspect,format}){
    const h=React.createElement,{useState}=React;
    const [code,setCode]=useState(''),[error,setError]=useState('');
    const chosen=selected.map(key=>({key,row:index.get(key)})),base=chosen[0]?.row;
    const displayName=row=>row.name+' · '+row.code;
    const words=code.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const suggestions=[];
    if(words.length)for(const row of index.values()){
      if(words.every(word=>displayName(row).toLowerCase().includes(word)))suggestions.push(row);
      if(suggestions.length===12)break;
    }
    function add(e){
      e.preventDefault();
      const search=code.trim();
      const match=suggestions.find(row=>displayName(row)===search);
      const exact=index.has(search)?search:match&&String(match.code);
      if(!exact){setError(suggestions.length?'Choose a scheme from the suggestions or enter its AMFI code.':'No scheme matches that name or AMFI code.');return;}
      if(selected.includes(exact)){setError('That AMFI plan is already selected.');return;}
      if(selected.length>=3){setError('Remove a plan to compare another.');return;}
      selectCode(exact);setCode('');setError('');
    }
    return h('section',{className:'fund-compare', 'aria-labelledby':'fund-compare-heading'},
      h('h3',{id:'fund-compare-heading'},'Compare exact AMFI plans'),
      h('form',{onSubmit:add,className:'tools'},h('label',null,'Scheme name or AMFI code',
        h('input',{value:code,onChange:e=>{setCode(e.target.value);setError('');},list:'fund-compare-schemes',autoComplete:'off',placeholder:'e.g. Invesco or 120403'}),
        h('datalist',{id:'fund-compare-schemes'},suggestions.map(row=>h('option',{key:row.code,value:displayName(row)})))),
        h('button',{type:'submit',className:'pill',disabled:selected.length>=3},'Add to comparison'),h('small',{className:'muted'},selected.length+' of 3 selected')),
      error&&h('p',{role:'status',className:'msg'},error),
      chosen.length>0&&h('div',{className:'fund-compare-cards'},chosen.map(({key,row},i)=>h('article',{key,className:'fund-compare-card'},
        h('header',null,h('div',null,h('strong',null,row?.name||key),h('small',null,'AMFI '+key+(row?' · '+row.category:''))),
          h('button',{type:'button',className:'pill',onClick:()=>remove(key),'aria-label':'Remove AMFI '+key},'Remove')),
        !row?h('p',{className:'muted'},'This AMFI plan is missing from the latest screener data.'):
          h(React.Fragment,null,
            h('small',{className:'muted'},'NAV date '+(row.navDate||'unavailable')+' · '+(row.rank?'Category rank #'+row.rank:'No verified rank')),
            i>0&&base&&base.navDate!==row.navDate&&h('small',{className:'muted'},'NAV dates differ. Metric differences are unavailable.'),
            h('dl',null,metrics.map(([label,key,suffix,differenceUnit])=>{
              const v=field(row,key),diff=i>0&&base?delta(base,row,key):null;
              return h(React.Fragment,{key},h('dt',null,label),h('dd',null,Number.isFinite(v)?format(v,suffix):'Unavailable',
                diff!==null&&h('small',null,(diff>0?'+':'')+format(diff,differenceUnit)+' vs '+base.code)));
            })),
            h('p',null,row.rank?reason(row,row.next):[row.failed?.length?'Failed rules: '+row.failed.join(', '):'',row.missing?.length?'Missing evidence: '+row.missing.join(', '):''].filter(Boolean).join(' · ')||'Published metrics are pending.'),
            h('div',{className:'tools'},h('button',{type:'button',className:'pill',onClick:()=>inspect(key)},'Open NAV profile'),
              row.source&&/^https:\/\//i.test(row.source)&&h('a',{href:row.source,target:'_blank',rel:'noopener noreferrer'},'Source figures')))))));
  }
  return {ALL,empty,combine,matches,houseNames,excess,delta,Filters,Comparison,screenMetric};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FundFilter;
