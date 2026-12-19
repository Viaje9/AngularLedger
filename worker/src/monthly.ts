import type { Kind } from './common';

export interface Rule {
  account_id: string;
  id: string;
  kind: Kind;
  tag_id: string;
  bank_id: string | null;
  income_source: string;
  name: string;
  mode: 'fixed' | 'variable' | 'installment';
  amount_minor: number;
  start_date: string;
  terms: number;
  auto_post: number;
  auto_from: string;
  active: number;
  next_date: string | null;
  revision: number;
}

export function taipeiDate(ms = Date.now()) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
}

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

// Always anchor to the original day. Jan 31 -> Feb 28/29 -> Mar 31.
export function monthlyItem(rule: Rule, month: string) {
  const index = monthIndex(month);
  const period = index - monthIndex(rule.start_date) + 1;
  if (period < 1 || (rule.terms && period > rule.terms)) return null;
  const year = Math.floor(index / 12);
  const lastDay = new Date(Date.UTC(year, (index % 12) + 1, 0)).getUTCDate();
  const day = Math.min(lastDay, Number(rule.start_date.slice(8)));
  const due = month.slice(0, 7) + '-' + String(day).padStart(2, '0');
  const each = rule.terms ? Math.floor(rule.amount_minor / 100 / rule.terms) * 100 : rule.amount_minor;
  const amount = period === rule.terms ? rule.amount_minor - each * (period - 1) : each;
  return { period, due, amount };
}

function nextMonth(date: string) {
  return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 1)).toISOString().slice(0, 7);
}

export function resumeDate(rule: Rule, today: string) {
  if (!rule.next_date || rule.next_date >= today) return rule.next_date;
  const current = monthlyItem(rule, today);
  if (!current) return null;
  return current.due >= today ? current.due : (monthlyItem(rule, nextMonth(today))?.due ?? null);
}

// The random batch token is minted by the Worker for this D1 transaction only.
// A replay cannot insert a ledger entry after a previous confirmation or deletion.
export function postEntries(
  db: D1Database, token: string, account?: string,
  override: { amountMinor?: number; bankId?: string | null; source?: string } = {},
) {
  // The pending item follows the current plan. Snapshot the chosen bank on the
  // entry inside the confirmation transaction. Explicit null means unlinked.
  return db.prepare(
    `INSERT INTO ledger_entries
      (account_id,kind,id,occurred_at_ms,amount_minor,currency_code,currency_scale,
       tag_id,description,bank_id,income_source,recorded_at_ms)
     SELECT o.account_id,o.kind,'rec-'||o.id,o.occurred_at_ms,coalesce(?,o.estimate_minor),
       'TWD',2,o.tag_id,o.name,CASE WHEN ? THEN ? ELSE p.bank_id END,
       coalesce(?,p.income_source),?
     FROM recurring_occurrences o JOIN recurring_plans p ON p.account_id=o.account_id AND p.id=o.plan_id
     WHERE o.post_batch=? AND o.status='posted' ${account !== undefined ? 'AND o.account_id=?' : ''}`,
  ).bind(override.amountMinor ?? null, Number(override.bankId !== undefined), override.bankId ?? null,
    override.source ?? null, Date.now(), token, ...(account !== undefined ? [account] : []));
}

export async function runDue(db: D1Database, today: string, account?: string) {
  let created = 0;
  for (;;) {
    const due = await db
      .prepare(
        `SELECT * FROM recurring_plans
      WHERE active=1 AND next_date<=? ${account !== undefined ? 'AND account_id=?' : ''}
      ORDER BY next_date,account_id,id LIMIT 40`,
      )
      .bind(...(account !== undefined ? [today, account] : [today]))
      .all<Rule>();
    if (!due.results.length) return created;
    const token = crypto.randomUUID();
    const invoices = [];
    const advances = [];
    // Bound JSON bindings even when restoring years of missed occurrences.
    const batchLimit = 400;
    for (const rule of due.results) {
      if (invoices.length >= batchLimit) break;
      let cursor = rule.next_date;
      const ref = { account: rule.account_id, plan: rule.id, revision: rule.revision, cursor };
      while (cursor && cursor <= today && invoices.length < batchLimit) {
        const part = monthlyItem(rule, cursor);
        if (!part) {
          cursor = null;
          break;
        }
        invoices.push({
          ...ref,
          ...part,
          id: crypto.randomUUID(),
          ms: Date.parse(part.due + 'T00:00:00+08:00'),
        });
        cursor = monthlyItem(rule, nextMonth(cursor))?.due ?? null;
      }
      advances.push({ ...ref, next: cursor });
    }
    // Check the cursor AND revision inside the transaction. A concurrent edit,
    // pause or cron invocation invalidates stale work before it can post.
    const matches = `p.account_id=json_extract(j.value,'$.account')
      AND p.id=json_extract(j.value,'$.plan') AND p.revision=json_extract(j.value,'$.revision')
      AND p.active=1 AND p.next_date=json_extract(j.value,'$.cursor')`;
    const auto = `p.bank_id IS NULL AND p.auto_post=1 AND t.archived_at_ms IS NULL AND json_extract(j.value,'$.due')>=p.auto_from`;
    const results = await db.batch([
      db
        .prepare(
          `INSERT INTO recurring_occurrences
        (account_id,id,plan_id,period,due_date,occurred_at_ms,name,kind,tag_id,estimate_minor,auto_post,status,post_batch)
        SELECT p.account_id,json_extract(j.value,'$.id'),p.id,json_extract(j.value,'$.period'),
          json_extract(j.value,'$.due'),json_extract(j.value,'$.ms'),p.name,p.kind,p.tag_id,
          json_extract(j.value,'$.amount'),(${auto}),CASE WHEN ${auto} THEN 'posted' ELSE 'pending' END,
          CASE WHEN ${auto} THEN ? END
        FROM json_each(?) j JOIN recurring_plans p ON ${matches}
        JOIN tags t ON t.account_id=p.account_id AND t.id=p.tag_id AND t.kind=p.kind`,
        )
        .bind(token, JSON.stringify(invoices)),
      postEntries(db, token, account),
      db
        .prepare(
          `UPDATE recurring_plans AS p SET next_date=json_extract(j.value,'$.next')
        FROM json_each(?) j WHERE ${matches}`,
        )
        .bind(JSON.stringify(advances)),
    ]);
    created += results[0].meta.changes;
    if (due.results.length < 40 && invoices.length < batchLimit) return created;
  }
}
