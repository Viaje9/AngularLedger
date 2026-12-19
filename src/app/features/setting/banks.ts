import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  createBank,
  deleteBank,
  getBankHistory,
  listBanks,
  recordAdjustment,
  recordTransfer,
  renameBank,
  type Bank,
  type BankMovement,
  type MovementKind,
} from '../../api/generated';
import { SharedModule } from '../../shared/shared.module';

const labels = { expense: '支出', income: '收入', transfer: '轉帳', adjust: '調整' };
const colors = ['#00877a', '#009768', '#ca3544', '#186aba', '#7454ad', '#ad640c'];
const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const taipeiDay = (ms: number) => new Date(ms + 28800000).toISOString().slice(0, 10);
type Action = '新增銀行' | '編輯銀行' | '刪除銀行' | '手動調整';

export function parseMoney(raw: string) {
  const text = raw.trim().normalize('NFKC');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return -1;
  const [units, part = ''] = text.replaceAll(',', '').split('.');
  const value = Number(units) * 100 + Number(part.padEnd(2, '0'));
  return value <= 999999999999 ? value : -1;
}

function displayRow(m: BankMovement) {
  const title =
    m.kind === 'transfer'
      ? m.deltaMinor > 0
        ? '從 ' + m.otherName + ' 轉入'
        : '轉至 ' + m.otherName
      : m.kind === 'adjust'
        ? '手動調整'
        : m.tagName;
  return { ...m, title, label: labels[m.kind], day: taipeiDay(m.occurredAtMs) };
}

@Component({
  selector: 'app-banks',
  imports: [SharedModule],
  templateUrl: './banks.html',
  styleUrls: ['./banks.css', './bank-actions.css', './bank-history.css'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class Banks {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private timer?: ReturnType<typeof setTimeout>;
  private loadSequence = 0;
  private pageSequence = 0;
  private requestId = crypto.randomUUID();
  readonly filters = [
    { label: '全部', kind: undefined },
    ...Object.entries(labels).map(([labelKey, label]) => ({ kind: labelKey as MovementKind, label })),
  ];
  readonly colors = colors;
  readonly isTransfer = this.route.snapshot.routeConfig?.path === 'transfer';
  readonly origin = this.route.snapshot.queryParamMap.get('from');
  get date() {
    return taipeiDay(Date.now());
  }
  rows: Bank[] = [];
  total = 0;
  id = '';
  from = '';
  to = '';
  filter?: MovementKind;
  history: ReturnType<typeof displayRow>[] = [];
  cursor: string | null = null;
  action: Action = '新增銀行';
  name = '';
  amount = '';
  note = '';
  notice = '';
  loading = true;
  loadingPage = false;
  saving = false;
  failed = false;
  pageFailed = false;
  saveError = '';

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id = params.get('bank') ?? '';
      this.filter = undefined;
      void this.load();
    });
    const message = this.router.currentNavigation()?.extras.info;
    if (typeof message === 'string' && message) this.flash(message);
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
  }
  money(minor: number) {
    return formatter.format(minor / 100);
  }
  stamp(time: number) {
    const day = taipeiDay(time);
    const prefix = day === this.date ? '今天 · ' : day === taipeiDay(Date.now() - 86400000) ? '昨天 · ' : '';
    return prefix + day.slice(day.slice(0, 4) === this.date.slice(0, 4) ? 5 : 0).replaceAll('-', '/');
  }
  bank(id: string) {
    return this.rows.find((b) => b.id === id);
  }
  get active() {
    return this.bank(this.id);
  }

  async load() {
    const seq = ++this.loadSequence;
    ++this.pageSequence;
    this.loading = true;
    this.failed = false;
    try {
      const { data } = await listBanks({ throwOnError: true });
      if (seq !== this.loadSequence) return;
      this.rows = data.items;
      this.total = data.totalMinor;
      if (this.isTransfer) {
        this.from = this.bank(this.from)?.id ?? this.bank(this.origin ?? '')?.id ?? this.rows[0]?.id ?? '';
        this.to = this.bank(this.to)?.id ?? this.rows.find((b) => b.id !== this.from)?.id ?? '';
      }
      if (this.active) await this.loadHistory(this.filter);
    } catch {
      if (seq === this.loadSequence) this.failed = true;
    } finally {
      if (seq === this.loadSequence) this.loading = false;
    }
  }

  async loadHistory(kind?: MovementKind, cursor?: string | null) {
    const seq = ++this.pageSequence;
    this.filter = kind;
    this.loadingPage = true;
    this.pageFailed = false;
    if (!cursor) {
      this.history = [];
      this.cursor = null;
    }
    try {
      const { data } = await getBankHistory({
        path: { id: this.id },
        query: { kind, cursor: cursor ?? undefined },
        throwOnError: true,
      });
      if (seq !== this.pageSequence) return;
      this.history = this.history.concat(data.items.map(displayRow));
      this.cursor = data.nextCursor;
    } catch {
      if (seq === this.pageSequence) this.pageFailed = true;
    } finally {
      if (seq === this.pageSequence) this.loadingPage = false;
    }
  }

  flash(message: string) {
    this.notice = message;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.notice = ''), 2500);
  }
  goBack(message = '') {
    const target = this.origin || this.id;
    return this.router.navigate(target ? ['/setting/banks', target] : ['/setting/banks'], { info: message });
  }
  swap() {
    [this.from, this.to] = [this.to, this.from];
  }
  get cents() {
    return parseMoney(this.amount);
  }
  get transferError() {
    if (!this.from || !this.to) return '請選擇兩家銀行';
    if (this.from === this.to) return '轉出與轉入銀行不能相同';
    if (this.cents <= 0) return '請輸入大於 0 的金額，最多兩位小數';
    if (this.cents > (this.bank(this.from)?.balanceMinor ?? 0)) return '轉出帳戶餘額不足';
    return '';
  }
  get error() {
    if (this.action === '手動調整') {
      if (this.cents < 0) return '請輸入有效餘額，最多兩位小數';
      if (this.cents === this.active?.balanceMinor) return '餘額沒有變動';
      return '';
    }
    if (!this.name.trim()) return '請輸入銀行名稱';
    if (this.rows.some((b) => b.id !== this.id && b.name === this.name.trim())) return '已有同名銀行';
    return this.action === '新增銀行' && this.cents < 0 ? '請輸入期初餘額，最多兩位小數' : '';
  }
  open(action: Action) {
    this.action = action;
    this.requestId = crypto.randomUUID();
    this.saveError = '';
    this.name = this.active?.name ?? '';
    this.note = '';
    this.amount = this.active ? String(this.active.balanceMinor / 100) : '';
    this.dialog().nativeElement.showModal();
    requestAnimationFrame(() => this.dialog().nativeElement.querySelector('input')?.select());
  }
  close() {
    if (!this.saving) this.dialog().nativeElement.close();
  }

  private async submit(write: () => Promise<unknown>, success: () => Promise<unknown>) {
    if (this.saving) return;
    this.saving = true;
    this.saveError = '';
    try {
      await write();
    } catch (err) {
      const error = (err as { error?: { code?: string; message?: string } })?.error;
      this.saveError = error?.message || '無法確認儲存結果，請檢查網路後再試。';
      if (error?.code === 'DUPLICATE_RESOURCE') {
        this.requestId = crypto.randomUUID();
        await this.load();
      }
      return;
    } finally {
      this.saving = false;
    }
    await success();
  }

  async transfer() {
    if (this.transferError) return;
    await this.submit(
      () =>
        recordTransfer({
          body: {
            requestId: this.requestId,
            bankId: this.from,
            otherId: this.to,
            amountMinor: this.cents,
            note: this.note.trim(),
          },
          throwOnError: true,
        }),
      () => this.goBack('已記錄轉帳'),
    );
  }

  async save() {
    const path = { id: this.id };
    if (this.action === '刪除銀行') {
      await this.submit(
        () => deleteBank({ path, throwOnError: true }),
        () => this.router.navigate(['/setting/banks']),
      );
      return;
    }
    if (this.error) return;
    const name = this.name.trim();
    await this.submit(
      async () => {
        if (this.action === '手動調整') {
          await recordAdjustment({
            body: {
              requestId: this.requestId,
              bankId: this.id,
              expectedMinor: this.active!.balanceMinor,
              afterMinor: this.cents,
              note: this.note.trim(),
            },
            throwOnError: true,
          });
        } else if (this.id) {
          await renameBank({ path, body: { name }, throwOnError: true });
        } else {
          await createBank({ body: { name, initialMinor: this.cents }, throwOnError: true });
        }
      },
      async () => {
        this.close();
        if (this.action === '手動調整') this.filter = undefined;
        await this.load();
        this.flash(this.action === '手動調整' ? '已儲存調整紀錄' : '已儲存銀行');
      },
    );
  }
}
