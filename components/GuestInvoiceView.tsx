'use client';
import {useEffect,useRef,useState} from 'react';
type Invoice={title:string;customerName:string;eventDate:string;dueDate:string|null;depositDueDate:string|null;subtotalCents:number;taxCents:number;totalCents:number;paidCents:number;balanceCents:number;depositDueCents:number;depositSatisfied:boolean;status:string;reviewRequired:boolean;paymentEnabled:boolean;choices:{kind:'DEPOSIT'|'FULL';amountCents:number}[];lines:{description:string;quantity:number;unitPriceCents:number;totalCents:number}[];pdf:{fileName:string;byteCount:number}|null};
const money=(c:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
export function GuestInvoiceView(){
 const token=useRef(''),[invoice,setInvoice]=useState<Invoice|null>(null),[notice,setNotice]=useState('Loading invoice…'),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const raw=window.location.hash.slice(1);
  if(raw){window.history.replaceState(null,'',window.location.pathname);if(/^[A-Za-z0-9_-]{43}$/.test(raw))token.current=raw;}
  if(!token.current){setNotice('Open your original private invoice link from Katy Vibes.');return;}
  let cancelled=false;
  fetch('/api/invoices/view',{headers:{Authorization:'Bearer '+token.current},cache:'no-store',referrerPolicy:'no-referrer'}).then(async r=>{
   const data=await r.json();
   if(!r.ok||data.ok!==true||!data.invoice)throw Error();
   if(!cancelled){setInvoice(data.invoice);setNotice('');}
  }).catch(()=>{if(!cancelled)setNotice('This invoice link is unavailable or expired. Please contact Katy Vibes.');});
  return()=>{cancelled=true;};
 },[]);
 const pending=useRef(false);
 const request=useRef<{commandId:string;kind:string;expectedCents:number}|null>(null);
 const [retry,setRetry]=useState('');
 async function pay(choice:Invoice['choices'][number]){
  if(!invoice?.paymentEnabled||busy||pending.current||!token.current)return;
  if(request.current&&request.current.kind!==choice.kind)return;
  pending.current=true;
  setBusy(true);
  setNotice('Opening secure checkout…');
  try{
   request.current??={commandId:crypto.randomUUID(),kind:choice.kind,expectedCents:choice.amountCents};
   const res=await fetch('/api/invoices/checkout',{
    method:'POST',headers:{Authorization:'Bearer '+token.current,'Content-Type':'application/json'},
    body:JSON.stringify(request.current),redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000)
   });
   if(res.status===409){
    setNotice('Checkout could not be verified. Reopen your original invoice link to check the balance before paying.');
    setRetry('blocked');
    return;
   }
   if(!res.ok)throw Error();
   const data=await res.json();
   if(data.ok!==true||typeof data.checkoutUrl!=='string'||!/^https:\/\/checkout\.stripe\.com\/(?:c|g)\/pay\/cs_test_[a-zA-Z0-9]{8,200}(?:#[^\s]*)?$/.test(data.checkoutUrl))throw Error();
   window.location.assign(data.checkoutUrl);
   return;
  }catch{
   setRetry(choice.kind);
   setNotice('Unable to open checkout. Retry the same payment or contact Katy Vibes for help.');
  }finally{
   pending.current=false;
   setBusy(false);
  }
 }
 async function download(){
  if(!invoice?.pdf||busy)return;
  setBusy(true);
  try{
   const res=await fetch('/api/invoices/pdf',{headers:{Authorization:'Bearer '+token.current},cache:'no-store',referrerPolicy:'no-referrer'});
   if(!res.ok||res.headers.get('content-type')!=='application/pdf')throw Error();
   const url=URL.createObjectURL(await res.blob()),a=document.createElement('a');a.href=url;a.download=invoice.pdf.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{setNotice('Unable to retrieve the original invoice PDF. Contact Katy Vibes.');}
  finally{setBusy(false);}
 }
 if(!invoice)return <p className="card" role="status">{notice}</p>;
 return <article className="card stack">
  <div><div className="eyebrow">Invoice · {invoice.status}</div><h2>{invoice.title}</h2><p>{invoice.customerName} · Event date {invoice.eventDate}</p></div>
  {invoice.lines.map((line,i)=><div className="row-between" key={i}><span>{line.description} · {line.quantity} × {money(line.unitPriceCents)}</span><strong>{money(line.totalCents)}</strong></div>)}
  <dl><dt>Subtotal</dt><dd>{money(invoice.subtotalCents)}</dd><dt>Tax</dt><dd>{money(invoice.taxCents)}</dd><dt>Total</dt><dd>{money(invoice.totalCents)}</dd><dt>Payments credited</dt><dd>{money(invoice.paidCents)}</dd><dt>Remaining balance</dt><dd><strong>{money(invoice.balanceCents)}</strong></dd><dt>Upfront deposit remaining</dt><dd>{money(invoice.depositDueCents)}{invoice.depositDueDate?' · due '+invoice.depositDueDate:''}</dd><dt>Final balance due</dt><dd>{invoice.dueDate||'Contact Katy Vibes'}</dd></dl>
  {invoice.pdf&&<button type="button" className="button ghost" disabled={busy} onClick={()=>void download()}>Download original invoice PDF</button>}
  {invoice.balanceCents===0?<p>Invoice paid in full.</p>:invoice.reviewRequired?<p>Your account requires review before another payment. Please contact Katy Vibes.</p>:<><h3>Payment options</h3>{invoice.paymentEnabled===true?<div className="stack">
    <p>Test checkout only. No real payments will be collected.</p>
    {invoice.choices.map(c=><button key={c.kind} className="button" type="button" disabled={busy||Boolean(retry&&retry!==c.kind)} onClick={()=>void pay(c)}>
     {retry===c.kind?'Retry ':''}{c.kind==='DEPOSIT'?'Pay Deposit':'Pay in Full'} · {money(c.amountCents)}
    </button>)}
   </div>:<>{invoice.choices.map(c=><p key={c.kind}>{c.kind==='DEPOSIT'?'Upfront deposit':'Pay remaining balance in full'}: <strong>{money(c.amountCents)}</strong></p>)}<p>Online invoice payment is not yet available. Please contact Katy Vibes to arrange payment.</p></>}</>}
  {notice&&<p role="status">{notice}</p>}
  <p className="muted">This invoice is separate from public event ticket purchases. Questions? Call (832) 437-2807.</p>
 </article>;
}
