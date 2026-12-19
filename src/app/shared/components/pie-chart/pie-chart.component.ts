import { Component, computed, input } from '@angular/core';
import type { PieChartItem } from '@src/app/core/models/pie-chart-item.model';
import { arc, pie, type PieArcDatum } from 'd3-shape';

const layout = pie<PieChartItem>().sort(null).value(item => item.value);
const slice = arc<PieArcDatum<PieChartItem>>().outerRadius(158).innerRadius(114);
const colors = ['#739fff', '#4ed3bd', '#ffc472', '#bc9bff', '#fb8297', '#63d0ff', '#aed579', '#ee93d5'];

export function categoryColor(index: number) {
  return colors[index] ?? `hsl(${(index * 137.5) % 360}, 68%, 70%)`;
}

@Component({
  selector: 'app-pie-chart',
  templateUrl: './pie-chart.component.html',
  styleUrl: './pie-chart.component.css',
})
export class PieChartComponent {
  readonly pieChartItems = input.required<PieChartItem[]>();

  readonly slices = computed(() => layout(this.pieChartItems()).map(item => ({
    id: item.data.id,
    label: item.data.label,
    path: slice(item),
    color: categoryColor(item.index),
  })));

  readonly total = computed(() => {
    const minor = this.pieChartItems().reduce((sum, item) => sum + Math.round(item.value * 100), 0);
    return `$ ${(minor / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  });

  readonly totalFontSize = computed(() => Math.min(36, 199 / (0.6 * this.total().length)));
}
