import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { ExpenseOverviewComponent } from './expense-overview.component';

describe('定期支出與預算', () => {
  it('補記後重算同一週期的餘額，平常切換日期仍沿用同週期結果', async () => {
    const ledger = { getBudgetAmount: vi.fn<LedgerService['getBudgetAmount']>() };
    TestBed.configureTestingModule({
      imports: [ExpenseOverviewComponent],
      providers: [
        provideRouter([]),
        { provide: LedgerService, useValue: ledger },
        { provide: ModalService, useValue: {} },
        { provide: PreferencesService, useValue: {} },
      ],
    });
    const page = TestBed.createComponent(ExpenseOverviewComponent).componentInstance;
    page.currentDate = new Date(2026, 11, 19);
    page.selectedDate = 1;
    page.budgetAmount = 19900;
    const list = vi.spyOn(page, 'getExpenseList').mockImplementation(() => {});
    const load = vi.spyOn(page.schedule, 'load').mockResolvedValue(false);
    ledger.getBudgetAmount.mockResolvedValue(1234.56);
    page.countBudget();
    await vi.waitFor(() => expect(page.currentRangeBudget).toBeCloseTo(18665.44));

    page.currentDate = new Date(2026, 11, 20);
    page.countBudget();
    await page.refreshSchedule();
    expect(ledger.getBudgetAmount).toHaveBeenCalledTimes(1);
    expect(list).not.toHaveBeenCalled();

    load.mockResolvedValue(true);
    ledger.getBudgetAmount.mockResolvedValue(1794.56);
    await page.refreshSchedule();
    expect(list).toHaveBeenCalledTimes(1);
    expect(ledger.getBudgetAmount).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(page.currentRangeBudget).toBeCloseTo(18105.44));
  });
});
