import { Component, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { LoaderComponent } from '../loader/loader.component';

@Component({
    selector: 'app-layout',
    imports: [RouterModule, LoaderComponent],
    templateUrl: './layout.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './layout.component.css'
})
export class LayoutComponent implements OnInit {

  ngOnInit(): void { }

}
