import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { StatisticsChartsComponent } from './statistics-charts.component';

describe('統計期間', () => {
  function mount() {
    const getRangeItems = vi.fn<LedgerService['getRangeItems']>().mockResolvedValue([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LedgerService, useValue: { getRangeItems } },
        { provide: PreferencesService, useValue: { getBudget: async () => ({ cycleDay: 5 }) } },
        { provide: ModalService, useValue: {} },
      ],
    });
    const page = TestBed.createComponent(StatisticsChartsComponent).componentInstance;
    return { page, getRangeItems };
  }

  it('切換上個週期或從自訂區間切回週期時，重新查詢畫面上的起訖日', async () => {
    const { page, getRangeItems } = mount();
    await page.ngOnInit();
    const current = page.range.getRawValue();
    expect(current.start?.getDate()).toBe(5);
    expect(current.end?.getDate()).toBe(4);
    page.showCycle(-1);
    const previous = page.range.getRawValue();
    const dayBefore = new Date(current.start!);
    dayBefore.setDate(dayBefore.getDate() - 1);
    expect(previous.end).toEqual(dayBefore);
    expect(page.dateTab).toBe(page.tabs.Range_TAB);
    expect(getRangeItems).toHaveBeenLastCalledWith(previous.start, previous.end);
    page.dateTab = page.tabs.CUSTOM_TAB;
    page.range.setValue({ start: new Date(2025, 8, 1), end: new Date(2025, 8, 19) });
    page.getRangeItems();
    page.showCycle();
    expect(page.range.getRawValue()).toEqual(previous);
    expect(getRangeItems).toHaveBeenCalledTimes(4);
    expect(getRangeItems).toHaveBeenLastCalledWith(previous.start, previous.end);
  });

  it('較慢的舊區間查詢失敗時，不覆蓋後來成功的結果', async () => {
    const { page, getRangeItems } = mount();
    let fail!: () => void;
    const slow = new Promise<never>((_, reject) => { fail = () => reject(new Error('舊請求')); });
    getRangeItems.mockReturnValueOnce(slow);
    await page.ngOnInit();
    page.showCycle(1);
    await vi.waitFor(() => expect(page.loading).toBe(false));
    fail();
    await slow.catch(() => {});
    await Promise.resolve();
    expect(page.failed).toBe(false);
    expect(page.loading).toBe(false);
  });
});
