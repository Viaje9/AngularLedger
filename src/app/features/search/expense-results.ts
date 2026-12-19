import { Component, input, output } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { LedgerItem } from '@src/app/core/models/ledger-item.model';
import { SharedModule } from '@src/app/shared/shared.module';

@Component({
  selector: 'app-expense-results',
  imports: [SharedModule],
  template: `
    <div class="ledger-list">
      @for (item of entries(); track item.id) {
        <div class="result">
          <button class="ledger-row" (click)="openDay.emit(item.date)">
            <span class="row-copy">
              <span class="row-title">{{ item.tagInfo.tagName }}</span>
              <span class="row-sub">{{ item.date | date:'yyyy/MM/dd' }}{{ item.bankName ? ' · ' + item.bankName : '' }}</span>
              @if (item.description) { <span class="row-sub description">{{ item.description }}</span> }
            </span>
            <span class="row-end"><span class="money">$ {{ item.price | number }}</span></span>
          </button>
          @if (item.description) {
            <button class="icon-action" [attr.aria-label]="'複製備註 ' + item.description" (click)="copy(item.description)">
              <i class="far fa-copy" aria-hidden="true"></i>
            </button>
          } @else {
            <i class="fas fa-chevron-right chevron" aria-hidden="true"></i>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .result { display: flex; align-items: center; }
    .ledger-row { min-width: 0; padding-right: 0; }
    .icon-action { color: var(--link); }
    .chevron { text-align: center; width: 44px; }
    .description { color: var(--text); }
  `],
})
export class ExpenseResults {
  readonly entries = input.required<LedgerItem[]>();
  readonly openDay = output<Date>();

  constructor(private snackBar: MatSnackBar) {}

  async copy(description: string) {
    try {
      await navigator.clipboard.writeText(description);
      this.snackBar.open('已複製備註', '', { duration: 1300 });
    } catch {
      this.snackBar.open('無法複製備註，請檢查剪貼簿權限。', '', { duration: 2800 });
    }
  }
}
