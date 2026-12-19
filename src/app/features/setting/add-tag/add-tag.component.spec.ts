import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { LedgerService } from '@src/app/core/services/ledger.service';
import { LoaderService } from '@src/app/core/services/loader.service';
import { ModalService } from '@src/app/core/services/modal.service';
import { vi } from 'vitest';
import { AddTagComponent } from './add-tag.component';
import { AddTagStatusEnum } from './add-tag.model';

describe('類別名稱', () => {
  it('保留退格和輸入法選字，只有一般 Enter 會儲存', () => {
    const data = { tagStatus: AddTagStatusEnum.Add, transactionType: 'expense', lastSort: 0 };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { data } } } },
        { provide: LedgerService, useValue: {} },
        { provide: LoaderService, useValue: {} },
        { provide: ModalService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(AddTagComponent);
    const save = vi.spyOn(fixture.componentInstance, 'save').mockResolvedValue(undefined);
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#tagName');
    for (const key of [{ key: 'Backspace' }, { key: 'Enter', isComposing: true }]) {
      const event = new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(save).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(save).toHaveBeenCalledTimes(1);
  });
});
