import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const form=readFileSync('components/PartyInquiryForm.tsx','utf8'),route=readFileSync('app/api/parties/request/route.ts','utf8'),page=readFileSync('app/parties/page.tsx','utf8');
test('public party intake is gated and explicitly not a ticket or payment',()=>{
 assert.match(page,/KV_WEBSITE_PARTY_INQUIRY_ENABLED/);assert.match(page,/<PartyInquiryForm/);assert.match(page,/<InquiryForm/);
 assert.match(route,/KV_WEBSITE_PARTY_INQUIRY_ENABLED/);assert.match(route,/publicApiBaseUrl\+'\/party-inquiries'/);
 assert.match(form,/No booking is confirmed or payment requested yet/);assert.doesNotMatch(form,/stripe|depositCents|amountCents/i);
});
test('uncertain intake preserves original payload and request key',()=>{
 assert.match(form,/pending\.current=\{requestKey:crypto\.randomUUID\(\)/);assert.match(form,/JSON\.stringify\(pending\.current\)/);
 assert.match(form,/Retry Original Request/);assert.match(form,/disabled=\{locked\}/);
});
