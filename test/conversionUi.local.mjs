import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const port=5189,base=`http://127.0.0.1:${port}`;
const require=createRequire(import.meta.url);
const vite=resolve(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port',String(port),'--strictPort','--bypass-lock'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,VITE_PROCUREMENT_CHAT_PILOT:'1',VITE_API_MODE:'local',VITE_LOCAL_API_BASE_URL:'http://127.0.0.1:5000/api'},stdio:['ignore','pipe','pipe'],windowsHide:true,
});
let serverOutput='';for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{serverOutput+=String(chunk).slice(0,1000)});
const waitForServer=async()=>{let failure='';for(let i=0;i<80;i++){try{const response=await fetch(base+'/test/conversion-ui-harness.html');if(response.ok)return;failure='HTTP '+response.status;}catch(error){failure=error.cause?.code||error.message}await new Promise(done=>setTimeout(done,150));}throw Error('Vite did not start: '+failure+' '+serverOutput.slice(0,1000));};
const respond=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,data})});
const id='11111111-1111-4111-8111-111111111111';
const complete={id,filename:'original.xlsx',sourceTitle:'original.xlsx',target:'quotation',revisionId:id,
  draft:{target:'quotation',fields:{supplierName:'Marine Supply'},lines:[{item:'1',stableLineId:'line-1',description:'Valve',quantity:'2',uom:'EA',quoteStatus:'Quoted',unitPrice:'10',lineTotal:'20'}],warnings:[],charges:[],printedTotals:{total:'20'},validation:{recognized:true,manualRows:1,importReady:true}},
  turns:[{id,instruction:'Convert original.xlsx',reply:'Workbook ready.',provider:{state:'completed',routes:['Primary']},target:'quotation',status:'converted',workbookProduced:true,manualImporterRecognized:true}]};
const limited={...complete,draft:null,turns:[{id,instruction:'Convert original.xlsx',reply:'Rate limited. Source saved.',provider:{state:'unavailable',reason:'rate_limited',routes:['Primary','Backup'],retryAt:new Date(Date.now()+60_000).toISOString()},target:'quotation',status:'failed',workbookProduced:false,manualImporterRecognized:false}]};
let browser;
try{
  await waitForServer();
  browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  for(const [mode,record] of [['complete',complete],['rate',limited]]){
    const context=await browser.newContext();let posts=0;
    await context.route('http://127.0.0.1:5000/api/**',route=>{
      const url=new URL(route.request().url());
      if(route.request().method()==='POST'){posts++;return respond(route,{id});}
      if(url.pathname.endsWith('/conversion-chat/'+id))return respond(route,record);
      return respond(route,[]);
    });
    const page=await context.newPage();
    await page.goto(base+'/test/conversion-ui-harness.html');
    // The record response is switched by route interception before the component loads.
    await page.getByRole('button',{name:'Choose next file'}).waitFor();
    const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Choose next file'}).click();
    await (await chooser).setFiles([]);
    assert.equal(posts,0);
    await page.getByRole('button',{name:'Choose next file'}).waitFor();
    const selected=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Choose next file'}).click();
    await (await selected).setFiles({name:'next.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('next-file')});
    await page.getByText('next.xlsx').waitFor();
    assert.equal(await page.getByLabel('Convert to').inputValue(),'quotation');
    assert.equal(posts,0);
    await context.close();
  }
  const context=await browser.newContext();await context.route('http://127.0.0.1:5000/api/**',route=>respond(route,[]));
  const page=await context.newPage();
  for(const width of [1200,375]){
    await page.setViewportSize({width,height:800});
    await page.goto(base+'/test/conversion-ui-harness.html?mode=quotation');
    const button=page.getByRole('button',{name:'Add supplier quotation'});await button.waitFor();
    const geometry=await button.evaluate(element=>{const box=element.getBoundingClientRect(),description=element.previousElementSibling.querySelector('p').getBoundingClientRect();return {width:box.width,height:box.height,scrollWidth:element.scrollWidth,clientWidth:element.clientWidth,top:box.top,descriptionBottom:description.bottom,whiteSpace:getComputedStyle(element).whiteSpace,outline:getComputedStyle(element).outlineStyle};});
    assert.ok(geometry.height>=44 && geometry.scrollWidth<=geometry.clientWidth && geometry.whiteSpace==='nowrap',JSON.stringify(geometry));
    if(width===375)assert.ok(geometry.top>=geometry.descriptionBottom,JSON.stringify(geometry));
    await button.focus();assert.equal(await button.evaluate(element=>getComputedStyle(element).outlineStyle),'solid');
    await button.click();await page.getByRole('button',{name:'Close'}).waitFor();
  }
  await context.close();
  console.log('Simulated UI checks passed: next-file select/cancel, no empty conversion, desktop/mobile quotation button.');
}finally{await browser?.close();server.kill();}
