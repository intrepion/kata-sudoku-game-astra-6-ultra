import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import instrument from 'istanbul-lib-instrument';
import {scope} from './scope.mjs';
const paths=new Set(scope.map(p=>resolve(p)));
export default defineConfig({
 plugins:[{name:'authored-coverage',enforce:'pre',transform(code,id){
  const source=id.split('?')[0];
  if(id.includes('?')||!paths.has(source))return null;
  if(code!==readFileSync(source,'utf8'))throw Error('Expected original TS/TSX: '+source);
  const ins=instrument.createInstrumenter({esModules:true,parserPlugins:['typescript','jsx'],produceSourceMap:true,compact:false,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false});
  return {code:ins.instrumentSync(code,source),map:ins.lastSourceMap()};
 }},react()],
 server:{host:'127.0.0.1',port:5186,strictPort:true}
});
