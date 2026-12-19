import type { LedgerItem } from '@src/app/core/models/ledger-item.model';
import { groupExpenses } from './statistics-charts.component.model';

const entry = (tagId: string, day: number, price: string): LedgerItem => ({
  id: tagId + day, date: new Date(2026, 0, day), tagId, price, description: '',
  tagInfo: { id: tagId, tagName: '其他', sort: 0, tagIconName: '', transactionType: 'expense' },
});

describe('支出圖表分類', () => {
  it('同名分類以 ID 區分，金額依分加總，按總額和交易日期排序', () => {
    const items = [entry('a', 2, '0.1'), entry('b', 4, '0.7'), entry('a', 1, '0.2')];
    const groups = groupExpenses(items);
    expect(groups.map(({ tagId, price, percent }) => [tagId, price, percent])).toEqual([
      ['b', 0.7, '70.00%'],
      ['a', 0.3, '30.00%'],
    ]);
    expect(groups[1].items.map(item => item.id)).toEqual(['a1', 'a2']);
    expect(items.map(item => item.id)).toEqual(['a2', 'b4', 'a1']);
  });

  it('空區間沒有分類，總額為零時顯示有效百分比', () => {
    expect(groupExpenses([])).toEqual([]);
    expect(groupExpenses([entry('a', 1, '0')])[0].percent).toBe('0.00%');
  });
});
