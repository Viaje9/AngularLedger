import { Component, computed, input } from '@angular/core';
import type { PieChartItem } from '@src/app/core/models/pie-chart-item.model';
import { arc, pie, type PieArcDatum } from 'd3-shape';

const layout = pie<PieChartItem>().sort(null).padAngle(0.1).value(item => item.value);
const slice = arc<PieArcDatum<PieChartItem>>().outerRadius(160).innerRadius(80);
const label = arc<PieArcDatum<PieChartItem>>().outerRadius(180).innerRadius(180);

@Component({
  selector: 'app-pie-chart',
  templateUrl: './pie-chart.component.html',
  styleUrl: './pie-chart.component.css',
})
export class PieChartComponent {
  readonly pieChartItems = input.required<PieChartItem[]>();

  readonly slices = computed(() => layout(this.pieChartItems()).map(item => {
    const [x, y] = label.centroid(item);
    return {
      id: item.data.id,
      path: slice(item),
      color: `hsl(${(225 + item.index * 35) % 360}, 60%, 55%)`,
      x, y,
    };
  }));

  readonly total = computed(() => {
    const minor = this.pieChartItems().reduce((sum, item) => sum + Math.round(item.value * 100), 0);
    return `$ ${minor / 100}`;
  });

  // Reserve padding inside the 160-unit hole for the currency symbol and decimals.
  readonly totalFontSize = computed(() => Math.min(32, 140 / (0.62 * this.total().length)));
}
