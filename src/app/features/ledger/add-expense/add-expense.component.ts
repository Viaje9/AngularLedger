import { EntryEditor } from '../entry-editor';
import { repeatDraft } from '@src/app/recurring/repeat';
import { Component, type OnInit, type OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TagInfo } from '@src/app/core/models/tag.model';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import dayjs from 'dayjs/esm';
import { isValidDate } from '@src/app/utils/validator';
import { AddExpenseDraftService } from './add-expense-draft.service';
import { TransactionTypeEnum } from '@src/app/core/enums/transaction-type.enum';

@Component({
    selector: 'app-add-expense',
    imports: [EntryEditor],
    templateUrl: './add-expense.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './add-expense.component.css'
})
export class AddExpenseComponent implements OnInit, OnDestroy {

  currentTagGroupPage = 0
  readonly repeat = repeatDraft('expense');
  price?: number;

  tagsGroup: TagInfo[][] = [];
  loadingTags = true;
  tagLoadError = false;

  bankId: string | null = null;
  backBank = '';
  saving = false;
  selectedTagId = '';
  description = '';
  date!: Date;
  private openingRemark = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private modalService: ModalService,
    private loaderService: LoaderService,
    private ledgerService: LedgerService,
    private draft: AddExpenseDraftService,
  ) {
    this.backBank = this.route.snapshot.queryParamMap.get('backBank') ?? '';
    this.bankId = this.repeat.pending ? this.repeat.pending.bankId : this.route.snapshot.queryParamMap.get('bank');
    const dateString = this.route.snapshot.queryParamMap.get('date') || ''

    if (isValidDate(dateString)) {
      this.date = dayjs(dateString, 'YYYY-MM-DD').toDate()
    } else {
      this.router.navigate(['/'])
    }
  }
  ngOnInit(): void {
    if (this.repeat.pending) {
      const p = this.repeat.pending;
      if (p.value) this.price = p.value;
      this.description = p.name;
      this.selectedTagId = p.archived ? '' : p.tagId;
    }

    void this.loadTags();
    if (this.repeat.pending || this.route.snapshot.queryParams['repeat'] === '1') return;
    const { price, description } = this.route.snapshot.queryParams;
    const priceNum = parseFloat(price)
    if (priceNum > 0) {
      this.price = priceNum
    }

    if (description) {
      this.description = description
    }

    const saved = this.draft.get(dayjs(this.date).format('YYYY-MM-DD'));
    if (saved) {
      if (saved.bankId !== undefined) this.bankId = saved.bankId;
      this.backBank = saved.backBank ?? this.backBank;
      this.price = saved.price;
      this.selectedTagId = saved.selectedTagId;
      this.description = saved.description;
      this.currentTagGroupPage = saved.tagGroupPage;
    }

  }
  ngOnDestroy(): void {
    if (!this.openingRemark) this.draft.clear();
  }
  async loadTags(): Promise<void> {
    this.loadingTags = true;
    this.tagLoadError = false;
    try {
      const tags = await this.ledgerService.getTagList(TransactionTypeEnum.Expense);
      this.tagsGroup = (tags as TagInfo[]).reduce((groups: TagInfo[][], tag, index) => {
        const page = Math.floor(index / 9);
        (groups[page] ??= []).push(tag);
        return groups;
      }, []);

      if (this.repeat.pending) {
        this.currentTagGroupPage = Math.max(0, this.tagsGroup.findIndex(page => page.some(tag => tag.id === this.selectedTagId)));
      }
      this.currentTagGroupPage = Math.min(this.currentTagGroupPage, Math.max(0, this.tagsGroup.length - 1));
    } catch {
      this.tagLoadError = true;
    } finally {
      this.loadingTags = false;
    }
  }

  onClickBack() {
    if (this.backBank) {
      void this.router.navigate(['/setting/banks', this.backBank]);
      return;
    }
    if (this.repeat.pending || this.route.snapshot.queryParams['repeat'] === '1') {
      void this.repeat.back();
      return;
    }
    this.draft.clear();
    this.router.navigate(['/'], {
      queryParams: {
        date: dayjs(this.date).format('YYYY-MM-DD')
      }
    });
  }

  async onClickSave() {
    if (this.saving || !this.saveCheck()) {
      return
    }

    if (this.repeat.pending || this.repeat.mode !== '不重複') {
      const tag = this.tagsGroup.flat().find(t => t.id === this.selectedTagId);
      if (!tag) return;
      await this.repeat.save(this.price ?? 0, tag.id, this.description.trim() || tag.tagName,
        dayjs(this.date).format('YYYY-MM-DD'), this.bankId);
      return;
    }

    if (this.price == null) return;
    this.saving = true;
    this.loaderService.start()
    try {
      await this.ledgerService.addExpense({
      date: this.date,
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

    if (!this.selectedTagId || (!this.repeat.optionalPrice && (!Number.isFinite(this.price) || (this.price ?? 0) <= 0)) || !checkTag) {
      this.modalService.openConfirm({
        content: '請輸入金額並選擇類別',
        okText: '確認',
        showCancelBtn: false,
        outsideClose: true,
      });
      return false
    }
    return true
  }

  onClickDescription() {
    const date = dayjs(this.date).format('YYYY-MM-DD');
    this.draft.save({
      bankId: this.bankId, backBank: this.backBank,
      date,
      price: this.price,
      selectedTagId: this.selectedTagId,
      description: this.description,
      tagGroupPage: this.currentTagGroupPage,
    });
    this.openingRemark = true;
    void this.router.navigate(['/addExpense/remark'], { queryParams: { date } });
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
