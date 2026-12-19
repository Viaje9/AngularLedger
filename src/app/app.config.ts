import { APP_BASE_HREF } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { client } from './api/generated/client.gen';
import { provideHeyApiClient } from './api/generated/client/client.gen';
import { routes } from './app.routes';
import { authFailureInterceptor } from './core/interceptors/auth-failure.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: APP_BASE_HREF, useValue: '/' },
    provideZoneChangeDetection(),
    provideHttpClient(withInterceptors([authFailureInterceptor])),
    provideHeyApiClient(client),
    provideRouter(routes),
  ],
};
