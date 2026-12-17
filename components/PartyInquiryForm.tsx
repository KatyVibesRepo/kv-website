'use client';
import {useRef,useState,type FormEvent} from 'react';
type Payload={requestKey:string;contactName:string;contactPhone:string;contactEmail:string;eventDate:string;guestCount:number|null;occasion:string;serviceType:string;budgetRange:string;menuRequests:string;details:string};
const value=(form:FormData,key:string)=>String(form.get(key)||'').trim();
export function PartyInquiryForm(){
 const [status,setStatus]=useState<'idle'|'submitting'|'uncertain'|'error'|'success'>('idle');
 const [message,setMessage]=useState('');
 const pending=useRef<Payload|null>(null),busy=useRef(false);
 const locked=status==='uncertain'||status==='submitting';
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy.current)return;
  const form=event.currentTarget;
  if(!pending.current){
   const data=new FormData(form),guests=value(data,'guestCount'),time=value(data,'eventTime');
   pending.current={requestKey:crypto.randomUUID(),contactName:value(data,'contactName'),contactPhone:value(data,'contactPhone'),contactEmail:value(data,'contactEmail'),eventDate:value(data,'eventDate'),guestCount:guests?Number(guests):null,occasion:value(data,'occasion'),serviceType:value(data,'serviceType'),budgetRange:value(data,'budgetRange'),menuRequests:value(data,'menuRequests'),details:(time?'Preferred time: '+time+' (Central)\n':'')+value(data,'details')};
  }
  busy.current=true;setStatus('submitting');setMessage('');
  try{
   const response=await fetch('/api/parties/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending.current)});
   const result=await response.json().catch(()=>null);
   if(response.ok&&result?.ok===true&&typeof result.requestId==='string'&&result.requestId){
    pending.current=null;form.reset();setStatus('success');setMessage('We received your private event inquiry. Our team will contact you about arrangements and pricing. No booking is confirmed or payment requested yet.');return;
   }
   if(response.status===400||response.status===413||response.status===415){
    pending.current=null;setStatus('error');setMessage('Please check your contact and event details and try again.');return;
   }
   setStatus('uncertain');setMessage('We could not confirm receipt. Retry this original request without changing the details, or call Katy Vibes at (832) 437-2807.');
  }catch{setStatus('uncertain');setMessage('We could not confirm receipt. Retry the original request or call (832) 437-2807.');}
  finally{busy.current=false;}
 }
 return <article className="card stack reservation-card-wide">
  <div><div className="eyebrow">Private events &amp; parties</div><h3>Tell us about your party</h3><p className="muted">Request a quote for a large party, private room, entertainment, or a special event. Our team will review the details before sending any invoice or deposit request.</p></div>
  {message&&<p className={`job-application-alert ${status==='success'?'success':'error'}`} role="status" aria-live="polite">{message}</p>}
  <form className="stack" onSubmit={submit}>
   <fieldset disabled={locked} className="reservation-form-grid" style={{border:0,padding:0,margin:0}}>
    <label>Full name *<input name="contactName" autoComplete="name" required minLength={2} maxLength={160}/></label>
    <label>Phone *<input name="contactPhone" autoComplete="tel" type="tel" required minLength={7} maxLength={40}/></label>
    <label className="span-two">Email *<input name="contactEmail" type="email" autoComplete="email" required maxLength={200}/></label>
    <label>Preferred date<input name="eventDate" type="date"/></label>
    <label>Preferred time (Central)<input name="eventTime" type="time"/></label>
    <label>Estimated guest count<input name="guestCount" type="number" min={1} max={500} step={1}/></label>
    <label>Type of request *<select name="serviceType" defaultValue="PRIVATE_EVENT"><option value="PRIVATE_EVENT">Private or semi-private event</option><option value="LARGE_PARTY">Large party / group</option><option value="ROOM_RENTAL">Room rental</option><option value="ENTERTAINMENT">Entertainment arrangement</option><option value="OTHER">Other / not sure</option></select></label>
    <label>Occasion or company<input name="occasion" maxLength={160} placeholder="Birthday, corporate event, reunion…"/></label>
    <label>Estimated budget (optional)<input name="budgetRange" maxLength={160}/></label>
    <label className="span-two">Food, drinks or other preferences<textarea name="menuRequests" rows={3} maxLength={2000}/></label>
    <label className="span-two">Tell us what you need *<textarea name="details" required minLength={10} maxLength={3900} rows={5} placeholder="Room setup, music, event plans, and special requests."/></label>
   </fieldset>
   <button className="button hot" type="submit" disabled={status==='submitting'}>{status==='submitting'?'Submitting…':status==='uncertain'?'Retry Original Request':'Request Party Information'}</button>
   <p className="muted">This is an inquiry, not a confirmed reservation or purchase. For public ticketed events, <a href="/events">buy event tickets</a> separately.</p>
  </form>
 </article>;
}
