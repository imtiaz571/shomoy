const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const puppeteer=require(process.env.HALLMARK_PUPPETEER || path.join(require('node:os').homedir(),'.codex/skills/hallmark/node_modules/puppeteer-core'));
const root=path.resolve('frontend'), origin='https://local.invalid';
const fixture={id:'demo',name:'Sample',access:'owner',is_self:true};
const data={id:'test',profiles:[fixture]}, reports=[{id:'a',kind:'report',status:'pending_review',filename:'Sample.pdf'},{id:'b',kind:'report',status:'confirmed',filename:'Read.pdf'}];
const calls=[],errors=[];
let broken=false;
let failEntry=false;
async function tab(browser){
 const page=await browser.newPage();
 await page.setViewport({width:390,height:820});
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',r=>{
  const u=new URL(r.url()),url=u.pathname;
  if(u.origin!==origin)return r.abort();
  if(url.endsWith('/lib/report-ocr.mjs')) {
    return r.respond({contentType:'text/javascript',body:'export async function readDocumentText(){return {text:"sample",truncated:false}}'});
  }
  if(url.startsWith('/api/')){
    calls.push([r.method(),url,r.headers().authorization]);
    let body;
    if(url==='/api/account')body=data;
    else if(url==='/api/profiles/demo')body={...fixture,reports};
    else if(url.endsWith('/auth/logout'))body={signed_out:true};
    else if(url.endsWith('/push'))body=r.method()==='GET'?{public_key:'YWJj',endpoint:'sample'}:{subscribed:true};
    else if(url.endsWith('/reports'))body={id:'f',content_type:'image/png',handwriting_available:true};
    else if(url.endsWith('/extract-handwriting') || url.endsWith('/extract'))body={text:'demo',lines:[]};
    else if(url.endsWith('/assistant/chats'))body={chats:[]};
    else if(url.endsWith('/calendar'))body={available:false};
    else if(url.endsWith('/medicine-schedule'))body={plans:[],daily_history:[],routine:{},reminders_enabled:true};
    else if(url.endsWith('firebase-config'))body={};
    else return r.respond({status:404,contentType:'application/json',body:'{}'});
    return r.respond({contentType:'application/json',body:JSON.stringify(body)});
  }
  if(failEntry && url.endsWith('/js/app.js')) return r.abort();
  if(broken && url.endsWith('/screens/auth.js'))return r.abort();
  const file=r.resourceType()==='document'?path.join(root,'index.html'):path.resolve(root,'.'+url);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();
  return r.respond({contentType:({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
 });
 await page.evaluateOnNewDocument(()=>{sessionStorage.setItem('somoy_splash_seen','1');localStorage.setItem('somoy_language','en')});
 page.setDefaultTimeout(5000);
 return page;
}
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const page=await tab(browser);
 await page.goto(origin);await page.waitForSelector('main');
 await page.click('main a[href="/register"]');
 await page.waitForSelector('#reg-password');
 assert.deepEqual(await page.evaluate(()=>[document.activeElement.tagName,document.querySelector('#sr-announcer').textContent]),['H1','Create account']);
 await page.click('.password-toggle');
 assert.equal(await page.$eval('#reg-password',e=>e.type),'text');
 await page.type('#reg-password','samplepw');
 await page.type('#reg-confirm','sam');
 assert.equal(await page.$eval('#password-error',e=>e.hidden),false);
 await page.type('#reg-confirm','plepw');
 assert.equal(await page.$eval('#reg-confirm',e=>e.checkValidity()),true);
 console.log('PASS navigation, focus, announcement and password controls');
 const retry=await tab(browser);
 broken=true;await retry.goto(origin+'/register');await retry.waitForSelector('main button');
 assert.equal(await retry.$eval('main button',e=>e.textContent),'Retry');
 broken=false;await retry.click('main button');await retry.waitForSelector('#reg-password');await retry.close();
 const entry=await tab(browser);
 failEntry=true;await entry.goto(origin);await entry.waitForSelector('#boot-retry:not([hidden])');
 failEntry=false;await entry.click('#boot-retry');await entry.waitForSelector('#home-title');await entry.close();
 const blocked=await tab(browser);
 await blocked.evaluateOnNewDocument(()=>{for(const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{get(){throw new DOMException('Denied','SecurityError')}})});
 await blocked.goto(origin);await blocked.waitForSelector('#home-title');await blocked.close();
 console.log('PASS failed import, retry and blocked storage');
 await page.close();
 const a=await tab(browser);
 await a.goto(origin);await a.waitForSelector('main');
 await a.evaluate(()=>{localStorage.setItem('somoy_session','web.demo');localStorage.setItem('somoy_user',JSON.stringify({name:'Test',id:'test',expiresAt:new Date(Date.now()+600000).toISOString()}))});
 await a.goto(origin+'/account');await a.waitForSelector('#tab-pending-badge:not([hidden])');
 assert.equal(await a.$eval('#tab-pending-badge',e=>e.textContent),'1');
 for (const url of ['/reports/upload','/prescriptions/upload']) {
   await a.goto(origin+url);await a.waitForSelector('input[type=file]');
   await a.evaluate(()=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([137,80,78,71,13,10,26,10])],'test.png',{type:'image/png'}));const input=document.querySelector('input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change'))});
   await a.waitForSelector('main .checkbox-row input');
   assert.equal(await a.$eval('main .checkbox-row input',e=>e.checked),false);
 }
 console.log('PASS one pending review and opt-in cloud reading on both upload forms');
 await a.evaluate(async()=>{
   const {SOMOY_API:api}=await import('/assets/js/api/index.js');
   const sample=()=>new File(['synthetic'],'test.png',{type:'image/png'});
   await api.createReportDraft('demo',{file:sample(),readText:true});
   await api.createPrescriptionDraft('demo',{file:sample(),readText:true,allowCloud:true});
   await api.createReportDraft('demo',{file:sample(),readText:false});
 });
 assert.deepEqual(calls.filter(([m,u])=>m==='POST'&&u.includes('/extract')).map(([,u])=>u.split('/').pop()),['extract','extract-handwriting']);
 console.log('PASS local OCR, explicit cloud reading and manual entry routing');
 await a.goto(origin+'/assistant');await a.waitForSelector('.assistant-cloud input');
 assert.equal(await a.$eval('.assistant-cloud input',e=>e.checked),false);
 await a.goto(origin+'/medicines');await a.waitForSelector('#reminders-toggle');
 assert.equal(await a.$eval('#reminders-toggle',e=>e.checked),false);
 console.log('PASS assistant privacy default and reminder indicator without a subscription');
 const values=await a.evaluate(async()=>{
  const {SOMOY_API:api}=await import('/assets/js/api/index.js');
  const day=api.medicinesViewFrom('demo','2026-01-01',{plans:[{id:'plan',label:'Sample',doses:[{at:'08:00',period:'morning',status:'missed'},{at:'09:00',period:'morning',status:'skipped'}]}]});
  const result=day.groups.morning.map(d=>d.log.status);
  Object.defineProperty(window,'Notification',{value:{requestPermission:async()=> 'denied',permission:'denied'}});
  try{await api.updateReminderSettings('demo',{remindersEnabled:true})}catch(e){result.push(e.message)}
  return result;
 });
 assert.deepEqual(values.slice(0,2),['missed','skipped']);
 assert.match(values[2],/Allow notifications/);
 assert.equal(calls.some(([method,url])=>method==='PUT'&&/push|routine/.test(url)),false);
 await a.evaluate(async()=>{
  const {SOMOY_API:api}=await import('/assets/js/api/index.js');
  const subscription={endpoint:'sample',toJSON:()=>({endpoint:'sample'}),unsubscribe:async()=>{window.unsubscribed=true;return true}};
  const reg={active:{scriptURL:location.origin+'/assets/js/reminders-worker.js'},pushManager:{getSubscription:async()=>subscription},getNotifications:async()=>[{close(){window.closedNotice=true}}]};
  Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>reg,getRegistration:async()=>reg}});
  Notification.requestPermission=async()=>'granted';Notification.permission='granted';
  await api.updateReminderSettings('demo',{remindersEnabled:true});
 });
 assert(calls.some(([m,u])=>m==='PUT'&&u.endsWith('/push')));
 console.log('PASS missed vs skipped, denied permission and mock subscription');
 const other=await tab(browser);await other.goto(origin+'/account');await other.waitForSelector('#tab-pending-badge');
 await a.evaluate(async()=>{const {SOMOY_API:api}=await import('/assets/js/api/index.js');await api.signOut()});
 await other.waitForSelector('#auth-email');
 assert(await a.evaluate(()=>window.unsubscribed&&window.closedNotice&&!localStorage.getItem('somoy_session')));
 assert(calls.some(([m,u,h])=>m==='POST'&&u.endsWith('/logout')&&h==='Bearer web.demo'));
 assert.deepEqual(errors,[]);
 console.log('PASS sign-out, reminder cleanup and cross-tab logout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

