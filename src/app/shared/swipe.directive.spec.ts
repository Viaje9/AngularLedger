import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwipeDirective } from './swipe.directive';

@Component({
  imports: [SwipeDirective],
  template: `
    <div appSwipe (swipeLeft)="left = left + 1" (swipeRight)="right = right + 1">
      <button (click)="clicks = clicks + 1">分類</button>
    </div>
  `,
})
class SwipeHost {
  left = 0;
  right = 0;
  clicks = 0;
}

describe('左右滑動', () => {
  function setup() {
    const fixture = TestBed.createComponent(SwipeHost);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    const pointer = (type: string, x: number, y: number, id = 1) => {
      button.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: id, isPrimary: id === 1, pointerType: 'touch', clientX: x, clientY: y,
      }));
    };
    const click = () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    return { page: fixture.componentInstance, pointer, click };
  }

  it('左右各觸發一次，滑過分類不會誤點，下一次點選仍有效', () => {
    const { page, pointer, click } = setup();
    pointer('pointerdown', 200, 50);
    pointer('pointerup', 40, 55);
    click();
    expect(page.left).toBe(1);
    expect(page.clicks).toBe(0);
    pointer('pointerdown', 40, 55);
    pointer('pointerup', 220, 60);
    expect(page.right).toBe(1);
    pointer('pointerdown', 130, 50);
    pointer('pointerup', 131, 51);
    click();
    expect(page.clicks).toBe(1);
  });

  it('上下捲動、取消或多指觸碰不會換頁', () => {
    const { page, pointer } = setup();
    pointer('pointerdown', 220, 200);
    pointer('pointerup', 155, 10);
    pointer('pointerdown', 220, 50);
    pointer('pointercancel', 160, 55);
    pointer('pointerup', 50, 55);
    pointer('pointerdown', 60, 40);
    pointer('pointerdown', 100, 40, 2);
    pointer('pointerup', 240, 40);
    expect(page.left).toBe(0);
    expect(page.right).toBe(0);
  });
});
