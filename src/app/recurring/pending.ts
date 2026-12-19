import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SharedModule } from '../shared/shared.module';
import { Schedule, type Occurrence } from './schedule';
import { decideRecurring } from '../api/generated';

@Component({
  imports: [SharedModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './pending.html',
  styleUrl: './pending.css',
})
export class PendingList {
  readonly db = new Schedule();
  readonly params = inject(ActivatedRoute).snapshot.queryParams;
  readonly filters = [
    { key: 'all', label: '全部' },
    { key: 'expense', label: '支出' },
    { key: 'income', label: '收入' },
  ];
  filter = this.filters.find((f) => f.key === this.params['filter'])?.key || 'all';
  busy = false;
  get rows() {
    return this.db.outstanding;
  }
  ngOnInit() {
    if (this.params['stale']) this.message = '這筆項目已處理或不存在，請查看最新清單。';
    void this.db.load();
  }
  selected = new Set<string>();
  batch = false;
  message = '';

  matching(key: string) {
    return this.rows.filter((p) => key === 'all' || p.kind === key);
  }

  get canBatch() {
    return this.matching(this.filter).some((p) => !p.archived && p.mode !== '浮動金額');
  }

  get groups() {
    const groups = new Map<string, Occurrence[]>();
    for (const row of this.matching(this.filter)) {
      if (!groups.has(row.due)) groups.set(row.due, []);
      groups.get(row.due)!.push(row);
    }
    return Array.from(groups, ([date, items]) => ({ date, items }));
  }

  reset(filter = this.filter) {
    this.filter = filter;
    this.batch = false;
    this.selected.clear();
    this.message = '';
  }
  toggle(id: string) {
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < 100) this.selected.add(id);
    else this.message = '每次最多確認 100 筆。';
  }
  async confirm() {
    if (this.busy || !this.selected.size) return;
    this.busy = true;
    const ids = [...this.selected];
    try {
      const banks = new Map(this.rows.map(p => [p.id, p.bankId]));
      const expectedBankIds = ids.map(id => banks.get(id) ?? null);
      await decideRecurring({ body: { action: 'confirm', ids, expectedBankIds }, throwOnError: true });
      this.reset();
      this.message = '已記帳 ' + ids.length + ' 筆';
    } catch {
      this.reset();
      this.message = '清單可能已更新。請核對最新狀態後再試。';
    } finally {
      await this.db.load();
      this.busy = false;
    }
  }
}
