import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {test as base} from '@playwright/test';
export {expect} from '@playwright/test';
export const test=base.extend({
 authoredCoverage:[async({context},use)=>{
  await context.exposeBinding('__sudokuCoverageSave',(_source,data)=>{
   if(!data||typeof data!=='object'||Array.isArray(data))return;
   writeFileSync(join(process.env.SUDOKU_COVERAGE_RAW,randomUUID()+'.json'),JSON.stringify(data),{flag:'wx'});
  });
  await context.addInitScript(()=>{
   addEventListener('pagehide',()=>{
    if(globalThis.__coverage__) void globalThis.__sudokuCoverageSave(globalThis.__coverage__).catch(()=>{});
   });
  });
  await use();
  for(const p of context.pages()) {
   if(!p.isClosed())await p.evaluate(async()=>{
    if(globalThis.__coverage__)await globalThis.__sudokuCoverageSave(globalThis.__coverage__);
   });
  }
 },{auto:true}]
});
