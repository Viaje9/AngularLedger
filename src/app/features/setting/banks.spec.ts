import { parseMoney } from './banks';

describe('銀行金額', () => {
  it('分為單位，接受全形數字與正確的千分位', () => {
    expect(parseMoney(' １，２３４.５ ')).toBe(123450);
    expect(parseMoney('0.29')).toBe(29);
    expect(parseMoney('0')).toBe(0);
    expect(parseMoney('9999999999.99')).toBe(999999999999);
  });
  it('不接受負數、含糊的小數、空白或超過上限', () => {
    for (const input of ['', ' ', '1,23', '1.234', '2e4', '-5', '10000000000']) {
      expect(parseMoney(input)).toBe(-1);
    }
  });
});
