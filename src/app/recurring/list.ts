import { BankField } from '../shared/components/bank-field';
import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import dayjs from 'dayjs/esm';
import { SharedModule } from '../shared/shared.module';
import { Schedule, minorUnits, modes } from './schedule';
import { LedgerService } from '../core/services/ledger.service';
import { TagInfo } from '../core/models/tag.model';
import { changeRecurringPlan, decideRecurring, type RecurringPlan } from '../api/generated';

@Component({
  imports: [SharedModule, BankField],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './list.html',
  styleUrl: './list.css',
})
export class RecurringList {
  db = new Schedule();
  private ledger = inject(LedgerService);
  readonly modes = modes;
  kinds = ['expense', 'income'] as const;
  date = dayjs(inject(ActivatedRoute).snapshot.queryParams['date'] || undefined);
  expanded = '';
  managing = false;
  editing?: RecurringPlan;
  tags: TagInfo[] = [];
  amount = 0;
  message = '';
  editError = '';
  busy = false;

  ngOnInit() {
    if (!this.date.isValid() || this.date.year() < 2000 || this.date.year() > 2109) this.date = dayjs();
    void this.refresh();
  }
  async refresh() {
    this.editing = undefined;
    await this.db.load(this.date.format('YYYY-MM'));
  }
  move(n: number) {
    const next = this.date.add(n, 'month');
    if (next.year() < 2000 || next.year() > 2109 || this.busy) return;
    this.date = next;
    this.expanded = '';
    this.message = '';
    void this.refresh();
  }
  rows(kind: string) {
    const month = this.date.format('YYYY-MM');
    return this.db.items
      .filter((p) => p.due.startsWith(month) && p.kind === kind)
      .sort((a, b) => a.due.localeCompare(b.due));
  }
  sum(kind: string) {
    return (
      this.rows(kind).reduce(
        (s, p) => (p.status === '已略過' || p.status === '已刪除' ? s : s + p.amountMinor),
        0,
      ) / 100
    );
  }
  last(start: string, n: number) {
    return dayjs(start)
      .add(n - 1, 'month')
      .format('YYYY-MM-DD');
  }
  async restore(id: string) {
    this.busy = true;
    try {
      await decideRecurring({ body: { action: 'restore', ids: [id] }, throwOnError: true });
      this.message = '已恢復為待確認';
    } catch {
      this.message = '未能恢復，請檢查最新狀態。';
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }
  async edit(plan: RecurringPlan) {
    if (this.editing?.id === plan.id) {
      this.editing = undefined;
      return;
    }
    this.editError = '';
    this.message = '';
    this.busy = true;
    try {
      this.tags = (await this.ledger.getTagList(plan.kind, true)).filter((t) => !t.archivedAtMs);
      this.editing = { ...plan };
      this.amount = plan.amountMinor / 100;
    } catch {
      this.message = '無法載入分類，請重試。';
    } finally {
      this.busy = false;
    }
  }
  async save(plan: RecurringPlan, active: boolean, editing = false) {
    const amountMinor = editing ? minorUnits(this.amount ?? 0) : plan.amountMinor;
    if (!plan.name.trim() || amountMinor === null || (plan.mode !== 'variable' && !amountMinor)) {
      this.editError = '請確認名稱和金額，最多兩位小數。';
      return;
    }
    if ((active || editing) && !this.tags.some((t) => t.id === plan.tagId)) {
      this.editError = '請改選有效的分類後儲存。';
      return;
    }
    this.busy = true;
    try {
      await changeRecurringPlan({
        path: { id: plan.id },
        body: {
          name: plan.name.trim(),
          amountMinor,
          auto: !plan.bankId && plan.auto,
          bankId: plan.bankId,
          source: plan.source,
          tagId: plan.tagId,
          revision: plan.revision,
          active,
        },
        throwOnError: true,
      });
      this.message = editing ? '已儲存規則' : active ? '已恢復規則' : '已暫停規則';
      await this.refresh();
    } catch {
      this.editError = '未能儲存，請重新整理後確認規則與分類。';
    } finally {
      this.busy = false;
    }
  }
}
