import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Router } from '@angular/router';
import { SharedModule } from '@src/app/shared/shared.module';
import { LoaderService } from '@src/app/core/services/loader.service';
import { LedgerService } from '@src/app/core/services/ledger.service';
import type { TagInfo } from '@src/app/core/models/tag.model';
import type { TransactionType } from '@src/app/core/models/transaction-type.model';

@Component({
  selector: 'app-tags-manage',
  imports: [SharedModule, CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './tags-manage.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './tags-manage.component.css',
})
export class TagsManageComponent {
  transactionType: TransactionType = 'expense';
  tagList: TagInfo[] = [];
  archivedTagList: TagInfo[] = [];
  showArchived = false;
  sorting = false;
  error = '';
  loading = false;
  private original: TagInfo[] = [];

  constructor(
    private router: Router,
    private loader: LoaderService,
    private ledger: LedgerService,
  ) {
    const type = router.currentNavigation()?.extras.state?.['transactionType'];
    void this.load(type === 'income' ? 'income' : 'expense');
  }

  async load(type: TransactionType) {
    if (this.sorting || this.loading) return;
    this.transactionType = type;
    this.showArchived = false;
    this.error = '';
    this.loading = true;
    this.loader.start();
    try {
      const data = await this.ledger.getTagList(type, true);
      this.tagList = data.filter(tag => tag.archivedAtMs == null);
      this.archivedTagList = data.filter(tag => tag.archivedAtMs != null);
    } catch {
      this.tagList = [];
      this.archivedTagList = [];
      this.error = '無法載入類別，請再試一次。';
    } finally {
      this.loading = false;
      this.loader.stop();
    }
  }

  async restoreTag(id: string) {
    this.loader.start();
    try {
      await this.ledger.restoreTagDoc(id);
      await this.load(this.transactionType);
    } catch {
      this.error = '無法恢復類別，請再試一次。';
    } finally {
      this.loader.stop();
    }
  }

  editTag(id?: string) {
    void this.router.navigate(['/setting/addTag'], {
      queryParams: id ? { id } : { kind: this.transactionType },
      state: { transactionType: this.transactionType },
    });
  }

  startSorting() {
    this.showArchived = false;
    this.original = this.tagList;
    this.sorting = true;
    this.error = '';
  }

  cancelSorting() {
    this.tagList = this.original;
    this.original = [];
    this.sorting = false;
    this.error = '';
  }

  move(from: number, to: number) {
    if (!this.sorting || from === to || to < 0 || to >= this.tagList.length) return;
    const next = [...this.tagList];
    moveItemInArray(next, from, to);
    this.tagList = next.map((tag, sort) => ({ ...tag, sort }));
  }

  async saveOrder() {
    this.loader.start();
    try {
      await this.ledger.updateTagsSort(this.tagList);
      this.original = [];
      this.sorting = false;
    } catch {
      this.error = '無法儲存排序，請再試一次。';
    } finally {
      this.loader.stop();
    }
  }
}
