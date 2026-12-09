import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedTicketTotal,displayedTicketBaseSubtotal,showTicketFeeBreakdown,TICKET_PRICE_VERSION} from '../lib/ticketFeePricing.mjs';
const ticket={priceCents:2606,basePriceCents:2500,pricingVersion:TICKET_PRICE_VERSION};
test('paid checkout display matches backend single and multiple ticket totals',()=>{
 assert.equal(displayedTicketTotal(ticket,1),2606);
 assert.equal(displayedTicketTotal(ticket,2),5181);
 assert.equal(displayedTicketTotal({priceCents:8270,basePriceCents:8000,pricingVersion:TICKET_PRICE_VERSION},1),8270);
});
test('old feed and free remain unchanged; inconsistent contract rejected',()=>{
 assert.equal(displayedTicketTotal({priceCents:2500},2),5000);
 assert.equal(displayedTicketTotal({priceCents:0},10),0);
 for(const t of [{...ticket,priceCents:2500},{...ticket,pricingVersion:'future'},{priceCents:2606,pricingVersion:TICKET_PRICE_VERSION}]) assert.throws(()=>displayedTicketTotal(t,1),/TICKET_PRICE_CHANGED/);
});

test('ticket card subtotal stays at configured base before fees without changing the checkout amount',()=>{
 assert.equal(displayedTicketBaseSubtotal(ticket,1),2500);
 assert.equal(displayedTicketBaseSubtotal(ticket,2),5000);
 assert.equal(displayedTicketTotal(ticket,1),2606);
 assert.equal(displayedTicketTotal(ticket,2),5181);
 assert.equal(displayedTicketBaseSubtotal({priceCents:8000},1),8000);
 assert.equal(displayedTicketBaseSubtotal({priceCents:0},10),0);
 assert.throws(()=>displayedTicketBaseSubtotal({...ticket,pricingVersion:'future'},1),/TICKET_PRICE_CHANGED/);
});

test('only explicit false hides the itemized fee, never the base or payable total',()=>{
 for(const value of [undefined,null,true,'false',0])assert.equal(showTicketFeeBreakdown(value),true);
 assert.equal(showTicketFeeBreakdown(false),false);
 for(const setting of [true,false]){
  assert.equal(displayedTicketBaseSubtotal(ticket,1),2500);
  assert.equal(displayedTicketTotal(ticket,1),2606);
  assert.equal(showTicketFeeBreakdown(setting),setting);
 }
});
