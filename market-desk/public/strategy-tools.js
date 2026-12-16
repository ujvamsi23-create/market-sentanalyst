'use strict';

(function (scope) {
  const h = (...args) => scope.React.createElement(...args);
  const rupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  });
  const compactRupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1
  });
  const scientificRupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', notation: 'scientific', maximumFractionDigits: 2
  });
  const cash = value => rupees.format(value);
  const chartCash = value => (Math.abs(value) >= 1e12 ? scientificRupees : compactRupees).format(value);
  const number = value => String(value ?? '').trim() === '' ? NaN : Number(value);
  const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const field = (label, value, onChange, props = {}) =>
    h('label', null, label, h('input', {
      type: 'number', step: 'any', min: 0, value, onChange: e => onChange(e.target.value), ...props
    }));
  const metric = (name, value) => h('div', {className: 'strategy-metric'},
    h('dt', null, name), h('dd', null, h('span', {title:value}, value)));
  const external = (label, url) => h('a', {href: url, target: '_blank', rel: 'noopener noreferrer'}, label);
  const panel = (name, className, ...body) =>
    h('section', {className: 'card '+className}, h('h2', null, name), ...body);

  function monthlyPlan(values) {
    const isCall = values.mode === 'ACC';
    const spot = number(values.spot), basis = isCall ? number(values.basis) : 0;
    const strike = number(values.strike), premium = number(values.premium);
    const lot = number(values.lot), lots = number(values.lots), available = number(values.available);
    const shares = lot * lots;
    if ((!isCall && values.mode !== 'CCP') ||
        ![spot, strike, premium, basis, available].every(Number.isFinite) ||
        spot <= 0 || strike <= 0 || premium < 0 || basis < 0 || available < 0 ||
        ![lot, lots, shares].every(n => Number.isSafeInteger(n) && n > 0) ||
        (isCall && !Number.isSafeInteger(available))) return null;
    const collateral = isCall ? shares : strike * shares;
    const pnl = expirySpot => shares * (isCall ?
      Math.min(expirySpot, strike) - basis + premium :
      premium - Math.max(strike - expirySpot, 0));
    const maxPnl = pnl(strike);
    const root = (isCall ? basis : strike) - premium;
    const breakEven = root >= 0 && root <= strike ? root : null;
    // Include the strike and any crossing exactly, even when far outside the current spot range.
    const highest = Math.max(spot, strike) * 1.25;
    const prices = [0, spot * 0.8, spot, strike, highest];
    if (breakEven !== null) prices.push(breakEven);
    const rows = [...new Set(prices)].sort((a,b) => a-b).map(price => ({spot:price, pnl:pnl(price)}));
    if (![maxPnl, collateral, ...rows.flatMap(point => [point.spot, point.pnl])].every(Number.isFinite)) return null;
    return {shares, collateral, shortfall:Math.max(0, collateral - available), credit:premium * shares,
      maxPnl, maxLoss: Math.max(0, -pnl(0)), breakEven, rows};
  }

  const initialContract = {
    mode:'ACC', symbol:'', expiry:'', spot:'1000', basis:'980', strike:'1050', premium:'20',
    lot:'100', lots:'1', available:'100'
  };

  function ListedOptions({symbol,side,apply}) {
    const {useEffect,useState}=scope.React;
    const [result,setResult]=useState(null),[error,setError]=useState('');
    const [expiry,setExpiry]=useState(''),[expanded,expand]=useState(false);
    useEffect(()=>{
      const abort=new AbortController();
      let timer;
      async function load(){
        try{
          const response=await fetch('/api/research/options-chain?symbol='+encodeURIComponent(symbol),{signal:abort.signal});
          const data=await response.json();
          if(!response.ok)throw Error(data.error||'Exchange report unavailable.');
          if(!abort.signal.aborted){
            setResult(data);
            if(data.refreshing)timer=setTimeout(load,2500);
          }
        }catch(e){if(!abort.signal.aborted)setError(e.message);}
      }
      load();
      return ()=>{clearTimeout(timer);abort.abort();};
    },[symbol]);
    if(!result)return h('p',{role:'status'},error||'Checking the NSE derivatives report…');
    const expiries=[...new Set(result.contracts.filter(r=>r.side===side).map(r=>r.expiry))];
    const chosen=expiries.includes(expiry)?expiry:expiries[0];
    const rows=result.contracts.filter(r=>r.side===side&&r.expiry===chosen);
    if(Number.isFinite(result.spot))rows.sort((a,b)=>Math.abs(a.strike-result.spot)-Math.abs(b.strike-result.spot)||a.strike-b.strike);
    return h('section',{className:'options-contracts'},
      h('h3',null,symbol+' · '+(side==='CE'?'Monthly calls':'Monthly puts')),
      h('p',{className:'muted'},'NSE end-of-day report · '+result.asOf+' · ',external('Download source report',result.source)),
      result.refreshing&&h('p',{role:'status'},'Checking for a more recent report…'),
      !rows.length?h('p',null,'No unexpired stock options are listed for this symbol in the available report.'):
      h(scope.React.Fragment,null,
        h('label',null,'Published expiry',h('select',{value:chosen,onChange:e=>{setExpiry(e.target.value);expand(false);}},
          expiries.map(d=>h('option',{key:d,value:d},d)))),
        h('div',{className:'tablewrap'},h('table',null,
          h('thead',null,h('tr',null,['Strike','Traded close','Lot','Trades','Open interest','Calculator'].map(x=>h('th',{key:x,scope:'col'},x)))),
          h('tbody',null,rows.slice(0,expanded?rows.length:12).map(r=>h('tr',{key:r.strike},
            h('td',null,cash(r.strike)),h('td',null,r.close===null?'No traded close':cash(r.close)),h('td',null,r.lot),
            h('td',null,r.trades??'—'),h('td',null,r.interest??'—'),
            h('td',null,h('button',{type:'button',className:'pill','aria-label':'Use '+cash(r.strike)+' contract',
              onClick:()=>apply(r,result.spot)},'Use contract'))))))),
        rows.length>12&&h('button',{type:'button',className:'pill','aria-expanded':expanded,onClick:()=>expand(!expanded)},
          expanded?'Show nearest strikes':'Show all '+rows.length+' strikes')));
  }

  function Monthlies() {
    const [v, set] = scope.React.useState(initialContract);
    const [lookup,setLookup]=scope.React.useState({symbol:'',revision:0});
    const setField = (name, value) => set(old => ({...old, [name]:value}));
    const isCall = v.mode === 'ACC', model = monthlyPlan(v);
    const setMode = mode => set(old => ({...old, mode, available:'0', strike:old.spot}));
    const units = n => isCall ? n.toLocaleString('en-IN') + ' shares' : cash(n);
    const remaining = Math.round((Date.parse(v.expiry) - Date.parse(todayIST())) / 86400000);
    const hasContract = /^[A-Z0-9][A-Z0-9&._-]{0,31}$/.test(v.symbol.trim()) && Number.isFinite(remaining) && remaining >= 0;
    return panel('Monthly stock-option planner','strategy-monthlies',
      h('div', {className:'tools strategy-mode',role:'group','aria-label':'Monthly strategy'}, ['ACC','CCP'].map((mode,i) =>
        h('button', {key:mode, type:'button', className:v.mode===mode?'btn':'ghost', 'aria-pressed':v.mode===mode,
          onClick:()=>{if(mode!==v.mode)setMode(mode);}}, i===0?'ACC · Share-covered call':'CCP · Cash-secured put'))),
      h('p', null, isCall ?
        'Hold the deliverable shares and write a monthly call at a price where you would sell them. Gains above the strike accrue to the option buyer.' :
        'Reserve the full strike value and write a monthly put at a price where you would buy the shares. A fall below the effective acquisition price creates a loss.'),
      h('p', {className:'muted'}, 'Use a published contract to fill expiry, strike and lot size. The dated close is an editable reference premium.'),
      h('div',{className:'gridform strategy-contract-lookup'},
        h(InstrumentPicker,{label:'NSE underlying',value:v.symbol,onChange:x=>setField('symbol',x.toUpperCase()),
          onPick:r=>{setField('symbol',r.code);setLookup(o=>({symbol:r.code,revision:o.revision+1}));}}),
        h('button',{type:'button',className:'pill',disabled:!/^[A-Z0-9][A-Z0-9&._-]{0,31}$/.test(v.symbol.trim()),
          onClick:()=>setLookup(o=>({symbol:v.symbol.trim(),revision:o.revision+1}))},'Find listed contracts')),
      lookup.symbol&&lookup.symbol===v.symbol.trim()&&h(ListedOptions,{symbol:lookup.symbol,key:lookup.revision,side:isCall?'CE':'PE',
        apply:(r,spot)=>set(o=>({...o,expiry:r.expiry,spot:spot?String(spot):o.spot,strike:String(r.strike),lot:String(r.lot),
          premium:r.close===null?'':String(r.close)}))}),
      h('div', {className:'gridform'},
        field('Listed monthly expiry',v.expiry,x=>setField('expiry',x),{type:'date',min:todayIST()}),
        field('Current stock price (₹)',v.spot,x=>setField('spot',x)),
        field('Strike per share (₹)',v.strike,x=>setField('strike',x)),
        field('Premium received per share (₹)',v.premium,x=>setField('premium',x)),
        field('Shares per listed lot',v.lot,x=>setField('lot',x),{min:1,step:1}),
        field('Lots to write',v.lots,x=>setField('lots',x),{min:1,step:1}),
        isCall && field('Share acquisition price (₹)',v.basis,x=>setField('basis',x)),
        field(isCall?'Deliverable shares held':'Cash reserved (₹)',v.available,x=>setField('available',x),{step:isCall?1:'any'})),
      h('p', {className:'muted'}, hasContract ?
        v.symbol.trim()+' · '+v.expiry+' · '+remaining+' calendar days to the entered expiry.' :
        'Enter a ticker and an upcoming listed expiry to identify the contract.'),
      model ? h(scope.React.Fragment,null,
        h('dl',{className:'strategy-results'},metric(isCall?'Shares for delivery':'Cash for assignment',units(model.collateral)),
          metric('Gross premium',cash(model.credit)),metric('Best expiry P&L',cash(model.maxPnl)),
          metric('Loss if stock falls to zero',cash(model.maxLoss)),metric('Break-even per share',model.breakEven===null?'No crossing':cash(model.breakEven))),
        h('p',{className:model.shortfall?'msg':'positive',role:'status'}, model.shortfall ?
          'Collateral shortfall of '+units(model.shortfall)+'. Reduce the lot count or increase cover.' :
          'Entered cover meets the '+units(model.collateral)+' delivery requirement. Confirm broker margin before placing a trade.'),
        h('p',null,isCall ?
          'Above the strike at expiry, assignment obliges you to deliver '+units(model.shares)+' at '+cash(number(v.strike))+' each.' :
          'Below the strike at expiry, assignment obliges you to buy '+model.shares.toLocaleString('en-IN')+' shares at '+cash(number(v.strike))+' each.'),
        h(scope.DeskCharts.Payoff,{rows:model.rows}),
        h('details',null,h('summary',null,'Expiry outcomes'),h('div',{className:'tablewrap'},h('table',null,
          h('thead',null,h('tr',null,h('th',null,'Stock price'),h('th',null,'Gross P&L'))),
          h('tbody',null,model.rows.map(row=>h('tr',{key:row.spot},h('td',null,cash(row.spot)),h('td',null,cash(row.pnl))))))))) :
        h('p',{className:'msg',role:'status'},'Enter valid prices, available cover and positive whole lot sizes.'),
      h('small',null,'NSE single-stock options are European-style and physically settled. Use the exchange-listed holiday-adjusted expiry. Broker delivery margins, taxes, fees, dividends and early exits are outside this gross expiry model.'),
      h('div',{className:'tools'},external('NSE stock-option specifications','https://www.nseindia.com/static/products-services/equity-derivatives-individual-securities'),
        external('NSE option chain','https://www.nseindia.com/option-chain'),
        external('NSE Clearing margin rules','https://www.nseclearing.in/risk-management/equity-derivatives/client-margin-reporting')));
  }

  const presets = {
    'Equity fund':{type:'investment',principal:'100000',monthly:'5000',rate:'10',years:'10'},
    'Deposit':{type:'investment',principal:'100000',monthly:'0',rate:'6',years:'5'},
    'Home loan':{type:'loan',principal:'3000000',monthly:'0',rate:'8.5',years:'20'},
    'Car loan':{type:'loan',principal:'800000',monthly:'0',rate:'9',years:'5'},
    'Custom investment':{type:'investment',principal:'100000',monthly:'0',rate:'0',years:'5'},
    'Custom loan':{type:'loan',principal:'100000',monthly:'0',rate:'0',years:'5'}
  };

  function project(values) {
    const principal=number(values.principal), years=number(values.years), annual=number(values.rate);
    const loan=values.type==='loan', monthly=loan?0:number(values.monthly);
    if ((!loan && values.type!=='investment') || ![principal,years,annual,monthly].every(Number.isFinite) ||
      principal<0 || monthly<0 || annual<=-100 || annual>100 || (loan && (annual<0||principal===0)) ||
      !Number.isInteger(years) || years<1 || years>60) return null;
    const months=12*years, rate=annual/1200;
    const emi=loan?(rate===0?principal/months:principal*rate/-Math.expm1(-months*Math.log1p(rate))):0;
    let balance=principal;
    const rows=[{year:0,balance}];
    for (let month=1;month<=months;month++){
      balance=loan?Math.max(0,balance+balance*rate-emi):balance*(1+rate)+monthly;
      if(loan && month===months)balance=0;
      if(month%12===0)rows.push({year:month/12,balance});
    }
    const paid=loan?emi*months:principal+monthly*months;
    if(![balance,emi,paid,...rows.map(row=>row.balance)].every(Number.isFinite))return null;
    return {loan,rows,balance,paid,emi,interest:loan?Math.max(0,paid-principal):balance-paid};
  }

  function Scenario({id, data, set, result}) {
    const edit=(name,value)=>set(old=>({...old,[name]:value}));
    return panel('Scenario '+id,'strategy-scenario strategy-scenario-'+id.toLowerCase(),
      h('label',null,'Scenario preset',h('select',{value:data.preset,onChange:e=>set({...presets[e.target.value],preset:e.target.value})},
        Object.keys(presets).map(name=>h('option',{key:name,value:name},name)))),
      h('div',{className:'gridform'},
        field(data.type==='loan'?'Principal borrowed (₹)':'Initial investment (₹)',data.principal,v=>edit('principal',v)),
        field('Annual rate (%)',data.rate,v=>edit('rate',v),{min:data.type==='loan'?0:-99.99,max:100}),
        field('Term (years)',data.years,v=>edit('years',v),{min:1,max:60,step:1}),
        data.type==='investment' && field('Month-end contribution (₹)',data.monthly,v=>edit('monthly',v))),
      result?h('dl',{className:'strategy-results'},
        metric(result.loan?'Monthly payment (EMI)':'Ending value',cash(result.loan?result.emi:result.balance)),
        metric(result.loan?'Total repayments':'Total invested',cash(result.paid)),
        metric(result.loan?'Total interest':'Investment gain or loss',cash(result.interest))) :
        h('p',{className:'msg',role:'status'},'Check amounts, annual rate and a term of 1–60 full years.'));
  }

  function GrowthChart({a,b}) {
    const hYears=Math.max(a.rows.at(-1).year,b.rows.at(-1).year);
    const max=Math.max(1,...a.rows.concat(b.rows).map(r=>r.balance));
    const points=rows=>rows.map(r=>[2+996*r.year/hYears,158-156*(r.balance/max)].join(',')).join(' ');
    return h('figure',{className:'series'},h('figcaption',null,h('strong',null,'Balance by year'),h('span',null,'₹ at year end')),
      h('div',{className:'series-grid'},h('div',{className:'series-axis'},h('span',{title:cash(max)},chartCash(max)),h('span',null,'₹0')),
        h('svg',{viewBox:'0 0 1000 160',preserveAspectRatio:'none',role:'img','aria-label':'Scenario A and B balances, in rupees, over the two terms'},
          [2,80,158].map(y=>h('line',{key:y,x1:0,x2:1000,y1:y,y2:y,className:'grid-line'})),
          h('polyline',{points:points(a.rows),className:'series-line'}),
          h('polyline',{points:points(b.rows),fill:'none',stroke:'#b9a6ff',strokeWidth:2.5,strokeDasharray:'7 4',vectorEffect:'non-scaling-stroke'}))),
      h('div',{className:'series-dates'},h('span',null,'Start'),h('span',null,'Year '+hYears)),
      h('div',{className:'strategy-legend'},
        h('span',null,'Scenario A · '+(a.loan?'Loan balance':'Investment value')),
        h('span',null,'Scenario B · '+(b.loan?'Loan balance':'Investment value'))));
  }

  function Calculator() {
    const [left,setLeft]=scope.React.useState({...presets['Equity fund'],preset:'Equity fund'});
    const [right,setRight]=scope.React.useState({...presets['Home loan'],preset:'Home loan'});
    const a=project(left),b=project(right);
    return h('div',{className:'strategy-calculator'},
      h('details',{className:'muted'},h('summary',null,'How the calculation works'),h('p',null,'Preset rates are illustrative. Investments compound monthly with month-end contributions. Fixed-rate loans use equal monthly payments. Figures exclude taxes, fees and rate changes.')),
      h('div',{className:'grid'},h(Scenario,{id:'A',data:left,set:setLeft,result:a}),h(Scenario,{id:'B',data:right,set:setRight,result:b})),
      a && b && panel('Compare balances','strategy-comparison',
        h(GrowthChart,{a,b}),
        a.loan===b.loan && Number.isFinite(a.interest-b.interest) && h('dl',{className:'strategy-results'},
          metric(a.loan?'Total interest difference (A − B)':'Investment gain difference (A − B)',cash(a.interest-b.interest))),
        h('p',{className:'muted'},'Each line ends at the term entered for that scenario.'),
        h('details',null,h('summary',null,'Year-by-year balances'),h('div',{className:'tablewrap'},
          h('table',null,h('thead',null,h('tr',null,...['Year','A balance','B balance'].map(t=>h('th',{key:t},t)))),
            h('tbody',null,Array.from({length:Math.max(a.rows.length,b.rows.length)},(_,i)=>h('tr',{key:i},
              h('td',null,i),h('td',null,a.rows[i]?cash(a.rows[i].balance):'Term ended'),h('td',null,b.rows[i]?cash(b.rows[i].balance):'Term ended')))))))));
  }

  if(typeof module!=='undefined' && module.exports)module.exports={monthlyPlan,project};
  else scope.StrategyTools={Monthlies,Calculator};
})(globalThis);
