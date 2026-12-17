import {getKvrsServerConfig} from '@/lib/kvrsServerConfig';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
export async function GET(req:Request,{params}:{params:Promise<{kind:string}>}){
 if(process.env.KV_WEBSITE_INVOICE_PORTAL_ENABLED!=='true')return new Response(null,{status:404,headers});
 const {kind}=await params;
 if(!['view','pdf'].includes(kind))return new Response(null,{status:404,headers});
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return new Response(null,{status:404,headers});
 try{
  const res=await fetch(getKvrsServerConfig().publicApiBaseUrl+'/party-invoice'+(kind==='pdf'?'/pdf':''),{headers:{Authorization:auth},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)return new Response(null,{status:res.status,headers});
  if(kind==='pdf'){
   if(res.headers.get('content-type')!=='application/pdf')return new Response(null,{status:502,headers});
   const bytes=await res.arrayBuffer();if(bytes.byteLength>2097152)return new Response(null,{status:502,headers});
   return new Response(bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':res.headers.get('content-disposition')||'attachment; filename="invoice.pdf"','Content-Security-Policy':"sandbox; default-src 'none'"}});
  }
  const data=await res.json();
  if(data?.invoice)data.invoice.paymentEnabled=testCheckout()&&data.invoice.paymentEnabled===true;
  return Response.json(data,{headers});
 }catch{return new Response(null,{status:502,headers});}
}

function testCheckout(){
 return !process.env.VERCEL_ENV&&process.env.KV_WEBSITE_INVOICE_PORTAL_ENABLED==='true'&&process.env.KV_WEBSITE_INVOICE_TEST_CHECKOUT==='true';
}
export async function POST(req:Request,{params}:{params:Promise<{kind:string}>}){
 const reject=(status:number)=>new Response(null,{status,headers});
 if(!testCheckout()||(await params).kind!=='checkout')return reject(404);
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)||req.headers.get('content-type')!=='application/json')return reject(400);
 try{
  const body=await req.text();
  if(body.length>512)return reject(400);
  const res=await fetch(getKvrsServerConfig().publicApiBaseUrl+'/party-invoice/checkout',{
   method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},body,
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)
  });
  if(!res.ok)return reject(res.status===409?409:502);
  const data=await res.json();
  if(data.ok!==true||typeof data.checkoutUrl!=='string'||!/^https:\/\/checkout\.stripe\.com\/(?:c|g)\/pay\/cs_test_[a-zA-Z0-9]{8,200}(?:#[^\s]*)?$/.test(data.checkoutUrl))return reject(502);
  return Response.json({ok:true,checkoutUrl:data.checkoutUrl},{headers});
 }catch{return reject(502);}
}
