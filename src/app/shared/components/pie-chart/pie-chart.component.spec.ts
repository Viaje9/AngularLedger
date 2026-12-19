import { TestBed } from '@angular/core/testing';
import { categoryColor, PieChartComponent } from './pie-chart.component';

describe('統計圓餅圖', () => {
  it('畫出各分類的扇形和總額，切換到空區間時清除舊圖', () => {
    const fixture = TestBed.createComponent(PieChartComponent);
    const chart: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('pieChartItems', [
      { id: 'rent', label: '房租', value: 18000 },
      { id: 'power', label: '電費', value: 2167.35 },
    ]);
    fixture.detectChanges();

    const slices = chart.querySelectorAll('path.slice');
    expect(slices).toHaveLength(2);
    for (const slice of slices) expect(slice.getAttribute('d')).toMatch(/^M.+A/);
    expect(slices[0].getAttribute('fill')).toBe(categoryColor(0));
    expect(slices[1].querySelector('title')?.textContent).toBe('電費');
    expect(chart.querySelector('.centerText')?.textContent).toBe('$ 20,167.35');

    fixture.componentRef.setInput('pieChartItems', []);
    fixture.detectChanges();
    expect(chart.querySelectorAll('svg')).toHaveLength(1);
    expect(chart.querySelectorAll('path.slice')).toHaveLength(0);
    expect(chart.querySelector('.centerText')?.textContent).toBe('$ 0');
  });

  it('小數金額加總至分，長金額在同一個圓環內縮小字級', () => {
    const fixture = TestBed.createComponent(PieChartComponent);
    const chart: HTMLElement = fixture.nativeElement;
    const update = (value: number) => {
      fixture.componentRef.setInput('pieChartItems', [
        { id: 'a', label: '其他', value: 0.1 },
        { id: 'b', label: '其他', value },
      ]);
      fixture.detectChanges();
    };
    update(0.2);
    const total = chart.querySelector('.centerText')!;
    expect(total.textContent).toBe('$ 0.3');
    const normalSize = Number(total.getAttribute('font-size'));
    update(1234567.89);
    expect(total.textContent).toBe('$ 1,234,567.99');
    expect(Number(total.getAttribute('font-size'))).toBeLessThan(normalSize);
    expect(chart.querySelectorAll('path.slice')).toHaveLength(2);
  });
});
