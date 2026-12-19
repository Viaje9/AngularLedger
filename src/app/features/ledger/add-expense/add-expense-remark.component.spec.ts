import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { PreferencesService } from '@src/app/core/services/preferences.service';
import { vi } from 'vitest';
import { AddExpenseDraftService } from './add-expense-draft.service';
import { AddExpenseRemarkComponent } from './add-expense-remark.component';

describe('支出備註', () => {
  const longNote = '早餐外帶：' + '蔬菜蛋餅與無糖紅茶'.repeat(6);
  const date = '2026-05-01';

  function render(editing = false) {
    const draft = {
      get: () => ({ description: '' }),
      getForEdit: () => ({ description: '' }),
      setDescription: vi.fn(),
    };
    const preferences = {
      cachedDescriptions: () => [{ id: '1', description: longNote }],
      shouldRefreshDescriptions: () => false,
      addDescription: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: {
          queryParamMap: convertToParamMap({ date, id: 'expense' }),
          data: { editingExpense: editing },
        } } },
        { provide: AddExpenseDraftService, useValue: draft },
        { provide: PreferencesService, useValue: preferences },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AddExpenseRemarkComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return { fixture, el, navigate, draft, preferences };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('選取常用備註後，退格、刪除、移動游標和打字都交給瀏覽器', async () => {
    const { fixture, el, draft } = render();
    fixture.componentInstance.selectOption(longNote);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = el.querySelector('input')!;
    for (const key of ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'a', 'Tab']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented, key).toBe(false);
    }
    expect(draft.setDescription).not.toHaveBeenCalled();
  });

  it('輸入法選字的 Enter 不被攔截，選字結束後按 Enter 才套用備註', async () => {
    const { fixture, el, draft, navigate } = render();
    await fixture.whenStable();
    const input = el.querySelector('input')!;
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    const select = new KeyboardEvent('keydown', {
      key: 'Enter', isComposing: true, bubbles: true, cancelable: true,
    });
    input.dispatchEvent(select);
    expect(select.defaultPrevented).toBe(false);
    expect(draft.setDescription).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    input.value = longNote;
    input.dispatchEvent(new CompositionEvent('compositionend', { data: longNote }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(draft.setDescription).toHaveBeenCalledExactlyOnceWith(longNote);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('鍵盤收起時恢復安全區，單純聚焦與雙指縮放不移除安全區', async () => {
    const viewport = Object.assign(new EventTarget(), {
      width: 393, height: 852, scale: 1, offsetLeft: 0, offsetTop: 0,
    });
    vi.stubGlobal('innerHeight', 852);
    vi.stubGlobal('visualViewport', viewport);
    const { el } = render();
    const page = el.querySelector<HTMLElement>('.remark-page')!;
    const resize = async (height: number, scale = 1) => {
      Object.assign(viewport, { height, scale });
      viewport.dispatchEvent(new Event('resize'));
      await new Promise(requestAnimationFrame);
      expect(page.style.height).toBe(height + 'px');
    };
    expect(document.activeElement).toBe(el.querySelector('input'));
    expect(page.classList.contains('keyboard-open')).toBe(false);
    await resize(465);
    expect(page.classList.contains('keyboard-open')).toBe(true);
    await resize(852);
    expect(page.classList.contains('keyboard-open')).toBe(false);
    await resize(426, 2);
    expect(page.classList.contains('keyboard-open')).toBe(false);
  });

  it.each([false, true])('選擇長備註後保留全文，不重複建立常用備註（編輯模式 %s）', async editing => {
    const { fixture, el, draft, preferences, navigate } = render(editing);
    fixture.componentInstance.selectOption(longNote);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('input')?.value).toBe(longNote);
    el.querySelector<HTMLButtonElement>('.action-btn')!.click();
    expect(draft.setDescription).toHaveBeenCalledWith(longNote);
    expect(preferences.addDescription).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith([editing ? '/editExpense' : '/addExpense'], {
      queryParams: editing ? { id: 'expense' } : { date },
      replaceUrl: false,
    });
  });
});
