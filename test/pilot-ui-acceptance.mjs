import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const require=createRequire(import.meta.url);
const vite=resolve(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const base='http://127.0.0.1:5192';
const id='11111111-1111-4111-8111-111111111111';
const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5192','--strictPort','--bypass-lock'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),
  env:{...process.env,VITE_PROCUREMENT_CHAT_PILOT:'1',VITE_API_MODE:'local',VITE_LOCAL_API_BASE_URL:'http://127.0.0.1:5000/api'},
  stdio:['ignore','pipe','pipe'],windowsHide:true,
});
let output='';for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{output+=String(chunk).slice(0,1000)});
async function ready(){for(let i=0;i<80;i++){try{if((await fetch(base+'/test/pilot-ui-acceptance.html')).ok)return}catch{}await new Promise(done=>setTimeout(done,150))}throw Error('Vite did not start: '+output)}
const empty={id,title:'Test requisition',sources:[],jobs:[],lines:[],pdfs:[],messages:[],comparison:null};
const populated={...empty,messages:[
  {id:'u1',kind:'user',body:'Please compare these quotations',details_json:{}},
  {id:'a1',kind:'assistant',body:'The valve prices are ready for review.',details_json:{documentQuestion:{citations:[{sourceId:'s1',filename:'quote.pdf',location:'Page 2',unit:'page',row:2,cells:[]}]}}},
],sources:[],pdfs:[{id:'p1',supplier_name:'Acme',item_count:2,filename:'rfq.pdf'}]};
const intake={id,title:'Existing RFQ',internal_reference:'RFQ-TEST',status:'review',version:1,updated_at:new Date().toISOString(),
  can_manage:true,items:[],documents:[],warnings:[],details_json:{},details_corrections:{},supportsDirectQuotationEntry:false};
const respond=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,data})});
let browser;
try{
 await ready();
 browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 for(const width of [1280,820,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:800}});
  let chatRecord=empty,creates=0;
  await context.route('http://127.0.0.1:5000/api/**',route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(route.request().method()==='POST'&&path.endsWith('/procurement/intake')){creates++;return respond(route,intake)}
   if(path.endsWith('/procurement/chat-pilot/'+id))return respond(route,chatRecord);
   if(path.endsWith('/procurement/intake/'+id))return respond(route,intake);
   if(path.endsWith('/procurement/intake/'+id+'/stages'))return respond(route,{});
   if(path.endsWith('/procurement/intake'))return respond(route,[]);
   return respond(route,[]);
  });
  const page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const open=async mode=>page.goto(base+'/test/pilot-ui-acceptance.html?mode='+mode);
  const noHorizontalOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`horizontal overflow: ${width}`);
  await open('dashboard');
  await page.getByRole('link',{name:'Convert a document'}).click();
  await page.locator('.conversion-workspace').waitFor();
  assert.equal(creates,0);
  await noHorizontalOverflow();
  await open('list');
  const actions=page.locator('.intake-requisitions-page .intake-heading-actions');
  const buttons=actions.getByRole('link');
  assert.equal(await buttons.count(),3);
  const geometry=await buttons.evaluateAll(nodes=>nodes.map(node=>{
   const box=node.getBoundingClientRect(),style=getComputedStyle(node);
   return {height:box.height,top:box.top,bottom:box.bottom,display:style.display,align:style.alignItems,padding:style.padding};
  }));
  assert.ok(geometry.every(box=>box.height>=44&&['inline-flex','flex'].includes(box.display)&&box.align==='center'),JSON.stringify(geometry));
  const divider=await page.locator('.intake-requisitions-page .intake-heading').evaluate(node=>node.getBoundingClientRect().bottom);
  assert.ok(geometry.every(box=>box.bottom<divider),JSON.stringify({geometry,divider}));
  await page.getByRole('link',{name:'Open Procurement Chat Pilot'}).focus();
  assert.equal(await page.getByRole('link',{name:'Open Procurement Chat Pilot'}).evaluate(node=>getComputedStyle(node).outlineStyle),'solid');
  await page.getByRole('link',{name:'Convert a document'}).click();
  await page.locator('.conversion-workspace').waitFor();
  await open('workspace');
  const header=page.getByRole('button',{name:'Convert a document'});
  await header.waitFor();
  await header.click();
  await page.locator('.conversion-workspace').waitFor();
  assert.equal(creates,0);
  assert.equal(await page.getByLabel('Convert to').inputValue(),'request');
  await noHorizontalOverflow();
  await open('quotation');
  await page.getByRole('button',{name:'Add supplier quotation'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Convert to NexaPort Format'}).count(),0);
  await noHorizontalOverflow();
  await open('chat');
  await page.getByRole('heading',{name:'Test requisition'}).waitFor();
  if(width<=900){
   assert.equal(await page.locator('.pilot-rfq-sidebar').isVisible(),false);
   await page.getByRole('button',{name:'Requisitions'}).click();
   assert.equal(await page.locator('.pilot-rfq-sidebar').isVisible(),true);
   await page.getByRole('button',{name:'Requisitions'}).click();
  }else assert.equal(await page.locator('.pilot-rfq-sidebar').evaluate(el=>Math.round(el.getBoundingClientRect().width)),240);
  await noHorizontalOverflow();
  chatRecord=populated;await open('chat');
  await page.getByText('The valve prices are ready for review.').waitFor();
  assert.equal(await page.getByRole('list',{name:'Answer sources'}).getByRole('link',{name:'Download quote.pdf'}).count(),1);
  assert.equal(await page.locator('.pilot-pdf-card').count(),1);
  const positions=await page.locator('.pilot-rfq-messages > li').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().left));
  assert.ok(positions[0]>positions[1],`buyer should be right aligned: ${positions}`);
  await noHorizontalOverflow();
  assert.deepEqual(errors,[]);
  console.log(`${width}x${width===390?844:800}: header action geometry/focus, converter navigation, quotation toolbar, empty/populated chat passed`);
  await context.close();
 }
}finally{await browser?.close();server.kill()}
