'use strict';
const {verifyLicense}=require('./license-gate.cjs');

const PLANS={
  free:{id:'free',label:'Starter Free',monthlyInr:0,monthlyUsd:0,features:'Public/delayed snapshot, basic sizer, 3 tax runs/mo'},
  quant_pro:{id:'quant_pro',label:'Quant Trader Pro',monthlyInr:699,monthlyUsd:12,features:'NSE + US Payoff Studio, TradingView overlays, 08:30 AM Brief, Local AI'},
  nri_tax_pro:{id:'nri_tax_pro',label:'NRI & Cross-Border Tax Pro',monthlyInr:1499,monthlyUsd:24,features:'Full India<->US & US Citizen Tax Engine, Form 67/LRS/PFIC CSV exports, Broker sync'},
  advisor_desk:{id:'advisor_desk',label:'Advisor / Desk',monthlyInr:7999,monthlyUsd:99,features:'Multi-client India + US portfolio & white-label tax dossiers'}
};

const PROVIDERS={
  alpaca:{id:'alpaca',label:'Alpaca Markets (US Data)',market:'US ($)',fields:['apiKey','apiSecret']},
  zerodha:{id:'zerodha',label:'Zerodha Kite Connect (NSE)',market:'India (₹)',fields:['apiKey','accessToken']},
  dhan:{id:'dhan',label:'Dhan HQ Data API (NSE/F&O)',market:'India (₹)',fields:['clientId','accessToken']}
};

const mask=v=>{
  const s=String(v||'').trim();
  if(!s)return null;
  return s.length<=4?'••••':'••••'+s.slice(-4);
};

function createBrokerBridges({publicKeyPem,fetchImpl=globalThis.fetch,now=Date.now}={}){
  // One bridge per authenticated session. Broker secrets never enter a shared file.
  let state={plan:'free',licenseKey:'',licenseInfo:null,brokers:{},updatedAt:null};

  function configure({plan,licenseKey,provider,credentials,clear=false}={}){
    const nextState=structuredClone(state);
    if(plan!==undefined){
      if(!Object.hasOwn(PLANS,plan))throw Object.assign(Error('Select a valid Parallax tier.'),{status:400});
      nextState.plan=plan;
    }
    if(licenseKey!==undefined){
      const clean=String(licenseKey||'').trim();
      if(clean.length>512)throw Object.assign(Error('License key is too long.'),{status:400});
      nextState.licenseKey=clean;
      if(!clean){
        nextState.licenseInfo=null;
      }else if(clean.startsWith('PRLX1.')){
        const verified=verifyLicense(clean,{...(publicKeyPem?{publicKeyPem}:{}),now:now()});
        if(!verified.valid)throw Object.assign(Error(verified.reason||'Invalid license token.'),{status:400});
        nextState.licenseInfo=verified;
        if(plan===undefined&&Object.hasOwn(PLANS,verified.plan))nextState.plan=verified.plan;
      }else{
        nextState.licenseInfo={valid:false,mode:'preview',reason:'Unverified preview key (signed PRLX1 token required for production entitlements).'};
      }
    }
    if(provider!==undefined){
      if(!Object.hasOwn(PROVIDERS,provider))throw Object.assign(Error('Unsupported broker feed provider.'),{status:400});
      if(clear){
        nextState.brokers[provider]={};
      }else{
        const spec=PROVIDERS[provider],next={};
        for(const k of spec.fields){
          const val=String(credentials?.[k]||'').trim();
          if(!val||val.length>256||/[^!-~]/.test(val))throw Object.assign(Error('Enter valid '+provider+' '+k+'.'),{status:400});
          next[k]=val;
        }
        next.configuredAt=new Date(now()).toISOString();
        nextState.brokers[provider]=next;
      }
    }
    state={...nextState,updatedAt:new Date(now()).toISOString()};
    return status();
  }

  function status(){
    const providers=Object.values(PROVIDERS).map(spec=>{
      const saved=state.brokers[spec.id]||{};
      const configured=spec.fields.every(k=>typeof saved[k]==='string'&&saved[k].length>0);
      return {
        id:spec.id,label:spec.label,market:spec.market,configured,
        masked:configured?Object.fromEntries(spec.fields.map(k=>[k,mask(saved[k])])):null,
        configuredAt:saved.configuredAt||null
      };
    });
    return {
      plan:PLANS[state.plan]||PLANS.free,
      plans:Object.values(PLANS),
      licenseConfigured:Boolean(state.licenseKey),
      licenseMasked:mask(state.licenseKey),
      licenseInfo:state.licenseInfo,
      providers,
      updatedAt:state.updatedAt
    };
  }

  function credentials(provider){
    if(!Object.hasOwn(PROVIDERS,provider))return null;
    const saved=state.brokers[provider]||{};
    return PROVIDERS[provider].fields.every(k=>typeof saved[k]==='string'&&saved[k].length>0)?saved:null;
  }

  async function fetchIndianQuote(symbol){
    const sym=String(symbol||'').trim().toUpperCase();
    if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(sym))return null;
    const kite=credentials('zerodha');
    if(!kite)return null;
    const key='NSE:'+sym;
    const url='https://api.kite.trade/quote?i='+encodeURIComponent(key);
    const res=await fetchImpl(url,{
      signal:AbortSignal.timeout(5500),
      redirect:'error',
      headers:{
        'X-Kite-Version':'3',
        Authorization:'token '+kite.apiKey+':'+kite.accessToken,
        Accept:'application/json'
      }
    });
    if(!res.ok)throw Error('Zerodha Kite HTTP '+res.status);
    const payload=await res.json();
    const q=payload?.data?.[key];
    const lastPrice=Number(q?.last_price);
    if(!Number.isFinite(lastPrice)||lastPrice<=0)throw Error('Invalid Kite quote payload');
    const ts=q?.timestamp?Date.parse(String(q.timestamp).replace(' ','T')+'+05:30'):now();
    const asOf=new Date((Number.isFinite(ts)?ts:now())+19800000).toISOString().slice(0,10);
    const ohlc=q.ohlc||{};
    const bar={
      date:asOf,
      close:+lastPrice.toFixed(2),
      ...(Number.isFinite(ohlc.open)&&ohlc.open>0?{open:+Number(ohlc.open).toFixed(2)}:{}),
      ...(Number.isFinite(ohlc.high)&&ohlc.high>0?{high:+Number(ohlc.high).toFixed(2)}:{}),
      ...(Number.isFinite(ohlc.low)&&ohlc.low>0?{low:+Number(ohlc.low).toFixed(2)}:{}),
      ...(Number.isFinite(q.volume)&&q.volume>=0?{volume:Math.round(q.volume)}:{})
    };
    return {
      symbol:sym,
      price:bar.close,
      asOf,
      bar,
      currency:'INR',
      delivery:'Zerodha Kite · Authorized BYO feed',
      source:'Zerodha Kite Connect',
      url:'https://kite.zerodha.com/'
    };
  }

  async function checkConnection(provider){
    if(!Object.hasOwn(PROVIDERS,provider))throw Object.assign(Error('Choose a supported provider.'),{status:400});
    if(!credentials(provider))throw Object.assign(Error('Enter credentials for this session first.'),{status:400});
    if(provider==='dhan')throw Object.assign(Error('Connection verification is unavailable for Dhan.'),{status:422});
    try{
      if(provider==='zerodha'){
        const quote=await fetchIndianQuote('TCS');
        return {provider,ok:true,checkedAt:new Date(now()).toISOString(),symbol:'TCS',asOf:quote.asOf};
      }
      const keys=credentials('alpaca');
      const r=await fetchImpl('https://data.alpaca.markets/v2/stocks/AAPL/bars/latest?feed=iex',{redirect:'error',signal:AbortSignal.timeout(5500),headers:{'APCA-API-KEY-ID':keys.apiKey,'APCA-API-SECRET-KEY':keys.apiSecret,Accept:'application/json'}});
      const data=r.ok?await r.json():null;
      if(!data?.bar?.t||!Number.isFinite(data.bar.c)||data.bar.c<=0)throw Error('Unavailable');
      return {provider,ok:true,checkedAt:new Date(now()).toISOString(),symbol:'AAPL',asOf:String(data.bar.t).slice(0,10)};
    }catch{throw Object.assign(Error('Provider could not verify this connection. Check the key, permissions and network, then retry.'),{status:502});}
  }
  return {status,configure,credentials,fetchIndianQuote,checkConnection,PLANS,PROVIDERS};
}

module.exports={createBrokerBridges,PLANS,PROVIDERS};
