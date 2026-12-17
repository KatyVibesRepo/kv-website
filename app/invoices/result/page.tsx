import type {Metadata} from 'next';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Invoice checkout | Katy Vibes',robots:{index:false,follow:false},referrer:'no-referrer'};

// A return URL is never evidence of payment. The original private link
// remains the only way to load the server-verified invoice balance.
export default function InvoiceResult(){
 const enabled=process.env.KV_WEBSITE_INVOICE_PORTAL_ENABLED==='true';
 return (
  <section className="stack">
   <div className="hero page-hero">
    <div className="eyebrow">Private event billing</div>
    <h1>Invoice checkout</h1>
    {enabled?<p>Reopen your original private invoice link to check your balance.</p>
     :<p>Online invoices are currently unavailable.</p>}
   </div>
   <div className="card stack">
    {enabled?<p>If you submitted a payment, it may take a few minutes to appear. Please check with us before trying again.</p>:null}
    <p>For help with your invoice, call Katy Vibes at <a href="tel:+18324372807">(832) 437-2807</a>.</p>
   </div>
  </section>
 );
}
