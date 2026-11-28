'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
function dpapi(input,mode){
 const cmd="Add-Type -AssemblyName System.Security; $raw=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $result=[System.Security.Cryptography.ProtectedData]::"+mode+"($raw,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result))";
 const answer=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',cmd],{input:input.toString('base64'),encoding:'utf8',timeout:15000,windowsHide:true});
 if(answer.status!==0||!answer.stdout)throw Error('Windows account key protection unavailable. Sign in with the Windows profile that owns this desk.');
 return Buffer.from(answer.stdout.trim(),'base64');
}
function write(file,cfg,fresh=false){
 const contents=process.platform==='win32'?{format:'Windows-DPAPI',boxed:dpapi(Buffer.from(JSON.stringify(cfg)),'Protect').toString('base64')}:cfg;
 if(fresh){fs.writeFileSync(file,JSON.stringify(contents),{flag:'wx',mode:0o600});return;}
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(contents),{flag:'wx',mode:0o600});fs.renameSync(tmp,file);
}
function read(file){
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 if(data.format==='Windows-DPAPI')return JSON.parse(dpapi(Buffer.from(data.boxed,'base64'),'Unprotect'));
 if(process.platform==='win32')write(file,data);
 return data;
}
module.exports={read,write};
