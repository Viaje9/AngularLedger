import { CommonModule } from '@angular/common';
import { Component, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { TransactionType } from '@src/app/core/models/transaction-type.model';
import { AddTagStatus, AddTagStatusEnum } from './add-tag.model';

@Component({
    selector: 'app-add-tag',
    imports: [
        CommonModule,
        RouterModule,
        FormsModule
    ],
    templateUrl: './add-tag.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './add-tag.component.css'
})
export class AddTagComponent implements OnInit {

  selectedTag = ''
  tagname = ''
  lastSort = 0
  docId = ''
  transactionType!: TransactionType
  tagStatus!: AddTagStatus

  tagList = [
    'fas fa-bread-slice',
    'fas fa-tshirt',
    'fas fa-candy-cane',
    'fas fa-bus',
    'fas fa-shopping-cart',
    'fas fa-coffee',
    'fas fa-headphones',
    'fas fa-utensils',
    'fas fa-book',
    'fas fa-hospital',
    'fas fa-tag',
    'fas fa-phone',
    'fas fa-user',
    'fas fa-home',
    'fas fa-hamburger',
    'far fa-credit-card',
    'fas fa-gift',
    'fas fa-hand-holding-heart',
    'fas fa-landmark',
    'fas fa-comment-dollar',
    'fas fa-wine-glass-alt',
    'fas fa-store',
  ]


  constructor(
    private router: Router,
    private loaderService: LoaderService,
    private route: ActivatedRoute,
    private ledgerService: LedgerService,
    private modalService: ModalService,
  ) {
    const initData = this.route.snapshot.data['data']
    this.tagStatus = initData.tagStatus
    if (initData.tagStatus === AddTagStatusEnum.Edit) {
      this.docId = initData.docId
      this.lastSort = initData.lastSort
      this.transactionType = initData.transactionType
      this.selectedTag = initData.selectedTag
      this.tagname = initData.tagName
    } else if (initData.tagStatus === AddTagStatusEnum.Add) {
      this.transactionType = initData.transactionType
      this.lastSort = initData.lastSort
    } else {
      this.router.navigateByUrl('/setting/tagsManage');
    }
  }


  ngOnInit(): void { }

  onClickTag(tag: string) {
    if (this.selectedTag === tag) {
      this.selectedTag = '';
      return
    }
    this.selectedTag = tag;
  }

  onClickAddTag() {
    const tagName = this.tagname.trim()
    if (!tagName || !this.selectedTag) {
      alert('Tag name is empty')
      return
    }
    if (!this.selectedTag) {
      alert('Tag icon is empty')
      return
    }
    this.addTag(tagName, this.selectedTag)
  }

  async addTag(tagName: string, tagIconName: string) {
    this.loaderService.start()

    if (this.tagStatus === AddTagStatusEnum.Add) {
      try {
        await this.ledgerService.addTagDoc({
        tagName,
        tagIconName,
        sort: this.lastSort,
        transactionType: this.transactionType
        })
        this.router.navigateByUrl('/setting/tagsManage', {
          state: {
            transactionType: this.transactionType
          }
        })
      } catch {
        alert('新增標籤失敗')
      } finally {
        this.loaderService.stop()
      }

    } else if (this.tagStatus === AddTagStatusEnum.Edit) {
      try {
        await this.ledgerService.updateTagDoc(this.docId, tagIconName, tagName)
          this.router.navigateByUrl('/setting/tagsManage', {
            state: {
              transactionType: this.transactionType
            }
          })
      } catch {
        alert('修改標籤失敗')
      } finally {
        this.loaderService.stop()
      }
    } else {
      this.loaderService.stop()
    }
  }

  onClickRemoveTag() {
    if (this.tagStatus !== AddTagStatusEnum.Edit) return
    this.modalService.openConfirm({
      content: '封存後不會刪除舊記帳，確定封存這個標籤嗎？',
      onOk: () => { void this.archiveTag() },
    })
  }

  private async archiveTag() {
    if (this.tagStatus === AddTagStatusEnum.Add) {
      return
    } else if (this.tagStatus === AddTagStatusEnum.Edit) {
      this.loaderService.start()
      await this.ledgerService.removeTagDoc(this.docId).then(() => {
        this.router.navigateByUrl('/setting/tagsManage', {
          state: {
            transactionType: this.transactionType
          }
        });
      }).catch(error => {
        alert('封存標籤失敗');
      }).finally(() => this.loaderService.stop())
    }
  }
}
