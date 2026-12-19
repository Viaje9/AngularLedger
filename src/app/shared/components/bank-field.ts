import { Component, computed, input, model, signal } from '@angular/core';
import { listBanks, type Bank, type EntryKind } from '../../api/generated';
import { SharedModule } from '../shared.module';
import { minorUnits } from '../../recurring/schedule';

@Component({
  selector: 'app-bank-field',
  imports: [SharedModule],
  templateUrl: './bank-field.html',
})
export class BankField {
  readonly kind = input.required<EntryKind>();
  readonly bankId = model<string | null>(null);
  readonly source = model('');
  readonly pending = input(false);
  readonly recurring = input(false);
  readonly rule = input(false);
  readonly price = input<number | undefined>();
  readonly banks = signal<Bank[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly selected = computed(() => this.banks().find((b) => b.id === this.bankId()));
  readonly unavailable = computed(() => !!this.bankId() && !this.selected());
  readonly preview = computed(() => {
    const bank = this.selected();
    const minor = minorUnits(this.price() ?? 0);
    if (!bank || !minor || !this.pending()) return null;
    return bank.balanceMinor + (this.kind() === 'expense' ? -minor : minor);
  });

  ngOnInit() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const { data } = await listBanks({ throwOnError: true });
      this.banks.set(data.items);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
