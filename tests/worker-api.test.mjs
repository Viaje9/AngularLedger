import assert from 'node:assert/strict';
import { readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const output = join(tmpdir(), `angular-ledger-worker-${process.pid}.mjs`);
await build({ entryPoints: ['worker/src/index.ts'], outfile: output,
  bundle: true, platform: 'node', format: 'esm', target: 'node22' });
const { createApp, default: worker } = await import(pathToFileURL(output).href);
after(() => unlink(output));
const migration = await readFile('migrations/0001_init.sql', 'utf8');

const recurringMigration = await readFile('migrations/0004_recurring.sql', 'utf8');

function makeDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys = ON;');
  sql.exec(migration);
  sql.exec(recurringMigration);
  sql.prepare('INSERT INTO accounts (id, access_subject) VALUES (?, ?)').run('account-a', 'subject-a');
  sql.prepare('INSERT INTO accounts (id, access_subject) VALUES (?, ?)').run('account-b', 'subject-b');
  return {
    sql,
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.all());
        sql.exec('COMMIT');
        return results;
      } catch(error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
    prepare(query) {
      return {
        bind(...params) {
          const statement = sql.prepare(query);
          return {
            async first() { return statement.get(...params) ?? null; },
            all() {
              return { results: statement.all(...params), meta: { changes: sql.prepare('SELECT changes() AS n').get().n } };
            },
            async run() { return { meta: { changes: Number(statement.run(...params).changes) } }; },
          };
        },
      };
    },
  };
}

const app = createApp(async (request) => request.headers.get('X-Test-Subject') ?? 'unlinked');

async function call(db, path, { method = 'GET', body, subject = 'subject-a', origin } = {}) {
  const headers = { 'X-Test-Subject': subject };
  if (!['GET', 'HEAD'].includes(method)) headers.Origin = origin ?? 'https://ledger.test';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await app.request(`https://ledger.test${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    { DB: db, ACCESS_TEAM_DOMAIN: 'https://test.cloudflareaccess.com', ACCESS_AUD: 'aud' });
  const data = response.status === 204 ? null : await response.json();
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return { status: response.status, data };
}

test('身分與帳本隔離', async () => {
  const db = makeDb();
  assert.deepEqual((await call(db, '/api/v1/me')).data, { account: { id: 'account-a' } });
  assert.equal((await call(db, '/api/v1/me', { subject: 'unlinked' })).status, 403);
  const response = await createApp().request('https://ledger.test/api/v1/me', {},
    { DB: db, ACCESS_TEAM_DOMAIN: 'https://test.cloudflareaccess.com', ACCESS_AUD: 'aud' });
  assert.equal(response.status, 401);
  db.sql.close();
});

test('本機測試登入只接受明確開啟的 loopback 請求', async () => {
  const db = makeDb();
  db.sql.prepare('INSERT INTO accounts (id, access_subject) VALUES (?, ?)')
    .run('local-account', 'local-dev-subject');
  const localEnv = { DB: db, LOCAL_DEV_SUBJECT: 'local-dev-subject',
    LOCAL_DEV_ORIGIN: 'http://127.0.0.1:4200' };
  const local = await createApp().request('http://127.0.0.1:8787/api/v1/me', {}, localEnv);
  assert.equal(local.status, 200);
  assert.deepEqual(await local.json(), { account: { id: 'local-account' } });
  const missingFlag = await createApp().request('http://127.0.0.1:8787/api/v1/me', {}, { DB: db });
  assert.equal(missingFlag.status, 401);
  const remote = await createApp().request('https://ledger.test/api/v1/me', {}, localEnv);
  assert.equal(remote.status, 401);
  const allowedWrite = await createApp().request('http://127.0.0.1:8787/api/v1/tags', {
    method: 'POST', headers: { Origin: 'http://127.0.0.1:4200', 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'expense', name: '測試', iconName: 'food' }),
  }, localEnv);
  assert.equal(allowedWrite.status, 201);
  const localhostWrite = await createApp().request('http://127.0.0.1:8787/api/v1/tags', {
    method: 'POST', headers: { Origin: 'http://localhost:4200', 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'expense', name: '另一個本機網址', iconName: 'food' }),
  }, localEnv);
  assert.equal(localhostWrite.status, 201);
  const foreignWrite = await createApp().request('http://127.0.0.1:8787/api/v1/tags', {
    method: 'POST', headers: { Origin: 'https://elsewhere.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'expense', name: '不允許', iconName: 'food' }),
  }, localEnv);
  assert.equal(foreignWrite.status, 400);
  db.sql.close();
});

test('標籤新增、查詢、排序、修改、封存與還原', async () => {
  const db = makeDb();
  const first = await call(db, '/api/v1/tags', { method: 'POST',
    body: { kind: 'expense', name: ' 飲食 ', iconName: 'food' } });
  const second = await call(db, '/api/v1/tags', { method: 'POST',
    body: { kind: 'expense', name: '交通', iconName: 'car' } });
  assert.equal(first.status, 201);
  assert.equal(first.data.name, '飲食');
  const id = first.data.id;
  assert.equal((await call(db, `/api/v1/tags?kind=expense`)).data.items.length, 2);
  assert.equal((await call(db, `/api/v1/tags/${id}`)).data.id, id);
  assert.equal((await call(db, `/api/v1/tags/${id}`, { subject: 'subject-b' })).status, 404);
  const order = await call(db, '/api/v1/tags/order', { method: 'PUT',
    body: { kind: 'expense', tagIds: [second.data.id, id] } });
  assert.deepEqual(order.data.items.map((tag) => tag.id), [second.data.id, id]);
  assert.equal((await call(db, '/api/v1/tags/order', { method: 'PUT',
    body: { kind: 'expense', tagIds: [id] } })).status, 409);
  const edited = await call(db, `/api/v1/tags/${id}`, { method: 'PATCH', body: { name: '午餐' } });
  assert.equal(edited.data.name, '午餐');
  assert.ok((await call(db, `/api/v1/tags/${id}/archive`, { method: 'POST' })).data.archivedAtMs);
  assert.equal((await call(db, '/api/v1/tags?kind=expense')).data.items.length, 1);
  assert.equal((await call(db, '/api/v1/tags?kind=expense&includeArchived=true')).data.items.length, 2);
  assert.equal((await call(db, `/api/v1/tags/${id}/restore`, { method: 'POST' })).data.archivedAtMs, null);
  db.sql.close();
});

test('記帳增查改刪、分頁、搜尋與加總', async () => {
  const db = makeDb();
  const tag = (await call(db, '/api/v1/tags', { method: 'POST',
    body: { kind: 'expense', name: '飲食', iconName: 'food' } })).data;
  const base = { kind: 'expense', occurredAtMs: 1790409600000, amountMinor: 12300,
    currencyCode: 'TWD', currencyScale: 2, tagId: tag.id, description: '午餐' };
  assert.equal((await call(db, '/api/v1/entries', { method: 'POST',
    body: { ...base, amountMinor: 0 } })).status, 400);
  const first = await call(db, '/api/v1/entries', { method: 'POST', body: base });
  const second = await call(db, '/api/v1/entries', { method: 'POST',
    body: { ...base, description: '晚餐', amountMinor: 20000 } });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const query = `/api/v1/entries?kind=expense&fromMs=1790400000000&toMs=1790500000000`;
  const page = await call(db, `${query}&limit=1`);
  assert.equal(page.data.items.length, 1);
  assert.ok(page.data.nextCursor);
  assert.equal((await call(db, `${query}&limit=1&cursor=${page.data.nextCursor}`)).data.items.length, 1);
  assert.equal((await call(db, `${query}&limit=1&q=x&cursor=${page.data.nextCursor}`)).data.error.code, 'INVALID_CURSOR');
  assert.equal((await call(db, `${query}&q=午餐`)).data.items.length, 1);
  assert.deepEqual((await call(db, query, { subject: 'subject-b' })).data.items, []);
  assert.equal((await call(db, query, { subject: 'unlinked' })).data.error.code, 'ACCOUNT_NOT_LINKED');
  assert.equal((await call(db, `/api/v1/entries/expense/${first.data.id}`)).data.tag.name, '飲食');
  assert.equal((await call(db, `/api/v1/entries/expense/${first.data.id}`, { subject: 'subject-b' })).status, 404);
  const summary = await call(db, `${query.replace('/entries?', '/entries/summary?')}&currencyCode=TWD`);
  assert.equal(summary.data.totalMinor, 32300);
  assert.equal(summary.data.byTag[0].count, 2);
  const updated = await call(db, `/api/v1/entries/expense/${first.data.id}`, { method: 'PUT',
    body: { ...base, amountMinor: 15000, description: '早午餐', kind: undefined } });
  assert.equal(updated.data.amountMinor, 15000);
  assert.equal((await call(db, `/api/v1/entries/expense/${first.data.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await call(db, `/api/v1/entries/expense/${first.data.id}`, { method: 'DELETE' })).status, 404);
  db.sql.close();
});

test('預算與常用備註完整流程', async () => {
  const db = makeDb();
  assert.equal((await call(db, '/api/v1/budget')).data.budget, null);
  const budget = { amountMinor: 100000, currencyCode: 'TWD', currencyScale: 2,
    cycleDay: 15, showBudget: true };
  assert.equal((await call(db, '/api/v1/budget', { method: 'PUT',
    body: { ...budget, amountMinor: 0 } })).status, 400);
  assert.deepEqual((await call(db, '/api/v1/budget', { method: 'PUT', body: budget })).data.budget, budget);
  assert.equal((await call(db, '/api/v1/budget')).data.budget.cycleDay, 15);
  assert.equal((await call(db, '/api/v1/budget', { method: 'DELETE' })).status, 204);
  assert.equal((await call(db, '/api/v1/budget', { method: 'DELETE' })).status, 204);
  const saved = await call(db, '/api/v1/saved-descriptions', { method: 'POST',
    body: { description: ' 午餐 ' } });
  assert.equal(saved.status, 201);
  assert.equal((await call(db, '/api/v1/saved-descriptions', { method: 'POST',
    body: { description: '午餐' } })).status, 200);
  assert.equal((await call(db, '/api/v1/saved-descriptions')).data.items.length, 1);
  db.sql.prepare(`INSERT INTO tags (account_id, id, kind, name, icon_name, sort_order)
    VALUES ('account-a', 'tag-a', 'expense', '飲食', 'food', 0)`).run();
  const insertEntry = db.sql.prepare(`INSERT INTO ledger_entries
    (account_id, kind, id, occurred_at_ms, amount_minor, currency_code,
     currency_scale, tag_id, description) VALUES ('account-a', 'expense', ?, 1000,
     100, 'TWD', 2, 'tag-a', ?)`);
  insertEntry.run('entry-1', ' 午餐 ');
  insertEntry.run('entry-2', '晚餐');
  insertEntry.run('entry-3', '晚餐');
  assert.deepEqual((await call(db, '/api/v1/saved-descriptions/from-entries',
    { method: 'POST' })).data, { added: 1, alreadyPresent: 1 });
  assert.deepEqual((await call(db, '/api/v1/saved-descriptions/from-entries',
    { method: 'POST' })).data, { added: 0, alreadyPresent: 2 });
  assert.equal((await call(db, '/api/v1/saved-descriptions')).data.items.length, 2);
  assert.equal((await call(db, `/api/v1/saved-descriptions/${saved.data.id}`,
    { method: 'DELETE' })).status, 204);
  assert.equal((await call(db, `/api/v1/saved-descriptions/${saved.data.id}`,
    { method: 'DELETE' })).status, 404);
  assert.equal((await call(db, '/api/v1/budget', { method: 'PUT', body: budget,
    origin: 'https://attacker.test' })).status, 400);
  db.sql.close();
});

test('收入類型、封存標籤與舊零元記帳規則', async () => {
  const db = makeDb();
  const incomeTag = (await call(db, '/api/v1/tags', { method: 'POST',
    body: { kind: 'income', name: '薪資', iconName: 'money' } })).data;
  const expenseTag = (await call(db, '/api/v1/tags', { method: 'POST',
    body: { kind: 'expense', name: '飲食', iconName: 'food' } })).data;
  const base = { kind: 'income', occurredAtMs: 1790409600000, amountMinor: 500000,
    currencyCode: 'TWD', currencyScale: 2, tagId: incomeTag.id, description: '本月' };
  const income = await call(db, '/api/v1/entries', { method: 'POST', body: base });
  assert.equal(income.status, 201);
  assert.equal((await call(db, `/api/v1/entries/expense/${income.data.id}`)).status, 404);
  assert.equal((await call(db, '/api/v1/entries/summary?kind=income&fromMs=1790400000000&toMs=1790500000000&currencyCode=TWD')).data.totalMinor, 500000);
  db.sql.prepare(`INSERT INTO ledger_entries
    (account_id, kind, id, occurred_at_ms, amount_minor, currency_code,
     currency_scale, tag_id, description) VALUES ('account-a', 'expense', 'old-zero',
     1790409600000, 0, 'TWD', 2, ?, '')`).run(expenseTag.id);
  await call(db, `/api/v1/tags/${expenseTag.id}/archive`, { method: 'POST' });
  const update = { occurredAtMs: 1790409600000, amountMinor: 0,
    currencyCode: 'TWD', currencyScale: 2, tagId: expenseTag.id, description: '舊資料' };
  assert.equal((await call(db, '/api/v1/entries/expense/old-zero', { method: 'PUT', body: update })).status, 200);
  assert.equal((await call(db, '/api/v1/entries', { method: 'POST', body: {
    ...base, kind: 'expense', tagId: expenseTag.id,
  } })).status, 400);
  db.sql.close();
});

function setupRecurring(t) {
  t.mock.timers.enable({ apis:['Date'], now:Date.parse('2028-01-31T00:05:00+08:00') });
  const db = makeDb();
  t.after(()=>db.sql.close());
  db.sql.exec(`INSERT INTO tags(account_id,id,kind,name,icon_name,sort_order) VALUES
    ('account-a','a','expense','水電','bolt',1),('account-a','b','expense','租金','home',2),
    ('account-a','i','income','薪水','money',1),('account-b','other','expense','月費','bill',1)`);
  const api=(path='',options)=>call(db,'/api/v1/recurring'+path,options);
  const create=(data={},subject)=>api('/plans',{method:'POST',subject,body:{
    kind:'expense',tagId:'a',name:'每月支出',requestId:crypto.randomUUID(),mode:'fixed',amountMinor:15000,
    start:'2028-01-31',terms:0,auto:false,...data}});
  const decide=(ids,extra={},subject)=>api('/decisions',{method:'POST',subject,body:{ids,action:'confirm',...extra}});
  const load=async (month='2028-01',subject)=>(await api('?month='+month,{subject})).data;
  const cron=time=>worker.scheduled({scheduledTime:Date.parse(time)},{DB:db});
  const ledger=()=>db.sql.prepare('SELECT * FROM ledger_entries ORDER BY occurred_at_ms').all();
  return {db,api,create,decide,load,cron,ledger};
}

test('每月排程以台北日期運作，跨閏年月底、補跑、併發與最後一期不重複',async t=>{
  const {create,load,cron,ledger}=setupRecurring(t);
  const requestId=crypto.randomUUID();
  const input={requestId,auto:true,mode:'installment',terms:3,amountMinor:1000000};
  assert.equal((await create(input)).status,201);
  assert.equal((await create(input)).status,201);
  assert.equal((await create({...input,amountMinor:300000})).status,409);
  assert.equal(ledger().length,1);
  assert.equal((await load('2028-02')).items[0].due,'2028-02-29');
  assert.equal((await load('2028-03')).items[0].due,'2028-03-31');
  assert.equal((await load('2028-04')).items.length,0);
  await cron('2028-02-28T15:59:59Z');
  assert.equal(ledger().length,1);
  await Promise.all([cron('2028-03-30T16:05:00Z'),cron('2028-03-30T16:05:00Z')]);
  await cron('2029-01-01T00:00:00Z');
  assert.deepEqual(ledger().map(e=>e.amount_minor),[333300,333300,333400]);
  assert.deepEqual(ledger().map(e=>new Date(e.occurred_at_ms).toISOString()),[
    '2028-01-30T16:00:00.000Z','2028-02-28T16:00:00.000Z','2028-03-30T16:00:00.000Z']);
  assert.equal((await load()).plans[0].next,null);
});

test('跨帳本、跨來源、錯誤分類、非法日期與浮動自動入帳均被拒絕',async t=>{
  const {create,api,load,decide,ledger}=setupRecurring(t);
  for(const input of [{kind:'income'},{accountId:'account-b'},{tagId:'other'},{amountMinor:-1},
    {amountMinor:1.2},{start:'2028-02-30'},{mode:'variable',auto:true},{mode:'installment',terms:1},
    {mode:'installment',terms:12,amountMinor:501},{mode:'installment',terms:2,kind:'income',tagId:'i'},
    {interval:2},{name:'   '}]){
    assert.equal((await create(input)).status,400,JSON.stringify(input));
  }
  assert.equal((await api('/sync',{method:'POST',body:{},origin:'https://other.test'})).status,400);
  assert.equal((await api('',{subject:'unlinked'})).status,403);
  assert.equal((await api('?month=2028-13')).status,400);
  await create();
  const {plans,items}=await load();
  assert.equal((await load('2028-01','subject-b')).items.length,0);
  assert.equal((await decide([items[0].id],{},'subject-b')).status,409);
  assert.equal((await decide([items[0].id],{amountMinor:100,tagId:'i'})).status,409);
  assert.equal((await api('/plans/'+plans[0].id,{method:'PATCH',subject:'subject-b',body:{
    revision:1,name:'x',amountMinor:1,tagId:'other',active:true,auto:false}})).status,404);
  assert.equal(ledger().length,0);
});

test('浮動收入只認實際金額，略過可恢復，刪除後不補登，既有修改反映到該期',async t=>{
  const {db,create,load,decide,ledger,cron}=setupRecurring(t);
  await create({mode:'variable',amountMinor:0,kind:'income',tagId:'i'});
  const {id}=(await load()).items[0];
  assert.equal((await decide([id])).status,409);
  assert.equal((await decide([id],{action:'skip'})).status,204);
  assert.equal((await load()).items[0].status,'skipped');
  assert.equal((await decide([id],{amountMinor:50})).status,409);
  assert.equal((await decide([id],{action:'restore'})).status,204);
  const responses=await Promise.all([decide([id],{amountMinor:8540050}),decide([id],{amountMinor:8540050})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[204,409]);
  assert.equal(ledger().length,1);
  assert.equal(ledger()[0].kind,'income');
  assert.equal(ledger()[0].amount_minor,8540050);
  const entry='/api/v1/entries/income/'+ledger()[0].id;
  assert.equal((await call(db,entry,{method:'PUT',body:{amountMinor:999,tagId:'i',currencyScale:2,
    currencyCode:'TWD',description:'修改',occurredAtMs:ledger()[0].occurred_at_ms}})).status,200);
  assert.equal((await load()).items[0].amountMinor,999);
  await call(db,entry,{method:'DELETE'});
  await cron('2028-01-31T01:00:00Z');
  assert.equal((await load()).items[0].status,'deleted');
  assert.equal(ledger().length,0);
});

test('批次確認原子性、未確認跨月保留、封存分類改為逐筆選擇',async t=>{
  const {db,create,load,decide,ledger,cron}=setupRecurring(t);
  await create({mode:'variable',name:'電費'});
  await create({tagId:'b',name:'月租'});
  await create({name:'分期',mode:'installment',terms:3});
  const rows=(await load()).items;
  const variable=rows.find(x=>x.name==='電費').id;
  const fixed=rows.filter(x=>x.id!==variable).map(x=>x.id);
  assert.equal((await decide([variable,...fixed])).status,409);
  assert.equal((await decide([fixed[0],crypto.randomUUID()])).status,409);
  assert.equal((await decide([fixed[0],fixed[0]])).status,400);
  assert.equal(ledger().length,0);
  assert.equal((await decide(fixed)).status,204);
  assert.equal(ledger().length,2);
  await create({auto:true,start:'2028-02-01',name:'已封存'});
  db.sql.exec("UPDATE tags SET archived_at_ms=1 WHERE id='a'");
  await cron('2028-02-01T01:05:00Z');
  assert.equal(ledger().length,2);
  const feb=(await load('2028-02')).items;
  assert.ok(feb.some(x=>x.id===variable));
  const archived=feb.find(x=>x.name==='已封存');
  assert.equal(archived.status,'pending');
  assert.equal((await decide([archived.id])).status,409);
  assert.equal((await decide([archived.id],{tagId:'b',amountMinor:15001})).status,204);
  assert.equal(ledger().at(-1).tag_id,'b');
});

test('暫停與恢復不回補暫停期間，修改不會追溯更動舊的待確認項目', async t=>{
  const {create,api,load,cron,ledger}=setupRecurring(t);
  await create({start:'2027-12-31',auto:true});
  const plan=(await load()).plans[0];
  assert.equal(ledger().length,1);
  const edit=(revision,active)=>api('/plans/'+plan.id,{method:'PATCH',body:{
    revision,name:'新金額',amountMinor:12000,auto:false,tagId:'b',active}});
  assert.equal((await edit(1,false)).status,204);
  assert.equal((await edit(1,true)).status,409);
  await cron('2028-03-31T00:00:00Z');
  t.mock.timers.setTime(Date.parse('2028-04-01T00:00:00+08:00'));
  assert.equal((await edit(2,true)).status,204);
  const apr=await load('2028-04');
  assert.equal(apr.plans[0].next,'2028-04-30');
  assert.equal(apr.items.find(x=>x.due==='2027-12-31').amountMinor,15000);
  assert.equal(apr.items.find(x=>x.due==='2028-04-30').amountMinor,12000);
  assert.equal((await load('2028-02')).items.filter(x=>x.due.startsWith('2028-02')).length,0);
});

test('D1 寫入失敗會整批回滾，重試可補記',async t=>{
  const {db,api,create,decide,ledger,load}=setupRecurring(t);
  await create();
  const id=(await load()).items[0].id;
  db.sql.exec("CREATE TRIGGER fail_post BEFORE INSERT ON ledger_entries BEGIN SELECT RAISE(ABORT,'failed'); END;");
  assert.equal((await decide([id])).status,500);
  assert.equal((await load()).items[0].status,'pending');
  assert.equal((await create({auto:true})).status,500);
  assert.equal((await load()).needsSync,true);
  db.sql.exec('DROP TRIGGER fail_post');
  assert.equal((await api('/sync',{method:'POST',body:{}})).status,204);
  assert.equal((await decide([id])).status,204);
  assert.equal(ledger().length,2);
});

test('只有排程成功會更新最近成功時間，不被較早事件覆寫',async t=>{
  const {db,cron,api}=setupRecurring(t);
  const status=()=>db.sql.prepare('SELECT scheduled_at_ms FROM recurring_job_status').all();
  await api('/sync',{method:'POST',body:{}});
  assert.deepEqual(status(),[]);
  await cron('2028-01-30T16:05:00Z');
  await cron('2028-01-29T16:05:00Z');
  assert.equal(status().length,1);
  assert.equal(status()[0].scheduled_at_ms,Date.parse('2028-01-30T16:05:00Z'));
});

test('一次排程處理不同帳本超過一頁的規則，分批推進不重複記帳',async t=>{
  const {db,cron,create,load}=setupRecurring(t);
  for (let i=0;i<41;i++){
    const second=i%2;
    await create({start:'2028-02-01',auto:true,tagId:second?'other':'a',amountMinor:i+1},second?'subject-b':'subject-a');
  }
  await cron('2029-02-01T00:05:00Z');
  await cron('2029-02-01T00:05:00Z');
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n,41*13);
  const a=await load('2029-02'), b=await load('2029-02','subject-b');
  assert.equal(a.items.length,21);
  assert.equal(b.items.length,20);
  assert.ok(b.items.every(x=>x.tagId==='other'&&x.status==='posted'&&x.period===13));
  assert.ok(a.items.every(x=>x.tagId==='a'&&x.status==='posted'&&x.period===13));
});
