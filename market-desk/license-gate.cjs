'use strict';
const crypto=require('node:crypto');

const BUNDLED_PUBLIC_KEY_PEM=`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAm/UpB87xyTDC5QVrdnp/HloU6ttuEZsLc03fsmf2VYE=
-----END PUBLIC KEY-----`;

const ALLOWED_PLANS=new Set(['quant_pro','nri_tax_pro','advisor_desk']);

function verifyLicense(token,{publicKeyPem=BUNDLED_PUBLIC_KEY_PEM,now=Date.now()}={}){
  const raw=String(token||'').trim();
  if(!raw)return {valid:false,reason:'No license token supplied.'};
  const parts=raw.split('.');
  if(parts.length!==3||parts[0]!=='PRLX1'||!parts[1]||!parts[2]){
    return {valid:false,reason:'Not a signed PRLX1 license key.'};
  }
  try{
    const payloadBuf=Buffer.from(parts[1],'base64url');
    const sigBuf=Buffer.from(parts[2],'base64url');
    const ok=crypto.verify(null,payloadBuf,publicKeyPem,sigBuf);
    if(!ok)return {valid:false,reason:'License signature verification failed.'};
    const payload=JSON.parse(payloadBuf.toString('utf8'));
    if(!payload||typeof payload!=='object')return {valid:false,reason:'Malformed license payload.'};
    if(!ALLOWED_PLANS.has(payload.plan))return {valid:false,reason:'Unsupported plan entitlement in license.'};
    const holder=String(payload.holder||'').trim();
    if(!holder||holder.length>120)return {valid:false,reason:'Missing license holder.'};
    const expiresAt=String(payload.expiresAt||'');
    const expMs=Date.parse(expiresAt);
    if(!Number.isFinite(expMs))return {valid:false,reason:'Invalid license expiration timestamp.'};
    if(expMs<=now)return {valid:false,expired:true,reason:'License expired on '+expiresAt.slice(0,10)+'.',plan:payload.plan,holder,expiresAt};
    const seats=Number.isInteger(payload.seats)&&payload.seats>0?payload.seats:1;
    return {
      valid:true,
      plan:payload.plan,
      holder,
      expiresAt,
      issuedAt:typeof payload.issuedAt==='string'?payload.issuedAt:null,
      seats,
      source:'ed25519'
    };
  }catch{
    return {valid:false,reason:'Corrupt or unreadable license token.'};
  }
}

module.exports={verifyLicense,BUNDLED_PUBLIC_KEY_PEM,ALLOWED_PLANS};
