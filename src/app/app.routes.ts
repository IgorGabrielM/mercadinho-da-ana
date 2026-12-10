import { Routes } from '@angular/router';
import { Login } from './features/auth/components/login/login';
import {Register} from "./features/auth/components/register/register";
import {CheckoutTest} from "./features/checkout/components/checkout-test/checkout-test";
import { AdminUsersPage } from './features/admin/pages/users/users';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';
import { AdminDashboardPage } from './features/admin/pages/dashboard/dashboard';
import { ProductsPage } from './features/products/pages/products/products';
import { AdminInventoryPage } from './features/admin/pages/inventory/inventory';
import { MyCreditPage } from './features/credit/pages/my-credit/my-credit';
import { ForgotPassword } from './features/auth/components/forgot-password/forgot-password';
import { ResetPassword } from './features/auth/components/reset-password/reset-password';
import { PurchaseHistoryPage } from './features/purchases/pages/history/purchase-history';
import { AdminStockMovementsPage } from './features/admin/pages/stock-movements/stock-movements';

export const routes: Routes = [
    {
        path: 'login',
        component: Login
    },
    {
        path: '',
        redirectTo: 'login',
        pathMatch: 'full'
    },
    {
        path: 'register',
        component: Register
    },
    {
        path: 'esqueci-senha',
        component: ForgotPassword
    },
    {
        path: 'redefinir-senha',
        component: ResetPassword
    },
    {
        path: 'checkout-teste',
        component: CheckoutTest,
        canActivate: [authGuard]
    },
    {
        path: 'usuarios',
        component: AdminUsersPage,
        canActivate: [authGuard, adminGuard]
    },
    {
        path: 'dashboard',
        component: AdminDashboardPage,
        canActivate: [authGuard, adminGuard]
    },
    {
        path: 'produtos',
        component: ProductsPage
    },
    {
        path: 'meu-fiado',
        component: MyCreditPage,
        canActivate: [authGuard]
    },
    {
        path: 'historico-compras',
        component: PurchaseHistoryPage,
        canActivate: [authGuard]
    },
    {
        path: 'estoque',
        component: AdminInventoryPage,
        canActivate: [authGuard, adminGuard]
    },
    {
        path: 'movimentacoes-estoque',
        component: AdminStockMovementsPage,
        canActivate: [authGuard, adminGuard]
    }
];
