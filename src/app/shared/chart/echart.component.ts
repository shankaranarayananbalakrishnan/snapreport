import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  PieChart,
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  CanvasRenderer,
]);

/** True when a 2D canvas exists (false in jsdom without the canvas package). */
function canvasAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext?.('2d');
  } catch {
    return false;
  }
}

/** Reusable ECharts host. Pass an `option`; set `empty` to show the empty state instead of a chart. */
@Component({
  selector: 'sr-echart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (empty()) {
      <div class="empty" [style.height.px]="height()" role="status">{{ emptyMessage() }}</div>
    } @else {
      <div #host class="host" [style.height.px]="height()" role="img" [attr.aria-label]="ariaLabel() || null"></div>
    }
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    .host {
      width: 100%;
    }
    .empty {
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--sr-text-secondary);
      font-size: 13px;
      border: 1px dashed var(--sr-border);
      border-radius: var(--sr-radius-control);
    }
  `,
})
export class EChartComponent {
  readonly option = input.required<echarts.EChartsCoreOption>();
  readonly height = input(280);
  readonly empty = input(false);
  readonly emptyMessage = input('No data for the selected filters');
  readonly ariaLabel = input('');

  private readonly host = viewChild<ElementRef<HTMLDivElement>>('host');
  private chart: echarts.ECharts | null = null;
  private observer: ResizeObserver | null = null;
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(() => {
      this.ready.set(true);
    });
    effect(() => {
      const el = this.host()?.nativeElement;
      const option = this.option();
      if (!el || this.empty() || !this.ready() || !canvasAvailable()) {
        return;
      }
      if (!this.chart || this.chart.getDom() !== el) {
        this.dispose();
        this.chart = echarts.init(el, undefined, { renderer: 'canvas' });
        if (typeof ResizeObserver !== 'undefined') {
          this.observer = new ResizeObserver(() => this.chart?.resize());
          this.observer.observe(el);
        }
      }
      this.chart.setOption(option, true);
    });
    inject(DestroyRef).onDestroy(() => this.dispose());
  }

  private dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.chart?.dispose();
    this.chart = null;
  }
}
