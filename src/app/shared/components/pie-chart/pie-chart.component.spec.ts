import { TestBed } from '@angular/core/testing';
import { PieChartComponent } from './pie-chart.component';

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
    expect(chart.querySelector('.centerText')?.textContent).toBe('$ 20167.35');

    fixture.componentRef.setInput('pieChartItems', []);
    fixture.detectChanges();
    expect(chart.querySelectorAll('svg')).toHaveLength(1);
    expect(chart.querySelectorAll('path.slice')).toHaveLength(0);
    expect(chart.querySelector('.centerText')?.textContent).toBe('$ 0');
  });
});
