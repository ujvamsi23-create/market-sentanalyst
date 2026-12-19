'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

const VALID_PLANS=new Set(['quant_pro','nri_tax_pro','advisor_desk']);

function signLicense({privateKeyPem,plan='quant_pro',holder,days=365,seats=1,now=Date.now()}={}){
  if(!privateKeyPem)throw Error('privateKeyPem is required.');
  if(!VALID_PLANS.has(plan))throw Error('plan must be one of quant_pro, nri_tax_pro, advisor_desk.');
  const cleanHolder=String(holder||'').trim();
  if(!cleanHolder||cleanHolder.length>120)throw Error('holder must be 1–120 characters.');
  const durDays=Math.max(1,Math.min(3650,Number(days)||365));
  const payload={
    v:1,
    plan,
    holder:cleanHolder,
    seats:Math.max(1,Math.round(Number(seats)||1)),
    issuedAt:new Date(now).toISOString(),
    expiresAt:new Date(now+durDays*86400000).toISOString()
  };
  const payloadBuf=Buffer.from(JSON.stringify(payload),'utf8');
  const body=payloadBuf.toString('base64url');
  const sig=crypto.sign(null,payloadBuf,privateKeyPem).toString('base64url');
  return 'PRLX1.'+body+'.'+sig;
}

function generateOperatorKeypair(outDir){
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const privPem=privateKey.export({type:'pkcs8',format:'pem'});
  const pubPem=publicKey.export({type:'spki',format:'pem'});
  if(outDir){
    fs.mkdirSync(outDir,{recursive:true,mode:0o700});
    fs.writeFileSync(path.join(outDir,'parallax-license-private.pem'),privPem,{mode:0o600});
    fs.writeFileSync(path.join(outDir,'parallax-license-public.pem'),pubPem,{mode:0o644});
  }
  return {publicKeyPem:pubPem,privateKeyPem:privPem};
}

if(require.main===module){
  const args=process.argv.slice(2);
  const flag=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
  if(args.includes('--init-key')){
    const dir=path.resolve(flag('--init-key')||'.');
    const keys=generateOperatorKeypair(dir);
    console.log('Generated operator Ed25519 keypair in '+dir+'\nPublic key:\n'+keys.publicKeyPem.trim());
    process.exit(0);
  }
  const keyFile=flag('--key');
  const holder=flag('--holder');
  if(!keyFile||!holder){
    console.error('Usage:\n  node tools/issue-license.cjs --init-key <dir>\n  node tools/issue-license.cjs --key <private.pem> --holder <email_or_name> [--plan nri_tax_pro] [--days 365] [--seats 1]');
    process.exit(1);
  }
  const priv=fs.readFileSync(path.resolve(keyFile),'utf8');
  console.log(signLicense({
    privateKeyPem:priv,
    plan:flag('--plan')||'quant_pro',
    holder,
    days:flag('--days')||365,
    seats:flag('--seats')||1
  }));
}

module.exports={signLicense,generateOperatorKeypair,VALID_PLANS};
