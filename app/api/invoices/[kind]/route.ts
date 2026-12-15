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
  return Response.json(await res.json(),{headers});
 }catch{return new Response(null,{status:502,headers});}
}
