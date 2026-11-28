'use strict';
// Reuse an existing local Express installation, retaining its precise transitive versions and licenses.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const destRoot=path.join(__dirname,'node_modules'),versions=new Map();
function packageDirectory(request,name){
 for(const dir of request.resolve.paths(name)||[]){
  const loc=path.join(dir,name),manifest=path.join(loc,'package.json');
  if(fs.existsSync(manifest)&&JSON.parse(fs.readFileSync(manifest)).name===name)return loc;
 }
 throw Error('Missing manifest for '+name);
}
function install(name,request,preferred){
 const src=packageDirectory(request,name),manifest=JSON.parse(fs.readFileSync(path.join(src,'package.json'),'utf8'));
 const common=path.join(destRoot,name),dest=versions.has(common)&&versions.get(common)!==manifest.version?path.join(preferred,name):common;
 if(versions.get(dest)===manifest.version)return;
 const present=fs.existsSync(dest);
 if(present&&JSON.parse(fs.readFileSync(path.join(dest,'package.json'))).version!==manifest.version)throw Error('Existing package differs at '+dest+'. Use npm install for this dependency tree.');
 versions.set(dest,manifest.version);
 if(!present){
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.cpSync(src,dest,{recursive:true,filter:item=>!['node_modules','.git'].includes(path.basename(item))});
 }
 const next=createRequire(path.join(src,'package.json'));
 for(const child of Object.keys(manifest.dependencies||{}))install(child,next,path.join(dest,'node_modules'));
}
if(require.main===module){
 const parent=createRequire(path.resolve(__dirname,'..','package.json'));
 const request=(()=>{try{parent.resolve('express');return parent;}catch{return createRequire(path.join(__dirname,'package.json'));}})();
 if(require(request.resolve('express/package.json')).version!==require('./package.json').dependencies.express)throw Error('Pinned Express version unavailable locally.');
 install('express',request,destRoot);
 console.log('Verified or installed '+versions.size+' local packages for offline mode.');
}
