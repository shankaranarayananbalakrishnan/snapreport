import { InjectionToken } from '@angular/core';

/** Whether the first-time tour prompt may show. Off under jsdom (tests). */
export const TOUR_PROMPT_ENABLED = new InjectionToken<boolean>('TOUR_PROMPT_ENABLED', {
  providedIn: 'root',
  factory: () => !/jsdom/i.test(navigator.userAgent),
});
