import { ChangeDetectionStrategy, Component, type OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { LedgerItem } from '@src/app/core/models/ledger-item.model';
import type { TagInfo } from '@src/app/core/models/tag.model';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { SharedModule } from '@src/app/shared/shared.module';
import { isValidDate } from '@src/app/utils/validator';
import dayjs from 'dayjs/esm';
import { DateRange, ledgerRange } from '../date-range';
import { ExpenseResults } from '../expense-results';

@Component({
  selector: 'app-search-ledger',
  imports: [SharedModule, DateRange, ExpenseResults],
  templateUrl: './search-ledger.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './search-ledger.component.scss',
})
export class SearchLedgerComponent implements OnInit {
  readonly range = ledgerRange();
  rangeList: LedgerItem[] = [];
  tagList: TagInfo[] = [];
  selectedTagId = '';
  selectedSortOption = 'dateDesc';
  searchText = '';
  failed = false;
  loading = false;
  private rawRangeList: LedgerItem[] = [];
  private rangeRequestId = 0;
  private readonly statistics?: Record<string, unknown>;

  constructor(
    private router: Router,
    private loaderService: LoaderService,
    private ledgerService: LedgerService,
    route: ActivatedRoute,
  ) {
    this.statistics = router.currentNavigation()?.extras.state?.['statistics'];
    const { startDate, endDate } = route.snapshot.queryParams;
    const end = isValidDate(endDate) ? dayjs(endDate) : dayjs().startOf('day');
    const start = isValidDate(startDate) ? dayjs(startDate) : end.subtract(1, 'month');
    this.range.setValue({ start: start.toDate(), end: end.toDate() });
  }

  ngOnInit() {
    this.getRangeItems();
  }

  back() {
    void this.router.navigateByUrl(this.statistics ? '/search/statisticsCharts' : '/', {
      state: this.statistics,
    });
  }

  getRangeItems() {
    const { start, end } = this.range.getRawValue();
    if (!start || !end || this.range.invalid) return;
    const requestId = ++this.rangeRequestId;
    this.failed = false;
    this.loading = true;
    this.loaderService.start();
    this.ledgerService.getRangeItems(start, end).then(list => {
      if (requestId !== this.rangeRequestId) return;
      this.rawRangeList = list;
      const tags = new Map(list.map(item => [item.tagId, item.tagInfo]));
      this.tagList = [...tags.values()];
      if (!tags.has(this.selectedTagId)) this.selectedTagId = '';
      this.applySortAndFilter();
    }).catch(() => {
      if (requestId === this.rangeRequestId) this.failed = true;
    }).finally(() => {
      if (requestId === this.rangeRequestId) this.loading = false;
      this.loaderService.stop();
    });
  }

  applySortAndFilter() {
    const query = this.searchText.trim().toLocaleLowerCase();
    const rows = this.rawRangeList.filter(item =>
      (!this.selectedTagId || item.tagId === this.selectedTagId) &&
      (!query || item.description.toLocaleLowerCase().includes(query)));
    switch (this.selectedSortOption) {
      case 'dateDesc': rows.sort((a, b) => b.date.getTime() - a.date.getTime()); break;
      case 'dateAsc': rows.sort((a, b) => a.date.getTime() - b.date.getTime()); break;
      case 'priceDesc': rows.sort((a, b) => Number(b.price) - Number(a.price)); break;
      case 'priceAsc': rows.sort((a, b) => Number(a.price) - Number(b.price)); break;
    }
    this.rangeList = rows;
  }

  goToExpenseDate(date: Date) {
    void this.router.navigate(['/expenseOverview'], { queryParams: { date: dayjs(date).format('YYYY-MM-DD') } });
  }
}
