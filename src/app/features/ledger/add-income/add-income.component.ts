import { BankField } from '@src/app/shared/components/bank-field';
import { RepeatComponent, repeatDraft } from '@src/app/recurring/repeat';
import { Component, ElementRef, TemplateRef, ViewChild, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { TagInfo } from '@src/app/core/models/tag.model';
import { SharedModule } from '@src/app/shared/shared.module';
import { StatusEnum, StatusType } from '../add-income/add-income.model';
import { ActivatedRoute, Router } from '@angular/router';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { TransactionTypeEnum } from '@src/app/core/enums/transaction-type.enum';
import { EditIncomeInitData } from './add-income.model';
import dayjs from 'dayjs/esm';

@Component({
    selector: 'app-add-income',
    imports: [
        SharedModule, BankField, RepeatComponent,
    ],
    templateUrl: './add-income.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './add-income.component.css'
})
export class AddIncomeComponent implements OnInit {
  @ViewChild('scrollTags') scrollTagsRef!: ElementRef;
  @ViewChild('tagGroup') tagGroupRef!: ElementRef;
  @ViewChild('templateRef') templateRef!: TemplateRef<any> | undefined;
  @ViewChild('priceInput') priceInput!: ElementRef;

  get StatusEnum() {
    return StatusEnum
  }

  maxTagGroupPage = 0
  currentTagGroupPage = 0
  translateFactor = 'translate(0, 0)'
  readonly repeat = repeatDraft('income');
  price!: number;

  tagsGroup: TagInfo[][] = [];

  bankId: string | null = null;
  backBank = '';
  saving = false;
  source = '';
  selectedTagId = '';
  description = '';
  date!: Date
  incomeStatus!: StatusType;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private modalService: ModalService,
    private loaderService: LoaderService,
    private ledgerService: LedgerService
  ) {
    this.backBank = this.route.snapshot.queryParamMap.get('backBank') ?? '';
    this.bankId = this.repeat.pending ? this.repeat.pending.bankId : this.route.snapshot.queryParamMap.get('bank');
    this.tagsGroup = this.route.snapshot.data['tagListGroup'];
    this.incomeStatus = this.route.snapshot.data['data'].incomeStatus;
    if (this.incomeStatus === StatusEnum.Edit) {
      const incomeData = this.route.snapshot.data['data'] as EditIncomeInitData
      this.bankId = incomeData.bankId;
      this.source = incomeData.source;
      this.price = parseFloat(incomeData.price)
      this.selectedTagId = incomeData.tagId
      this.description = incomeData.description
      this.date = incomeData.date
    } else if (this.incomeStatus === StatusEnum.Add) {
      this.date = this.route.snapshot.data['data'].date
    }
  }

  ngOnInit(): void {
    if (this.repeat.pending) {
      const p = this.repeat.pending;
      this.source = p.source;
      if (p.value) this.price = p.value;
      this.description = p.name;
      this.selectedTagId = p.archived ? '' : p.tagId;
      this.currentTagGroupPage = Math.max(0,this.tagsGroup.findIndex(page => page.some(tag => tag.id === this.selectedTagId)));
      this.translateFactor = `translate(-${this.currentTagGroupPage * 100}%, 0)`;
    }
  }

  ngAfterViewInit(): void {

    if (!this.tagGroupRef) return;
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
      this.priceInput.nativeElement.focus()
      this.selectedTagId = tagId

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
    this.router.navigate(['/incomeOverview'], {
      queryParams: { date: dayjs(this.date).format('YYYY-MM-DD') },
    });
  }

  async onClickSave() {

    if (this.saving || !this.saveCheck()) {
      return
    }

    if (this.repeat.pending || this.repeat.mode !== '不重複') {
      const tag = this.tagsGroup.flat().find(t => t.id === this.selectedTagId);
      if (!tag) return;
      await this.repeat.save(this.price, tag.id, this.description.trim() || tag.tagName,
        dayjs(this.date).format('YYYY-MM-DD'), this.bankId, this.source);
      return;
    }

    this.saving = true;
    this.loaderService.start()
    try {
      await this.ledgerService.addIncome({
      date: this.date,
      price: this.price.toString(),
      bankId: this.bankId, source: this.source,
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

  async onClickEdit() {
    if (this.saving || !this.saveCheck()) {
      return
    }

    this.saving = true;
    this.loaderService.start()
    try {
      await this.ledgerService.updateIncome({
      docId: this.route.snapshot.data['data'].docId,
      date: this.date,
      price: this.price.toString(),
      bankId: this.bankId, source: this.source,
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
    const originalPrice = Number(this.route.snapshot.data['data']?.price)
    const validPrice = this.repeat.optionalPrice || Number.isFinite(this.price) &&
      (this.price > 0 || (this.incomeStatus === StatusEnum.Edit && this.price === 0 && originalPrice === 0))
    if (!this.selectedTagId || !validPrice) {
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
    this.modalService.openConfirm({
      title: "備註",
      okText: '確認',
      showCancelBtn: false,
      outsideClose: true,
      contentTemplateRef: this.templateRef
    });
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
    this.ledgerService.deleteIncome(this.route.snapshot.data['data'].docId)
      .then(() => this.onClickBack())
      .catch(() => this.showError())
      .finally(() => this.loaderService.stop())
  }

  showError() {
    this.modalService.openConfirm({
      content: '操作失敗', showCancelBtn: false, outsideClose: true,
    })
  }

}
