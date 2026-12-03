import { expect, test } from '@playwright/test';
import type {Page} from '@playwright/test';
import {INITIAL_PUZZLE, solve} from '../../src/lib/sudoku';
const field=(p:Page,r:number,c:number)=>p.getByRole('textbox',{name:new RegExp('^Row '+r+', column '+c+'(?:,|$)')});
async function open(p:Page){
 await p.setViewportSize({width:430,height:940});
 await p.goto('/');
 await p.getByRole('button',{name:/bring your own puzzle/i}).click();
 const dialog=p.getByRole('dialog');
 await expect(dialog.getByRole('button',{name:'Close import'})).toBeFocused();
 return dialog;
}
async function png(p:Page,w:number,h:number){
 const url=await p.evaluate(([w,h])=>{
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  const x=c.getContext('2d')!;x.fillStyle='white';x.fillRect(0,0,w,h);return c.toDataURL();
 },[w,h]);
 return {name:'grid.png',mimeType:'image/png',buffer:Buffer.from(url.split(',')[1],'base64')};
}
test('manual review supports arrow navigation, erasing, and rejecting a completed grid',async({page})=>{
 const dialog=await open(page);
 await dialog.getByRole('button',{name:'Enter numbers manually'}).click();
 await expect(field(page,1,1)).toBeFocused();
 await page.keyboard.press('ArrowLeft');
 await expect(field(page,1,1)).toBeFocused();
 await page.keyboard.press('ArrowRight');
 await expect(field(page,1,2)).toBeFocused();
 await page.keyboard.press('ArrowDown');
 await expect(field(page,2,2)).toBeFocused();
 await page.keyboard.press('ArrowUp');
 await page.keyboard.press('ArrowLeft');
 await expect(field(page,1,1)).toBeFocused();
 await page.keyboard.press('3');
 await expect(field(page,1,1)).toHaveValue('3');
 for(const key of ['Delete','0','Backspace']){
  await page.keyboard.press('3');
  await page.keyboard.press(key);
  await expect(field(page,1,1)).toHaveValue('');
 }
 await dialog.getByRole('button',{name:'Use this puzzle'}).click();
 await expect(dialog.getByText(/Add at least 17 more numbers/)).toBeVisible();
 const solved=solve(INITIAL_PUZZLE)!;
 for(let i=0;i<81;i++) await field(page,Math.floor(i/9)+1,(i%9)+1).fill(String(solved[i]));
 await dialog.getByRole('button',{name:'Use this puzzle'}).click();
 await expect(dialog.getByText(/already filled in/)).toBeVisible();
 await dialog.getByRole('button',{name:'Back',exact:true}).click();
 await expect(dialog.getByRole('button',{name:'Enter numbers manually'})).toBeVisible();
 const close=dialog.getByRole('button',{name:'Close import'});
 await close.focus();
 await page.keyboard.press('Shift+Tab');
 await expect(close).not.toBeFocused();
 await page.keyboard.press('Tab');
 await expect(close).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
});
test('photo review can adjust, move, resize and reset the crop',async({page})=>{
 await page.goto('/');
 await page.getByLabel('Upload a puzzle image').setInputFiles(await png(page,300,300));
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByText('Just the nine-by-nine.')).toBeVisible();
 const width=dialog.getByRole('slider',{name:'Width',exact:true});
 const x=dialog.getByRole('slider',{name:'Horizontal position'});
 const w0=await width.inputValue(),x0=await x.inputValue();
 await width.press('Home');
 await expect(width).toHaveValue('0.12');
 await dialog.getByRole('button',{name:'Reset frame'}).click();
 await expect(width).toHaveValue(w0);
 const crop=dialog.locator('.import-crop-box');
 const b=(await crop.boundingBox())!;
 await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
 await page.mouse.down();await page.mouse.move(b.x+b.width/2+12,b.y+b.height/2+10,{steps:3});await page.mouse.up();
 expect(await x.inputValue()).not.toBe(x0);
 const handle=(await dialog.locator('.import-crop-handle').boundingBox())!;
 await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
 await page.mouse.down();await page.mouse.move(handle.x+handle.width/2-30,handle.y+handle.height/2-30,{steps:3});await page.mouse.up();
 expect(Number(await width.inputValue())).toBeLessThan(Number(w0));
 await dialog.getByRole('button',{name:'Enter manually',exact:true}).click();
 await expect(dialog.getByText('A quick double-check.')).toBeVisible();
 await dialog.getByRole('button',{name:'Adjust photo'}).click();
 await dialog.getByRole('button',{name:'New photo'}).click();
 await expect(dialog.getByRole('button',{name:'Enter numbers manually'})).toBeVisible();
});
test('tiny and corrupt photos are rejected without leaving upload',async({page})=>{
 const dialog=await open(page);
 const file=dialog.getByLabel('Choose a puzzle image');
 await file.setInputFiles(await png(page,120,120));
 await expect(dialog.getByText(/image is too small/)).toBeVisible();
 await file.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not a PNG')});
 await expect(dialog.getByText(/could not open this image/)).toBeVisible();
});
test('missing camera reports a fallback distinct from permission denial',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('No camera','NotFoundError');};});
 await page.getByRole('button',{name:'Scan with your camera'}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByText(/No camera was found/)).toBeVisible();
 await expect(dialog.getByRole('button',{name:/choose or take a photo/i})).toBeVisible();
});
