import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { Component, ElementRef, type AfterViewInit, type OnDestroy, type OnInit, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { SharedModule } from '@src/app/shared/shared.module';
import { isValidDate } from '@src/app/utils/validator';
import dayjs from 'dayjs/esm';
import { AddExpenseDraftService } from './add-expense-draft.service';

interface DescriptionOption {
  id: string;
  description: string;
}

@Component({
  selector: 'app-add-expense-remark',
  imports: [SharedModule, ScrollingModule],
  templateUrl: './add-expense-remark.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './add-expense-remark.component.css',
})
export class AddExpenseRemarkComponent implements OnInit, AfterViewInit, OnDestroy {
  private page = viewChild<ElementRef<HTMLElement>>('remarkPage');
  private input = viewChild<ElementRef<HTMLInputElement>>('descriptionInput');
  private optionsViewport = viewChild(CdkVirtualScrollViewport);
  private date = '';
  private editId: string | null;
  private resizeFrame = 0;

  description = '';
  options: DescriptionOption[] = [];
  filteredOptions: DescriptionOption[] = [];
  loading = true;
  loadFailed = false;
  submitting = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private draft: AddExpenseDraftService,
    private preferences: PreferencesService,
    private snackBar: MatSnackBar,
  ) {
    this.date = this.route.snapshot.queryParamMap.get('date') ?? '';
    this.editId = this.route.snapshot.data['editingExpense']
      ? this.route.snapshot.queryParamMap.get('id') ?? ''
      : null;
  }

  ngOnInit(): void {
    const saved = this.editId === null ? this.draft.get(this.date) : this.draft.getForEdit(this.editId);
    if (!saved) {
      if (this.editId !== null) {
        this.back(true);
        return;
      }
      void this.router.navigate(['/addExpense'], {
        queryParams: { date: isValidDate(this.date) ? this.date : dayjs().format('YYYY-MM-DD') },
        replaceUrl: true,
      });
      return;
    }
    this.description = saved.description;

    const cached = this.preferences.cachedDescriptions();
    if (cached !== null) this.setOptions(cached);
    if (!this.preferences.shouldRefreshDescriptions()) {
      this.loading = false;
      return;
    }
    this.preferences.refreshDescriptions()
      .then(items => this.setOptions(items))
      .catch(() => {
        this.loadFailed = !cached?.length;
        if (this.loadFailed) this.snackBar.open('載入常用備註失敗', '', { duration: 3000 });
      })
      .finally(() => { this.loading = false; });
  }

  ngAfterViewInit(): void {
    this.updateVisibleViewport();
    window.visualViewport?.addEventListener('resize', this.scheduleViewportUpdate);
    window.visualViewport?.addEventListener('scroll', this.scheduleViewportUpdate);
    window.addEventListener('resize', this.scheduleViewportUpdate);
    this.input()?.nativeElement.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    window.visualViewport?.removeEventListener('resize', this.scheduleViewportUpdate);
    window.visualViewport?.removeEventListener('scroll', this.scheduleViewportUpdate);
    window.removeEventListener('resize', this.scheduleViewportUpdate);
    cancelAnimationFrame(this.resizeFrame);
  }

  private scheduleViewportUpdate = (): void => {
    cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = requestAnimationFrame(() => this.updateVisibleViewport());
  };

  private updateVisibleViewport(): void {
    const page = this.page()?.nativeElement;
    if (!page) return;
    const viewport = window.visualViewport;
    // iOS 鍵盤已覆蓋底部安全區。扣掉縮放影響，避免自動聚焦或縮放時也移除留白。
    const layoutHeight = Math.max(window.innerHeight, document.documentElement.clientHeight);
    const keyboardOpen = !!viewport && layoutHeight - viewport.height * viewport.scale > 100;
    page.classList.toggle('keyboard-open', keyboardOpen);
    page.style.top = `${viewport?.offsetTop ?? 0}px`;
    page.style.left = `${viewport?.offsetLeft ?? 0}px`;
    page.style.width = `${viewport?.width ?? window.innerWidth}px`;
    page.style.height = `${viewport?.height ?? window.innerHeight}px`;
    this.optionsViewport()?.checkViewportSize();
  }

  private setOptions(items: DescriptionOption[]): void {
    this.options = items.map(item => ({ id: item.id, description: item.description }));
    this.filterOptions();
  }

  filterOptions(): void {
    const query = this.description.trim().toLocaleLowerCase();
    this.filteredOptions = this.options.filter(item =>
      item.description.toLocaleLowerCase().includes(query));
  }

  selectOption(description: string): void {
    this.description = description;
    this.filterOptions();
    this.input()?.nativeElement.focus({ preventScroll: true });
  }

  trackOption(_index: number, item: DescriptionOption): string {
    return item.id;
  }

  async removeOption(id: string): Promise<void> {
    try {
      await this.preferences.removeDescription(id);
      this.options = this.options.filter(item => item.id !== id);
      this.filterOptions();
    } catch {
      this.snackBar.open('刪除常用備註失敗', '', { duration: 3000 });
    }
  }

  back(replaceUrl = false): void {
    if (this.editId !== null) {
      void this.router.navigate([this.editId ? '/editExpense' : '/'], {
        queryParams: this.editId ? { id: this.editId } : undefined,
        replaceUrl,
      });
      return;
    }
    void this.router.navigate(['/addExpense'], { queryParams: { date: this.date }, replaceUrl });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.isComposing) void this.done();
  }

  async done(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    const value = this.description.trim();
    if (value && !this.options.some(item => item.description === value)) {
      try {
        await this.preferences.addDescription(value);
      } catch {
        this.snackBar.open('常用備註未儲存，這筆記帳仍可使用備註', '', { duration: 3000 });
      }
    }
    this.draft.setDescription(this.description);
    this.back();
  }
}
