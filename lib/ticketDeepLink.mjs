// A URL can only suggest a visible product/show; never authorizes checkout.
export function resolveTicketDeepLink(ticketTypes,shows,query={}){
 const safeId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)?v:null;
 const product=safeId(query.product),show=safeId(query.show);
 if(!product)return {productId:null,showId:null,unavailable:query.product!==undefined};
 const matches=ticketTypes.filter(t=>t.id===product);
 if(matches.length!==1)return {productId:null,showId:null,unavailable:true};
 const t=matches[0];
 const covered=Array.isArray(t.showIds)?t.showIds:[];
 const validShow=show&&shows.some(s=>s.id===show&&s.transactionEnabled!==false)&&
   (String(t.scope||'EVENT').toUpperCase()==='SHOWS'?covered.length===1&&covered.includes(show):Number(t.priceCents||0)<=0);
 return {productId:product,showId:validShow?show:null,unavailable:false};
}
