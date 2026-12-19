import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing';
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

  it('跨月待確認與已記帳分開，漏跑時先補齊並重讀', fakeAsync(() => {
    const schedule = new Schedule();
    void schedule.load();
    flushMicrotasks();
    http.expectOne(url).flush({ ...snapshot, needsSync: true });
    flushMicrotasks();
    http
      .expectOne({ url: url + '/sync', method: 'POST' })
      .flush(null, { status: 204, statusText: 'No Content' });
    flushMicrotasks();
    http.expectOne(url).flush(snapshot);
    flushMicrotasks();
    expect(schedule.outstanding.length).toBe(1);
    expect(schedule.pending(new Date(2027, 0, 31), 'expense')[0].value).toBe(2200);
    expect(schedule.pending(new Date(2027, 0, 31), 'income')).toEqual([]);
    expect(schedule.items[1].value).toBe(1580.5);
    expect(schedule.loading).toBeFalse();
  }));

  it('已補記但重讀失敗仍通知總覽刷新，清單可另外重試', fakeAsync(() => {
    const schedule = new Schedule();
    let synced = false;
    void schedule.load().then(result => { synced = result; });
    flushMicrotasks();
    http.expectOne(url).flush({ ...snapshot, needsSync: true });
    flushMicrotasks();
    http.expectOne(url + '/sync').flush(null, { status: 204, statusText: 'No Content' });
    flushMicrotasks();
    http.expectOne(url).flush(null, { status: 503, statusText: 'Service Unavailable' });
    flushMicrotasks();
    expect(synced).toBeTrue();
    expect(schedule.error).toContain('請重試');
    expect(schedule.loading).toBeFalse();
  }));

  it('快速切換月份時較早的請求不會蓋掉新結果', fakeAsync(() => {
    const schedule = new Schedule();
    void schedule.load('2027-01');
    void schedule.load('2027-02');
    flushMicrotasks();
    http.expectOne(url + '?month=2027-02').flush(snapshot);
    flushMicrotasks();
    http.expectOne(url + '?month=2027-01').flush({ ...snapshot, items: [] });
    flushMicrotasks();
    expect(schedule.items.length).toBe(2);
  }));

  it('浮動收入無預估額可建立，連點不會送出兩次，重試使用同一個請求編號', fakeAsync(() => {
    const router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    const draft = new RepeatDraft('income', undefined, {}, router);
    draft.mode = '浮動金額';
    draft.auto = true;
    const submit = () => draft.save(0, 'tag', '獎金', '2027-01-31');
    void submit();
    void submit();
    flushMicrotasks();
    const first = http.expectOne(url + '/plans');
    const data = first.request.body;
    expect(data.auto).toBeFalse();
    expect(data.amountMinor).toBe(0);
    first.flush({}, { status: 500, statusText: 'Error' });
    flushMicrotasks();
    expect(draft.error).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
    void submit();
    flushMicrotasks();
    const retry = http.expectOne(url + '/plans');
    expect(retry.request.body.requestId).toBe(data.requestId);
    retry.flush({ id: data.requestId });
    flushMicrotasks();
    expect(router.navigate).toHaveBeenCalledTimes(1);
  }));

  it('新規則預設手動確認，不合法的分期總額不送出', fakeAsync(() => {
    const draft = new RepeatDraft(
      'expense',
      undefined,
      { repeat: '1' },
      jasmine.createSpyObj('Router', ['navigate']),
    );
    expect(draft.auto).toBeFalse();
    draft.mode = '分期付款';
    void draft.save(10, 'tag', '手機', '2027-01-31');
    flushMicrotasks();
    expect(draft.error).toContain('每期至少');
    http.expectNone(url + '/plans');
  }));
});
