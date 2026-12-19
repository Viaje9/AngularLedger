import { Component, inject, Input, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedModule } from '../shared/shared.module';
import { createRecurringPlan, decideRecurring } from '../api/generated';
import { type Kind, type Occurrence, minorUnits } from './schedule';

export function repeatDraft(kind: Kind) {
  const route = inject(ActivatedRoute).snapshot;
  return new RepeatDraft(kind, route.data['pending'], route.queryParams, inject(Router));
}

export class RepeatDraft {
  mode: '固定金額' | '浮動金額' | '分期付款' | '不重複';
  start?: string;
  terms = 12;
  auto = false;
  error = '';
  busy = false;
  readonly today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  private requestId?: string;

  constructor(
    public kind: Kind,
    public pending: Occurrence | undefined,
    private query: Record<string, string>,
    private router: Router,
  ) {
    this.mode = !query['id'] && query['repeat'] === '1' ? '固定金額' : '不重複';
  }

  get label() {
    if (this.busy) return '處理中';
    if (this.pending) return this.kind === 'expense' ? '確認支出' : '確認收入';
    return this.mode === '不重複' ? '儲存' : '建立';
  }

  get optionalPrice() {
    return !this.pending && this.mode === '浮動金額';
  }

  back() {
    const { inbox, from, date, repeat } = this.query;
    if (this.pending && inbox) {
      return this.router.navigate(['/pending'], { queryParams: { filter: inbox, from }, replaceUrl: true });
    }
    const path =
      repeat === '1' || from === 'recurring'
        ? '/recurring'
        : this.kind === 'expense'
          ? '/expenseOverview'
          : '/incomeOverview';
    return this.router.navigate([path], { queryParams: { date }, replaceUrl: true });
  }

  async skip() {
    if (!this.pending || this.busy) return;
    this.busy = true;
    try {
      await decideRecurring({ body: { action: 'skip', ids: [this.pending.id] }, throwOnError: true });
      await this.back();
    } catch {
      this.error = '無法略過，請回到清單確認最新狀態。';
    } finally {
      this.busy = false;
    }
  }

  async save(price: number, tagId: string, name: string, date: string,
    bankId: string | null = this.pending?.bankId ?? null, source = this.pending?.source ?? '') {
    if (this.busy) return;
    this.error = '';
    const amountMinor = minorUnits(price ?? 0);
    if (amountMinor === null || (!amountMinor && !this.optionalPrice)) {
      this.error = '請輸入有效金額，最多兩位小數。';
      return;
    }
    this.busy = true;
    try {
      if (this.pending) {
        await decideRecurring({
          body: {
            ids: [this.pending.id], action: 'confirm', amountMinor, tagId, bankId, source,
            expectedBankIds: [this.pending.bankId],
          },
          throwOnError: true,
        });
        await this.back();
        return;
      }
      const mode = this.mode === '分期付款' ? 'installment' : this.mode === '浮動金額' ? 'variable' : 'fixed';
      const terms = mode === 'installment' ? this.terms : 0;
      if (
        mode === 'installment' &&
        (!Number.isInteger(terms) || terms < 2 || terms > 120 || !Number.isInteger(price) || price < terms)
      ) {
        this.error = '請輸入 2 至 120 期，總額須為整數且每期至少 1 元。';
        return;
      }
      const start = this.start ?? date;
      if (start < '2000-01-01' || start > '2099-12-31' || !name || name.length > 120) {
        this.error = '請確認首次記帳日，名稱最多 120 字。';
        return;
      }
      this.requestId ??= crypto.randomUUID();
      await createRecurringPlan({
        body: {
          requestId: this.requestId,
          kind: this.kind,
          tagId,
          name,
          start,
          amountMinor,
          mode,
          terms,
          bankId,
          source,
          auto: !bankId && mode !== 'variable' && this.auto,
        },
        throwOnError: true,
      });
      await this.router.navigate(['/recurring'], { queryParams: { date: start }, replaceUrl: true });
    } catch {
      this.error = this.pending
        ? '確認失敗，請回清單重新核對帳戶、分類與處理狀態。'
        : '未能確認建立結果，請檢查分類、日期與定期清單後重試。';
    } finally {
      this.busy = false;
    }
  }
}

@Component({
  selector: 'app-repeat',
  imports: [SharedModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './repeat.html',
})
export class RepeatComponent {
  @Input({ required: true }) draft!: RepeatDraft;
  @Input() bankId: string | null = null;
  @Input() price = 0;
  @Input() date!: Date;
  get each() {
    return Math.floor(this.price / this.draft.terms);
  }
}
