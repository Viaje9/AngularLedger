import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { client } from '../../api/generated/client.gen';
import { expectRequest } from '../../testing/expect-request';
import { EntryEditor } from './entry-editor';

describe('收支編輯頁', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [EntryEditor],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    client.setConfig({ httpClient: TestBed.inject(HttpClient) });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function render(kind: 'expense' | 'income') {
    const fixture = TestBed.createComponent(EntryEditor);
    const el: HTMLElement = fixture.nativeElement;
    const page = fixture.componentInstance;
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('date', new Date(2026, 5, 2));
    fixture.componentRef.setInput('groups', ['甲', '乙'].map(id => [{ id, tagName: id, tagIconName: 'fas fa-tag' }]));
    fixture.componentRef.setInput('tagId', '甲');
    fixture.detectChanges();
    const submit = el.querySelector<HTMLButtonElement>('.save')!;
    expect(submit.disabled).toBe(true);
    (await expectRequest(TestBed.inject(HttpTestingController), '/api/v1/banks')).flush({
      items: [{ id: 'bank', name: '測試銀行', balanceMinor: 12300 }],
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(submit.disabled).toBe(false);
    }, { interval: 5 });
    await fixture.whenStable();
    return { fixture, page, el, submit };
  }

  it.each(['expense', 'income'] as const)('%s 新增與編輯時，類別下方先顯示備註，再顯示銀行帳戶', async kind => {
    const { fixture, page, el } = await render(kind);
    const openRemark = vi.fn();
    page.remark.subscribe(openRemark);
    for (const editing of [false, true]) {
      fixture.componentRef.setInput('editing', editing);
      fixture.detectChanges();
      const remark = el.querySelector<HTMLButtonElement>('.tag-window + button')!;
      expect(remark.textContent).toContain('備註');
      expect(remark.nextElementSibling?.matches('app-bank-field')).toBe(true);
      remark.click();
    }
    expect(openRemark).toHaveBeenCalledTimes(2);
  });

  it('切換類別頁時只開放目前頁的選項，選取或取消不會變動其他欄位', async () => {
    const { el, page, fixture } = await render('expense');
    expect(el.querySelector('h1')?.textContent).toBe('新增支出');
    const amount = el.querySelector<HTMLInputElement>('[aria-label="金額"]')!;
    amount.value = '123.45';
    amount.dispatchEvent(new Event('input'));
    const bank = el.querySelector('select')!;
    bank.selectedIndex = 1;
    bank.dispatchEvent(new Event('change'));
    el.querySelector<HTMLButtonElement>('[aria-label="下一頁類別"]')!.click();
    fixture.detectChanges();
    expect(page.page()).toBe(1);
    expect(el.querySelector('.tag-page')?.hasAttribute('inert')).toBe(true);
    const tag = el.querySelector<HTMLButtonElement>('.tag-page:not([inert]) button')!;
    tag.click();
    fixture.detectChanges();
    expect(page.tagId()).toBe('乙');
    expect(tag.getAttribute('aria-pressed')).toBe('true');
    tag.click();
    expect(page.tagId()).toBe('');
    expect(page.price()).toBe(123.45);
    expect(page.bankId()).toBe('bank');
  });

  it('類別載入、重試和空清單保留原本的備註欄位，末頁不補空按鈕', async () => {
    const { el, page, fixture } = await render('expense');
    const remark = el.querySelector('.tag-window + button')!;
    const reload = vi.fn();
    page.reloadTags.subscribe(reload);
    const update = (loading: boolean, failed: boolean) => {
      fixture.componentRef.setInput('loadingTags', loading);
      fixture.componentRef.setInput('tagLoadError', failed);
      fixture.detectChanges();
      expect(el.querySelector('.tag-status + button')).toBe(remark);
    };
    fixture.componentRef.setInput('groups', []);
    update(true, false);
    expect(el.querySelector('.tag-status [role="status"]')?.textContent).toContain('載入類別');
    update(false, true);
    el.querySelector<HTMLButtonElement>('.tag-status button')!.click();
    expect(reload).toHaveBeenCalledTimes(1);
    update(false, false);
    expect(el.querySelector('.tag-status a')?.textContent).toContain('新增第一個支出類別');

    fixture.componentRef.setInput('groups', [[{ id: '甲', tagName: '餐飲', tagIconName: 'fas fa-tag' }]]);
    fixture.detectChanges();
    expect(el.querySelectorAll('.tag-page button')).toHaveLength(1);
    expect(el.querySelector('.tag-window + button')).toBe(remark);
  });

  it('收入有來源欄位，編輯時顯示刪除收入，儲存中不重送', async () => {
    const { el, page, fixture, submit } = await render('income');
    const save = vi.fn();
    page.save.subscribe(save);
    expect(el.querySelector('h1')?.textContent).toBe('新增收入');
    expect(el.querySelector('[aria-label="收款帳戶"]')).toBeTruthy();
    expect(el.querySelector('[aria-label="款項來源"]')).toBeTruthy();
    expect(el.textContent).not.toContain('刪除收入');
    submit.click();
    fixture.componentRef.setInput('editing', true);
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toBe('編輯收入');
    expect(el.textContent).toContain('刪除收入');
    submit.click();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
