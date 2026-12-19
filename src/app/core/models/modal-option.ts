import type { ModalData } from '../components/modal/modal.model';

export interface ModalOption extends ModalData {
  onOk?: () => void;
  onCancel?: () => void;
}
