import { Routes } from '@angular/router';
import { Login } from './features/auth/components/login/login';
import {Register} from "./features/auth/components/register/register";
import {CheckoutTest} from "./features/checkout/components/checkout-test/checkout-test";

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
        path: 'checkout-teste',
        component: CheckoutTest
    }
];