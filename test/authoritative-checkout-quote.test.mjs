import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCheckoutQuote} from '../lib/checkoutQuote.mjs';
const quote={contract:'kvrs.checkout-transport-quote.v1',ticketTypeId:'ga',quantity:2,currency:'usd',baseSubtotalCents:5000,processingRecoveryCents:193,taxCents:429,totalCents:5622,priceVersion:'kvrs-tax-v2-'+'a'.repeat(48)};
test('quote preserves exact breakdown for selected product and quantity',()=>{
 assert.deepEqual(parseCheckoutQuote({ok:true,mode:'TAX_QUOTE',quote},'ga',2),{mode:'TAX_QUOTE',quote});
 assert.deepEqual(parseCheckoutQuote({ok:true,mode:'LEGACY'},'ga',2),{mode:'LEGACY'});
 for(const patch of [{quantity:1},{ticketTypeId:'other'},{totalCents:5621},{processingRecoveryCents:-1},{currency:'eur'},{priceVersion:'stale'},{taxCents:NaN}]){
  assert.throws(()=>parseCheckoutQuote({ok:true,mode:'TAX_QUOTE',quote:{...quote,...patch}},'ga',2));
 }
 assert.throws(()=>parseCheckoutQuote({ok:false},'ga',2));
});
test('checkout uses the same visible quote and blocks unavailable or changed quantity',()=>{
 const source=readFileSync(new URL('../components/EventTicketCheckoutCards.tsx',import.meta.url),'utf8');
 assert.match(source,/entry\?\.quantity===safeQuantity\?entry\.result:null/);
 assert.match(source,/expectedTotalCents:acceptedQuote\.quote\.totalCents,pricingVersion:acceptedQuote\.quote\.priceVersion/);
 assert.match(source,/formatMoney\(quote\.totalCents,'USD'\)/);
 assert.match(source,/disabled=\{disabled \|\| isPending \|\| quoteUnavailable\}/);
});
