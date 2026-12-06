import { calendarForFeed } from "@/modules/calendar/feed";

/**
 * A professional's calendar feed (F22), read by calendar apps. The address
 * may end in ".ics", which some apps expect.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const calendar = await calendarForFeed(token.replace(/\.ics$/, ""));
  if (!calendar) return new Response("Not found", { status: 404 });
  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="book.ics"',
      // Private to her, and always fresh.
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
