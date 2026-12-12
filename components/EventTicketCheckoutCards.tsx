'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import disclosureStyles from './TicketDisclosures.module.css';
import type {
  PublicEvent,
  PublicEventShow,
  PublicSaleStatus,
  PublicTicketType,
} from '@/lib/kvrsEvents';
import { resolveKvrsConfig } from '@/lib/kvrsConfig.mjs';
import { MixedPaymentPlanner, type MixedPaymentMode } from '@/components/MixedPaymentPlanner';
import { displayedTicketTotal } from '@/lib/ticketFeePricing.mjs';
import {fetchCheckoutQuote,type CheckoutQuoteResult} from '@/lib/checkoutQuote.mjs';
const authoritativePrices=process.env.NEXT_PUBLIC_KVRS_AUTHORITATIVE_CHECKOUT_PRICES==='true';
import { BookingSmsConsent } from '@/components/BookingSmsConsent';
import { g8Quote, g8Create, g8Link, g8PayGuest, g8PayFullTable, stashCheckoutReturn, isG8Fixture, validG8Ref, validG8Token, type G8Choice } from '@/lib/g8PreviewClient';

type EventTicketCheckoutCardsProps = {
  event: PublicEvent;
  ticketTypes: PublicTicketType[];
  previewMixedPayments?: boolean;
  g8PilotApproved?: boolean;
  directProductId?:string|null;
  directShowId?:string|null;
  directProductUnavailable?:boolean;
};

type TicketChoice = PublicTicketType | null;

type TicketShowGroup = {
  key: string;
  title: string | null;
  detail: string | null;
  tone: string;
  order: number;
  tickets: TicketChoice[];
};

type FormMessage = {
  tone: 'success' | 'muted' | 'error';
  text: string;
};

type TicketInventorySnapshot = {
  id: string;
  minQuantity: number;
  maxQuantity: number;
  quantityAvailable: number;
  availabilityStatus?: string | null;
  status: string;
  checkoutEnabled?: boolean;
  action?: {
    enabled?: boolean;
    status?: string | null;
    reason?: string | null;
  } | null;
};

type TicketInventoryResponse = {
  ok?: boolean;
  ticketTypes?: TicketInventorySnapshot[];
};

type QuantitySelection = {
  quantity: number;
  requestedQuantity?: number;
  inputValue?: string;
};

const inactiveSaleStatuses: PublicSaleStatus[] = [
  'coming_soon',
  'sold_out',
  'sales_closed',
  'canceled',
  'postponed',
];

function kvrsClientConfig() {
  return resolveKvrsConfig(
    {
      NEXT_PUBLIC_KVRS_BASE_URL: process.env.NEXT_PUBLIC_KVRS_BASE_URL,
      NEXT_PUBLIC_KVRS_URL: process.env.NEXT_PUBLIC_KVRS_URL,
      NEXT_PUBLIC_KVRS_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_KVRS_PUBLIC_API_BASE_URL,
      NEXT_PUBLIC_KVRS_CHECKOUT_URL: process.env.NEXT_PUBLIC_KVRS_CHECKOUT_URL,
      NEXT_PUBLIC_KVRS_CHECKOUT_API_URL: process.env.NEXT_PUBLIC_KVRS_CHECKOUT_API_URL,
      NEXT_PUBLIC_KVRS_ORDER_LOOKUP_URL: process.env.NEXT_PUBLIC_KVRS_ORDER_LOOKUP_URL,
      NEXT_PUBLIC_KVRS_ORDERS_BY_SESSION_URL: process.env.NEXT_PUBLIC_KVRS_ORDERS_BY_SESSION_URL,
    },
    { scope: 'client', throwOnConflict: true, throwOnInvalid: true },
  );
}

function kvrsCheckoutEndpoint() {
  return kvrsClientConfig().checkoutUrl;
}

function kvrsFreeReservationEndpoint() {
  return `${kvrsClientConfig().baseUrl}/api/reservations`;
}

function formatMoney(cents: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

function titleCaseStatus(status: string) {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ticketKey(event: PublicEvent, ticket: TicketChoice) {
  return ticket?.id || `${event.id}-general-admission`;
}

function ticketName(event: PublicEvent, ticket: TicketChoice) {
  if (ticket) return ticket.publicLabel || ticket.name || 'General Admission';

  if (
    event.saleStatus === 'rsvp_only'
    || (event.isFreeEvent && event.isReservationEnabled)
  ) {
    return 'Free RSVP';
  }

  return 'General Admission';
}

function ticketDescription(_event: PublicEvent, ticket: TicketChoice) {
  // Ticket cards only show product-specific details, never an event-level
  // description repeated on every card. Filter source-system placeholder copy.
  const description = ticket?.description?.trim() || '';
  if (/EventsManager\.Next|end[ -]to[ -]end KVRS prototype|prototype event used to prove/i.test(description)) {
    return '';
  }
  return description;
}

function formatShowClockTime(value: string, timezone: string) {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) return null;

  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
  };

  try {
    return new Intl.DateTimeFormat('en-US', options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: 'America/Chicago',
    }).format(date);
  }
}

function formatShowTimeRange(show: PublicEventShow, eventTimezone: string) {
  const timezone = show.timezone || eventTimezone || 'America/Chicago';
  const start = formatShowClockTime(show.startsAt, timezone);

  if (!start) return null;

  if (!show.endsAt) return start;

  const end = formatShowClockTime(show.endsAt, timezone);

  return end ? `${start}–${end}` : start;
}

function ticketShowCoverage(event: PublicEvent, ticket: TicketChoice) {
  if (!ticket?.showIds?.length || !event.shows?.length) return null;

  const coveredIds = new Set(ticket.showIds);
  const coveredShows = event.shows.filter((show) => coveredIds.has(show.id));

  if (!coveredShows.length) return null;

  const showDetail = (show: PublicEventShow, includeBullet: boolean) => {
    const timeRange = formatShowTimeRange(show, event.timezone || 'America/Chicago');

    if (!timeRange) return show.name;

    return includeBullet
      ? `${show.name} • ${timeRange}`
      : `${show.name} ${timeRange}`;
  };

  const coversAllShows =
    coveredShows.length === event.shows.length &&
    event.shows.every((show) => coveredIds.has(show.id));

  if (coversAllShows && event.shows.length > 1) {
    const label = event.shows.length === 2 ? 'Both Shows' : 'All Shows';
    return `${label} • ${coveredShows.map((show) => showDetail(show, false)).join(' + ')}`;
  }

  if (coveredShows.length === 1) {
    return showDetail(coveredShows[0], true);
  }

  return `${coveredShows.length} Shows • ${coveredShows
    .map((show) => showDetail(show, false))
    .join(' + ')}`;
}


function buildTicketShowGroups(event: PublicEvent, choices: TicketChoice[]): TicketShowGroup[] {
  const eventShows = event.shows || [];

  if (eventShows.length === 0) {
    return [
      {
        key: 'event-options',
        title: 'Tickets & Tables',
        detail: null,
        tone: 'all',
        order: 0,
        tickets: choices,
      },
    ];
  }

  if (eventShows.length === 1) {
    const show = eventShows[0];

    return [
      {
        key: `show:${show.id}`,
        title: show.name || 'Tickets & Tables',
        detail: formatShowTimeRange(
          show,
          event.timezone || 'America/Chicago',
        ),
        tone: 'show-0',
        order: 0,
        tickets: choices,
      },
    ];
  }

  const groups = new Map<string, TicketShowGroup>();
  const showIndexes = new Map(eventShows.map((show, index) => [show.id, index]));

  const ensureGroup = (group: Omit<TicketShowGroup, 'tickets'>) => {
    const existing = groups.get(group.key);

    if (existing) return existing;

    const created: TicketShowGroup = {
      ...group,
      tickets: [],
    };

    groups.set(group.key, created);
    return created;
  };

  for (const ticket of choices) {
    if (!ticket?.showIds?.length) {
      ensureGroup({
        key: 'other',
        title: 'Other Ticket Options',
        detail: 'Additional ticket and table options for this event.',
        tone: 'other',
        order: 1000,
      }).tickets.push(ticket);

      continue;
    }

    const coveredIds = new Set(ticket.showIds);
    const coveredShows = eventShows.filter((show) => coveredIds.has(show.id));

    if (!coveredShows.length) {
      ensureGroup({
        key: 'other',
        title: 'Other Ticket Options',
        detail: 'Additional ticket and table options for this event.',
        tone: 'other',
        order: 1000,
      }).tickets.push(ticket);

      continue;
    }

    const coversAllShows =
      coveredShows.length === eventShows.length &&
      eventShows.every((show) => coveredIds.has(show.id));

    if (coversAllShows) {
      const title = eventShows.length === 2 ? 'Both Shows' : 'All Shows';

      const detail = coveredShows
        .map((show) => {
          const time = formatShowTimeRange(
            show,
            event.timezone || 'America/Chicago',
          );

          return time ? `${show.name} ${time}` : show.name;
        })
        .join(' + ');

      ensureGroup({
        key: 'all-shows',
        title,
        detail,
        tone: 'all',
        order: 0,
      }).tickets.push(ticket);

      continue;
    }

    if (coveredShows.length === 1) {
      const show = coveredShows[0];
      const showIndex = showIndexes.get(show.id) ?? 0;

      ensureGroup({
        key: `show:${show.id}`,
        title: show.name,
        detail: formatShowTimeRange(
          show,
          event.timezone || 'America/Chicago',
        ),
        tone: `show-${showIndex % 3}`,
        order: 10 + showIndex,
      }).tickets.push(ticket);

      continue;
    }

    const coveredIndexes = coveredShows.map(
      (show) => showIndexes.get(show.id) ?? 999,
    );

    const firstIndex = Math.min(...coveredIndexes);

    ensureGroup({
      key: `shows:${coveredShows.map((show) => show.id).join('|')}`,
      title: coveredShows.map((show) => show.name).join(' + '),
      detail: coveredShows
        .map((show) => {
          const time = formatShowTimeRange(
            show,
            event.timezone || 'America/Chicago',
          );

          return time ? `${show.name} ${time}` : show.name;
        })
        .join(' + '),
      tone: `show-${firstIndex % 3}`,
      order: 100 + firstIndex,
    }).tickets.push(ticket);
  }

  return Array.from(groups.values()).sort((a, b) => a.order - b.order);
}

function ticketSelectableShows(event: PublicEvent, ticket: TicketChoice) {
  if (!event.shows?.length) return [];

  const availableShows = event.shows.filter(
    (show) => show.transactionEnabled !== false,
  );

  if (!ticket) {
    return isFreeReservationChoice(event, ticket)
      ? availableShows
      : [];
  }

  if (String(ticket.scope || 'EVENT').toUpperCase() !== 'SHOWS') {
    return isFreeReservationChoice(event, ticket)
      ? availableShows
      : [];
  }

  if (!ticket.showIds?.length) return [];

  /*
   * One covered show means this product needs that exact show ID.
   * Multiple covered shows represent one whole-event entitlement
   * in the current Contract-v1 feed, so no singular show selection
   * should be sent to KVRS.
   */
  if (ticket.showIds.length > 1) return [];

  const coveredId = ticket.showIds[0];

  return availableShows.filter(
    (show) => show.id === coveredId,
  );
}

function isFreeReservationChoice(event: PublicEvent, ticket: TicketChoice) {
  return Boolean(
    event.saleStatus === 'rsvp_only'
    || event.isFreeEvent
    || ticket?.type === 'free_rsvp'
    || (ticket && ticket.priceCents <= 0),
  );
}

function ticketTotalPrice(event: PublicEvent, ticket: TicketChoice, quantity = 1) {
  if (ticket) {
    return ticket.priceCents > 0
      ? formatMoney(displayedTicketTotal(ticket, Math.max(1, quantity)), ticket.currency)
      : 'Free';
  }

  if (isFreeReservationChoice(event, ticket)) return 'Free';

  const lowestPrice = event.ticketSummary?.lowestPriceCents || 0;
  if (lowestPrice > 0) return formatMoney(lowestPrice * Math.max(1, quantity));
  return event.priceDisplay || event.coverText || 'See details';
}

function ticketGuestText(ticket: TicketChoice) {
  if (!ticket) return '1 guest';
  return ticket.guestCount > 1 ? `${ticket.guestCount} guests` : '1 guest';
}

function ticketAvailableText(ticket: TicketChoice) {
  if (!ticket) return 'Available while supplies last';
  if (ticket.quantityAvailable <= 0) {
    return ticket.availabilityStatus
      ? titleCaseStatus(ticket.availabilityStatus)
      : 'Sold Out';
  }
  return `${ticket.quantityAvailable} available`;
}

function isGeneralAdmissionTicket(ticket: TicketChoice) {
  return ticket?.type === 'general_admission';
}

function isTableOrVipTicket(ticket: TicketChoice) {
  return ticket?.type === 'table' || ticket?.type === 'vip_table';
}

function supportsPaidQuantitySelection(ticket: TicketChoice) {
  return isGeneralAdmissionTicket(ticket) || isTableOrVipTicket(ticket);
}

function quantityMin(event: PublicEvent, ticket: TicketChoice) {
  if (isFreeReservationChoice(event, ticket)) {
    return Math.max(1, ticket?.minQuantity || 1);
  }

  if (!ticket || !supportsPaidQuantitySelection(ticket)) return 1;
  return Math.max(1, ticket.minQuantity || 1);
}

function quantityMax(event: PublicEvent, ticket: TicketChoice) {
  const min = quantityMin(event, ticket);

  if (isFreeReservationChoice(event, ticket)) {
    const configuredMax = Math.min(
      50,
      Math.max(min, ticket?.maxQuantity || 50),
    );

    if (ticket && ticket.quantityAvailable > 0) {
      return Math.max(
        min,
        Math.min(configuredMax, ticket.quantityAvailable),
      );
    }

    return configuredMax;
  }

  if (!ticket || !supportsPaidQuantitySelection(ticket)) return 1;

  const configuredMax = Math.max(min, ticket.maxQuantity || min);

  if (ticket.quantityAvailable > 0) {
    return Math.max(min, Math.min(configuredMax, ticket.quantityAvailable));
  }

  return configuredMax;
}

function shouldShowQuantity(event: PublicEvent, ticket: TicketChoice) {
  return quantityMax(event, ticket) > quantityMin(event, ticket);
}

function ticketAvailabilityLabel(event: PublicEvent, ticket: TicketChoice) {
  const status = ticket?.availabilityStatus || ticket?.action?.status || event.saleStatus;
  return titleCaseStatus(status);
}

function buttonLabel(event: PublicEvent, ticket: TicketChoice) {
  if (isCheckoutDisabled(event, ticket)) {
    if (!ticket?.id && (event.isTicketed || event.ticketSummary?.isTicketed)) return 'Ticket Unavailable';
    return ticketAvailabilityLabel(event, ticket);
  }

  return isFreeReservationChoice(event, ticket)
    ? 'Reserve Your Spot'
    : 'Checkout';
}

function isCheckoutDisabled(event: PublicEvent, ticket: TicketChoice) {
  if (!ticket?.id && (event.isTicketed || event.ticketSummary?.isTicketed)) return true;

  if (ticket) {
    if (['canceled', 'postponed'].includes(event.saleStatus)) return true;
    if (ticket.checkoutEnabled === false || ticket.action?.enabled === false) return true;
    if (ticket.quantityAvailable <= 0) return true;
    if (ticket.status && !['active', 'published', 'available', 'on_sale'].includes(ticket.status)) return true;

    const ticketScope = String(ticket.scope || 'EVENT').toUpperCase();
    const singleShowScoped =
      ticketScope === 'SHOWS'
      && ticket.showIds?.length === 1;

    if (
      (
        singleShowScoped
        || (
          ticketScope !== 'SHOWS'
          && isFreeReservationChoice(event, ticket)
          && Boolean(event.shows?.length)
        )
      )
      && ticketSelectableShows(event, ticket).length === 0
    ) {
      return true;
    }

    return false;
  }

  if (inactiveSaleStatuses.includes(event.saleStatus)) return true;
  return false;
}

function readFormValue(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function checkoutErrorMessage(data: unknown, fallback: string) {
  if (data && typeof data === 'object') {
    const maybeError = 'error' in data ? data.error : null;
    const maybeMessage = 'message' in data ? data.message : null;
    // Only pass through short, customer-readable errors. Technical identifiers,
    // API paths and diagnostics should never appear on the public ticket page.
    const technical = /\b(?:KVRS|Prisma|SQL|stack trace|traceback|debug|internal server error|database|serverless)\b|\/api\/|\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/i;
    for (const message of [maybeMessage, maybeError]) {
      if (typeof message === 'string' && message.trim() && message.length < 240 && !technical.test(message)) {
        return message.trim();
      }
    }
  }

  return fallback;
}

export function EventTicketCheckoutCards({ event, ticketTypes, previewMixedPayments = false, g8PilotApproved = false, directProductId=null,directShowId=null,directProductUnavailable=false }: EventTicketCheckoutCardsProps) {
  const inventorySectionRef = useRef<HTMLElement | null>(null);
  const [inventorySectionVisible, setInventorySectionVisible] = useState(false);
  const [liveTicketTypes, setLiveTicketTypes] = useState(ticketTypes);
  const [messages, setMessages] = useState<Record<string, FormMessage>>({});
  const [groupDisclosure, setGroupDisclosure] = useState<Record<string, boolean>>({});
  const [ticketDisclosure, setTicketDisclosure] = useState<Record<string, boolean>>({});
  const previousNotices = useRef<Record<string, { message?: FormMessage; adjustment: string }>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [quantitySelections, setQuantitySelections] = useState<Record<string, QuantitySelection>>({});
  const [checkoutQuotes,setCheckoutQuotes]=useState<Record<string,{quantity:number;result:CheckoutQuoteResult|null}>>({});
  const [quoteRefresh,setQuoteRefresh]=useState(0);
  const [paymentModes, setPaymentModes] = useState<Record<string, MixedPaymentMode | undefined>>({});
  const [additionalPaymentOpen, setAdditionalPaymentOpen] = useState<Record<string, boolean>>({});
  const [guestSplitCounts, setGuestSplitCounts] = useState<Record<string, number>>({});
  const [pendingSubmissions, setPendingSubmissions] = useState<
    Record<string, { key: string; serializedPayload: string }>
  >({});

  useEffect(() => {
    setLiveTicketTypes(ticketTypes);
  }, [ticketTypes]);

  useEffect(() => {
    const node = inventorySectionRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setInventorySectionVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setInventorySectionVisible(entries.some((entry) => entry.isIntersecting));
      },
      {
        rootMargin: '300px 0px',
        threshold: 0.01,
      },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inventorySectionVisible || isG8Fixture(event.id)) return;

    let cancelled = false;
    let requestInFlight = false;

    async function refreshInventory() {
      if (cancelled || requestInFlight || document.visibilityState === 'hidden') return;
      requestInFlight = true;

      try {
        const response = await fetch(
          `/api/events/${encodeURIComponent(event.slug)}/ticket-inventory`,
          {
            cache: 'no-store',
            headers: {
              Accept: 'application/json',
            },
          },
        );

        const data = (await response.json().catch(() => null)) as TicketInventoryResponse | null;

        if (!response.ok || data?.ok !== true || !Array.isArray(data.ticketTypes)) return;

        const freshById = new Map(data.ticketTypes.map((ticket) => [ticket.id, ticket]));

        setLiveTicketTypes((current) =>
          current.map((ticket) => {
            const fresh = freshById.get(ticket.id);
            if (!fresh) return ticket;

            const nextAction = fresh.action
              ? {
                  ...(ticket.action || {}),
                  enabled: fresh.action.enabled,
                  status: fresh.action.status,
                  reason: fresh.action.reason,
                }
              : null;

            return {
              ...ticket,
              minQuantity: fresh.minQuantity,
              maxQuantity: fresh.maxQuantity,
              quantityAvailable: fresh.quantityAvailable,
              availabilityStatus: fresh.availabilityStatus,
              status: fresh.status,
              checkoutEnabled: fresh.checkoutEnabled,
              action: nextAction,
            };
          }),
        );

        setQuantitySelections((current) => {
          let changed = false;
          const next = { ...current };

          for (const fresh of data.ticketTypes || []) {
            const existing = current[fresh.id];
            if (!existing) continue;

            const min = Math.max(1, fresh.minQuantity || 1);
            const configuredMax = Math.max(min, fresh.maxQuantity || min);
            const availableMax =
              fresh.quantityAvailable > 0
                ? Math.min(configuredMax, fresh.quantityAvailable)
                : min;
            const originalRequested = existing.requestedQuantity ?? existing.quantity;
            const adjustedQuantity = Math.max(
              min,
              Math.min(availableMax, originalRequested),
            );
            const nextSelection: QuantitySelection =
              adjustedQuantity < originalRequested
                ? {
                    quantity: adjustedQuantity,
                    requestedQuantity: originalRequested,
                  }
                : {
                    quantity: adjustedQuantity,
                  };

            if (
              nextSelection.quantity !== existing.quantity
              || nextSelection.requestedQuantity !== existing.requestedQuantity
            ) {
              next[fresh.id] = nextSelection;
              changed = true;
            }
          }

          return changed ? next : current;
        });
      } catch {
        // Keep the last known server snapshot if the freshness request temporarily fails.
      } finally {
        requestInFlight = false;
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshInventory();
      }
    };

    const handleFocus = () => {
      void refreshInventory();
    };

    void refreshInventory();

    const interval = window.setInterval(() => {
      void refreshInventory();
    }, 4_000);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [event.id, event.slug, inventorySectionVisible]);

  const choices = useMemo<TicketChoice[]>(() => {
    if (liveTicketTypes.length > 0) return liveTicketTypes;
    if (event.isTicketed || event.ticketSummary?.isTicketed) return [null];
    if (
      event.saleStatus === 'rsvp_only'
      || (event.isFreeEvent && event.isReservationEnabled)
    ) {
      return [null];
    }
    return [];
  }, [
    event.isFreeEvent,
    event.isReservationEnabled,
    event.isTicketed,
    event.saleStatus,
    event.ticketSummary?.isTicketed,
    liveTicketTypes,
  ]);

  // Stable request identity: inventory polling alone must not refetch every quote.
  const quoteRequests=JSON.stringify(choices.flatMap(ticket=>{
    if(!authoritativePrices||!ticket||isFreeReservationChoice(event,ticket)||isG8Fixture(event.id,ticket.id)||isCheckoutDisabled(event,ticket))return [];
    const min=quantityMin(event,ticket),max=quantityMax(event,ticket);
    return [{id:ticket.id,quantity:Math.max(min,Math.min(max,quantitySelections[ticket.id]?.quantity??min))}];
  }));
  useEffect(()=>{
    const requests=JSON.parse(quoteRequests) as Array<{id:string;quantity:number}>;
    const controller=new AbortController();
    setCheckoutQuotes({});
    for(const item of requests){
      void fetchCheckoutQuote(kvrsClientConfig().baseUrl,item.id,item.quantity,controller.signal)
        .then(result=>{if(!controller.signal.aborted)setCheckoutQuotes(current=>({...current,[item.id]:{quantity:item.quantity,result}}));})
        .catch(()=>{if(!controller.signal.aborted)setCheckoutQuotes(current=>({...current,[item.id]:{quantity:item.quantity,result:null}}));});
    }
    return ()=>controller.abort();
  },[quoteRequests,quoteRefresh]);

  const showGroups = useMemo(
    () => buildTicketShowGroups(event, choices),
    [event, choices],
  );

  const collapsible = !event.isFreeEvent && event.saleStatus !== 'rsvp_only'
    && Boolean(event.isTicketed || event.ticketSummary?.isTicketed || ticketTypes.length);

  // Keep the forms mounted. Only the visibility changes, so drafts, selections,
  // consent and in-flight checkout requests survive collapsing a section.
  useEffect(() => {
    if (!collapsible) return;
    const groupsToOpen: Record<string, boolean> = {};
    const ticketsToOpen: Record<string, boolean> = {};
    const nextNotices: typeof previousNotices.current = {};
    for (const group of showGroups) {
      for (const ticket of group.tickets) {
        const key = ticketKey(event, ticket);
        const message = messages[key];
        const selection = quantitySelections[key];
        const quantity = Math.max(quantityMin(event, ticket), Math.min(
          quantityMax(event, ticket), selection?.quantity ?? quantityMin(event, ticket),
        ));
        const adjustment = !isFreeReservationChoice(event, ticket)
          && selection?.requestedQuantity && selection.requestedQuantity > quantity
          ? `${selection.requestedQuantity}:${quantity}` : '';
        const prior = previousNotices.current[key];
        nextNotices[key] = { message, adjustment };
        if ((message && message.tone !== 'muted' && message !== prior?.message)
          || (adjustment && adjustment !== prior?.adjustment)) {
          groupsToOpen[group.key] = true;
          ticketsToOpen[key] = true;
        }
      }
    }
    previousNotices.current = nextNotices;
    if (Object.keys(groupsToOpen).length) {
      setGroupDisclosure(current => ({ ...current, ...groupsToOpen }));
      setTicketDisclosure(current => ({ ...current, ...ticketsToOpen }));
    }
  }, [collapsible, event, messages, quantitySelections, showGroups]);

  if (!choices.length) return null;

  async function handleSubmit(ticket: TicketChoice, formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();

    const form = formEvent.currentTarget;
    const key = ticketKey(event, ticket);
    const freeReservation = isFreeReservationChoice(event, ticket);
    // On the isolated staging fixture, Checkout defaults to the full table
    // balance; other payment choices are explicit. Real-event checkout stays unchanged.
    const selectedPaymentMode = g8PilotApproved && isG8Fixture(event.id, ticket?.id)
      ? paymentModes[key] || 'full'
      : previewMixedPayments && !freeReservation ? paymentModes[key] : null;

    // Never send alternative payment selections through production full checkout.
    if (selectedPaymentMode === 'at_door' || selectedPaymentMode === 'guest_split' ||
        selectedPaymentMode === 'full') {
      if (!g8PilotApproved || !isG8Fixture(event.id, ticket?.id)) {
        setMessages((current) => ({
          ...current, [key]: { tone: 'muted', text: 'Please call (832) 437-2807 to arrange this payment option.' },
        }));
        return;
      }
      const formData = new FormData(form);
      const amount = Number(formData.get('quantity') || 1);
      const choice: G8Choice = selectedPaymentMode === 'at_door' ? 'PAY_AT_DOOR'
        : selectedPaymentMode === 'full' ? 'PACKAGE_INSTALLMENT' : 'PAY_PER_GUEST';
      const onlineGuests = choice === 'PAY_PER_GUEST' ? guestSplitCounts[key] ?? 1 : 0;
      const contact = {
        customerName: readFormValue(formData, 'customerName'),
        customerEmail: readFormValue(formData, 'customerEmail'),
        customerPhone: readFormValue(formData, 'customerPhone'),
      };
      if (amount !== 1 || !ticket || !isG8Fixture(event.id, ticket.id)) {
        setMessages(current => ({ ...current, [key]: { tone: 'error', text: 'This option is available for one table at a time.' } }));
        return;
      }
      if (formData.get('acceptUnpaidPaymentTerms') !== 'on') {
        setMessages(current => ({ ...current, [key]: { tone: 'error', text: 'Please agree to the payment terms to continue.' } }));
        return;
      }
      setPending(current => ({ ...current, [key]: true }));
      setMessages(current => ({ ...current, [key]: { tone: 'muted', text: 'Checking your reservation options…' } }));
      try {
        const quote = await g8Quote(choice, onlineGuests, choice === 'PACKAGE_INSTALLMENT' ? ticket.priceCents : undefined);
        if (quote.event.id !== event.id || quote.product.id !== ticket.id ||
            quote.guestCount !== ticket.guestCount || quote.product.quantity !== 1 ||
            quote.totalCents !== ticket.priceCents ||
            !quote.eligiblePaymentChoices.includes(choice) ||
            quote.capacityHeld !== false ||
            (choice === 'PACKAGE_INSTALLMENT' && quote.amountDueNowCents !== ticket.priceCents)) {
          throw new Error('Pricing or availability changed. Please refresh your selection.');
        }
        const snapshot = JSON.stringify({ choice, contact, guests: onlineGuests });
        const previous = pendingSubmissions[key];
        const stableId = previous?.serializedPayload === snapshot ? previous.key : crypto.randomUUID();
        setPendingSubmissions(current => ({ ...current, [key]: { key: stableId, serializedPayload: snapshot } }));
        const result = await g8Create(quote.quoteToken, choice, contact, stableId);
        if (!validG8Ref(result.publicReservationRef) || !validG8Token(result.customerAccessToken) ||
            result.paymentChoice !== choice) {
          throw new Error('Your reservation link could not be verified. Please contact Katy Vibes.');
        }
        const reservationLink = g8Link(result.publicReservationRef, result.customerAccessToken);
        if (choice === 'PAY_PER_GUEST' || choice === 'PACKAGE_INSTALLMENT') {
          // The selected online mode determines the Stripe TEST amount:
          // one guest share, or the entire $80 table. Never launch a second
          // reservation if Stripe cannot open after the reservation is saved.
          try {
            const firstShare = choice === 'PAY_PER_GUEST' ? quote.guestShares[0] : null;
            if (choice === 'PAY_PER_GUEST' && (!firstShare || firstShare.shareRef !== 'guest-1')) {
              throw new Error('The first guest payment is unavailable.');
            }
            setMessages(current => ({
              ...current, [key]: { tone: 'muted', text: 'Opening secure Stripe checkout…' },
            }));
            const checkout = choice === 'PAY_PER_GUEST' && firstShare
              ? await g8PayGuest(
                  result.publicReservationRef, result.customerAccessToken,
                  firstShare.shareRef, stableId + ':guest-1',
                )
              : await g8PayFullTable(
                  result.publicReservationRef, result.customerAccessToken,
                  quote.totalCents, stableId + ':full-table',
                );
            const expectedAmount = choice === 'PAY_PER_GUEST'
              ? firstShare!.amountCents : quote.totalCents;
            const destination = new URL(checkout.checkoutUrl);
            if (destination.protocol !== 'https:' ||
                destination.hostname !== 'checkout.stripe.com' ||
                !destination.pathname.includes('/c/') ||
                checkout.amountCents !== expectedAmount ||
                checkout.currency !== quote.currency ||
                checkout.paymentState !== 'PENDING' ||
                checkout.coverageGranted !== false) {
              throw new Error('The secure payment session could not be verified.');
            }
            stashCheckoutReturn(result.publicReservationRef, result.customerAccessToken);
            window.location.assign(destination.toString());
            return;
          } catch {
            // An existing reservation must never be recreated or sent through
            // the unrelated full-price Production checkout as a fallback.
            window.location.assign(reservationLink);
            return;
          }
        }
        window.location.assign(reservationLink);
        return;
      } catch (error) {
        setMessages(current => ({
          ...current,
          [key]: { tone: 'error', text: error instanceof Error ? error.message : 'Reservation is temporarily unavailable.' },
        }));
      } finally {
        setPending(current => ({ ...current, [key]: false }));
      }
      return;
    }

    // The isolated fixture must never go through the normal production checkout.
    if (isG8Fixture(event.id)) {
      setMessages(current => ({ ...current, [key]: {
        tone: 'muted', text: 'Choose an additional payment option to continue with this reservation.',
      } }));
      return;
    }

    if (isCheckoutDisabled(event, ticket)) {
      setMessages((current) => ({
        ...current,
        [key]: {
          tone: 'muted',
          text: !ticket?.id
            ? freeReservation
              ? 'This RSVP option is not available online right now. Please call 832-437-2807 and we can help.'
              : 'Online booking is not available for this option right now. Call (832) 437-2807 for help.'
            : `${ticketName(event, ticket)} is currently marked ${ticketAvailabilityLabel(event, ticket)}.`,
        },
      }));
      return;
    }

    const formData = new FormData(formEvent.currentTarget);
    const min = quantityMin(event, ticket);
    const max = quantityMax(event, ticket);
    const quantitySelection = quantitySelections[key];
    const rawQuantity = readFormValue(formData, 'quantity');
    const parsedQuantity =
      rawQuantity === ''
        ? quantitySelection?.quantity ?? min
        : Number(rawQuantity);
    const quantity = Number.isFinite(parsedQuantity)
      ? parsedQuantity
      : quantitySelection?.quantity ?? min;
    const safeQuantity = Math.max(min, Math.min(max, quantity));
    const requestedQuantity =
      !freeReservation
      && quantitySelection?.requestedQuantity
      && quantitySelection.requestedQuantity > safeQuantity
        ? quantitySelection.requestedQuantity
        : undefined;
    const showId = readFormValue(formData, 'showId');
    const selectableShows = ticketSelectableShows(event, ticket);

    const ticketScope = String(ticket?.scope || 'EVENT').toUpperCase();
    const requiresShowSelection =
      Boolean(
        ticket
        && ticketScope === 'SHOWS'
        && ticket.showIds?.length === 1,
      )
      || (
        ticketScope !== 'SHOWS'
        && freeReservation
        && Boolean(event.shows?.length)
      );

    if (
      requiresShowSelection
      && (!showId || !selectableShows.some((show) => show.id === showId))
    ) {
      setMessages((current) => ({
        ...current,
        [key]: {
          tone: 'error',
          text: 'Please choose an available show for this ticket or table option.',
        },
      }));
      return;
    }

    const guestName = readFormValue(formData, 'customerName');
    const guestEmail = readFormValue(formData, 'customerEmail');
    const guestPhone = readFormValue(formData, 'customerPhone');
    const smsConsent = formData.get('smsConsent') === 'on';

    const requiresQuote=authoritativePrices&&!freeReservation&&Boolean(ticket?.id)&&!isG8Fixture(event.id,ticket?.id);
    const entry=checkoutQuotes[key];
    const acceptedQuote=requiresQuote&&entry?.quantity===safeQuantity?entry.result:null;
    if(requiresQuote&&!acceptedQuote){
      setMessages(current=>({...current,[key]:{tone:'error',text:'Please review the updated total before continuing.'}}));
      setQuoteRefresh(v=>v+1);
      return;
    }
    const payload = freeReservation
      ? {
          eventId: event.id,
          reservationTypeId: ticket?.id || null,
          showId: showId || null,
          guestName,
          guestEmail,
          guestPhone,
          smsConsent,
          partySize: safeQuantity,
          notes: readFormValue(formData, 'notes') || null,
          sourceDetail: 'Katy Vibes Website event RSVP',
        }
      : {
          ticketTypeId: ticket?.id,
          showId: showId || null,
          quantity: safeQuantity,
          ...(acceptedQuote?.mode==='TAX_QUOTE' ? {expectedTotalCents:acceptedQuote.quote.totalCents,pricingVersion:acceptedQuote.quote.priceVersion} : ticket ? { expectedTotalCents: displayedTicketTotal(ticket, safeQuantity), ...(ticket.pricingVersion ? { pricingVersion: ticket.pricingVersion } : {}) } : {}),
          ...(requestedQuantity ? { requestedQuantity } : {}),
          customerName: guestName,
          customerEmail: guestEmail,
          customerPhone: guestPhone,
          smsConsent,
        };

    if (!freeReservation && !ticket?.id) {
      setMessages((current) => ({
        ...current,
        [key]: {
          tone: 'error',
          text: 'Online booking is not available for this option right now. Please call (832) 437-2807.',
        },
      }));
      return;
    }

    const serializedPayload = JSON.stringify(payload);
    const priorSubmission = pendingSubmissions[key];
    const idempotencyKey = freeReservation
      ? priorSubmission?.serializedPayload === serializedPayload
        ? priorSubmission.key
        : crypto.randomUUID()
      : null;

    if (idempotencyKey) {
      setPendingSubmissions((current) => ({
        ...current,
        [key]: {
          key: idempotencyKey,
          serializedPayload,
        },
      }));
    }

    setPending((current) => ({ ...current, [key]: true }));
    setMessages((current) => ({
      ...current,
      [key]: {
        tone: 'muted',
        text: freeReservation
          ? 'Submitting your RSVP request…'
          : 'Opening secure checkout…',
      },
    }));

    try {
      const response = await fetch(
        freeReservation
          ? kvrsFreeReservationEndpoint()
          : kvrsCheckoutEndpoint(),
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(idempotencyKey
              ? { 'Idempotency-Key': idempotencyKey }
              : {}),
          },
          body: serializedPayload,
        },
      );

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        url?: string | null;
        message?: string | null;
        error?: string | null;
      } | null;

      if (response.ok && data?.ok && freeReservation) {
        setPendingSubmissions((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        setMessages((current) => ({
          ...current,
          [key]: {
            tone: 'success',
            text:
              data.message
              || 'Your RSVP request was received. Katy Vibes management will review it before confirmation.',
          },
        }));
        setQuantitySelections((current) => ({
          ...current,
          [key]: {
            quantity: quantityMin(event, ticket),
          },
        }));
        form.reset();
        return;
      }

      if (response.ok && data?.ok && data.url) {
        window.location.href = data.url;
        return;
      }

      // A changed server quote never silently submits a different amount.
      // Fetch and display the fresh breakdown, then wait for another click.
      if(requiresQuote){
        setCheckoutQuotes(current=>({...current,[key]:{quantity:safeQuantity,result:null}}));
        setQuoteRefresh(v=>v+1);
      }
      setMessages((current) => ({
        ...current,
        [key]: {
          tone: 'error',
          text: checkoutErrorMessage(
            data,
            freeReservation
              ? 'Your RSVP could not be submitted. Please check your information or call 832-437-2807.'
              : 'Checkout could not be started. Please check your information or call 832-437-2807.',
          ),
        },
      }));
    } catch {
      setMessages((current) => ({
        ...current,
        [key]: {
          tone: 'error',
          text: freeReservation
            ? 'The RSVP service is unavailable right now. Please try again or call 832-437-2807.'
            : 'Checkout service is unavailable right now. Please try again or call 832-437-2807.',
        },
      }));
    } finally {
      setPending((current) => ({ ...current, [key]: false }));
    }
  }

  return (
    <section
      ref={inventorySectionRef}
      className="event-ticket-options-section stack"
      id="event-ticket-options"
      aria-label="Ticket options"
    >
      <div className="row-between event-ticket-options-heading">
        <div>
          <div className="eyebrow">Tickets & Tables</div>
          <h2>Choose your spot.</h2>
          <p className="muted">
            Pick an option, enter your contact information, and complete checkout or submit your RSVP request.
          </p>
        </div>
      </div>

      {directProductUnavailable&&<p className="muted" role="status">That direct ticket link is no longer available. Choose from the current options below.</p>}
      <div className="event-ticket-show-groups">
        {showGroups.map((group, groupIndex) => {
          const canCollapseGroup = collapsible && Boolean(group.title);
          const groupOpen = !canCollapseGroup || (groupDisclosure[group.key] ?? (directProductId ? group.tickets.some(t=>t?.id===directProductId) : groupIndex === 0));
          const groupPanelId = `ticket-group-${encodeURIComponent(group.key)}`;
          return (
          <section
            className="event-ticket-show-group"
            data-show-tone={group.tone}
            key={group.key}
          >
            {group.title && (
              <div className="event-ticket-show-group-header">
                <div className={canCollapseGroup ? disclosureStyles.headingContent : undefined}>
                  <div className="eyebrow">Ticket Options</div>
                  <h3>
                    {canCollapseGroup ? (
                      <button type="button" className={disclosureStyles.headingToggle}
                        aria-expanded={groupOpen} aria-controls={groupPanelId}
                        onClick={() => setGroupDisclosure(current => ({ ...current, [group.key]: !groupOpen }))}>
                        {group.title}
                        <span className={disclosureStyles.chevron} aria-hidden="true" />
                      </button>
                    ) : group.title}
                  </h3>
                  {group.detail && <p>{group.detail}</p>}
                </div>

                <span className="event-ticket-show-group-count">
                  {group.tickets.length}{' '}
                  {group.tickets.length === 1 ? 'option' : 'options'}
                </span>
              </div>
            )}

            <div className={`event-ticket-option-grid ${disclosureStyles.groupPanel}`} id={groupPanelId}
              hidden={!groupOpen}>
              {group.tickets.map((ticket) => {
          const key = ticketKey(event, ticket);
          const cardOpen = !collapsible || (ticketDisclosure[key] ?? (directProductId ? ticket?.id===directProductId : choices.length === 1));
          const cardPanelId = `ticket-card-${encodeURIComponent(key)}`;
          const disabled = isCheckoutDisabled(event, ticket);
          const message = messages[key];
          const isPending = Boolean(pending[key]);
          const minQuantity = quantityMin(event, ticket);
          const maxQuantity = quantityMax(event, ticket);
          const quantitySelection = quantitySelections[key];
          const selectedQuantity = Math.max(
            minQuantity,
            Math.min(maxQuantity, quantitySelection?.quantity ?? minQuantity),
          );
          const quantityInputValue =
            quantitySelection?.inputValue ?? String(selectedQuantity);
          const showCoverage = ticketShowCoverage(event, ticket);
          const selectableShows = ticketSelectableShows(event, ticket);
          const freeReservation = isFreeReservationChoice(event, ticket);
          const selectedPaymentMode = g8PilotApproved && isG8Fixture(event.id, ticket?.id) && selectedQuantity === 1
            ? paymentModes[key] || 'full'
            : previewMixedPayments && !freeReservation && selectedQuantity === 1
              ? paymentModes[key] : null;
          const requiresQuote=authoritativePrices&&!freeReservation&&Boolean(ticket?.id)&&!isG8Fixture(event.id,ticket?.id)&&!disabled;
          const entry=checkoutQuotes[key];
          const matched=requiresQuote&&entry?.quantity===selectedQuantity?entry.result:null;
          const quote=matched?.mode==='TAX_QUOTE'?matched.quote:null;
          const quoteUnavailable=requiresQuote&&!matched;
          const automaticAdjustment =
            !freeReservation
            && quantitySelection?.requestedQuantity
            && quantitySelection.requestedQuantity > selectedQuantity
              ? {
                  requestedQuantity: quantitySelection.requestedQuantity,
                  adjustedQuantity: selectedQuantity,
                }
              : null;
          const ticketScope = String(ticket?.scope || 'EVENT').toUpperCase();
          const requiresShowSelection =
            Boolean(
              ticket
              && ticketScope === 'SHOWS'
              && ticket.showIds?.length === 1,
            )
            || (
              ticketScope !== 'SHOWS'
              && freeReservation
              && Boolean(event.shows?.length)
            );

          return (
            <article className="event-ticket-purchase-card card" key={key}>
              <div className="ticket-purchase-card-top">
                <div className={collapsible ? disclosureStyles.headingContent : undefined}>
                  <h3>
                    {collapsible ? (
                      <button type="button" className={disclosureStyles.headingToggle}
                        aria-expanded={cardOpen} aria-controls={cardPanelId}
                        onClick={() => setTicketDisclosure(current => ({ ...current, [key]: !cardOpen }))}>
                        {ticketName(event, ticket)}
                        <span className={disclosureStyles.chevron} aria-hidden="true" />
                      </button>
                    ) : ticketName(event, ticket)}
                  </h3>
                  {ticketDescription(event, ticket) && <p>{ticketDescription(event, ticket)}</p>}
                </div>
                <div className={disclosureStyles.priceBreakdown} aria-live="polite">
                  <strong className="ticket-purchase-price">
                    {quote ? `Total: ${formatMoney(quote.totalCents,'USD')}`
                      : quoteUnavailable ? (entry?.result===null?'Price unavailable':'Calculating total…')
                      : authoritativePrices&&disabled&&!freeReservation?'Unavailable'
                      : ticket?.priceCents && ticket.priceCents > 0
                        ? `Total: ${ticketTotalPrice(event, ticket, selectedQuantity)}${ticket.pricingVersion ? ' (fees included)' : ''}`
                        : ticketTotalPrice(event, ticket, selectedQuantity)}
                  </strong>
                  {quote && <small>{event.showProcessingFeeBreakdown === false ? <>Tax {formatMoney(quote.taxCents)} · Processing included</> : <>Tickets {formatMoney(quote.baseSubtotalCents)} · Processing {formatMoney(quote.processingRecoveryCents)} · Tax {formatMoney(quote.taxCents)}</>}</small>}
                  {quoteUnavailable&&entry?.result===null&&<button type="button" className={disclosureStyles.retryQuote} onClick={()=>setQuoteRefresh(v=>v+1)}>Retry price</button>}
                </div>
              </div>

              <div className="ticket-purchase-meta" aria-label="Ticket details">
                {showCoverage && <span>{showCoverage}</span>}
                <span>{ticketGuestText(ticket)}</span>
                <span>{ticketAvailableText(ticket)}</span>
                {ticket?.type && <span>{ticket.type.replace(/_/g, ' ')}</span>}
              </div>
              <div id={cardPanelId} className={disclosureStyles.formPanel} hidden={!cardOpen}>
              <form className="ticket-purchase-form" onSubmit={(formEvent) => handleSubmit(ticket, formEvent)}>
                <input type="hidden" name="eventId" value={event.id} />
                <input type="hidden" name="eventSlug" value={event.slug} />
                <input type="hidden" name="ticketTypeId" value={ticket?.id || ''} />
                <input type="hidden" name="ticketTypeName" value={ticketName(event, ticket)} />

                {requiresShowSelection && selectableShows.length === 1 ? (
                  <input type="hidden" name="showId" value={selectableShows[0].id} />
                ) : null}

                {requiresShowSelection && selectableShows.length > 1 ? (
                  <label>
                    <span>Choose Show</span>
                    <select name="showId" defaultValue={ticket?.id===directProductId&&selectableShows.some(show=>show.id===directShowId)?directShowId||'':''} required>
                      <option value="" disabled>Select a show</option>
                      {selectableShows.map((show) => {
                        const time = formatShowTimeRange(
                          show,
                          event.timezone || 'America/Chicago',
                        );

                        return (
                          <option key={show.id} value={show.id}>
                            {time ? `${show.name} — ${time}` : show.name}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                ) : null}

                {requiresShowSelection && selectableShows.length === 0 ? (
                  <p className="ticket-form-message error">
                    No eligible show is currently available for this option.
                  </p>
                ) : null}

                {shouldShowQuantity(event, ticket) ? (
                  <label>
                    <span>{freeReservation ? 'Party Size' : 'Quantity'}</span>
                    <input
                      name="quantity"
                      type="number"
                      inputMode="numeric"
                      min={minQuantity}
                      max={maxQuantity}
                      value={quantityInputValue}
                      onFocus={(focusEvent) => {
                        focusEvent.currentTarget.select();
                      }}
                      onChange={(changeEvent) => {
                        const inputValue = changeEvent.currentTarget.value;
                        const parsedQuantity = Number(inputValue);

                        // One product per alternative plan until KVRS approves more.
                        if (inputValue !== '' && Number.isFinite(parsedQuantity) && parsedQuantity > 1) {
                          setPaymentModes((current) => {
                            if (!current[key]) return current;
                            const next = { ...current };
                            delete next[key];
                            return next;
                          });
                        }

                        setQuantitySelections((current) => {
                          const existing = current[key] || {
                            quantity: selectedQuantity,
                          };
                          const quantity =
                            inputValue !== ''
                            && Number.isFinite(parsedQuantity)
                            && parsedQuantity >= minQuantity
                            && parsedQuantity <= maxQuantity
                              ? parsedQuantity
                              : existing.quantity;

                          return {
                            ...current,
                            [key]: {
                              quantity,
                              inputValue,
                            },
                          };
                        });
                      }}
                      onBlur={(blurEvent) => {
                        const inputValue = blurEvent.currentTarget.value.trim();

                        setQuantitySelections((current) => {
                          const existing = current[key];

                          if (!existing || existing.inputValue === undefined) {
                            return current;
                          }

                          const parsedQuantity =
                            inputValue === ''
                              ? minQuantity
                              : Number(inputValue);
                          const quantity = Number.isFinite(parsedQuantity)
                            ? Math.max(
                                minQuantity,
                                Math.min(maxQuantity, parsedQuantity),
                              )
                            : minQuantity;

                          return {
                            ...current,
                            [key]: {
                              quantity,
                            },
                          };
                        });
                      }}
                      required
                    />
                  </label>
                ) : (
                  <input type="hidden" name="quantity" value={minQuantity} />
                )}

                <label>
                  <span>Name</span>
                  <input name="customerName" type="text" autoComplete="name" required />
                </label>

                <label>
                  <span>Email</span>
                  <input name="customerEmail" type="email" autoComplete="email" required />
                </label>

                <label>
                  <span>Phone Number</span>
                  <input name="customerPhone" type="tel" autoComplete="tel" required onChange={e => {
                    const consent = e.currentTarget.form?.elements.namedItem('smsConsent');
                    if (consent instanceof HTMLInputElement) consent.checked = false;
                  }} />
                </label>

                {!isG8Fixture(event.id) && <BookingSmsConsent />}

                {freeReservation ? (
                  <label>
                    <span>Notes (optional)</span>
                    <textarea
                      name="notes"
                      rows={3}
                      placeholder="Anything our team should know?"
                    />
                  </label>
                ) : null}

                {g8PilotApproved && isG8Fixture(event.id, ticket?.id) && !freeReservation && (
                  <p className="muted">
                    {selectedPaymentMode === 'guest_split'
                      ? 'Pay Individually opens Stripe for Guest 1. Remaining guest shares can be paid using your secure reservation link.'
                      : selectedPaymentMode === 'at_door'
                        ? 'Reserve this table and pay for guests at the venue, subject to the reservation deadline.'
                        : 'Checkout pays the full Table of 8 in one secure Stripe payment. Choose Additional Payment Options to pay individually or at the door.'}
                  </p>
                )}

                {g8PilotApproved && selectedPaymentMode && (
                  <label className="g8-payment-terms">
                    <input type="checkbox" name="acceptUnpaidPaymentTerms" required />
                    <span>I understand that unpaid guest places have a payment deadline and may be released if not paid in time.</span>
                  </label>
                )}

                {automaticAdjustment ? (
                  <p className="ticket-form-message error" role="status" aria-live="polite">
                    Availability changed while you were checking out. You requested{' '}
                    {automaticAdjustment.requestedQuantity} × {ticketName(event, ticket)}, but only{' '}
                    {automaticAdjustment.adjustedQuantity}{' '}
                    {automaticAdjustment.adjustedQuantity === 1 ? 'is' : 'are'} still available. Your
                    checkout quantity has been adjusted to {automaticAdjustment.adjustedQuantity}.
                  </p>
                ) : null}

                <button className="button" type="submit" disabled={disabled || isPending || quoteUnavailable}>
                  {isPending
                    ? freeReservation
                      ? 'Submitting RSVP…'
                      : 'Opening Checkout…'
                    : selectedPaymentMode === 'at_door'
                      ? 'Reserve Tickets'
                      : g8PilotApproved && isG8Fixture(event.id, ticket?.id) && selectedPaymentMode === 'guest_split'
                        ? `Checkout — Guest 1 (${formatMoney(Math.floor(ticket!.priceCents / ticket!.guestCount), ticket!.currency)})`
                        : g8PilotApproved && isG8Fixture(event.id, ticket?.id) && selectedPaymentMode === 'full'
                          ? `Checkout — ${ticketTotalPrice(event, ticket, selectedQuantity)}`
                          : selectedPaymentMode === 'guest_split'
                            ? 'Continue'
                            : buttonLabel(event, ticket)}
                </button>

                {message && (
                  <p
                    className={`ticket-form-message ${
                      message.tone === 'success' ? 'success' : message.tone === 'error' ? 'error' : ''
                    }`}
                  >
                    {message.text}
                  </p>
                )}
              </form>
              {previewMixedPayments && ticket && !freeReservation && (
                <div className="ticket-additional-payment">
                  <button
                    className="ticket-additional-payment-toggle"
                    type="button"
                    id={`additional-payment-toggle-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`}
                    aria-expanded={Boolean(additionalPaymentOpen[key])}
                    aria-controls={`additional-payment-panel-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`}
                    onClick={() => {
                      // Closing payment options restores the normal Checkout choice.
                      if (additionalPaymentOpen[key]) {
                        setPaymentModes((current) => {
                          if (!current[key]) return current;
                          const next = { ...current };
                          delete next[key];
                          return next;
                        });
                        setMessages((current) => {
                          if (!current[key] || current[key].tone !== 'muted') return current;
                          const next = { ...current };
                          delete next[key];
                          return next;
                        });
                      }
                      setAdditionalPaymentOpen((current) => ({
                        ...current,
                        [key]: !current[key],
                      }));
                    }}
                  >
                    Additional Payment Options
                    <span className="ticket-additional-payment-chevron" aria-hidden="true">
                      {additionalPaymentOpen[key] ? '−' : '+'}
                    </span>
                  </button>
                  <div
                    className="ticket-additional-payment-panel"
                    id={`additional-payment-panel-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`}
                    role="region"
                    aria-labelledby={`additional-payment-toggle-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`}
                    hidden={!additionalPaymentOpen[key]}
                  >
                    {additionalPaymentOpen[key] && (
                      <MixedPaymentPlanner
                        ticket={ticket}
                        quantity={selectedQuantity}
                        mode={paymentModes[key] || null}
                        onModeChange={(mode) => setPaymentModes((current) => ({ ...current, [key]: mode }))}
                        guestsPayingNow={guestSplitCounts[key] ?? 1}
                        onGuestsPayingNowChange={(count) => setGuestSplitCounts((current) => ({ ...current, [key]: count }))}
                      />
                    )}
                  </div>
                </div>
              )}
              </div>
            </article>
          );
              })}
            </div>
          </section>
          );
        })}
      </div>
    </section>
  );
}
