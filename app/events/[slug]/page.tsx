import { notFound } from 'next/navigation';
import {resolveTicketDeepLink} from '@/lib/ticketDeepLink.mjs';
import { PublicEventCta, saleStatusLabel } from '@/components/PublicEventCta';
import { EventTicketCheckoutCards } from '@/components/EventTicketCheckoutCards';
import { headers } from 'next/headers';
import { customerReleaseForHost, customerProductEligible } from '@/lib/customerM1Release';
import {
  formatEventDateTime,
  getPublicEvent,
  moneyFromCents,
} from '@/lib/kvrsEvents';

type EventDetailPageProps = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{product?:string|string[];show?:string|string[]}>;
};

export const dynamic = 'force-dynamic';

type EventDetail = NonNullable<Awaited<ReturnType<typeof getPublicEvent>>>;
type FlyerPreference = 'default' | 'portrait' | 'square' | 'tall' | 'wide' | 'landscape';

const flyerFallbacks: Record<FlyerPreference, FlyerPreference[]> = {
  default: ['default', 'square', 'tall', 'portrait', 'landscape', 'wide'],
  portrait: ['portrait', 'tall', 'default', 'square', 'landscape', 'wide'],
  square: ['square', 'default', 'tall', 'portrait', 'landscape', 'wide'],
  tall: ['tall', 'portrait', 'default', 'square', 'landscape', 'wide'],
  wide: ['wide', 'landscape', 'default', 'square', 'tall', 'portrait'],
  landscape: ['landscape', 'wide', 'default', 'square', 'tall', 'portrait'],
};

function firstValue(...values: Array<string | null | undefined>) {
  return values.find((value): value is string => Boolean(value)) || null;
}

function publicEventDescription(...values: Array<string | null | undefined>) {
  return values.find((value): value is string => Boolean(
    value?.trim()
    && !/EventsManager\.Next|end[ -]to[ -]end KVRS prototype|prototype event used to prove/i.test(value),
  )) || null;
}

function eventImage(event: EventDetail, preferred: FlyerPreference) {
  const variantImages = flyerFallbacks[preferred].map((key) => event.flyerImages?.[key]);

  return firstValue(
    ...variantImages,
    event.heroImageUrl,
    event.flyerImageUrl,
    event.thumbnailImageUrl,
    event.socialShareImageUrl
  );
}

function prettySaleStatus(event: EventDetail) {
  const label = saleStatusLabel(event.saleStatus);
  return label.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function priceSummary(event: EventDetail) {
  if (event.priceDisplay) return event.priceDisplay;
  if (event.coverText) return event.coverText;

  const lowestPrice = event.ticketSummary?.lowestPriceCents ?? 0;
  if (lowestPrice > 0) return `Starting at ${moneyFromCents(lowestPrice)}`;
  if (event.saleStatus === 'free_entry' || event.isFreeEvent) return 'Free entry';

  return null;
}

function NonTicketedPrimaryAction({ event }: { event: EventDetail }) {
  if (
    event.saleStatus === 'free_entry' &&
    !event.isReservationEnabled &&
    !event.isTableReservationEnabled
  ) {
    return (
      <a className="button hot" href="/contact">
        Plan Your Visit
      </a>
    );
  }

  return <PublicEventCta event={event} />;
}

export async function generateMetadata({ params }: EventDetailPageProps) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);

  if (!event) {
    return {
      title: 'Event Not Found | Katy Vibes',
    };
  }

  const socialImage = event.socialShareImageUrl || eventImage(event, 'landscape');

  return {
    title: event.seoTitle || `${event.title} | Katy Vibes`,
    description:
      event.seoDescription ||
      event.shortDescription ||
      event.subtitle ||
      'View event details, tickets, tables, and reservation options for Katy Vibes.',
    openGraph: {
      title: event.seoTitle || `${event.title} | Katy Vibes`,
      description:
        event.seoDescription ||
        event.shortDescription ||
        event.subtitle ||
        'View event details for Katy Vibes.',
      images: socialImage ? [socialImage] : [],
    },
  };
}


export default async function EventDetailPage({ params,searchParams }: EventDetailPageProps) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);

  if (!event) notFound();

  const heroImage = eventImage(event, 'landscape');
  const flyerImage = eventImage(event, 'portrait');
  const description = publicEventDescription(event.fullDescription, event.shortDescription, event.subtitle);
  const subtitle = publicEventDescription(event.subtitle);
  const ticketTypes = event.ticketTypes || [];
  const direct=resolveTicketDeepLink(ticketTypes,event.shows||[],(await searchParams)||{});
  const customer = customerReleaseForHost((await headers()).get('host'));
  const groupProducts = ticketTypes.filter(product => customerProductEligible(event, product, customer));
  const isTicketedEvent =
    event.isTicketed
    || Boolean(event.ticketSummary?.isTicketed)
    || ticketTypes.length > 0;
  const hasEventTransactionForm =
    isTicketedEvent
    || event.saleStatus === 'rsvp_only'
    || (event.isFreeEvent && event.isReservationEnabled);
  const transactionActionLabel =
    event.saleStatus === 'rsvp_only'
      ? 'Reserve Your Spot'
      : 'Choose Tickets';
  // Paid price summaries may contain an old base-only amount. The ticket cards
  // own the authoritative quantity-specific total when the new contract is active.
  const authoritativePaidPrices=process.env.NEXT_PUBLIC_KVRS_AUTHORITATIVE_CHECKOUT_PRICES==='true'&&Boolean(event.isTicketed||event.ticketSummary?.isTicketed)&&!event.isFreeEvent&&event.saleStatus!=='rsvp_only';
  const priceText = authoritativePaidPrices ? null : priceSummary(event);
  const locationText = event.venueAddress || event.venueName;

  return (
    <section className="stack public-event-detail-page">
      <article className="public-event-detail-hero compact-event-detail-hero">
        {heroImage && (
          <img className="public-event-detail-bg" src={heroImage} alt="" aria-hidden="true" />
        )}

        <div className="public-event-detail-overlay">
          <div className="public-event-detail-copy">
            <div className="event-detail-topline" aria-label="Event status">
              <span className="event-detail-status-pill">{prettySaleStatus(event)}</span>
              {priceText && <span className="event-detail-price-pill">{priceText}</span>}
            </div>

            <h1>{event.title}</h1>
            {subtitle && <p className="lead">{subtitle}</p>}

            <div className="event-detail-facts event-detail-facts-compact">
              <span>
                <strong>Date & Time</strong>
                {formatEventDateTime(event.startsAt, event.endsAt)}
              </span>
              {event.doorsAt && (
                <span>
                  <strong>Doors</strong>
                  {formatEventDateTime(event.doorsAt)}
                </span>
              )}
              {locationText && (
                <span>
                  <strong>Location</strong>
                  {locationText}
                </span>
              )}
              {event.ageRestriction && (
                <span>
                  <strong>Age</strong>
                  {event.ageRestriction}
                </span>
              )}
            </div>

            <div className="button-row event-detail-main-actions">
              {hasEventTransactionForm ? (
                <a className="button hot" href="#event-ticket-options">
                  {transactionActionLabel}
                </a>
              ) : (
                <NonTicketedPrimaryAction event={event} />
              )}
              <a className="button ghost" href="tel:18324372807">Call 832-437-2807</a>
              <a className="button ghost" href="/events">Back to Events</a>
            </div>
          </div>

          <figure className="public-event-detail-flyer">
            {flyerImage ? (
              <img src={flyerImage} alt={event.flyerAlt || `${event.title} flyer`} />
            ) : (
              <div className="event-flyer-placeholder">
                <span>Katy Vibes</span>
                <strong>{event.title}</strong>
              </div>
            )}
          </figure>
        </div>
      </article>

      <section className="public-event-detail-grid compact-event-detail-grid">
        <article className="card stack event-detail-about-card">
          <div className="eyebrow">Event Details</div>
          <h2>About this event</h2>
          {description ? (
            <p className="event-detail-description">{description}</p>
          ) : (
            <p className="event-detail-description">
              Join us at Katy Vibes for food, drinks, music, and a night built around the vibe.
            </p>
          )}
        </article>

        <aside className="card stack public-event-ticket-card compact-ticket-card">
          <div className="eyebrow">Tickets & Tables</div>
          <h2>{priceText || (authoritativePaidPrices?'Choose tickets & tables':'Plan your visit')}</h2>

          {!authoritativePaidPrices && event.coverText && event.coverText !== priceText && <p className="muted">{event.coverText}</p>}
          {event.ageRestriction && <p className="muted">{event.ageRestriction}</p>}

          {event.ticketSummary && (
            <div className="event-ticket-summary-grid">
              <div>
                <span>Sale Status</span>
                <strong>{prettySaleStatus(event)}</strong>
              </div>
              {!authoritativePaidPrices && <div>
                <span>Starting At</span>
                <strong>
                  {event.ticketSummary.lowestPriceCents > 0
                    ? moneyFromCents(event.ticketSummary.lowestPriceCents)
                    : 'Free / RSVP'}
                </strong>
              </div>}
              <div>
                <span>Tables</span>
                <strong>{event.ticketSummary.hasTables ? 'Available' : 'Not listed'}</strong>
              </div>
              <div>
                <span>VIP</span>
                <strong>{event.ticketSummary.hasVip ? 'Available' : 'Not listed'}</strong>
              </div>
            </div>
          )}

          <div className="event-detail-ticket-actions">
            {hasEventTransactionForm ? (
              <a className="button" href="#event-ticket-options">
                {transactionActionLabel}
              </a>
            ) : (
              <NonTicketedPrimaryAction event={event} />
            )}
            <p className="muted">
              {hasEventTransactionForm
                ? event.saleStatus === 'rsvp_only'
                  ? 'Submit your free RSVP below. Requests are reviewed by Katy Vibes management before confirmation.'
                  : 'Ticket and table choices are listed below with a quick checkout form for each option.'
                : 'Call Katy Vibes at 832-437-2807 if you need help planning your visit.'}
            </p>
          </div>
        </aside>
      </section>

      {hasEventTransactionForm && (
        <EventTicketCheckoutCards
          event={event}
          ticketTypes={ticketTypes}
          directProductId={direct.productId}
          directShowId={direct.showId}
          directProductUnavailable={direct.unavailable}
          previewMixedPayments={process.env.NODE_ENV === 'development' || process.env.VERCEL_ENV === 'preview'}
        />
      )}
      {groupProducts.length > 0 && <article className="card stack">
        <h2>Flexible group payments</h2><p>Reserve a table with Pay in Full, Pay at Door, or Split Payment per guest.</p>
        {groupProducts.map(product => <a className="button ghost" key={product.id}
          href={`/reservations/group/book/${encodeURIComponent(event.slug)}/${encodeURIComponent(product.id)}`}>
          Explore {product.publicLabel || product.name} Payment Options
        </a>)}
      </article>}
    </section>
  );
}


