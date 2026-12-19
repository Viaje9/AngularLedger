import { MatDatepickerIntl, MatDatepickerModule } from '@angular/material/datepicker';
import { MatInputModule } from '@angular/material/input';
import { Injectable, NgModule } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE, NativeDateAdapter, provideNativeDateAdapter } from '@angular/material/core';


@Injectable()
class LedgerCalendarLabels extends MatDatepickerIntl {
  override calendarLabel = '日曆';
  override openCalendarLabel = '開啟日曆';
  override closeCalendarLabel = '關閉日曆';
  override prevMonthLabel = '上個月';
  override nextMonthLabel = '下個月';
  override prevYearLabel = '上一年';
  override nextYearLabel = '下一年';
  override prevMultiYearLabel = '上一組年份';
  override nextMultiYearLabel = '下一組年份';
  override switchToMonthViewLabel = '選擇日期';
  override switchToMultiYearViewLabel = '選擇年份';
  override formatYearRangeLabel(start: string, end: string) { return `${start} 年至 ${end} 年`; }
}

const MY_DATE_FORMATS = {
  parse: {
    dateInput: 'YYYY/MM/DD',
  },
  display: {
    dateInput: 'YYYY/MM/DD',
    monthYearLabel: 'YYYY MM',
    dateA11yLabel: 'YYYY/MM/DD',
    monthYearA11yLabel: 'YYYY MM',
  },
};

@Injectable()
class CustomDateAdapter extends NativeDateAdapter {
  override getDateNames(): string[] {
    return Array.from({ length: 31 }, (_, day) => String(day + 1));
  }

  override format(date: Date, displayFormat: Object): string {
    if (displayFormat === 'YYYY/MM/DD') {
      const day = date.getDate().toString().padStart(2, '0');
      const month = (date.getMonth() + 1).toString().padStart(2, '0');
      const year = date.getFullYear();
      return `${year}/${month}/${day}`;
    } else if (displayFormat === 'YYYY MM') {
      const month = (date.getMonth() + 1).toString().padStart(2, '0');
      return `${date.getFullYear()} 年 ${month} 月`;
    } else {
      return date.toDateString();
    }
  }
}

const modules = [
  MatFormFieldModule,
  MatInputModule,
  MatDatepickerModule
];


@NgModule({
  imports: [
    ...modules
  ],
  exports: [
    ...modules
  ],
  providers: [
    provideNativeDateAdapter(),
    { provide: MatDatepickerIntl, useClass: LedgerCalendarLabels },
    { provide: MAT_DATE_LOCALE, useValue: 'zh-TW' },
    {
      provide: DateAdapter, useClass: CustomDateAdapter
    },
    {
      provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS
    },
  ],
})
export class AngularMaterialDatepickerModule { }
