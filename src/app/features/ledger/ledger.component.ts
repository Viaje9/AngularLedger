import { Component, type OnInit, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
    selector: 'app-ledger',
    imports: [RouterOutlet],
    templateUrl: './ledger.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './ledger.component.css'
})
export class LedgerComponent implements OnInit {

  ngOnInit(): void { }

}
