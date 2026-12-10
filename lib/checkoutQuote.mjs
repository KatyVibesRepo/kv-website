// Accept only the exact server quote for the selected product and quantity.
export function parseCheckoutQuote(data,ticketTypeId,quantity){
 if(data?.ok!==true)throw Error('PRICE_UNAVAILABLE');
 if(data.mode==='LEGACY')return {mode:'LEGACY'};
 const q=data.quote;
 const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=99999999;
 if(data.mode!=='TAX_QUOTE'||q?.contract!=='kvrs.checkout-transport-quote.v1'||
  q.ticketTypeId!==ticketTypeId||q.quantity!==quantity||q.currency!=='usd'||
  !/^kvrs-tax-v2-[a-f0-9]{48}$/.test(q.priceVersion??'')||
  ![q.baseSubtotalCents,q.processingRecoveryCents,q.taxCents,q.totalCents].every(money)||
  q.baseSubtotalCents<=0||q.totalCents!==q.baseSubtotalCents+q.processingRecoveryCents+q.taxCents)throw Error('PRICE_UNAVAILABLE');
 return {mode:'TAX_QUOTE',quote:q};
}
export async function fetchCheckoutQuote(baseUrl,ticketTypeId,quantity,signal){
 const response=await fetch(baseUrl.replace(/\/$/,'')+'/api/checkout/quote',{
  method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify({ticketTypeId,quantity}),signal
 });
 if(!response.ok)throw Error('PRICE_UNAVAILABLE');
 return parseCheckoutQuote(await response.json(),ticketTypeId,quantity);
}
