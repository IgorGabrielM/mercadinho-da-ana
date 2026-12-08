import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class GlobalLoaderService {
  private readonly pendingCount = signal(0);
  readonly isLoading = signal(false);

  begin(): void {
    this.pendingCount.update((count) => count + 1);
    this.isLoading.set(true);
  }

  end(): void {
    this.pendingCount.update((count) => Math.max(0, count - 1));
    if (this.pendingCount() === 0) this.isLoading.set(false);
  }

  track<T>(operation: PromiseLike<T>): Promise<T> {
    this.begin();
    return Promise.resolve(operation).finally(() => this.end());
  }
}
