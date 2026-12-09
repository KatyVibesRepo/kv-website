export const TICKET_PRICE_VERSION: 'kvrs-ticket-all-inclusive-v1';
export function displayedTicketTotal(ticket:{priceCents:number;basePriceCents?:number;pricingVersion?:string},quantity:number):number;
export function displayedTicketBaseSubtotal(ticket:{priceCents:number;basePriceCents?:number;pricingVersion?:string},quantity:number):number;
export function showTicketFeeBreakdown(preference:unknown):boolean;
