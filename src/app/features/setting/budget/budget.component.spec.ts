import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import type { ModalOption } from '@src/app/core/models/modal-option';
import { ModalService } from '@src/app/core/services/modal.service';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { BudgetComponent } from './budget.component';

describe('預算設定', () => {
  function create() {
    const openConfirm = vi.fn<(options: ModalOption) => void>();
    const saveBudget = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ModalService, useValue: { openConfirm } },
        { provide: PreferencesService, useValue: { saveBudget } },
      ],
    });
    const page = TestBed.createComponent(BudgetComponent).componentInstance;
    page.selectedDate = 5;
    page.budgetAmount = 512.35;
    page.loading = false;
    return { page, saveBudget, openConfirm };
  }

  it('選擇起始日只更新草稿，取消後再次開啟仍是原日期，確認才存入', async () => {
    const { page, openConfirm, saveBudget } = create();
    page.onSelectDate();
    page.onClickDate(15);
    openConfirm.mock.calls[0][0].onCancel?.();
    expect(page.selectedDate).toBe(5);
    expect(saveBudget).not.toHaveBeenCalled();
    page.onSelectDate();
    expect(page.draftDay).toBe(5);
    page.onClickDate(21);
    openConfirm.mock.calls[1][0].onOk?.();
    await vi.waitFor(() => expect(saveBudget).toHaveBeenCalledWith(expect.objectContaining({
      cycleDay: 21, amountMinor: 51235, showBudget: true,
    })));
    expect(saveBudget).toHaveBeenCalledTimes(1);
  });

  it('無效金額停用顯示開關，不覆寫已儲存的預算', async () => {
    const { page, saveBudget } = create();
    for (const value of [NaN, -12, 12.345]) {
      page.budgetAmount = value;
      expect(page.invalidAmount).toBe(true);
      expect(page.showBudgetDisabled).toBe(true);
      await page.save();
    }
    expect(saveBudget).not.toHaveBeenCalled();
  });
});
