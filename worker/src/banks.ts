import { Hono } from 'hono';
import { z } from 'zod';
import {
  ApiError,
  amountSchema,
  decodeCursor,
  encodeCursor,
  invalid,
  notFound,
  queryInteger,
  readJson,
  type AppEnv,
  type Kind,
} from './common';

export const banks = new Hono<AppEnv>();
export const bankFields = {
  bankId: z.uuid().nullable().optional(),
  source: z.string().trim().max(45).optional(),
};

export function bankFilter(query: URLSearchParams) {
  const id = query.get('bankId');
  if (id === null) return undefined;
  return z.uuid().safeParse(id).success ? id : invalid('bankId');
}

export async function assertBank(db: D1Database, account: string, id?: string | null) {
  if (!id) return;
  const bank = await db
    .prepare('SELECT 1 FROM bank_accounts WHERE account_id=? AND id=?')
    .bind(account, id)
    .first();
  if (!bank) invalid('bankId', '請選擇此帳本的銀行帳戶');
}

const rename = z.object({ name: z.string().trim().min(1).max(24) }).strict();
const bankAmount = amountSchema.max(999999999999);
const create = rename.extend({ initialMinor: bankAmount });
const operation = {
  requestId: z.uuid(),
  bankId: z.uuid(),
  note: z.string().trim().max(60).default(''),
};
const transfer = z.object({ ...operation, otherId: z.uuid(), amountMinor: bankAmount.min(1) }).strict();
const adjustment = z
  .object({
    ...operation,
    expectedMinor: z.number().int(),
    afterMinor: bankAmount,
  })
  .strict();

function conflict(message: string): never {
  throw new ApiError(409, 'DUPLICATE_RESOURCE', message);
}

function signed(value: number) {
  if (!Number.isSafeInteger(value)) throw new ApiError(500, 'INTERNAL_ERROR', '餘額超出安全範圍');
  return value;
}

// Restrict the UNION to this ledger before aggregation, so SQLite can
// seek into all three indexes even when a database holds many ledgers.
const balances = `WITH totals AS (
    SELECT bank_id, SUM(delta_minor) AS delta FROM bank_movements WHERE account_id=? GROUP BY bank_id
  ), balances AS (
    SELECT b.*, b.initial_minor + coalesce(t.delta,0) AS balance_minor, t.bank_id IS NOT NULL AS has_movements
    FROM bank_accounts b LEFT JOIN totals t ON t.bank_id=b.id WHERE b.account_id=?
  )`;
const hasPlans =
  'EXISTS (SELECT 1 FROM recurring_plans p WHERE p.bank_id=b.id AND p.account_id=b.account_id)';

banks.get('/banks', async (c) => {
  const account = c.get('accountId');
  const { results } = await c.env.DB.prepare(
    `${balances}
    SELECT b.*, ${hasPlans} AS has_plans FROM balances b
    ORDER BY b.created_at_ms,b.id`,
  )
    .bind(account, account)
    .all<{
      id: string;
      name: string;
      initial_minor: number;
      balance_minor: number;
      updated_at_ms: number;
      has_movements: number;
      has_plans: number;
    }>();
  const items = results.map((b) => ({
    id: b.id,
    name: b.name,
    initialMinor: b.initial_minor,
    balanceMinor: signed(b.balance_minor),
    updatedAtMs: b.updated_at_ms,
    hasMovements: !!b.has_movements,
    hasPlans: !!b.has_plans,
  }));
  const totalMinor = items.reduce((sum, b) => signed(sum + b.balanceMinor), 0);
  return c.json({ items, totalMinor, currencyCode: 'TWD', currencyScale: 2 });
});

banks.post('/banks', async (c) => {
  const body = await readJson(c, create);
  const id = crypto.randomUUID(),
    now = Date.now();
  const result = await c.env.DB.prepare(
    `INSERT INTO bank_accounts
    (account_id,id,name,initial_minor,created_at_ms,updated_at_ms)
    VALUES (?,?,?,?,?,?) ON CONFLICT(account_id,name) DO NOTHING`,
  )
    .bind(c.get('accountId'), id, body.name, body.initialMinor, now, now)
    .run();
  if (!result.meta.changes) conflict('已有同名銀行');
  return c.json({ id }, 201);
});

banks.patch('/banks/:id', async (c) => {
  const { name } = await readJson(c, rename);
  const account = c.get('accountId'),
    id = c.req.param('id');
  const result = await c.env.DB.prepare(
    `UPDATE OR IGNORE bank_accounts SET name=?,updated_at_ms=?
    WHERE account_id=? AND id=?`,
  )
    .bind(name, Date.now(), account, id)
    .run();
  if (!result.meta.changes) {
    if (
      !(await c.env.DB.prepare('SELECT 1 FROM bank_accounts WHERE account_id=? AND id=?')
        .bind(account, id)
        .first())
    )
      notFound();
    conflict('已有同名銀行');
  }
  return c.body(null, 204);
});

banks.delete('/banks/:id', async (c) => {
  const account = c.get('accountId'),
    id = c.req.param('id');
  const result = await c.env.DB.prepare(
    `DELETE FROM bank_accounts AS b WHERE b.account_id=? AND b.id=?
    AND NOT EXISTS (SELECT 1 FROM bank_movements WHERE account_id=? AND bank_id=?)
    AND NOT ${hasPlans}`,
  )
    .bind(account, id, account, id)
    .run();
  if (!result.meta.changes) {
    if (
      !(await c.env.DB.prepare('SELECT 1 FROM bank_accounts WHERE account_id=? AND id=?')
        .bind(account, id)
        .first())
    )
      notFound();
    conflict('已有明細或定期規則使用此銀行，無法刪除');
  }
  return c.body(null, 204);
});

// Compare the balance and record the entire operation in one SQLite statement.
// The request ID makes a retry after a lost response safe.
async function record(
  db: D1Database,
  account: string,
  body: z.output<typeof transfer> | z.output<typeof adjustment>,
) {
  const isTransfer = 'otherId' in body;
  const other = isTransfer ? body.otherId : null;
  const delta = isTransfer ? -body.amountMinor : body.afterMinor - body.expectedMinor;
  const before = isTransfer ? null : body.expectedMinor;
  const after = isTransfer ? null : body.afterMinor;
  if (body.bankId === other) invalid('otherId', '請選擇不同的銀行');
  if (!delta || !Number.isSafeInteger(delta)) invalid('afterMinor');
  const result = await db
    .prepare(
      `${balances} INSERT INTO bank_operations
    (account_id,id,bank_id,other_id,occurred_at_ms,delta_minor,before_minor,after_minor,note)
    SELECT b.account_id,?,b.id,?,?,?,?,?,? FROM balances b
    WHERE b.id=? AND ${
      isTransfer
        ? 'b.balance_minor>=? AND EXISTS (SELECT 1 FROM balances d WHERE d.account_id=b.account_id AND d.id=? AND d.balance_minor<=?)'
        : 'b.balance_minor=?'
    }
    ON CONFLICT(account_id,id) DO NOTHING`,
    )
    .bind(
      account,
      account,
      body.requestId,
      other,
      Date.now(),
      delta,
      before,
      after,
      body.note,
      body.bankId,
      ...(isTransfer ? [body.amountMinor, other, Number.MAX_SAFE_INTEGER - body.amountMinor] : [before]),
    )
    .run();
  if (result.meta.changes) return;
  const same = await db
    .prepare(
      `SELECT 1 FROM bank_operations WHERE account_id=? AND id=?
    AND bank_id=? AND other_id IS ? AND delta_minor=? AND before_minor IS ? AND after_minor IS ? AND note=?`,
    )
    .bind(account, body.requestId, body.bankId, other, delta, before, after, body.note)
    .first();
  if (same) return;
  await assertBank(db, account, body.bankId);
  await assertBank(db, account, other);
  conflict(isTransfer ? '餘額不足或交易已變更，請重新確認' : '帳戶餘額已變更，請重新確認');
}

banks.post('/banks/transfers', async (c) => {
  await record(c.env.DB, c.get('accountId'), await readJson(c, transfer));
  return c.body(null, 204);
});

banks.post('/banks/adjustments', async (c) => {
  await record(c.env.DB, c.get('accountId'), await readJson(c, adjustment));
  return c.body(null, 204);
});

interface Movement {
  id: string;
  kind: Kind | 'transfer' | 'adjust';
  occurred_at_ms: number;
  balance: number;
  delta_minor: number;
  before_minor: number | null;
  after_minor: number | null;
  other_id: string | null;
  other_name: string | null;
  note: string;
  income_source: string;
  tag_name: string | null;
  day_number: number;
  tie: string;
}

banks.get('/banks/:id/history', async (c) => {
  const account = c.get('accountId'),
    id = c.req.param('id');
  const q = new URL(c.req.url).searchParams;
  const limit = queryInteger(q, 'limit', false) ?? 50;
  const kind = q.get('kind');
  if (limit < 1 || limit > 100) invalid('limit');
  if (kind !== null && !['income', 'expense', 'transfer', 'adjust'].includes(kind)) invalid('kind');
  const from = queryInteger(q, 'fromMs', false) ?? 0;
  const to = queryInteger(q, 'toMs', false) ?? Number.MAX_SAFE_INTEGER;
  if (from >= to) invalid('toMs');
  const filter = JSON.stringify({ id, kind, limit, from, to });
  const cursor = q.has('cursor') ? decodeCursor(q.get('cursor')!, filter) : null;
  const where = ['m.occurred_at_ms>=?', 'm.occurred_at_ms<?'];
  const args: (string | number)[] = [account, id, from, to];
  if (kind) {
    where.push('m.kind=?');
    args.push(kind);
  }
  if (cursor) {
    where.push('(m.day_number,m.tie)<(?,?)');
    args.push(cursor.value, cursor.id);
  }
  // Apply filters only AFTER computing the balance across all movements.
  // Same Taipei day: use recording order, not midnight timestamps of scheduled items.
  const [bank, page] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT name FROM bank_accounts WHERE account_id=? AND id=?').bind(account, id),
    c.env.DB.prepare(
      `WITH ordered AS (
      SELECT *,CAST((occurred_at_ms+28800000)/86400000 AS INTEGER) AS day_number,
        printf('%016d',recorded_at_ms)||kind||id AS tie
      FROM bank_movements WHERE account_id=? AND bank_id=?
    ), history AS (
      SELECT *, SUM(delta_minor) OVER (ORDER BY day_number,tie ROWS UNBOUNDED PRECEDING) AS running
      FROM ordered
    )
    SELECT m.*, b.initial_minor+m.running AS balance, other.name AS other_name, t.name AS tag_name
    FROM history m JOIN bank_accounts b ON b.account_id=m.account_id AND b.id=m.bank_id
    LEFT JOIN bank_accounts other ON other.account_id=m.account_id AND other.id=m.other_id
    LEFT JOIN tags t ON t.account_id=m.account_id AND t.id=m.tag_id AND t.kind=m.kind
    WHERE ${where.join(' AND ')} ORDER BY m.day_number DESC,m.tie DESC LIMIT ?`,
    ).bind(...args, limit + 1),
  ]);
  if (!bank.results.length) return notFound();
  const rows = (page.results as unknown as Movement[]).slice(0, limit);
  const last = rows.at(-1);
  return c.json({
    bankId: id,
    bankName: (bank.results[0] as { name: string }).name,
    currencyCode: 'TWD',
    currencyScale: 2,
    items: rows.map((m) => ({
      id: m.id,
      kind: m.kind,
      occurredAtMs: m.occurred_at_ms,
      deltaMinor: signed(m.delta_minor),
      balanceMinor: signed(m.balance),
      beforeMinor: m.before_minor,
      afterMinor: m.after_minor,
      otherId: m.other_id,
      otherName: m.other_name,
      note: m.note,
      source: m.income_source,
      tagName: m.tag_name,
    })),
    nextCursor:
      last && page.results.length > limit
        ? encodeCursor({ filter, value: last.day_number, id: last.tie })
        : null,
  });
});
