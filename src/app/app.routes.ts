import { Routes } from '@angular/router';
import { LayoutComponent } from './core/components/layout/layout.component';
import { secureInnerPageGuard } from './core/guards/secure-inner-page.guard';
import { SignInComponent } from './features/sign-in/sign-in.component';

export const routes: Routes = [
  {
    path: '',
    component: LayoutComponent,
    canActivateChild: [secureInnerPageGuard],
    children: [
      {
        path: 'pending',
        loadComponent: () => import('./recurring/pending').then(m => m.PendingList)
      },
      {
        path: 'recurring',
        loadComponent: () => import('./recurring/list').then(m => m.RecurringList)
      },
      {
        path: '',
        loadChildren: () => import('./features/ledger/ledger.routes').then(m => m.LEDGER_ROUTES)
      },
      {
        path: 'setting',
        loadChildren: () => import('./features/setting/setting.routes').then(m => m.SETTING_ROUTES)
      },
      {
        path: 'search',
        loadChildren: () => import('./features/search/search.routes').then(m => m.SEARCH_ROUTES)
      },
    ],
  },
  {
    path: 'signIn',
    component: SignInComponent
  }
];


