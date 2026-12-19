import { Component, signal, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { LoaderService } from '../../services/loader.service';

@Component({
    selector: 'app-loader',
    templateUrl: './loader.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './loader.component.css'
})
export class LoaderComponent implements OnInit {
  isLoading = signal(false)
  constructor(private loaderService: LoaderService) {
    this.loaderService.loading$.subscribe(state => {
      this.isLoading.set(state)
    });
  }

  ngOnInit(): void { }

}
