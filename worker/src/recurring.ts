import { Hono } from 'hono';
import { z } from 'zod';
import {
  ApiError,
  amountSchema,
  idSchema,
  invalid,
  kindSchema,
  notFound,
  readJson,
  type AppEnv,
  type Kind,
} from './common';
import { bankFields, assertBank } from './banks';
import { monthlyItem, postEntries, resumeDate, runDue, taipeiDate, type Rule } from './monthly';

export const recurring = new Hono<AppEnv>();
const editFields = {
  ...bankFields,
  name: z.string().trim().min(1).max(120),
  tagId: idSchema,
  amountMinor: amountSchema,
  auto: z.boolean(),
};
const createSchema = z
  .object({
    ...editFields,
    requestId: z.uuid(),
    kind: kindSchema,
    start: z.iso.date(),
    mode: z.enum(['fixed', 'variable', 'installment']),
    terms: z.number().int().min(0).max(120),
  })
  .strict();
const changeSchema = z
  .object({
    ...editFields,
    active: z.boolean(),
    revision: z.number().int().positive(),
  })
  .strict();
const decisionSchema = z
  .object({
    ...bankFields,
    expectedBankIds: z.array(z.uuid().nullable()).max(100).optional(),
    ids: z.array(z.uuid()).min(1).max(100),
    action: z.enum(['confirm', 'skip', 'restore']),
    amountMinor: amountSchema.min(1).optional(),
    tagId: idSchema.optional(),
  })
  .strict();

function conflict(): never {
  throw new ApiError(409, 'DUPLICATE_RESOURCE', '項目已變更，請重新整理後再試');
}

async function validate(
  db: D1Database,
  account: string,
  input: {
    bankId?: string | null;
    source?: string;
    kind: Kind;
    mode: Rule['mode'];
    amountMinor: number;
    terms: number;
    tagId: string;
    auto: boolean;
  },
  allowArchived = false,
) {
  if (input.bankId && input.auto) invalid('auto', '指定銀行後須手動確認');
  if (input.kind !== 'income' && input.source) invalid('source');
  await assertBank(db, account, input.bankId);
  if (input.mode === 'variable' && input.auto) invalid('auto', '浮動金額須逐筆確認');
  if (input.mode !== 'variable' && !input.amountMinor) invalid('amountMinor');
  if (input.mode === 'installment') {
    if (
      input.kind !== 'expense' ||
      input.terms < 2 ||
      input.amountMinor % 100 ||
      input.amountMinor < 100 * input.terms
    )
      invalid('terms', '分期僅適用支出，總額須為整數且每期至少 1 元');
  } else if (input.terms) invalid('terms');
  if (allowArchived) return;
  const tag = await db
    .prepare(`SELECT 1 FROM tags WHERE account_id=? AND id=? AND kind=? AND archived_at_ms IS NULL`)
    .bind(account, input.tagId, input.kind)
    .first();
  if (!tag) invalid('tagId', '請選擇未封存的同類型分類');
}

recurring.post('/recurring/plans', async (c) => {
  const body = await readJson(c, createSchema);
  const db = c.env.DB,
    account = c.get('accountId'),
    today = taipeiDate();
  if (body.start < '2000-01-01' || body.start > '2099-12-31') invalid('start');
  await validate(db, account, body);
  const result = await db
    .prepare(
      `INSERT INTO recurring_plans
    (account_id,id,kind,tag_id,name,mode,amount_minor,start_date,terms,auto_post,auto_from,next_date,bank_id,income_source)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,id) DO NOTHING`,
    )
    .bind(
      account,
      body.requestId,
      body.kind,
      body.tagId,
      body.name,
      body.mode,
      body.amountMinor,
      body.start,
      body.terms,
      Number(body.auto),
      today,
      body.start,
      body.bankId ?? null,
      body.source ?? '',
    )
    .run();
  if (!result.meta.changes) {
    const same = await db
      .prepare(
        `SELECT 1 FROM recurring_plans WHERE account_id=? AND id=? AND kind=?
      AND tag_id=? AND name=? AND mode=? AND amount_minor=? AND start_date=? AND terms=? AND auto_post=?
      AND bank_id IS ? AND income_source=?`,
      )
      .bind(
        account,
        body.requestId,
        body.kind,
        body.tagId,
        body.name,
        body.mode,
        body.amountMinor,
        body.start,
        body.terms,
        Number(body.auto),
        body.bankId ?? null,
        body.source ?? '',
      )
      .first();
    if (!same) conflict();
  }
  await runDue(db, today, account);
  return c.json({ id: body.requestId }, 201);
});

recurring.patch('/recurring/plans/:id', async (c) => {
  const body = await readJson(c, changeSchema);
  const db = c.env.DB,
    account = c.get('accountId'),
    today = taipeiDate();
  const id = c.req.param('id');
  const rule = await db
    .prepare('SELECT * FROM recurring_plans WHERE account_id=? AND id=?')
    .bind(account, id)
    .first<Rule>();
  if (!rule) return notFound();
  if (body.revision !== rule.revision || !rule.next_date) conflict();
  if (rule.terms && body.amountMinor !== rule.amount_minor)
    invalid('amountMinor', '已建立的分期總額不可修改');
  const bankId = body.bankId === undefined ? rule.bank_id : body.bankId;
  await validate(
    db,
    account,
    { ...body, bankId, kind: rule.kind, terms: rule.terms, mode: rule.mode },
    !body.active && body.tagId === rule.tag_id,
  );
  const next = !rule.active && body.active ? resumeDate(rule, today) : rule.next_date;
  const result = await db
    .prepare(
      `UPDATE recurring_plans SET tag_id=?,name=?,amount_minor=?,auto_post=?,
    active=?,next_date=?,revision=revision+1,auto_from=?,bank_id=?,income_source=?
    WHERE account_id=? AND id=? AND revision=? AND next_date=?`,
    )
    .bind(
      body.tagId,
      body.name,
      body.amountMinor,
      Number(body.auto),
      Number(body.active),
      next,
      today,
      bankId,
      body.source ?? rule.income_source,
      account,
      id,
      body.revision,
      rule.next_date,
    )
    .run();
  if (!result.meta.changes) conflict();
  await runDue(db, today, account);
  return c.body(null, 204);
});

recurring.post('/recurring/decisions', async (c) => {
  const body = await readJson(c, decisionSchema);
  const { ids, action, amountMinor, tagId } = body;
  if (new Set(ids).size !== ids.length) invalid('ids');
  const single = action === 'confirm' && amountMinor !== undefined;
  if ((action !== 'confirm' || ids.length > 1) && (amountMinor !== undefined || tagId !== undefined))
    invalid('ids');
  if (!single && (tagId !== undefined || body.bankId !== undefined || body.source !== undefined)) invalid('ids');
  if (body.expectedBankIds && (action !== 'confirm' || body.expectedBankIds.length !== ids.length)) invalid('expectedBankIds');
  const db = c.env.DB,
    account = c.get('accountId');
  await assertBank(db, account, body.bankId);
  const state = action === 'restore' ? 'pending' : action === 'skip' ? 'skipped' : 'posted';
  const token = crypto.randomUUID();
  // Materialize the whole eligible set before changing any row. A stale, foreign,
  // archived or variable item prevents partial confirmation of the batch.
  const decision = db
    .prepare(
      `WITH eligible AS MATERIALIZED (
      SELECT o.id FROM recurring_occurrences o JOIN recurring_plans p
        ON p.account_id=o.account_id AND p.id=o.plan_id
      JOIN tags t ON t.account_id=o.account_id AND t.id=coalesce(?,o.tag_id) AND t.kind=o.kind
      JOIN json_each(?) j ON j.value=o.id
      WHERE o.account_id=? AND o.status=?
        AND (? IS NULL OR p.bank_id IS json_extract(?, '$['||j.key||']'))
        AND (?='' OR o.kind='income')
        ${action === 'confirm' ? 'AND t.archived_at_ms IS NULL' : ''}
        ${action === 'confirm' && !single ? "AND p.mode!='variable'" : ''}
    )
    UPDATE recurring_occurrences SET status=?,post_batch=?,tag_id=coalesce(?,tag_id)
    WHERE account_id=? AND id IN (SELECT id FROM eligible) AND (SELECT count(*) FROM eligible)=?`,
    )
    .bind(
      tagId ?? null,
      JSON.stringify(ids),
      account,
      action === 'restore' ? 'skipped' : 'pending',
      body.expectedBankIds ? JSON.stringify(body.expectedBankIds) : null,
      JSON.stringify(body.expectedBankIds ?? []),
      body.source ?? '',
      state,
      action === 'confirm' ? token : null,
      tagId ?? null,
      account,
      ids.length,
    );
  const result = await db.batch(
    action === 'confirm' ? [decision, postEntries(db, token, account, body)] : [decision],
  );
  if (result[0].meta.changes !== ids.length) conflict();
  return c.body(null, 204);
});

recurring.post('/recurring/sync', async (c) => {
  await readJson(c, z.object({}).strict());
  await runDue(c.env.DB, taipeiDate(), c.get('accountId'));
  return c.body(null, 204);
});

interface WithTag {
  bank_id: string | null;
  bank_name: string | null;
  income_source: string;
  icon_name: string;
  archived_at_ms: number | null;
}
interface Item extends WithTag {
  id: string;
  plan_id: string;
  kind: Kind;
  name: string;
  tag_id: string;
  period: number;
  due_date: string;
  estimate_minor: number;
  actual_minor: number | null;
  auto_post: number;
  status: 'skipped' | 'pending' | 'posted';
}

recurring.get('/recurring', async (c) => {
  const db = c.env.DB,
    account = c.get('accountId'),
    today = taipeiDate();
  const month = c.req.query('month') ?? today.slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[012])$/.test(month) || month < '2000-01' || month > '2109-12') invalid('month');
  const [plans, items] = await db.batch([
    db
      .prepare(
        `SELECT p.*,t.icon_name,t.archived_at_ms,b.name AS bank_name FROM recurring_plans p
      LEFT JOIN bank_accounts b ON b.account_id=p.account_id AND b.id=p.bank_id
      JOIN tags t ON t.account_id=p.account_id AND t.id=p.tag_id
      WHERE p.account_id=? ORDER BY p.start_date,p.id`,
      )
      .bind(account),
    db
      .prepare(
        `SELECT o.*,t.icon_name,t.archived_at_ms,e.amount_minor AS actual_minor,
        CASE WHEN o.status='posted' THEN e.bank_id ELSE p.bank_id END AS bank_id,
        CASE WHEN o.status='posted' THEN coalesce(e.income_source,'') ELSE p.income_source END AS income_source,
        b.name AS bank_name
      FROM recurring_occurrences o JOIN tags t ON t.account_id=o.account_id AND t.id=o.tag_id
      LEFT JOIN ledger_entries e ON e.account_id=o.account_id AND e.kind=o.kind AND e.id='rec-'||o.id
      JOIN recurring_plans p ON p.account_id=o.account_id AND p.id=o.plan_id
      LEFT JOIN bank_accounts b ON b.account_id=o.account_id AND b.id=CASE WHEN o.status='posted' THEN e.bank_id ELSE p.bank_id END
      WHERE o.account_id=? AND (o.status='pending' OR o.due_date BETWEEN ? AND ?)
      ORDER BY o.due_date DESC,o.name`,
      )
      .bind(account, month + '-01', month + '-31'),
  ]);
  const rules = plans.results as unknown as (Rule & WithTag)[];
  const rows = (items.results as unknown as Item[]).map((o) => ({
    id: o.id,
    planId: o.plan_id,
    kind: o.kind,
    bankId: o.bank_id, bankName: o.bank_name, source: o.income_source,
    tagId: o.tag_id,
    iconName: o.icon_name,
    archived: o.archived_at_ms !== null,
    name: o.name,
    due: o.due_date,
    period: o.period,
    amountMinor: o.actual_minor ?? o.estimate_minor,
    auto: !!o.auto_post,
    status: o.status === 'posted' && o.actual_minor === null ? 'deleted' : o.status,
  }));
  for (const rule of rules) {
    if (!rule.active || !rule.next_date || rule.next_date.slice(0, 7) > month) continue;
    const part = monthlyItem(rule, month);
    if (part)
      rows.push({
        id: 'forecast-' + rule.id + '-' + month,
        planId: rule.id,
        kind: rule.kind,
        bankId: rule.bank_id, bankName: rule.bank_name, source: rule.income_source,
        tagId: rule.tag_id,
        iconName: rule.icon_name,
        archived: rule.archived_at_ms !== null,
        name: rule.name,
        due: part.due,
        period: part.period,
        amountMinor: part.amount,
        auto: !!rule.auto_post && rule.archived_at_ms === null,
        status: 'forecast',
      });
  }
  return c.json({
    today,
    needsSync: rules.some((r) => r.active && r.next_date && r.next_date <= today),
    plans: rules.map((p) => ({
      id: p.id,
      kind: p.kind,
      bankId: p.bank_id, bankName: p.bank_name, source: p.income_source,
      tagId: p.tag_id,
      name: p.name,
      mode: p.mode,
      amountMinor: p.amount_minor,
      start: p.start_date,
      terms: p.terms,
      auto: !!p.auto_post,
      active: !!p.active,
      next: p.next_date,
      revision: p.revision,
      archived: p.archived_at_ms !== null,
    })),
    items: rows,
  });
});
