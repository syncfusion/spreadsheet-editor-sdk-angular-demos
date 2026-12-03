import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';

// Syncfusion
import { SpreadsheetSampleModule } from '../spreadsheet/spreadsheet.module';

const appRoutes: any = [
    { path: 'spreadsheet', loadChildren: SpreadsheetSampleModule },
    { path: ':theme/spreadsheet/:sample', redirectTo: 'material/spreadsheet/default' }
];


@NgModule({
    imports: [
        SpreadsheetSampleModule,
        RouterModule.forRoot(appRoutes)
    ],
    declarations: [
    ],
    exports: [
        RouterModule,
    ]
})
export class SBRoutingModule { }