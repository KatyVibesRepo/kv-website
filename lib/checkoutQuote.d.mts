export type CheckoutQuote={contract:'kvrs.checkout-transport-quote.v1';ticketTypeId:string;quantity:number;currency:'usd';baseSubtotalCents:number;processingRecoveryCents:number;taxCents:number;totalCents:number;priceVersion:string};
export type CheckoutQuoteResult={mode:'LEGACY'}|{mode:'TAX_QUOTE';quote:CheckoutQuote};
export function parseCheckoutQuote(data:unknown,ticketTypeId:string,quantity:number):CheckoutQuoteResult;
export function fetchCheckoutQuote(baseUrl:string,ticketTypeId:string,quantity:number,signal?:AbortSignal):Promise<CheckoutQuoteResult>;
