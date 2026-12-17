import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.RUNNER_TEMP+'/browser/node_modules/playwright-core');
const token='z'.repeat(43),calls=[],partyCalls=[];
let partyMode='uncertain';
let mode='retry';
const server=createServer(async(req,res)=>{
 if(req.url.endsWith('/party-inquiries')){
  assert.equal(req.method,'POST');assert.equal(req.headers.authorization,undefined);
  let body='';for await(const chunk of req)body+=chunk;
  partyCalls.push(JSON.parse(body));
  res.setHeader('Content-Type','application/json');
  if(partyMode==='uncertain'){res.statusCode=503;return res.end(JSON.stringify({ok:false}));}
  res.statusCode=201;return res.end(JSON.stringify({ok:true,requestId:'c'+'a'.repeat(32)}));
 }
 assert.equal(req.headers.authorization,'Bearer '+token);
 res.setHeader('Content-Type','application/json');
 if(req.url.endsWith('/party-invoice')){
  return res.end(JSON.stringify({ok:true,invoice:{title:'Test room',lines:[],paymentEnabled:true,balanceCents:200000,depositDueCents:50000,choices:[{kind:'DEPOSIT',amountCents:50000},{kind:'FULL',amountCents:200000}]}}));
 }
 assert.ok(req.url.endsWith('/party-invoice/checkout'));
 assert.equal(req.method,'POST');
 let body='';for await(const chunk of req)body+=chunk;
 calls.push(JSON.parse(body));
 if(mode==='retry'){res.statusCode=502;return res.end();}
 if(mode==='stale'){res.statusCode=409;return res.end();}
 res.end(JSON.stringify({ok:true,checkoutUrl:'https://checkout.stripe.com/'+(calls.at(-1).kind==='DEPOSIT'?'g':'c')+'/pay/cs_test_123456789#fixture'}));
});
await new Promise(resolve=>server.listen(3001,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const kind of ['DEPOSIT','FULL']){
  const page=await browser.newPage();
  await page.route('https://checkout.stripe.com/**',r=>r.fulfill({body:'Synthetic checkout'}));
  await page.goto('http://127.0.0.1:3041/invoices#'+token);
  const button=page.getByRole('button',{name:kind==='FULL'?/Pay in Full/:/Pay Deposit/});
  await button.waitFor();
  assert.ok(!page.url().includes(token));
  mode='retry';
  await button.click();
  await page.getByText(/Unable to open checkout/).waitFor();
  const first=calls.at(-1);
  assert.equal(first.kind,kind);
  assert.equal(first.expectedCents,kind==='FULL'?200000:50000);
  assert.deepEqual(Object.keys(first).sort(),['commandId','expectedCents','kind']);
  mode='success';
  await button.click();
  await page.waitForURL('https://checkout.stripe.com/**');
  assert.ok(page.url().includes(kind==='DEPOSIT'?'/g/pay/':'/c/pay/'));
  assert.deepEqual(calls.at(-1),first);
  await page.close();
 }
 const page=await browser.newPage();
 mode='stale';
 await page.goto('http://127.0.0.1:3041/invoices#'+token);
 await page.getByRole('button',{name:/Pay Deposit/}).click();
 await page.getByText(/Checkout could not be verified/).waitFor();
 assert.equal(await page.getByRole('button',{name:/Pay in Full/}).isDisabled(),true);
 assert.equal(calls.length,5);
 console.log('Both invoice buttons, private proxy, retry identity and stale balance checks passed');
 await page.close();
 const party=await browser.newPage();
 await party.goto('http://127.0.0.1:3041/parties');
 await party.locator('[name="contactName"]').fill('Synthetic party inquiry');
 await party.locator('[name="contactPhone"]').fill('8325550100');
 await party.locator('[name="contactEmail"]').fill('party@example.test');
 await party.locator('[name="eventDate"]').fill('2027-02-10');
 await party.locator('[name="eventTime"]').fill('19:30');
 await party.locator('[name="guestCount"]').fill('40');
 await party.locator('[name="serviceType"]').selectOption('ROOM_RENTAL');
 await party.locator('[name="details"]').fill('Synthetic room rental and private entertainment.');
 await party.getByRole('button',{name:'Request Party Information'}).click();
 await party.getByText(/We could not confirm receipt/).waitFor();
 assert.equal(partyCalls.length,1);
 const original=partyCalls[0];
 assert.equal(original.serviceType,'ROOM_RENTAL');assert.equal(original.guestCount,40);
 assert.equal(original.eventDate,'2027-02-10');assert.match(original.details,/Preferred time: 19:30 \(Central\)/);
 assert.match(original.requestKey,/^[0-9a-f-]{36}$/i);
 assert.deepEqual(Object.keys(original).sort(),['requestKey','contactName','contactPhone','contactEmail','eventDate','guestCount','occasion','serviceType','budgetRange','menuRequests','details'].sort());
 assert.equal(await party.locator('[name="details"]').isDisabled(),true);
 partyMode='success';
 await party.getByRole('button',{name:'Retry Original Request'}).click();
 await party.getByText(/We received your private event inquiry/).waitFor();
 assert.equal(partyCalls.length,2);assert.deepEqual(partyCalls[1],original);
 assert.equal(await party.locator('[name="contactName"]').inputValue(),'');
 assert.equal(await party.locator('[name="details"]').isDisabled(),false);
 await party.close();
 console.log('Actual Parties page, server proxy, typed request, uncertain replay and durable success contract passed');
}finally{await browser.close();server.close();}
