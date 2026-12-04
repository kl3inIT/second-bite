import "server-only";

import { getStoreOffers, getStoreOrders, storeOfferPageSize } from "./my-sellers";
import { shiftDay, vietnamDay } from "./store-day";
import {
  summarizeHistory,
  type HistoryRange,
  type PostedHistoryRow,
  type SalesHistoryRow,
  type StoreHistoryReport,
} from "./store-history";

const dayOf = (at: string) => vietnamDay.format(new Date(at));

function inRange(at: string, { since, until }: HistoryRange) {
  const day = dayOf(at);
  return day >= since && day <= until;
}

/** Offers arrive newest first. Keep going through every page that can have posts in the range. */
async function postedRows(sellerId: string, range: HistoryRange): Promise<PostedHistoryRow[]> {
  const rows = new Map<string, PostedHistoryRow>();
  for (let offset = 0; ; offset += storeOfferPageSize) {
    const offers = await getStoreOffers(sellerId, offset);
    for (const offer of offers) {
      if (inRange(offer.createdAt, range)) {
        rows.set(offer.id, {
          id: offer.id,
          createdAt: offer.createdAt,
          windowStart: offer.windowStart,
          windowEnd: offer.windowEnd,
          name: offer.name,
          units: offer.units,
          unitsSold: offer.units - offer.unitsLeft,
          unitsLeft: offer.unitsLeft,
          unit: offer.unit,
          originalPriceVnd: offer.originalPriceVnd,
          priceVnd: offer.priceVnd,
          status: offer.status,
        });
      }
    }
    const oldest = offers.at(-1);
    if (offers.length < storeOfferPageSize || (oldest && dayOf(oldest.createdAt) < range.since)) {
      return [...rows.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
  }
}

async function collectedRows(sellerId: string, range: HistoryRange): Promise<SalesHistoryRow[]> {
  // A window can cross midnight. Check the previous pickup day too, then use the actual collection time.
  const rows: SalesHistoryRow[] = [];
  const days = [];
  for (let day = shiftDay(range.since, -1); day <= range.until; day = shiftDay(day, 1)) {
    days.push(day);
  }
  const batchSize = 4;
  for (let offset = 0; offset < days.length; offset += batchSize) {
    const batch = await Promise.all(
      days.slice(offset, offset + batchSize).map((day) => getStoreOrders(sellerId, day)),
    );
    for (const order of batch.flat()) {
      const at = order.collectedAt;
      if (order.status !== "collected" || !at || !inRange(at, range)) continue;
      for (const line of order.lines) {
        rows.push({
          key: `${order.id}-${line.offerId}`,
          orderNumber: order.number,
          collectedAt: at,
          name: line.name,
          units: line.units,
          unit: line.unit,
          originalPriceVnd: line.originalPriceVnd,
          priceVnd: line.priceVnd,
          originalTotalVnd: line.originalPriceVnd * line.units,
          saleTotalVnd: line.priceVnd * line.units,
        });
      }
    }
  }
  return rows.sort((a, b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt));
}

export async function getStoreHistory(
  sellerId: string,
  range: HistoryRange,
): Promise<StoreHistoryReport> {
  const [posts, sales] = await Promise.all([
    postedRows(sellerId, range),
    collectedRows(sellerId, range),
  ]);
  return { posts, sales, summary: summarizeHistory(posts, sales) };
}
