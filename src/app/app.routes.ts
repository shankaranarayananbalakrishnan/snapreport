import { Routes } from '@angular/router';
import { ProductDashboardComponent } from './components/product-dashboard/product-dashboard.component';
import { PORTAL_ROUTES } from './portal/portal.routes';
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'dashboard', component: ProductDashboardComponent },
  // Legacy in-product URLs: redirect without opening the panel.
  { path: 'snapreport', redirectTo: 'dashboard' },
  { path: 'snapreport/**', redirectTo: 'dashboard' },
  { path: 'portal', children: PORTAL_ROUTES },
  { path: '**', redirectTo: 'dashboard' },
];
