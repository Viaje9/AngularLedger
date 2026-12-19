import { ChangeDetectionStrategy, Component, ElementRef, input, model, output, viewChild } from '@angular/core';
import type { TagInfo } from '../../core/models/tag.model';
import { RepeatComponent, type RepeatDraft } from '../../recurring/repeat';
import type { Kind } from '../../recurring/schedule';
import { AngularMaterialDatepickerModule } from '../../shared/angular-material-datepicker.module';
import { BankField } from '../../shared/components/bank-field';
import { SharedModule } from '../../shared/shared.module';

@Component({
  selector: 'app-entry-editor',
  imports: [SharedModule, BankField, RepeatComponent, AngularMaterialDatepickerModule],
  templateUrl: './entry-editor.html',
  styleUrl: './entry-editor.css',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class EntryEditor {
  readonly kind = input.required<Kind>();
  readonly editing = input(false);
  readonly repeat = input<RepeatDraft>();
  readonly saving = input(false);
  readonly groups = input.required<TagInfo[][]>();
  readonly loadingTags = input(false);
  readonly tagLoadError = input(false);
  readonly page = model(0);
  readonly tagId = model.required<string>();
  readonly date = model.required<Date>();
  readonly price = model<number>();
  readonly bankId = model<string | null>(null);
  readonly source = model('');
  readonly description = model('');
  readonly back = output<void>();
  readonly save = output<void>();
  readonly remove = output<void>();
  readonly remark = output<void>();
  readonly reloadTags = output<void>();
  private readonly amountInput = viewChild.required<ElementRef<HTMLInputElement>>('priceInput');

  changePage(index: number) {
    if (index >= 0 && index < this.groups().length) this.page.set(index);
  }

  chooseTag(id: string) {
    const selected = this.tagId() !== id;
    this.tagId.set(selected ? id : '');
    if (selected && this.price() == null) this.amountInput().nativeElement.focus();
  }
}
