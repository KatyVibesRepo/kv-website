import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../components/EventTicketCheckoutCards.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../components/TicketDisclosures.module.css', import.meta.url), 'utf8');

test('paid ticket groups and cards have independent accessible disclosure controls', () => {
  assert.match(source, /const collapsible = !event\.isFreeEvent && event\.saleStatus !== 'rsvp_only'/);
  assert.match(source, /groupDisclosure\[group\.key\] \?\? \(directProductId \? group\.tickets\.some/);
  assert.match(source, /ticketDisclosure\[key\] \?\? \(directProductId \? ticket\?\.id===directProductId/);
  assert.match(source, /type="button" className=\{disclosureStyles\.headingToggle\}\s+aria-expanded=\{groupOpen\} aria-controls=\{groupPanelId\}/);
  assert.match(source, /type="button" className=\{disclosureStyles\.headingToggle\}\s+aria-expanded=\{cardOpen\} aria-controls=\{cardPanelId\}/);
});

test('collapse hides rather than unmounting ticket forms and does not override the desktop grid', () => {
  assert.match(source, /id=\{groupPanelId\}\s+hidden=\{!groupOpen\}>\s+\{group\.tickets\.map/);
  assert.match(source, /id=\{cardPanelId\} className=\{disclosureStyles\.formPanel\} hidden=\{!cardOpen\}>\s+<form/);
  assert.match(css, /\.groupPanel\[hidden\],\s*\.formPanel\[hidden\]\s*\{\s*display: none !important;/);
  assert.match(css, /min-height: 44px/);
});

test('new checkout results and quantity adjustment notices reveal their affected group and ticket', () => {
  assert.match(source, /message\.tone !== 'muted' && message !== prior\?\.message/);
  assert.match(source, /adjustment && adjustment !== prior\?\.adjustment/);
  assert.match(source, /groupsToOpen\[group\.key\] = true;\s*ticketsToOpen\[key\] = true;/);
  assert.match(source, /setGroupDisclosure\(current => \(\{ \.\.\.current, \.\.\.groupsToOpen \}\)\)/);
  assert.match(source, /setTicketDisclosure\(current => \(\{ \.\.\.current, \.\.\.ticketsToOpen \}\)\)/);
});
