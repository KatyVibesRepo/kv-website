// Real built Website UI; every network request is isolated to loopback or intercepted.
// No operational database, Stripe SDK, credentials, live API or customer communications.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
if(process.env.CUSTOMER_BROWSER_MOCK_AUTHORIZED!=='1'||process.env.NEXT_PUBLIC_KVRS_AUTHORITATIVE_CHECKOUT_PRICES!=='true'||process.env.NEXT_PUBLIC_KVRS_BASE_URL!=='http://localhost:3001'||process.env.KVRS_BASE_URL!=='http://localhost:3001')throw Error('Isolated quote test guard declined');
const WEBSITE='https://katyvibes.com',API='http://localhost:3001';
const draft=JSON.parse(readFileSync(new URL('../test/fixtures/nov21-launch-event.json',import.meta.url)));
const types=['general_admission','table','vip_table'];
const prices=[2500,8000,20500];
const products=types.map((type,i)=>({...draft.ticketTypes.find(t=>t.type===type&& (type!=='table'||t.guestCount===4)),priceCents:prices[i],minQuantity:1,maxQuantity:3,quantityAvailable:3,status:'active',checkoutEnabled:true,isVisible:true,action:{enabled:true,status:'on_sale',reason:null}}));
const event={...draft,status:'PUBLISHED',visibility:'PUBLIC',saleStatus:'on_sale',ticketTypes:products};
const stock=products.map(t=>({...t,status:'active'}));
const tax=x=>Math.floor((x*825+5000)/10000);
function quote(id,quantity,revision=0){
 const product=products.find(t=>t.id===id);assert.ok(product);
 const base=product.priceCents*quantity;let fee=0;
 while(fee<Math.floor(((base+fee+tax(base)+tax(fee))*290+5000)/10000)+30)fee++;
 return {contract:'kvrs.checkout-transport-quote.v1',ticketTypeId:id,quantity,currency:'usd',baseSubtotalCents:base,processingRecoveryCents:fee,taxCents:tax(base)+tax(fee),totalCents:base+fee+tax(base)+tax(fee),priceVersion:'kvrs-tax-v2-'+String(revision).repeat(48)};
}
const fixture=http.createServer((req,res)=>{
 // Server-side website feed is read-only; browser payment calls are intercepted below.
 if(req.method!=='GET'){res.writeHead(405);res.end();return;}
 res.setHeader('Content-Type','application/json');
 res.end(JSON.stringify({ok:true,event,events:[event],ticketTypes:stock}));
});
await new Promise(resolve=>fixture.listen(3001,resolve));
const server=spawn(process.execPath,['--require',new URL('./customer-browser-clock.cjs',import.meta.url).pathname,'node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3199'],{
 env:{...process.env,KV_WEBSITE_M1_CUSTOMER_READ_ENABLED:'false',KV_WEBSITE_M1_CUSTOMER_SALES_ENABLED:'false'},stdio:['ignore','pipe','pipe']
});
const local=req=>new Promise((resolve,reject)=>{
 const url=new URL(req.url());const outgoing=http.request({hostname:'127.0.0.1',port:3199,path:url.pathname+url.search,method:req.method(),headers:{...req.headers(),host:url.host,'accept-encoding':'identity'}},response=>{
  const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>resolve({status:response.statusCode,headers:Object.fromEntries(Object.entries(response.headers).filter(([key])=>!['transfer-encoding','content-length','content-encoding','set-cookie'].includes(key))),body:Buffer.concat(chunks)}));
 });outgoing.setTimeout(15000,()=>outgoing.destroy(Error('Local response timeout')));outgoing.on('error',reject);if(req.postData())outgoing.write(req.postData());outgoing.end();
});
let browser,serverErrors='';server.stderr.on('data',c=>{serverErrors+=c.toString()});
try{
 await new Promise((resolve,reject)=>{let log='';const timeout=setTimeout(()=>reject(Error('Website startup timeout')),25000);server.stdout.on('data',c=>{log+=c;if(log.includes('Ready')){clearTimeout(timeout);resolve();}});server.on('exit',()=>{clearTimeout(timeout);reject(Error('Website exited'));});});
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
  // Missing setting defaults to visible; explicit false hides only the separate fee amount.
  const hideBreakdown=viewport.width===1280;
  if(hideBreakdown)event.showProcessingFeeBreakdown=false;else delete event.showProcessingFeeBreakdown;
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  let revision=0,submissions=0,failNextCheckout=true,blockQuote=false;
  const requested=[];
  const headers={'Access-Control-Allow-Origin':WEBSITE,'Access-Control-Allow-Headers':'Content-Type,Accept','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===WEBSITE)return route.fulfill(await local(req));
   if(url.origin==='https://checkout.stripe.com')return route.fulfill({contentType:'text/html',body:'<h1>Isolated Stripe checkout</h1>'});
   if(url.origin!==API)return route.fulfill({status:204,body:''});
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const json=(body,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname==='/api/checkout/quote'){
    const body=req.postDataJSON();requested.push(body);
    if(blockQuote&&body.ticketTypeId===products[0].id&&body.quantity===2)return json({ok:false},503);
    return json({ok:true,mode:'TAX_QUOTE',quote:quote(body.ticketTypeId,body.quantity,revision)});
   }
   if(url.pathname==='/api/checkout'){
    const body=req.postDataJSON();submissions++;
    assert.equal(body.ticketTypeId,products[0].id);assert.equal(body.quantity,2);
    assert.equal(body.expectedTotalCents,5622);assert.equal(body.pricingVersion,quote(body.ticketTypeId,2,revision).priceVersion);
    if(failNextCheckout){failNextCheckout=false;revision=1;return json({ok:false,error:'Ticket pricing changed. Please review the updated total.'},400);}
    return json({ok:true,url:'https://checkout.stripe.com/c/pay/isolated'});
   }
   if(req.method()==='GET')return json({ok:true,event,events:[event],ticketTypes:stock});
   throw Error('Unexpected isolated request');
  });
  let page;const diagnostics=[];
  try{
   page=await context.newPage();page.on('pageerror',e=>diagnostics.push(e.message));page.on('console',m=>{if(m.type()==='error')diagnostics.push(m.text());});page.on('requestfailed',r=>diagnostics.push(new URL(r.url()).origin+' '+r.failure()?.errorText));await page.clock.install({time:new Date('2026-11-05T12:00:00Z')});
   await page.goto(WEBSITE+'/events/'+event.slug);
   const card=page.locator('.event-ticket-purchase-card').filter({has:page.locator('input[name=ticketTypeId][value="'+products[0].id+'"]')});
   await card.getByText('Total: $28.27',{exact:true}).waitFor({timeout:15000});
   await card.getByText(hideBreakdown?'Tax $2.15 · Processing included':'Tickets $25 · Processing $1.12 · Tax $2.15',{exact:true}).waitFor();
   if(hideBreakdown)assert.equal(await card.getByText('Tickets $25 · Processing $1.12 · Tax $2.15',{exact:true}).count(),0);
   const table=page.locator('.event-ticket-purchase-card').filter({has:page.locator('input[name=ticketTypeId][value="'+products[1].id+'"]')});
   const vip=page.locator('.event-ticket-purchase-card').filter({has:page.locator('input[name=ticketTypeId][value="'+products[2].id+'"]')});
   await table.getByText('Total: $89.74',{exact:true}).waitFor();
   await vip.getByText('Total: $229.43',{exact:true}).waitFor();
   const form=card.locator('form');if(!await form.isVisible())await card.locator('.ticket-purchase-card-top h3 button').click();
   await form.locator('[name=customerName]').fill('Isolated Quote Guest');
   await form.locator('[name=customerEmail]').fill('quote@example.test');
   await form.locator('[name=customerPhone]').fill('2815550100');
   blockQuote=true;
   const quantity=form.locator('input[name=quantity][type=number]');await quantity.fill('2');await quantity.blur();
   await card.getByText('Price unavailable',{exact:true}).waitFor();
   const checkout=form.locator('button[type=submit]');assert.equal(await checkout.isDisabled(),true);assert.equal(submissions,0);
   blockQuote=false;await card.getByRole('button',{name:'Retry price'}).click();
   await card.getByText('Total: $56.22',{exact:true}).waitFor();
   await card.getByText(hideBreakdown?'Tax $4.29 · Processing included':'Tickets $50 · Processing $1.93 · Tax $4.29',{exact:true}).waitFor();
   assert.equal(await checkout.isEnabled(),true);
   await checkout.click();
   await page.getByText('Ticket pricing changed. Please review the updated total.',{exact:true}).waitFor();
   await card.getByText('Total: $56.22',{exact:true}).waitFor();
   assert.equal(submissions,1);assert.equal(await checkout.isEnabled(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await checkout.click();await page.waitForURL(url=>url.hostname==='checkout.stripe.com');assert.equal(submissions,2);
   assert.ok(requested.some(r=>r.ticketTypeId===products[0].id&&r.quantity===2));
   console.log('PASS: enabled authoritative GA/table/VIP totals, stale quote review, exact submit and no overflow at '+viewport.width+'px');
  }catch(e){console.error('Isolated UI diagnostics:',JSON.stringify({url:page?.url(),requests:requested,errors:diagnostics.slice(-10),cards:await page?.locator('.event-ticket-purchase-card').allTextContents().catch(()=>[]),body:(await page?.locator('body').innerText({timeout:2000}).catch(()=>''))?.slice(0,1200)}));throw e;}finally{await context.close();}
 }
}catch(e){console.error(serverErrors.slice(-1500));throw e;}
finally{if(browser)await browser.close();server.kill();await new Promise(resolve=>fixture.close(resolve));}
