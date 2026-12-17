import {partyInquirySameOrigin} from '@/lib/partyInquiryOrigin';
import {NextResponse} from 'next/server';
import {getKvrsServerConfig} from '@/lib/kvrsServerConfig';
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 if(process.env.KV_WEBSITE_PARTY_INQUIRY_ENABLED!=='true')return reply({ok:false,error:'Online inquiry unavailable.'},404);
 try{
  if(!partyInquirySameOrigin(req))return reply({ok:false,error:'Invalid origin.'},403);
  if(Number(req.headers.get('content-length')||0)>16000)return reply({ok:false,error:'Request is too large.'},413);
  const body=await req.text();
  if(Buffer.byteLength(body)>16000)return reply({ok:false,error:'Request is too large.'},413);
  try{const raw=JSON.parse(body);if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('invalid');}catch{return reply({ok:false,error:'Invalid request.'},400);}
  const response=await fetch(getKvrsServerConfig().publicApiBaseUrl+'/party-inquiries',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body,cache:'no-store',signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true&&typeof result.requestId==='string'&&/^c[a-z0-9]{32}$/.test(result.requestId))return reply({ok:true,requestId:result.requestId},response.status);
  return reply({ok:false,error:'Unable to confirm inquiry receipt.'},response.status>=400&&response.status<=599?response.status:502);
 }catch{return reply({ok:false,error:'Unable to confirm inquiry receipt.'},502);}
}
