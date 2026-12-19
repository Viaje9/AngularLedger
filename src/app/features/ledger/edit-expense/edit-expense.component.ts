import { BankField } from '@src/app/shared/components/bank-field';
import { Component, type OnDestroy, ViewChild, ElementRef, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TagInfo } from '@src/app/core/models/tag.model';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { SharedModule } from '@src/app/shared/shared.module';
import { EditExpenseInitData } from './edit-expense.model';
import dayjs from 'dayjs/esm';
import { AngularMaterialDatepickerModule } from '@src/app/shared/angular-material-datepicker.module';
import { AddExpenseDraftService } from '../add-expense/add-expense-draft.service';

@Component({
    selector: 'app-edit-expense',
    imports: [
        SharedModule, BankField,
        AngularMaterialDatepickerModule
    ],
    templateUrl: './edit-expense.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './edit-expense.component.css'
})
export class EditExpenseComponent implements OnDestroy {
  @ViewChild('scrollTags') scrollTagsRef!: ElementRef;
  @ViewChild('tagGroup') tagGroupRef!: ElementRef;
  @ViewChild('priceInput') priceInput!: ElementRef;

  maxTagGroupPage = 0
  currentTagGroupPage = 0
  translateFactor = 'translate(0, 0)'
  price!: number | undefined;

  tagsGroup: TagInfo[][] = [];

  bankId: string | null = null;
  backBank = '';
  saving = false;
  selectedTagId = '';
  description = '';
  expenseDate: Date = new Date();
  private openingRemark = false;
  private docId: string;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private modalService: ModalService,
    private loaderService: LoaderService,
    private ledgerService: LedgerService,
    private draft: AddExpenseDraftService
  ) {
    this.backBank = this.route.snapshot.queryParamMap.get('backBank') ?? '';
    this.tagsGroup = this.route.snapshot.data['tagListGroup'];
    const expenseData = this.route.snapshot.data['data'] as EditExpenseInitData
    this.bankId = expenseData.bankId;
    this.docId = expenseData.docId;
    const saved = this.draft.getForEdit(this.docId);
    this.price = saved ? saved.price : parseFloat(expenseData.price);
    this.selectedTagId = saved ? saved.selectedTagId : expenseData.tagId;
    this.description = saved ? saved.description : expenseData.description;
    this.expenseDate = saved ? new Date(saved.date) : expenseData.date;
    if (saved) {
      if (saved.bankId !== undefined) this.bankId = saved.bankId;
      this.backBank = saved.backBank ?? this.backBank;
      this.currentTagGroupPage = saved.tagGroupPage;
      this.translateFactor = `translate(-${saved.tagGroupPage * 100}%, 0)`;
    }
  }
  ngOnDestroy(): void {
    if (!this.openingRemark && this.draft.getForEdit(this.docId)) this.draft.clear();
  }
  ngAfterViewInit(): void {
    const scrollWidth = this.scrollTagsRef.nativeElement.scrollWidth;
    const tagGroupWidth = this.tagGroupRef.nativeElement.scrollWidth;
    this.maxTagGroupPage = Math.ceil(scrollWidth / tagGroupWidth)

  }

  onSwipeRight(): void {
    if (this.currentTagGroupPage > 0) {
      this.currentTagGroupPage -= 1
      const translate = this.currentTagGroupPage * 100
      this.translateFactor = `translate(-${translate}%, 0)`
    }
  }

  onSwipeLeft(): void {
    if (this.currentTagGroupPage < this.maxTagGroupPage - 1) {
      this.currentTagGroupPage += 1
      const translate = this.currentTagGroupPage * 100
      this.translateFactor = `translate(-${translate}%, 0)`
    }
  }

  onTagClick(tagId: string) {
    if (this.selectedTagId === tagId) {
      this.selectedTagId = ''
    } else {
      if (!this.price?.toString()) {
        this.priceInput.nativeElement.focus()
      }
      this.selectedTagId = tagId

    }
  }

  onClickBack() {
    if (this.backBank) {
      void this.router.navigate(['/setting/banks', this.backBank]);
      return;
    }
    this.router.navigate(['/'], {
      queryParams: {
        date: dayjs(this.expenseDate).format('YYYY-MM-DD')
      }
    });
  }

  async onClickEdit() {
    if (this.saving || !this.saveCheck() || this.price === undefined) {
      return
    }

    this.saving = true;
    this.loaderService.start()
    try {
      await this.ledgerService.updateExpense({
      docId: this.route.snapshot.data['data'].docId,
      date: this.expenseDate,
      price: this.price.toString(),
      bankId: this.bankId,
      tagId: this.selectedTagId,
      description: this.description
      })
      this.onClickBack()
    } catch {
      this.showError()
    } finally {
      this.saving = false;
      this.loaderService.stop()
    }
  }

  saveCheck() {
    const checkTag = this.tagsGroup.some(tags => tags.some(tagInfo => tagInfo.id === this.selectedTagId))

    const originalPrice = Number(this.route.snapshot.data['data'].price)
    const validPrice = typeof this.price === 'number' && Number.isFinite(this.price) &&
      (this.price > 0 || (this.price === 0 && originalPrice === 0))
    if (!this.selectedTagId || !validPrice || !checkTag) {
      this.modalService.openConfirm({
        content: '請輸入金額與選擇標籤',
        okText: '確認',
        showCancelBtn: false,
        outsideClose: true,
      });
      return false
    }
    return true
  }

  onClickDescription() {
    this.draft.save({
      bankId: this.bankId, backBank: this.backBank,
      docId: this.docId,
      date: this.expenseDate.toISOString(),
      price: Number.isFinite(this.price) ? this.price : undefined,
      selectedTagId: this.selectedTagId,
      description: this.description,
      tagGroupPage: this.currentTagGroupPage,
    });
    this.openingRemark = true;
    void this.router.navigate(['/editExpense/remark'], { queryParams: { id: this.docId } });
  }

  onClickDelete() {
    this.modalService.openConfirm({
      content: '確認刪除？',
      outsideClose: true,
      onOk: () => {
        this.doDelete()
      },
    });
  }

  doDelete() {
    this.loaderService.start()
    this.ledgerService.deleteExpense(this.route.snapshot.data['data'].docId)
      .then(() => {
        this.onClickBack()
      })
      .catch(() => this.showError())
      .finally(() => this.loaderService.stop())
  }

  showError() {
    this.modalService.openConfirm({
      content: '操作失敗',
      okText: '確認',
      showCancelBtn: false,
      outsideClose: true,
    });
  }
}
