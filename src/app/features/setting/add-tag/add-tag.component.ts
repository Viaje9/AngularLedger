import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { LedgerService } from '@src/app/core/services/ledger.service';
import type { TransactionType } from '@src/app/core/models/transaction-type.model';
import { SharedModule } from '@src/app/shared/shared.module';
import { type AddTagInitDataType, AddTagStatusEnum } from './add-tag.model';

@Component({
  selector: 'app-add-tag',
  imports: [SharedModule],
  templateUrl: './add-tag.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './add-tag.component.css',
})
export class AddTagComponent {
  selectedTag = '';
  tagname = '';
  docId = '';
  transactionType: TransactionType = 'expense';
  error = '';
  private lastSort = 0;

  readonly icons = [
    ['fas fa-bread-slice', '麵包'], ['fas fa-tshirt', '衣服'], ['fas fa-candy-cane', '糖果'],
    ['fas fa-bus', '公車'], ['fas fa-shopping-cart', '購物車'], ['fas fa-coffee', '咖啡'],
    ['fas fa-headphones', '耳機'], ['fas fa-utensils', '餐具'], ['fas fa-book', '書籍'],
    ['fas fa-hospital', '醫院'], ['fas fa-tag', '標籤'], ['fas fa-phone', '電話'],
    ['fas fa-user', '個人'], ['fas fa-home', '房屋'], ['fas fa-hamburger', '漢堡'],
    ['far fa-credit-card', '信用卡'], ['fas fa-gift', '禮物'], ['fas fa-hand-holding-heart', '愛心'],
    ['fas fa-landmark', '銀行'], ['fas fa-comment-dollar', '金錢'], ['fas fa-wine-glass-alt', '酒杯'],
    ['fas fa-store', '商店'],
  ];

  constructor(
    private router: Router,
    private loader: LoaderService,
    route: ActivatedRoute,
    private ledger: LedgerService,
    private modal: ModalService,
  ) {
    const data: AddTagInitDataType = route.snapshot.data['data'];
    if (!data) {
      this.back();
      return;
    }
    this.transactionType = data.transactionType;
    this.lastSort = data.lastSort;
    if (data.tagStatus === AddTagStatusEnum.Edit && 'docId' in data) {
      this.docId = data.docId;
      this.selectedTag = data.selectedTag;
      this.tagname = data.tagName;
      if (this.selectedTag && !this.icons.some(([icon]) => icon === this.selectedTag)) {
        this.icons.push([this.selectedTag, '原有圖示']);
      }
    }
  }

  back() {
    void this.router.navigateByUrl('/setting/tagsManage', {
      state: { transactionType: this.transactionType },
    });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.isComposing) void this.save();
  }

  async save() {
    const tagName = this.tagname.trim();
    if (!tagName || !this.selectedTag) {
      this.error = !tagName ? '請輸入類別名稱。' : '請選擇一個圖示。';
      return;
    }
    this.loader.start();
    try {
      if (this.docId) {
        await this.ledger.updateTagDoc(this.docId, this.selectedTag, tagName);
      } else {
        await this.ledger.addTagDoc({
          tagName, tagIconName: this.selectedTag, sort: this.lastSort, transactionType: this.transactionType,
        });
      }
      this.back();
    } catch {
      this.error = '無法儲存類別，請再試一次。';
    } finally {
      this.loader.stop();
    }
  }

  confirmArchive() {
    if (!this.docId) return;
    void this.modal.openConfirm({
      title: '封存類別',
      content: '封存後會保留過去的記帳紀錄。之後可在類別管理中恢復。',
      okText: '確認封存',
      destructive: true,
      onOk: () => void this.archive(),
    });
  }

  private async archive() {
    this.loader.start();
    try {
      await this.ledger.removeTagDoc(this.docId);
      this.back();
    } catch {
      this.error = '無法封存類別，請再試一次。';
    } finally {
      this.loader.stop();
    }
  }
}
