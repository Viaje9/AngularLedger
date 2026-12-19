import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-page-header',
  imports: [RouterLink],
  template: `
    <header class="page-bar">
      @if (backTo(); as link) {
        <a class="icon-action" [routerLink]="link" [attr.aria-label]="backLabel()">
          <i class="fas fa-arrow-left" aria-hidden="true"></i>
        </a>
      } @else {
        <button class="icon-action" type="button" [attr.aria-label]="backLabel()" (click)="back.emit()">
          <i class="fas fa-arrow-left" aria-hidden="true"></i>
        </button>
      }
      <h1 [title]="title()">{{ title() }}</h1>
      <div class="bar-actions"><ng-content /></div>
    </header>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly backTo = input<string>();
  readonly backLabel = input('返回');
  readonly back = output<void>();
}
