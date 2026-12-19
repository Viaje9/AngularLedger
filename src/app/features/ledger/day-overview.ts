import { ChangeDetectionStrategy, Component, effect, ElementRef, input, output, viewChild } from '@angular/core';
import type { LedgerItem } from '../../core/models/ledger-item.model';
import type { Kind, Schedule } from '../../recurring/schedule';
import { AngularMaterialDatepickerModule } from '../../shared/angular-material-datepicker.module';
import { SharedModule } from '../../shared/shared.module';

@Component({
  selector: 'app-day-overview',
  imports: [SharedModule, AngularMaterialDatepickerModule],
  templateUrl: './day-overview.html',
  styleUrls: ['./day-overview.css', './day-menu.css'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class DayOverview {
  readonly kind = input.required<Kind>();
  readonly date = input.required<Date>();
  readonly entries = input.required<LedgerItem[]>();
  readonly schedule = input.required<Schedule>();
  readonly total = input.required<number>();
  readonly remaining = input<number | null>(null);
  readonly selectDate = output<Date>();
  readonly previous = output<void>();
  readonly next = output<void>();
  readonly add = output<void>();
  readonly edit = output<LedgerItem>();
  readonly retry = output<void>();
  readonly changeKind = output<void>();
  readonly statistics = output<void>();
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    effect(() => {
      this.date();
      const list = this.list()?.nativeElement;
      if (list) list.scrollTop = 0;
    });
  }
}
