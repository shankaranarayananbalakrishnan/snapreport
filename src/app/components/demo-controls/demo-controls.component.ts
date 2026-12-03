import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { GuidedTourService } from '../../shared/guided-tour/guided-tour.service';
import { IssueSimulatorService, SIMULATOR_MENU, SimulatedIssue } from '../../services/issue-simulator.service';

/** Small floating "Simulate" button (bottom-left) with the issue simulator menu. */
@Component({
  selector: 'sr-demo-controls',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="demo">
      @if (open()) {
        <div class="menu" role="menu" aria-label="Simulate an issue">
          <h2>Simulate an issue</h2>
          @for (item of items; track item.id) {
            <button type="button" role="menuitem" (click)="pick(item.id)">{{ item.label }}</button>
          }
          <button type="button" role="menuitem" (click)="startTour()">Start guided tour</button>
          <button type="button" role="menuitem" class="clear" (click)="clear()">Clear simulated issues</button>
        </div>
      }
      <button type="button" class="fab" aria-haspopup="menu" [attr.aria-expanded]="open()" (click)="open.set(!open())">
        Simulate
      </button>
    </div>
  `,
  styles: `
    .demo {
      position: fixed;
      left: 16px;
      bottom: 16px;
      z-index: 900;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
    .fab {
      padding: 4px 12px;
      border: 0;
      border-radius: 14px;
      background: #6b4fd8;
      color: #fff;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .fab:hover,
    .fab[aria-expanded='true'] {
      background: #5a3fc4;
    }
    .fab:focus-visible,
    .menu button:focus-visible {
      outline: 3px solid #6b4fd8;
      outline-offset: 2px;
    }
    .menu {
      display: flex;
      flex-direction: column;
      min-width: 220px;
      padding: 6px 0;
      border: 1px solid #e3e6ec;
      border-radius: 6px;
      background: #fff;
      color: #2b3445;
      box-shadow: 0 6px 20px rgba(27, 36, 51, 0.25);
    }
    h2 {
      margin: 0;
      padding: 6px 14px;
      font-size: 12px;
      color: #5d6678;
      text-transform: uppercase;
    }
    .menu button {
      padding: 7px 14px;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
    }
    .menu button:hover {
      background: #f3f1fd;
    }
    .clear {
      border-top: 1px solid #e3e6ec !important;
      color: #6b4fd8 !important;
      font-weight: 600;
    }
  `,
})
export class DemoControlsComponent {
  private readonly sim = inject(IssueSimulatorService);
  private readonly tour = inject(GuidedTourService);
  protected readonly items = SIMULATOR_MENU;
  protected readonly open = signal(false);

  protected pick(id: SimulatedIssue): void {
    this.open.set(false);
    this.sim.run(id);
  }

  protected startTour(): void {
    this.open.set(false);
    this.tour.start();
  }

  protected clear(): void {
    this.open.set(false);
    this.sim.clear();
  }
}
