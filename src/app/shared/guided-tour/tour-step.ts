export type TourPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TourStep {
  /** Value of the `data-tour` attribute on the element to highlight. */
  target: string;
  title: string;
  content: string;
  placement: TourPlacement;
  /** The user clicks the target to advance; Next is hidden. */
  isClickStep?: boolean;
  /** The target may not exist yet (modal or page still opening). */
  waitForElement?: boolean;
  /** The user types or selects inside the target before pressing Next. */
  allowInteraction?: boolean;
}
