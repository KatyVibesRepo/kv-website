// Must mirror the versioned ordinary KVRS public feed contract.
export const TICKET_PRICE_VERSION='kvrs-ticket-all-inclusive-v1';
export function displayedTicketTotal(ticket,quantity){
 if(!ticket||!Number.isSafeInteger(quantity)||quantity<1)throw Error('INVALID_TICKET_PRICE');
 const enabled=ticket.pricingVersion!==undefined;
 if(enabled&&(ticket.pricingVersion!==TICKET_PRICE_VERSION||!Number.isSafeInteger(ticket.basePriceCents)||ticket.basePriceCents<=0))throw Error('TICKET_PRICE_CHANGED');
 const base=enabled?ticket.basePriceCents:ticket.priceCents;
 if(!Number.isSafeInteger(base)||base<0)throw Error('INVALID_TICKET_PRICE');
 const subtotal=base*quantity;
 if(!Number.isSafeInteger(subtotal)||subtotal>99_999_999)throw Error('INVALID_TICKET_PRICE');
 const total=enabled&&subtotal>0?Math.ceil((subtotal+30)*10000/9710):subtotal;
 if(total>99_999_999)throw Error('INVALID_TICKET_PRICE');
 if(enabled&&ticket.priceCents!==Math.ceil((base+30)*10000/9710))throw Error('TICKET_PRICE_CHANGED');
 return total;
}

// Presentation only: retain the configured ticket subtotal independently of
// the payable total. Call the existing validator first; do not accept stale
// or inconsistent versioned pricing merely to render a card.
export function displayedTicketBaseSubtotal(ticket,quantity){
 displayedTicketTotal(ticket,quantity);
 return (ticket.pricingVersion===undefined?ticket.priceCents:ticket.basePriceCents)*quantity;
}

// Display-only: the server preference must be an explicit boolean false to hide
// the optional breakdown. The payable total is never gated by this setting.
export function showTicketFeeBreakdown(preference){return preference!==false;}
