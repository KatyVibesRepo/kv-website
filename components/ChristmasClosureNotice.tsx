// Midnight at the end of Christmas Day in Katy (CST).
const CHRISTMAS_NOTICE_END = Date.parse('2026-12-26T06:00:00Z');

export function ChristmasClosureNotice() {
  if (Date.now() >= CHRISTMAS_NOTICE_END) return null;

  return (
    <aside className="card" aria-label="Holiday hours">
      <p><strong>Holiday hours:</strong> Katy Vibes will be closed Thursday, December 24, and Friday, December 25.</p>
    </aside>
  );
}
