import { vi } from 'vitest';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { client } from '../../api/generated/client.gen';
import { expectRequest } from '../../testing/expect-request';
import { BankField } from './bank-field';

@Component({
  imports: [BankField],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button [disabled]="field.loading() || field.unavailable()">確認</button>
    <app-bank-field #field [(bankId)]="bankId" [kind]="kind" [pending]="true" [price]="price" />
  `,
})
class BankHost {
  bankId: string | null = 'a';
  price = 19.95;
  kind: 'expense' | 'income' = 'expense';
}

async function render(fixture: ComponentFixture<BankHost>, text: string) {
  await vi.waitFor(
    () => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(text);
    },
    { interval: 5 },
  );
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('記帳的銀行欄位', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BankHost],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    client.setConfig({ httpClient: TestBed.inject(HttpClient) });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('先顯示載入狀態，依本次金額與銀行預覽，選擇前後都不寫入帳本', async () => {
    const fixture = TestBed.createComponent(BankHost);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('button')!.disabled).toBe(true);
    const req = await expectRequest(http, '/api/v1/banks');
    expect(req.request.method).toBe('GET');
    req.flush({
      items: [
        { id: 'a', name: '甲銀行', balanceMinor: 10000 },
        { id: 'b', name: '乙銀行', balanceMinor: 2099 },
      ],
    });
    await render(fixture, '$ 80.05');
    expect(el.querySelector('button')!.disabled).toBe(false);
    expect(el.textContent).toContain('$ 80.05');
    const select = el.querySelector('select')!;
    select.selectedIndex = 2;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.bankId).toBe('b');
    expect(el.textContent).toContain('$ 1.04');
    fixture.componentInstance.kind = 'income';
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(el.textContent).toContain('$ 40.94');
    select.selectedIndex = 0;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.bankId).toBeNull();
    expect(el.textContent).not.toContain('確認後餘額');
  });

  it('取得清單失敗時保留原銀行且阻止提交，再次載入後可繼續', async () => {
    const fixture = TestBed.createComponent(BankHost);
    fixture.detectChanges();
    (await expectRequest(http, '/api/v1/banks')).flush({}, { status: 503, statusText: 'Unavailable' });
    await render(fixture, '載入失敗');
    const el: HTMLElement = fixture.nativeElement;
    expect(fixture.componentInstance.bankId).toBe('a');
    expect(el.querySelector('button')!.disabled).toBe(true);
    el.querySelector<HTMLButtonElement>('app-bank-field button')!.click();
    (await expectRequest(http, '/api/v1/banks')).flush({
      items: [{ id: 'a', name: '甲銀行', balanceMinor: 5000 }],
    });
    await render(fixture, '$ 30.05');
    expect(el.querySelector('button')!.disabled).toBe(false);
    expect(el.textContent).toContain('$ 30.05');
  });
});
