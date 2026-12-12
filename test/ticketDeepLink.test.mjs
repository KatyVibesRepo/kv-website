import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveTicketDeepLink} from '../lib/ticketDeepLink.mjs';
const shows=[{id:'early',transactionEnabled:true},{id:'late',transactionEnabled:true},{id:'closed',transactionEnabled:false}];
const tickets=[{id:'ga',scope:'SHOWS',priceCents:2500,showIds:['early']},{id:'combo',scope:'SHOWS',priceCents:4000,showIds:['early','late']},{id:'free',scope:'EVENT',priceCents:0}];
test('direct link only preselects a matching public product and valid show',()=>{
 assert.deepEqual(resolveTicketDeepLink(tickets,shows,{product:'ga',show:'early'}),{productId:'ga',showId:'early',unavailable:false});
 assert.equal(resolveTicketDeepLink(tickets,shows,{product:'ga',show:'late'}).showId,null);
 assert.equal(resolveTicketDeepLink(tickets,shows,{product:'combo',show:'early'}).showId,null);
 assert.equal(resolveTicketDeepLink(tickets,shows,{product:'free',show:'closed'}).showId,null);
 assert.equal(resolveTicketDeepLink(tickets,shows,{product:'missing'}).unavailable,true);
 assert.equal(resolveTicketDeepLink(tickets,shows,{product:['ga','combo']}).unavailable,true);
 assert.equal(resolveTicketDeepLink(tickets,shows,{}).unavailable,false);
});
test('page opens matching disclosure only; existing submit validation remains authoritative',()=>{
 const page=readFileSync('app/events/[slug]/page.tsx','utf8');
 const cards=readFileSync('components/EventTicketCheckoutCards.tsx','utf8');
 assert.match(page,/resolveTicketDeepLink\(ticketTypes,event.shows/);
 assert.match(cards,/group.tickets.some\(t=>t\?\.id===directProductId\)/);
 assert.match(cards,/ticket\?\.id===directProductId/);
 assert.match(cards,/selectableShows.some\(show=>show.id===directShowId\)/);
});
