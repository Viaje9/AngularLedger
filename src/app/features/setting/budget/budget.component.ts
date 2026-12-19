import { Router } from '@angular/router';
import { Component, OnInit, TemplateRef, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { ModalService } from '@src/app/core/services/modal.service';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { SharedModule } from '@src/app/shared/shared.module';

@Component({
  selector: 'app-budget',
  imports: [SharedModule],
  templateUrl: './budget.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './budget.component.css'
})
export class BudgetComponent implements OnInit {
  @ViewChild('templateRef') templateRef!: TemplateRef<unknown>;
  dateNumList = Array.from({ length: 31 }, (_, i) => i + 1);
  readonly backTo: string;
  selectedDate = 0;
  draftDay = 0;
  loading = true;
  saving = false;
  get invalidAmount() {
    const cents = this.budgetAmount * 100;
    return !Number.isFinite(this.budgetAmount) || this.budgetAmount < 0 ||
      !Number.isSafeInteger(Math.round(cents)) || Math.abs(cents - Math.round(cents)) > 0.000001;
  }
  showBudget = false;
  get showBudgetDisabled() {
    return this.loading || this.invalidAmount || !this.selectedDate || !this.budgetAmount;
  }
  budgetAmount = 0;
  private saveQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private modalService: ModalService,
    private preferences: PreferencesService,
    router: Router,
  ) {
    this.backTo = router.currentNavigation()?.extras.state?.['from'] === 'setting' ? '/setting' : '/';
  }

  async ngOnInit() {
    try {
      const budget = await this.preferences.getBudget();
      this.selectedDate = budget?.cycleDay ?? 0;
      this.budgetAmount = (budget?.amountMinor ?? 0) / 100;
      this.showBudget = budget?.showBudget ?? false;
    } catch {
      this.modalService.openConfirm({ content: '載入預算失敗', showCancelBtn: false });
    } finally {
      this.loading = false;
    }
  }

  async save() {
    if (this.invalidAmount || this.loading) return;
    this.saving = true;
    try {
      const amountMinor = this.budgetAmount * 100;
      const value = {
        amountMinor: Math.round(amountMinor),
        currencyCode: 'TWD',
        currencyScale: 2,
        cycleDay: this.selectedDate || null,
        showBudget: this.showBudget && Boolean(this.selectedDate && this.budgetAmount),
      } as const;
      this.saveQueue = this.saveQueue.catch(() => {}).then(() => this.preferences.saveBudget(value));
      const pending = this.saveQueue;
      try {
        await pending;
      } finally {
        if (pending === this.saveQueue) this.saving = false;
      }
    } catch {
      this.showError();
    }
  }

  onChangeBudgetAmount() {
    if (this.invalidAmount) return;
    if (!this.budgetAmount) this.showBudget = false;
    void this.save();
  }

  onChangeShowBudget() { void this.save(); }

  onClickDate(num: number) {
    this.draftDay = num === this.draftDay ? 0 : num;
  }

  onSelectDate() {
    this.draftDay = this.selectedDate;
    this.modalService.openConfirm({
      title: '選擇每月起始日',
      okText: '確認',
      showCancelBtn: true,
      outsideClose: false,
      contentTemplateRef: this.templateRef,
      onOk: () => {
        this.selectedDate = this.draftDay;
        this.showBudget = Boolean(this.selectedDate && this.budgetAmount);
        void this.save();
      },
    });
  }

  private showError() {
    this.modalService.openConfirm({ content: '儲存預算失敗', showCancelBtn: false });
  }
}
