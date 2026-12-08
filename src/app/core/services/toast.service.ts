import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error';

export interface ToastMessage {
    id: number;
    type: ToastType;
    text: string;
    duration: number;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
    private readonly _toasts = signal<ToastMessage[]>([]);
    private nextId = 1;

    readonly toasts = this._toasts.asReadonly();

    success(text: string, duration = 4000): void {
        this.show('success', text, duration);
    }

    error(text: string, duration = 6000): void {
        this.show('error', text, duration);
    }

    dismiss(id: number): void {
        this._toasts.update((list) => list.filter((item) => item.id !== id));
    }

    private show(type: ToastType, text: string, duration: number): void {
        const id = this.nextId++;
        const toast: ToastMessage = { id, type, text, duration };

        this._toasts.update((list) => [...list, toast]);

        if (duration > 0) {
            setTimeout(() => this.dismiss(id), duration);
        }
    }
}