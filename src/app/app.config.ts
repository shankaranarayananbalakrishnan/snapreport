import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';

import { routes } from './app.routes';
import { ActionRecorderService } from './services/action-recorder.service';
import { NetworkRecorderService } from './services/network-recorder.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation()),
    provideAppInitializer(() => inject(NetworkRecorderService).start()),
    provideAppInitializer(() => inject(ActionRecorderService).start()),
  ]
};
