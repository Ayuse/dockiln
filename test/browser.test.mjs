import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
test('mobile landing, workspace registration, starter editor and live WASM PDF',async()=>{
  const dir=await mkdtemp(tmpdir()+'/dockiln-browser-');
  const app=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'17914',DATA_DIR:dir,COOKIE_SECURE:'false'},stdio:'ignore'});
  let browser;
  try{
    const url='http://127.0.0.1:17914';
    for(let i=0;i<60;i++){if(await fetch(url+'/health').then(r=>r.ok).catch(()=>false))break;await wait(100);}
    browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage'],env:{PATH:process.env.PATH,HOME:'/tmp'}});
    const tab=await browser.newPage();tab.on('console',m=>console.log('Browser:',m.text()));tab.on('pageerror',console.error);tab.on('requestfailed',r=>console.log('Request:',r.url(),r.failure()));await tab.setViewport({width:390,height:844});await tab.goto(url);
    assert.equal(await tab.$eval('h1',e=>e.textContent),'Your data.Beautiful documents.');
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await tab.goto(url+'/app');
    const click=async text=>{await tab.locator('::-p-text('+text+')').click();};
    await click('New to DocKiln');await tab.type('[name=email]','browser@example.test');await tab.type('[name=password]','original password 1234');await tab.click('form button.button');
    await click('Browse templates');await tab.click('.preset');
    await tab.waitForSelector('.preview a[href^="blob:"]',{timeout:30000});
    const signature=await tab.$eval('.preview a',async a=>new TextDecoder().decode((await (await fetch(a.href)).arrayBuffer()).slice(0,5)));
    assert.equal(signature,'%PDF-');
    await click('Publish version');await tab.waitForSelector('.message');assert.match(await tab.$eval('.message',e=>e.textContent),/Published version 1/);
  }finally{await browser?.close();app.kill();await rm(dir,{recursive:true,force:true});}
});
