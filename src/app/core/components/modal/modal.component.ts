import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import type { ModalData } from './modal.model';

@Component({
  selector: 'app-modal',
  imports: [CommonModule],
  templateUrl: './modal.component.html',
})
export class ModalComponent {
  readonly data = inject<ModalData>(MAT_DIALOG_DATA);
  readonly dialog = inject<MatDialogRef<ModalComponent, boolean>>(MatDialogRef);
}
