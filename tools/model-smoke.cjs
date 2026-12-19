'use strict';
const endpoint='http://127.0.0.1:11434/api/chat';
const localModel=/^(?:parallax-research(?::latest)?|qwen3\.5:(?:0\.8b|2b|4b|9b))$/;

async function smoke(model,{request=fetch,timeout=150000}={}) {
  if(!localModel.test(model))throw Error('Choose one of the supported local models.');
  const response=await request(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(timeout),
    body:JSON.stringify({model,stream:false,think:false,keep_alive:0,
      messages:[{role:'user',content:'Reply with the single word OK.'}],options:{num_predict:12,num_ctx:2048,temperature:0}})
  });
  const result=await response.json();
  if(!response.ok||result.error)throw Error(String(result.error||`Ollama returned HTTP ${response.status}`).slice(0,400));
  if(result.done!==true||typeof result.message?.content!=='string'||!result.message.content.trim()){
    throw Error('Ollama did not return generated text.');
  }
}

module.exports={smoke};
if(require.main===module)smoke(process.argv[2]).then(()=>{
  console.log(`Ran local inference with ${process.argv[2]}.`);
}).catch(error=>{
  console.error(`Local inference failed: ${error.message} Check the Ollama server log and repair or update the official native runtime if its runner failed.`);
  process.exitCode=1;
});
