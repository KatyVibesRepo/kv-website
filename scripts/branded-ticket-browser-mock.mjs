// No live data, network provider requests, or customer credentials.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const {PNG}=require('pngjs');
const jsQR=require('jsqr');
assert.equal(process.env.CUSTOMER_BROWSER_MOCK_AUTHORIZED,'1');
const token='ticket_'+'a'.repeat(48), other='ticket_'+'b'.repeat(48);
const value='https://kv-reservationservice.vercel.app/tickets/'+token;
// Offline QR matrix generated from fictional value above, including four-module quiet zone.
const matrix=`0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000
0000111111100111000110110011001100110011111110000
0000100000100000111111001111100101001010000010000
0000101110100001101011000001101011000010111010000
0000101110100011011001010011001100110010111010000
0000101110100111110000100001011101100010111010000
0000100000101000110100111110101101010010000010000
0000111111101010101010101010101010101011111110000
0000000000000001000111101110001111101000000000000
0000100101101100001010000100011000000101000000000
0000101010010101110100101100100010101110011110000
0000100010101000111010110010000010010001111100000
0000001101000010101010101110010110000000001000000
0000100001100100010111001100110011111110010010000
0000100101001011001001011100101001011100000000000
0000101011100011010111101011000001101011011110000
0000110011011000110011110111011101110010000000000
0000000001110000101111011110100001011001010100000
0000101011001000010011000101111010000011001110000
0000110011100011011001000010001000100110101110000
0000101010001100010010000101001111100011010010000
0000000101111111101111001101111000000111010000000
0000001100010010111011001000110011001010010110000
0000001110101100010111110000010001010001101100000
0000011011011100111010000111010100001000001100000
0000100101110010001011010100110011101110000000000
0000001011011011000001111110101000010100010100000
0000101110100010111110100001101010001010100110000
0000011110001000001101101100110001001001000000000
0000100011101110011111001110100001001101000000000
0000001111010001010000000111111010000111001110000
0000101101100111101100100010001000100000011110000
0000001110011010010001100101001111100100100000000
0000101100101111111110000101111010001111101000000
0000000000001110100011001100110011011000101110000
0000111111100011101010110000011010101010100100000
0000100000101001010100111110010100101000101110000
0000101110100100010110101100110001001111100110000
0000101110101110100101110010100000010110100100000
0000101110100100010001101101010001000000110110000
0000100000100110000100000111010101111101000100000
0000111111101001100011111111000011001011110100000
0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000
0000000000000000000000000000000000000000000000000`.split('\n');
assert.equal(matrix.length,49);assert.ok(matrix.every(r=>r.length===49));
const qrSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 49 49" shape-rendering="crispEdges"><rect width="49" height="49" fill="white"/><path fill="black" d="'+matrix.flatMap((row,y)=>Array.from(row,(bit,x)=>bit==='1'?'M'+x+' '+y+'h1v1h-1z':'')).join('')+'"/></svg>';
let state='valid', reads=0;
const api=http.createServer((req,res)=>{
 res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.statusCode=405;return res.end('{}');}
 if(req.url!=='/api/public/tickets/'+token&&req.url!=='/api/public/tickets/'+other){res.statusCode=404;return res.end('{}');}
 reads++;
 if(state==='missing'||state==='unavailable'){res.statusCode=state==='missing'?404:503;return res.end('{}');}
 const current=req.url.endsWith(other)?other:token;
 const permitted=['valid','free','checked'].includes(state);
 return res.end(JSON.stringify({ok:true,ticket:{
  code:current.slice(-8).toUpperCase(),eventTitle:'Synthetic ticket acceptance',eventDate:'Saturday, December 19, 2026, 6 PM',guestName:'Fictional Guest',guestCount:4,ticketType:'Table of 4',tableAssignment:null,freeRsvp:state==='free',amountPaidCents:state==='free'?0:10000,paymentStatus:state==='free'?'Free':'Paid',ticketIndex:current===other?2:1,ticketCount:2,admissionPermitted:permitted,awaitingApproval:state==='pending',refunded:state==='refunded',label:state==='pending'?'Pending approval':state==='refunded'?'Refunded':state==='checked'?'Checked in':'Confirmed',checkedInAt:state==='checked'?'2026-12-19T23:55:00Z':null,qrSvg,siblings:[{token,code:'AAAAAAAA',label:'Ticket 1'},{token:other,code:'BBBBBBBB',label:'Ticket 2'}]}}));
});
await new Promise(resolve=>api.listen(3001,resolve));
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3199'],{env:{...process.env,KVRS_BASE_URL:'http://localhost:3001',NEXT_PUBLIC_KVRS_BASE_URL:'http://localhost:3001'},stdio:['ignore','pipe','pipe']});
let browser;let serverLog='';server.stderr.on('data',c=>serverLog+=c);
try{
 await new Promise((resolve,reject)=>{let log='';const timeout=setTimeout(()=>reject(Error('Local website start timeout')),20000);server.stdout.on('data',c=>{log+=c;if(log.includes('Ready')){clearTimeout(timeout);resolve();}});server.on('exit',()=>{clearTimeout(timeout);reject(Error('Local website exited'));});});
 browser=await chromium.launch({headless:true});
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await ctx.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:3199'?route.continue():route.abort());
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  state='valid';const response=await page.goto('http://127.0.0.1:3199/tickets/'+token);
  assert.equal(response.status(),200);assert.match(response.headers()['cache-control']||'',/no-store/);
  await page.getByRole('heading',{name:'Synthetic ticket acceptance',exact:true}).waitFor();
  const qr=page.getByAltText('Your ticket QR code');
  await qr.waitFor();
  const decode=async()=>{const png=PNG.sync.read(await qr.screenshot());assert.equal(jsQR(new Uint8ClampedArray(png.data),png.width,png.height)?.data,value);};
  await decode();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'page has no horizontal overflow at '+width);
  assert.ok(await page.getByText('Fictional Guest',{exact:true}).isVisible());
  await page.emulateMedia({media:'print'});await decode();
  assert.ok(await qr.isVisible());assert.ok(await page.getByText('Fictional Guest',{exact:true}).isVisible());
  assert.equal(await page.getByRole('button',{name:/print/i}).isVisible(),false);
  await page.emulateMedia({media:'screen'});
  await page.getByRole('link',{name:/BBBBBBBB/}).click();await page.getByRole('heading',{name:'BBBBBBBB',exact:true}).waitFor();
  assert.equal(errors.length,0);
  console.log('PASS: '+width+'px screen + print media, exact QR decode, guest detail, sibling navigation');
  await ctx.close();
 }
 const ctx=await browser.newContext({serviceWorkers:'block'});await ctx.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:3199'?route.continue():route.abort());
 const page=await ctx.newPage();
 for(const variant of ['pending','refunded','free','checked','unavailable','missing']){
  state=variant;const res=await page.goto('http://127.0.0.1:3199/tickets/'+token);
  if(variant==='missing')assert.equal(res.status(),404);
  else if(variant==='unavailable')assert.ok(await page.getByRole('heading',{name:'Ticket temporarily unavailable'}).isVisible());
  else if(['pending','refunded'].includes(variant)){assert.equal(await page.getByAltText('Your ticket QR code').count(),0);assert.ok(await page.getByText('QR disabled',{exact:true}).isVisible());}
  else assert.ok(await page.getByAltText('Your ticket QR code').isVisible());
 }
 const before=reads;const invalid=await page.goto('http://127.0.0.1:3199/tickets/invalid');assert.equal(invalid.status(),404);assert.equal(reads,before);
 console.log('PASS: pending/refunded/free/checked-in/unavailable/missing/invalid matrix, no writes or live provider calls');
 await ctx.close();
}catch(e){console.error(serverLog.slice(-1000));throw e;}finally{if(browser)await browser.close();server.kill();await new Promise(resolve=>api.close(resolve));}
