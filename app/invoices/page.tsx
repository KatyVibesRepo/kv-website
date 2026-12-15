import type {Metadata} from 'next';
import {GuestInvoiceView} from '@/components/GuestInvoiceView';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Private invoice | Katy Vibes',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function InvoicePage(){
 return <section className="stack"><div className="hero page-hero"><div className="eyebrow">Private event billing</div><h1>Your Katy Vibes invoice</h1><p>Review your invoice and payment details.</p></div>{process.env.KV_WEBSITE_INVOICE_PORTAL_ENABLED==='true'?<GuestInvoiceView/>:<p className="card">Online invoices are not available. Contact Katy Vibes at (832) 437-2807.</p>}</section>;
}
