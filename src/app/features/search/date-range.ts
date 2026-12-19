import { Component, input, output } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { AngularMaterialDatepickerModule } from '@src/app/shared/angular-material-datepicker.module';
import { SharedModule } from '@src/app/shared/shared.module';
import dayjs from 'dayjs/esm';

export function ledgerRange() {
  return new FormGroup({
    start: new FormControl<Date | null>(null, Validators.required),
    end: new FormControl<Date | null>(null, Validators.required),
  });
}

@Component({
  selector: 'app-date-range',
  imports: [SharedModule, AngularMaterialDatepickerModule],
  template: `
    <div class="dates">
      <mat-date-range-input [formGroup]="range()" [rangePicker]="picker">
        <input matStartDate formControlName="start" placeholder="開始日期" aria-label="開始日期"
          (dateChange)="!picker.opened && apply()" />
        <input matEndDate formControlName="end" placeholder="結束日期" aria-label="結束日期"
          (dateChange)="!picker.opened && apply()" />
      </mat-date-range-input>
      <button class="icon-action" aria-label="選擇日期區間" (click)="picker.open()">
        <i class="far fa-calendar-alt" aria-hidden="true"></i>
      </button>
      <mat-date-range-picker touchUi #picker (closed)="onClose()">
        <mat-datepicker-actions>
          <button class="date-range-action" matDatepickerCancel>取消</button>
          <button class="date-range-action" matDatepickerApply (click)="confirm = true">確定</button>
        </mat-datepicker-actions>
      </mat-date-range-picker>
    </div>
    <select aria-label="快速選擇日期區間" #preset (change)="setMonths(+preset.value); preset.value = ''">
      <option value="" disabled selected>快速選擇</option>
      <option value="1">近一個月</option>
      <option value="3">近三個月</option>
      <option value="12">近一年</option>
      <option value="36">近三年</option>
      <option value="60">近五年</option>
    </select>
    @if (range().invalid && range().touched && !picker.opened) {
      <p role="alert" class="error-text">請選擇完整的起訖日期，結束日不能早於開始日。</p>
    }
  `,
  styles: [`
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px;
    }
    .dates, select {
      border-radius: 12px;
      background: var(--surface);
      min-height: 48px;
    }
    .dates { display: flex; align-items: center; padding-left: 12px; }
    .dates:focus-within { box-shadow: inset 0 0 0 2px var(--link); }
    .icon-action, select { color: var(--link); }
    mat-date-range-input { min-width: 0; }
    input { font-size: inherit; }
    select { padding-inline: 8px 4px; font-size: .9rem; }
    p { grid-column: 1 / -1; }
    @media (max-width: 400px) {
      .dates { font-size: .9375rem; }
    }
    @media (max-width: 364px) {
      :host { gap: 5px; }
      .dates, select { font-size: .8125rem; padding-left: 6px; }
      .icon-action { width: 36px; }
    }
  `],
})
export class DateRange {
  readonly range = input.required<ReturnType<typeof ledgerRange>>();
  readonly applied = output<void>();
  confirm = false;

  setMonths(months: number) {
    const end = dayjs().startOf('day');
    this.range().setValue({ start: end.subtract(months, 'month').toDate(), end: end.toDate() });
    this.apply();
  }

  onClose() {
    if (!this.confirm) return;
    this.confirm = false;
    this.apply();
  }

  apply() {
    if (this.range().valid) this.applied.emit();
    else this.range().markAllAsTouched();
  }
}
