import { Injectable } from '@angular/core';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { ModalComponent } from '../components/modal/modal.component';
import type { ModalOption } from '../models/modal-option';

@Injectable({ providedIn: 'root' })
export class ModalService {
  private queue: Array<() => void> = [];

  constructor(private dialog: MatDialog) {}

  openConfirm(data: ModalOption): Promise<MatDialogRef<ModalComponent>> {
    return new Promise(resolve => {
      this.queue.push(() => {
        const ref = this.dialog.open<ModalComponent, ModalOption, boolean>(ModalComponent, {
          data,
          panelClass: 'ledger-modal',
          width: '100%',
          maxWidth: data.fullScreen ? 'var(--ledger-width)' : '30rem',
          ariaLabel: data.title ?? '通知',
          disableClose: true,
          autoFocus: 'dialog',
        });
        if (data.outsideClose) ref.backdropClick().subscribe(() => ref.close(false));
        ref.keydownEvents().subscribe(event => {
          if (event.key === 'Escape' && (data.outsideClose || data.showCancelBtn !== false)) ref.close(false);
        });

        // Navigation and Escape can dismiss a dialog without either button firing.
        ref.afterClosed().subscribe(confirmed => {
          this.queue.shift();
          this.queue[0]?.();
          if (confirmed) data.onOk?.();
          else data.onCancel?.();
        });
        resolve(ref);
      });
      if (this.queue.length === 1) this.queue[0]();
    });
  }
}
