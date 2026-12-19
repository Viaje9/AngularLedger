import { vi } from 'vitest';
import { expectRequest } from '@src/app/testing/expect-request';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { client } from '../api/generated/client.gen';
import { RepeatDraft } from './repeat';
import { minorUnits, Schedule } from './schedule';

describe('定期收支', () => {
  let http: HttpTestingController;
  const url = '/api/v1/recurring';
  const snapshot = {
    today: '2027-02-28',
    needsSync: false,
    plans: [{ id: 'rule', mode: 'variable', terms: 0, amountMinor: 220000, start: '2027-01-31' }],
    items: [
      {
        id: 'jan',
        planId: 'rule',
        status: 'pending',
        kind: 'expense',
        due: '2027-01-31',
        amountMinor: 220000,
      },
      {
        id: 'feb',
        planId: 'rule',
        status: 'posted',
        kind: 'expense',
        due: '2027-02-28',
        amountMinor: 158050,
      },
    ],
  };
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    client.setConfig({ httpClient: TestBed.inject(HttpClient) });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('以整數分傳輸，小數超過兩位、負數或溢位拒絕轉換', () => {
    expect(minorUnits(10.01)).toBe(1001);
    expect(minorUnits(0.29)).toBe(29);
    expect(minorUnits(0.001)).toBeNull();
    expect(minorUnits(-1)).toBeNull();
    expect(minorUnits(Number.MAX_SAFE_INTEGER)).toBeNull();
  });

  it('跨月待確認與已記帳分開，漏跑時先補齊並重讀', async () => {
    const schedule = new Schedule();
    const loading = schedule.load();
    (await expectRequest(http, url)).flush({ ...snapshot, needsSync: true });
    (await expectRequest(http, { url: url + '/sync', method: 'POST' }))
      .flush(null, { status: 204, statusText: 'No Content' });
    (await expectRequest(http, url)).flush(snapshot);
    expect(await loading).toBe(true);
    expect(schedule.outstanding.length).toBe(1);
    expect(schedule.pending(new Date(2027, 0, 31), 'expense')[0].value).toBe(2200);
    expect(schedule.pending(new Date(2027, 0, 31), 'income')).toEqual([]);
    expect(schedule.items[1].value).toBe(1580.5);
    expect(schedule.loading).toBe(false);
  });

  it('已補記但重讀失敗仍通知總覽刷新，清單可另外重試', async () => {
    const schedule = new Schedule();
    const loading = schedule.load();
    (await expectRequest(http, url)).flush({ ...snapshot, needsSync: true });
    (await expectRequest(http, url + '/sync')).flush(null, { status: 204, statusText: 'No Content' });
    (await expectRequest(http, url)).flush(null, { status: 503, statusText: 'Service Unavailable' });
    expect(await loading).toBe(true);
    expect(schedule.error).toContain('請重試');
    expect(schedule.loading).toBe(false);
  });

  it('快速切換月份時較早的請求不會蓋掉新結果', async () => {
    const schedule = new Schedule();
    const january = schedule.load('2027-01');
    const february = schedule.load('2027-02');
    (await expectRequest(http, url + '?month=2027-02')).flush(snapshot);
    await february;
    (await expectRequest(http, url + '?month=2027-01')).flush({ ...snapshot, items: [] });
    await january;
    expect(schedule.items.length).toBe(2);
  });

  it('浮動收入無預估額可建立，連點不會送出兩次，重試使用同一個請求編號', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const draft = new RepeatDraft('income', undefined, {}, router);
    draft.mode = '浮動金額';
    draft.auto = true;
    const submit = () => draft.save(0, 'tag', '獎金', '2027-01-31');
    const firstTry = submit();
    await submit();
    const first = await expectRequest(http, url + '/plans');
    const data = first.request.body;
    expect(data.auto).toBe(false);
    expect(data.amountMinor).toBe(0);
    first.flush({}, { status: 500, statusText: 'Error' });
    await firstTry;
    expect(draft.error).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
    const secondTry = submit();
    const retry = await expectRequest(http, url + '/plans');
    expect(retry.request.body.requestId).toBe(data.requestId);
    retry.flush({ id: data.requestId });
    await secondTry;
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('新規則預設手動確認，不合法的分期總額不送出', async () => {
    const draft = new RepeatDraft(
      'expense',
      undefined,
      { repeat: '1' },
      TestBed.inject(Router),
    );
    expect(draft.auto).toBe(false);
    draft.mode = '分期付款';
    await draft.save(10, 'tag', '手機', '2027-01-31');
    expect(draft.error).toContain('每期至少');
    http.expectNone(url + '/plans');
  });
  it('指定銀行即使曾選自動記帳，送到伺服器的仍是手動確認', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const draft = new RepeatDraft('income', undefined, { repeat:'1' }, router);
    draft.auto = true;
    const result = draft.save(12.34, 'tag', '薪水', '2027-01-31', 'a', '測試公司');
    const request = await expectRequest(http, url + '/plans');
    expect(request.request.body).toMatchObject({ bankId:'a', auto:false, source:'測試公司', amountMinor:1234 });
    request.flush({ id:request.request.body.requestId });
    await result;
    http.expectNone(url + '/decisions');
  });

  it('單筆確認使用實際金額及本次選擇，並送出原銀行以防規則已被改動', async () => {
    const schedule = new Schedule();
    const loading = schedule.load();
    (await expectRequest(http, url)).flush({ ...snapshot, items:[{ ...snapshot.items[0], bankId:'a' }] });
    await loading;
    const router = TestBed.inject(Router);
    vi.spyOn(router,'navigate').mockResolvedValue(true);
    const draft = new RepeatDraft('expense', schedule.outstanding[0], { inbox:'all' }, router);
    const result = draft.save(1280.5, 'tag', '電費', '2027-01-31', 'b');
    const request = await expectRequest(http, url + '/decisions');
    expect(request.request.body).toMatchObject({
      ids:['jan'], action:'confirm', amountMinor:128050, bankId:'b', expectedBankIds:['a'],
    });
    request.flush(null, { status:204, statusText:'No Content' });
    await result;
    expect(schedule.outstanding[0].bankId).toBe('a');
    http.expectNone(url + '/plans');
  });
});
