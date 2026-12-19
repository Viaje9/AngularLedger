import { Schedule } from '@src/app/recurring/schedule';
import { Component, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { SharedModule } from '@src/app/shared/shared.module';
import { TransactionType } from '@src/app/core/models/transaction-type.model';
import { TransactionTypeEnum } from '@src/app/core/enums/transaction-type.enum';
import { ActivatedRoute, Router } from '@angular/router';
import { EditIncomeInitData, StatusEnum } from '../add-income/add-income.model';
import { LoaderService } from '@src/app/core/services/loader.service';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LedgerItem } from '@src/app/core/models/ledger-item.model';
import dayjs from 'dayjs/esm';
import { AngularMaterialDatepickerModule } from '@src/app/shared/angular-material-datepicker.module';
import { ModalService } from '@src/app/core/services/modal.service';
import { isValidDate } from '@src/app/utils/validator';
import { PreferencesService } from '@src/app/core/services/preferences.service';

@Component({
    selector: 'app-income-overview',
    imports: [
        SharedModule,
        AngularMaterialDatepickerModule,
    ],
    templateUrl: './income-overview.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './income-overview.component.css'
})
export class IncomeOverviewComponent implements OnInit {
  readonly schedule = new Schedule();

  get TransactionTypeEnum() {
    return TransactionTypeEnum
  }

  transactionType: TransactionType = this.TransactionTypeEnum.Income

  currentDate = new Date()

  ledgerItems: LedgerItem[] = []
  private listRequestId = 0

  showBudget = false
  currentRangeBudget = 0
  startDate = ''
  endDate = ''

  constructor(
    private router: Router,
    private loaderService: LoaderService,
    private ledgerService: LedgerService,
    private modalService: ModalService,
    private activatedRoute: ActivatedRoute,
    private preferences: PreferencesService,
  ) {
    const dateString = this.activatedRoute.snapshot.queryParams['date']
    if (isValidDate(dateString)) {
      this.currentDate = dayjs(dateString, 'YYYY-MM-DD').toDate()
    }

    this.currentDate.setHours(0, 0, 0, 0);

  }

  async refreshSchedule() {
    if (await this.schedule.load()) {
      this.getIncomeList();
    }
  }

  async ngOnInit() {
    void this.refreshSchedule();
    this.getIncomeList()
    try {
      this.showBudget = (await this.preferences.getBudget())?.showBudget ?? false
    } catch {
      this.showBudget = false
    }
  }

  onSwipeLeft() {
    const copyData = structuredClone(this.currentDate)
    copyData.setDate(this.currentDate.getDate() + 1)
    this.currentDate = copyData
    this.onDateChange()

  }
  onSwipeRight() {
    const copyData = structuredClone(this.currentDate)
    copyData.setDate(this.currentDate.getDate() - 1)
    this.currentDate = copyData
    this.onDateChange()
  }

  onDateChange() {
    this.getIncomeList()
  }

  formateDate(date: Date) {
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
  }

  onClickAdd() {
    this.router.navigate(['/addIncome'], {
      state: {
        incomeStatus: StatusEnum.Add,
        date: this.currentDate
      },
      queryParams: { date: dayjs(this.currentDate).format('YYYY-MM-DD') }
    })
  }

  getIncomeList() {
    const requestId = ++this.listRequestId
    this.loaderService.start()
    this.ledgerService.getTodayIncomeList(this.currentDate).then((incomeList) => {
      if (requestId === this.listRequestId) {
        this.ledgerItems = incomeList
        this.ledgerService.prefetchTagList(TransactionTypeEnum.Income)
      }
    }).catch(() => {
      this.modalService.openConfirm({ content: '載入收入失敗', showCancelBtn: false })
    }).finally(() => {
      this.loaderService.stop()
    })
  }

  totalAmount() {
    return this.ledgerItems.reduce((acc, item) => acc + parseFloat(item.price), 0)
  }

  goToEditTag(item: LedgerItem) {
    const stateData: EditIncomeInitData = {
      incomeStatus: StatusEnum.Edit,
      docId: item.id,
      bankId: item.bankId ?? null,
      source: item.source ?? '',
      date: item.date,
      price: item.price,
      tagId: item.tagId,
      description: item.description

    }
    this.router.navigate(['/addIncome'], {
      state: stateData,
      queryParams: { id: item.id },
    })
  }

  goToExpense() {
    this.router.navigate(['/expenseOverview'], {
      queryParams: {
        date: dayjs(this.currentDate).format('YYYY-MM-DD')
      }
    })
  }

  onClickStatistics() {
    if (this.showBudget) {
      this.router.navigate(['/search/statisticsCharts'], {
        state: {
          date: this.currentDate
        }
      })
    } else {
      this.modalService.openConfirm({
        title: "通知",
        content: "請先設定預算週期，再查看統計圖表",
        okText: '確認',
        outsideClose: false,
        onOk: () => {
          this.router.navigate(['/setting/budget'], {
            state: {
              date: this.currentDate
            }
          })
        }
      });
    }

  }
}
