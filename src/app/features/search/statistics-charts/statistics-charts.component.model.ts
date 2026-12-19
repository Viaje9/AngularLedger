import type { LedgerItem } from '@src/app/core/models/ledger-item.model';

export interface RangeGroupItem {
  tagId: string;
  tagName: string;
  price: number;
  percent: string;
  items: LedgerItem[];
}

// Accumulate cents so both the chart and the list show the same two-decimal amounts.
export function groupExpenses(entries: LedgerItem[]): RangeGroupItem[] {
  const groups = new Map<string, LedgerItem[]>();
  for (const entry of entries) {
    const group = groups.get(entry.tagId);
    if (group) group.push(entry);
    else groups.set(entry.tagId, [entry]);
  }

  const amounts = Array.from(groups, ([tagId, items]) => ({
    tagId,
    tagName: items[0].tagInfo.tagName,
    minor: items.reduce((sum, item) => sum + Math.round(Number(item.price) * 100), 0),
    items: items.sort((a, b) => a.date.getTime() - b.date.getTime()),
  }));
  const total = amounts.reduce((sum, item) => sum + item.minor, 0);
  return amounts.sort((a, b) => b.minor - a.minor).map(({ minor, ...group }) => ({
    ...group,
    price: minor / 100,
    percent: `${(total ? minor / total * 100 : 0).toFixed(2)}%`,
  }));
}
