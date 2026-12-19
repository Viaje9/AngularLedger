import { CommonModule } from "@angular/common";
import { NgModule } from "@angular/core";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { RouterModule } from "@angular/router";
import { SwipeDirective } from "./swipe.directive";

const imports = [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, SwipeDirective];

@NgModule({
  declarations: [],
  imports: [...imports],
  exports: [
    imports
  ],
})
export class SharedModule {}
