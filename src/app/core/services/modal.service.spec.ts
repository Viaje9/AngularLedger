import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { ModalService } from './modal.service';

function createRef() {
  const closed = new Subject<boolean | undefined>();
  const keys = new Subject<KeyboardEvent>();
  const outside = new Subject<MouseEvent>();
  return {
    afterClosed: () => closed,
    keydownEvents: () => keys,
    backdropClick: () => outside,
    close: vi.fn((confirmed?: boolean) => {
      closed.next(confirmed);
      closed.complete();
      keys.complete();
      outside.complete();
    }),
  };
}

describe('共用確認視窗', () => {
  it('按 Escape 取消時不執行確認，下一個視窗仍會開啟', async () => {
    const first = createRef();
    const second = createRef();
    const open = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open } }] });
    const service = TestBed.inject(ModalService);
    const onOk = vi.fn();
    const onCancel = vi.fn();
    const confirmNext = vi.fn();
    await service.openConfirm({ title: '第一個', onOk, onCancel });
    const next = service.openConfirm({ title: '第二個', onOk: confirmNext });
    expect(open).toHaveBeenCalledTimes(1);
    first.keydownEvents().next(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOk).not.toHaveBeenCalled();
    expect(await next).toBe(second);
    second.close(true);
    expect(confirmNext).toHaveBeenCalledTimes(1);
  });

  it('點擊背景只關閉允許這種操作的對話框，關閉不會觸發確認', async () => {
    const ref = createRef();
    const onOk = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open: () => ref } }] });
    await TestBed.inject(ModalService).openConfirm({ outsideClose: true, onOk });
    ref.backdropClick().next(new MouseEvent('click'));
    expect(ref.close).toHaveBeenCalledWith(false);
    expect(onOk).not.toHaveBeenCalled();
  });
});
