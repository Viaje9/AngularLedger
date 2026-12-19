import { inject } from '@angular/core';
import { RedirectCommand, ResolveFn, Router } from '@angular/router';
import dayjs from 'dayjs/esm';
import {
  getRecurring,
  syncRecurring,
  type EntryKind,
  type RecurringItem,
  type RecurringPlan,
} from '../api/generated';

export type Kind = EntryKind;
export const modes = { fixed: '固定金額', variable: '浮動金額', installment: '分期付款' } as const;
const statuses = {
  pending: '待確認',
  posted: '已記帳',
  skipped: '已略過',
  deleted: '已刪除',
  forecast: '預計',
} as const;
export type Occurrence = ReturnType<typeof asOccurrence>;

function asOccurrence(item: RecurringItem, plan: RecurringPlan) {
  return {
    ...item,
    terms: plan.terms,
    start: plan.start,
    mode: modes[plan.mode],
    status: statuses[item.status],
    value: item.amountMinor / 100,
    amount: plan.amountMinor / 100,
    each: plan.terms ? Math.floor(plan.amountMinor / 100 / plan.terms) : 0,
  };
}

export function minorUnits(value: number) {
  if (!Number.isFinite(value) || value < 0 || !/^\d+(\.\d{1,2})?$/.test(String(value))) return null;
  const [whole, decimal = ''] = String(value).split('.');
  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}

// Each route owns its data. No account data is shared across sessions.
export class Schedule {
  today = '';
  plans: RecurringPlan[] = [];
  items: Occurrence[] = [];
  outstanding: Occurrence[] = [];
  loading = false;
  error = '';
  private sequence = 0;

  async load(month?: string) {
    const seq = ++this.sequence;
    let synced = false;
    this.loading = true;
    this.error = '';
    try {
      const read = () => getRecurring({ query: { month }, throwOnError: true });
      let { data } = await read();
      if (data.needsSync) {
        await syncRecurring({ body: {}, throwOnError: true });
        synced = true;
        data = (await read()).data;
      }
      if (seq !== this.sequence) return false;
      const plans = new Map(data.plans.map((p) => [p.id, p]));
      this.today = data.today;
      this.plans = data.plans;
      this.items = data.items.map((item) => asOccurrence(item, plans.get(item.planId)!));
      this.outstanding = this.items.filter((p) => p.status === '待確認');
      return synced;
    } catch {
      if (seq === this.sequence) {
        this.outstanding = [];
        this.items = [];
        this.plans = [];
        this.error = '無法載入定期收支，請重試';
      }
      // The ledger may already have changed even when the subsequent read fails.
      return seq === this.sequence && synced;
    } finally {
      if (seq === this.sequence) this.loading = false;
    }
  }
  pending(date: Date, kind: Kind) {
    const day = dayjs(date).format('YYYY-MM-DD');
    return this.outstanding.filter((p) => p.kind === kind && p.due === day);
  }
}

// Never open the ordinary create form for a stale confirmation link.
export const pendingResolver: ResolveFn<Occurrence | null> = async (route) => {
  const id = route.queryParamMap.get('confirm');
  if (id === null) return null;
  const router = inject(Router);
  const schedule = new Schedule();
  await schedule.load();
  const kind = route.routeConfig?.path === 'addIncome' ? 'income' : 'expense';
  const item = schedule.outstanding.find(
    (p) => p.id === id && p.kind === kind && p.due === route.queryParamMap.get('date'),
  );
  if (item && !route.queryParamMap.has('id')) return item;
  return new RedirectCommand(router.createUrlTree(['/pending'], { queryParams: schedule.error ? {} : { stale: 1 } }), {
    replaceUrl: true,
  });
};
