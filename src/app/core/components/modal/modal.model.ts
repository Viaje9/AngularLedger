import type { TemplateRef } from '@angular/core';

export interface ModalData {
  title?: string;
  tone?: 'expense' | 'income';
  content?: string;
  contentTemplateRef?: TemplateRef<unknown>;
  okText?: string;
  cancelText?: string;
  destructive?: boolean;
  outsideClose?: boolean;
  showCrossBtn?: boolean;
  showCancelBtn?: boolean;
  fullScreen?: boolean;
}
