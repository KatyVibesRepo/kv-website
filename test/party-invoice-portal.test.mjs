import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('branded private invoice access uses fragment, bearer header and no persistent storage',()=>{
 const view=readFileSync('components/GuestInvoiceView.tsx','utf8'),route=readFileSync('app/api/invoices/[kind]/route.ts','utf8'),page=readFileSync('app/invoices/page.tsx','utf8');
 assert.match(view,/window\.location\.hash/);assert.match(view,/history\.replaceState/);assert.match(view,/Authorization:'Bearer '/);assert.doesNotMatch(view,/localStorage|sessionStorage/);
 assert.match(route,/KV_WEBSITE_INVOICE_PORTAL_ENABLED/);assert.match(route,/redirect:'error'/);assert.match(route,/private, no-store/);
 assert.match(page,/index:false,follow:false/);assert.match(view,/Online invoice payment is not yet available/);
});

test('invoice checkout return does not trust payment claims in the URL',()=>{
 const page=readFileSync('app/invoices/result/page.tsx','utf8');
 assert.match(page,/KV_WEBSITE_INVOICE_PORTAL_ENABLED/);
 assert.match(page,/original private invoice link/);
 assert.match(page,/index:false,follow:false/);
 assert.doesNotMatch(page,/searchParams|fetch\(|payment successful|payment confirmed|localStorage|sessionStorage/i);
});
