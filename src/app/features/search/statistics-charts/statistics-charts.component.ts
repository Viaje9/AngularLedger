import { ChangeDetectionStrategy, Component, type OnInit, TemplateRef, viewChild } from '@angular/core';
import type { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import dayjs from 'dayjs/esm';
import type { ModalComponent } from '@src/app/core/components/modal/modal.component';
import type { LedgerItem } from '@src/app/core/models/ledger-item.model';
import type { PieChartItem } from '@src/app/core/models/pie-chart-item.model';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { categoryColor, PieChartComponent } from '@src/app/shared/components/pie-chart/pie-chart.component';
import { SharedModule } from '@src/app/shared/shared.module';
import { DateRange, ledgerRange } from '../date-range';
import { ExpenseResults } from '../expense-results';
import { DateTabsEnum, type DateTabsType } from './statistics-charts.component.enum';
import { groupExpenses, type RangeGroupItem } from './statistics-charts.component.model';

@Component({
  selector: 'app-statistics-charts',
  imports: [SharedModule, DateRange, PieChartComponent, ExpenseResults],
  templateUrl: './statistics-charts.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './statistics-charts.component.css',
})
export class StatisticsChartsComponent implements OnInit {
  readonly groupItemsRef = viewChild.required<TemplateRef<unknown>>('groupItemsRef');
  readonly range = ledgerRange();
  readonly tabs = DateTabsEnum;
  readonly color = categoryColor;
  dateTab: DateTabsType = DateTabsEnum.Range_TAB;
  rangeList: RangeGroupItem[] = [];
  pieChartItems: PieChartItem[] = [];
  groupItems: LedgerItem[] = [];
  cycleDay = 0;
  loading = true;
  failed = false;
  private rangeRequestId = 0;
  private dialogRef?: MatDialogRef<ModalComponent>;
  private readonly originalDate: Date;
  private cycleDate: Date;

  constructor(
    private router: Router,
    private ledgerService: LedgerService,
    private loaderService: LoaderService,
    private modalService: ModalService,
    private preferences: PreferencesService,
  ) {
    const state = this.router.currentNavigation()?.extras.state;
    this.originalDate = state?.['date'] ?? new Date();
    this.cycleDate = state?.['cycleDate'] ?? this.originalDate;
    if (state?.['customRange']) {
      this.dateTab = DateTabsEnum.CUSTOM_TAB;
      this.range.setValue(state['customRange']);
    }
  }

  async ngOnInit() {
    try {
      this.cycleDay = (await this.preferences.getBudget())?.cycleDay ?? 0;
    } catch {
      this.cycleDay = 0;
    }
    if (this.cycleDay && this.dateTab === DateTabsEnum.Range_TAB) {
      this.showCycle();
    } else {
      this.dateTab = DateTabsEnum.CUSTOM_TAB;
      if (!this.range.valid) {
        const end = dayjs(this.originalDate);
        this.range.setValue({ start: end.subtract(1, 'month').toDate(), end: end.toDate() });
      }
      this.getRangeItems();
    }
  }

  showCycle(offset = 0) {
    if (!this.cycleDay) return;
    this.dateTab = DateTabsEnum.Range_TAB;
    const date = dayjs(this.cycleDate);
    const month = date.startOf('month').add(offset - (date.date() < this.cycleDay ? 1 : 0), 'month');
    const start = month.date(this.cycleDay);
    const end = month.add(1, 'month').date(this.cycleDay).subtract(1, 'day');
    this.cycleDate = start.toDate();
    this.range.setValue({ start: start.toDate(), end: end.toDate() });
    this.getRangeItems();
  }

  getRangeItems() {
    const { start, end } = this.range.getRawValue();
    if (!start || !end || !this.range.valid) return;
    const requestId = ++this.rangeRequestId;
    this.failed = false;
    this.loading = true;
    this.loaderService.start();
    this.ledgerService.getRangeItems(start, end).then(list => {
      if (requestId !== this.rangeRequestId) return;
      this.rangeList = groupExpenses(list);
      this.pieChartItems = this.rangeList.map(group => ({
        id: group.tagId, label: group.tagName, value: group.price,
      }));
    }).catch(() => {
      if (requestId === this.rangeRequestId) this.failed = true;
    }).finally(() => {
      if (requestId === this.rangeRequestId) this.loading = false;
      this.loaderService.stop();
    });
  }

  async openGroup(group: RangeGroupItem) {
    this.groupItems = group.items;
    this.dialogRef = await this.modalService.openConfirm({
      title: group.tagName + ' · ' + group.items.length + ' 筆',
      okText: '關閉',
      showCancelBtn: false,
      outsideClose: true,
      fullScreen: true,
      contentTemplateRef: this.groupItemsRef(),
    });
  }

  goToExpenseDate(date: Date) {
    this.dialogRef?.close();
    void this.router.navigate(['/expenseOverview'], { queryParams: { date: dayjs(date).format('YYYY-MM-DD') } });
  }

  goToSearchLedger() {
    const { start, end } = this.range.getRawValue();
    if (!start || !end || !this.range.valid) return;
    void this.router.navigate(['/search/searchLedger'], {
      queryParams: {
        startDate: dayjs(start).format('YYYY-MM-DD'), endDate: dayjs(end).format('YYYY-MM-DD'),
      },
      state: {
        statistics: {
          date: this.originalDate,
          cycleDate: this.cycleDate,
          customRange: this.dateTab === DateTabsEnum.CUSTOM_TAB ? { start, end } : null,
        },
      },
    });
  }
}
