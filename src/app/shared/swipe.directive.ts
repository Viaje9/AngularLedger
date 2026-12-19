import { DestroyRef, Directive, ElementRef, inject, output, Renderer2 } from '@angular/core';

@Directive({
  selector: '[appSwipe]',
  host: {
    'style': 'touch-action: pan-y pinch-zoom',
    '(pointerdown)': 'start($event)',
    '(pointerup)': 'end($event)',
    '(pointercancel)': 'cancel()',
    '(lostpointercapture)': 'cancel()',
  },
})
export class SwipeDirective {
  readonly swipeLeft = output<void>();
  readonly swipeRight = output<void>();
  private origin?: PointerEvent;
  private ignoreClickUntil = 0;

  constructor() {
    // A swipe starting on an entry or a tag must not also activate that item.
    const element = inject(ElementRef<HTMLElement>).nativeElement;
    const stopListening = inject(Renderer2).listen(element, 'click', (event: MouseEvent) => {
      if (event.detail > 0 && event.timeStamp <= this.ignoreClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, { capture: true });
    inject(DestroyRef).onDestroy(stopListening);
  }

  start(event: PointerEvent) {
    this.ignoreClickUntil = 0;
    this.origin = event.isPrimary && event.button === 0 ? event : undefined;
  }

  cancel() {
    this.origin = undefined;
  }

  end(event: PointerEvent) {
    const start = this.origin;
    this.cancel();
    if (!start || event.pointerId !== start.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy) * 1.5 || event.timeStamp - start.timeStamp > 650) return;
    this.ignoreClickUntil = event.timeStamp + 400;
    if (dx < 0) this.swipeLeft.emit();
    else this.swipeRight.emit();
  }
}
