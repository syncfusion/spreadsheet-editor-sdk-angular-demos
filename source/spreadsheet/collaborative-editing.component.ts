import {
    AfterViewInit,
    Component,
    ElementRef,
    HostListener,
    Inject,
    OnDestroy,
    TemplateRef,
    ViewChild,
    ViewEncapsulation
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
    CollaborativeEditingHandlerService,
    SheetModel,
    SpreadsheetComponent,
    SpreadsheetModule
} from '@syncfusion/ej2-angular-spreadsheet';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import {
    TooltipComponent,
    TooltipModule
} from '@syncfusion/ej2-angular-popups';
import { CollaborationClient } from '@syncfusion/ej2-collaborator';
import { SBDescriptionComponent } from '../common/dp.component';
import { SBActionDescriptionComponent } from '../common/adp.component';
import { SpreadsheetEditorAdapter } from './spreadsheetEditorAdapter';
import { grossPay } from './data';

const SERVICE_URL: string =
    'https://appservice-267100-e9c8cxaab6a2dfeu.centralindia-01.azurewebsites.net/';

const collaboratorNames: string[] = [
    'Alex Morgan', 'Avery Brooks', 'Blake Turner', 'Cameron Reed',
    'Casey Parker', 'Charlie Evans', 'Dakota Hayes', 'Drew Bennett',
    'Elliot Cooper', 'Emerson Clark', 'Finley Adams', 'Frankie Collins',
    'Harper Lewis', 'Hayden Scott', 'Jamie Carter', 'Jordan Mitchell',
    'Jules Anderson', 'Kai Roberts', 'Kelly Morgan', 'Kendall Bailey',
    'Lane Foster', 'Logan Murphy', 'Marley Hughes', 'Morgan Bell',
    'Noel Richardson', 'Oakley Ward', 'Parker James', 'Payton Brooks',
    'Quinn Stewart', 'Reese Phillips', 'Remy Watson', 'Riley Turner',
    'Robin Coleman', 'Rowan Jenkins', 'Sage Perry', 'Sam Taylor',
    'Shawn Baker', 'Skyler Price', 'Spencer Russell', 'Sydney Griffin',
    'Taylor Foster', 'Terry Howard', 'Toby Simmons', 'Tracy Patterson',
    'Val Carter', 'Wesley Morris', 'Winter Bennett', 'Zion Parker',
    'Arden Wells', 'Bailey Ross'
];

@Component({
    selector: 'control-content',
    templateUrl: 'collaborative-editing.html',
    styleUrls: [
        'spreadsheet.css'
    ],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [
        CommonModule,
        SpreadsheetModule,
        ButtonModule,
        TooltipModule,
        SBActionDescriptionComponent,
        SBDescriptionComponent
    ],
    providers: [
        CollaborativeEditingHandlerService
    ]
})
export class CollaborativeEditingComponent
    implements AfterViewInit, OnDestroy {
    @ViewChild('spreadsheet')
    public spreadsheetObj: SpreadsheetComponent;

    @ViewChild('shareTooltip')
    public shareTooltip: TooltipComponent;

    @ViewChild('shareButton', { read: ElementRef })
    public shareButton: ElementRef<HTMLButtonElement>;

    @ViewChild('shareTooltipTemplate')
    public shareTooltipTemplate: TemplateRef<HTMLElement>;

    public copyButtonText: string = 'Copy URL';
    public shareUrl: string = '';
    public sheets: SheetModel[] = [
        {
            name: 'Gross Pay',
            ranges: [
                {
                    dataSource: grossPay(),
                    startCell: 'A1'
                }
            ]
        }
    ];

    private collaborationAdapter: SpreadsheetEditorAdapter | null = null;
    private collaborationClient: CollaborationClient | null = null;
    private collaborationInitialized: boolean = false;
    private collaborationReady: boolean = false;
    private roomName: string = '';
    private currentUserName: string = '';
    private copiedStateTimer: number;

    private readonly closeTooltipOnScroll = (): void => {
        this.closeShareTooltip();
    };

    public constructor(
        @Inject('sourceFiles') private sourceFiles: any
    ) {
        this.sourceFiles.files = [
            'spreadsheet.css',
            'collaborative-editing.css',
            'spreadsheetEditorAdapter.ts'
        ];
    }

    public ngAfterViewInit(): void {
        document.addEventListener(
            'scroll',
            this.closeTooltipOnScroll,
            true
        );
    }

    public ngOnDestroy(): void {
        document.removeEventListener(
            'scroll',
            this.closeTooltipOnScroll,
            true
        );

        if (this.copiedStateTimer) {
            window.clearTimeout(this.copiedStateTimer);
        }

        if (this.shareTooltip) {
            this.shareTooltip.close();
        }
    }

    @HostListener('document:mousedown', ['$event'])
    public handleDocumentMouseDown(event: MouseEvent): void {
        const target: Node = event.target as Node;
        const tooltipElement: HTMLElement = document.querySelector(
            '.collaboration-share-tooltip.e-tooltip-wrap.e-popup-open'
        ) as HTMLElement;
        const shareButtonElement: HTMLElement = this.shareButton
            ? this.shareButton.nativeElement
            : null;

        if (
            (shareButtonElement && shareButtonElement.contains(target)) ||
            (tooltipElement && tooltipElement.contains(target))
        ) {
            return;
        }

        this.closeShareTooltip();
    }

    @HostListener('window:resize')
    public handleWindowResize(): void {
        this.closeShareTooltip();
    }

    public async onCreated(): Promise<void> {
        await this.initializeCollaboration();
    }

    public onActionComplete(args: any): void {
        if (
            !this.collaborationReady ||
            !this.collaborationClient ||
            !this.collaborationAdapter
        ) {
            return;
        }

        this.collaborationAdapter.sendActionToServer(args);
    }

    public toggleShareTooltip(): void {
        if (!this.shareTooltip || !this.shareButton) {
            return;
        }

        this.shareUrl = this.getShareUrl();

        const tooltipElement: HTMLElement = document.querySelector(
            '.collaboration-share-tooltip.e-tooltip-wrap.e-popup-open'
        ) as HTMLElement;

        if (tooltipElement) {
            this.shareTooltip.close();
        } else {
            this.shareTooltip.open(this.shareButton.nativeElement);
        }
    }

    public closeShareTooltip(): void {
        if (this.shareTooltip) {
            this.shareTooltip.close();
        }
    }

    public selectShareUrl(event: FocusEvent): void {
        (event.currentTarget as HTMLInputElement).select();
    }

    public async copyShareUrl(): Promise<void> {
        const collaborationUrl: string =
            this.shareUrl || this.getShareUrl();

        try {
            await navigator.clipboard.writeText(collaborationUrl);
            this.showCopiedState();
        } catch (error) {
            const shareInput: HTMLInputElement = document.querySelector(
                '.collaboration-share-tooltip .collaboration-share-url'
            ) as HTMLInputElement;

            if (shareInput) {
                shareInput.select();
                document.execCommand('copy');
                this.showCopiedState();
            }
        }
    }

    private async initializeCollaboration(): Promise<void> {
        if (this.collaborationInitialized || !this.spreadsheetObj) {
            return;
        }

        this.collaborationInitialized = true;
        this.collaborationReady = false;
        this.roomName = this.resolveRoomName();
        this.currentUserName = this.getCurrentUserName();
        this.shareUrl = this.getShareUrl();

        this.collaborationAdapter = new SpreadsheetEditorAdapter(
            this.spreadsheetObj,
            SERVICE_URL,
            this.currentUserName,
            this.roomName
        );

        try {
            await this.collaborationAdapter.loadFromServer('Sample');

            this.collaborationClient = new CollaborationClient(
                this.collaborationAdapter,
                {
                    serviceUrl: SERVICE_URL,
                    currentUser: this.currentUserName
                }
            );

            await this.collaborationClient.joinRoomAsync(this.roomName);
            this.collaborationReady = true;

            console.log(
                '[Collaborative Editing] Joined room',
                this.roomName
            );
        } catch (error) {
            this.collaborationInitialized = false;
            this.collaborationReady = false;
            this.collaborationAdapter = null;
            this.collaborationClient = null;

            console.error(
                '[Collaborative Editing] Failed to join the room.',
                error
            );
        }
    }

    private resolveRoomName(): string {
        const currentUrl: URL = new URL(window.location.href);
        let roomId: string = (
            currentUrl.searchParams.get('id') || ''
        ).trim();

        if (!roomId) {
            roomId = Math.random().toString(32).slice(2);
            currentUrl.searchParams.set('id', roomId);

            window.history.replaceState(
                window.history.state,
                '',
                currentUrl.pathname +
                currentUrl.search +
                currentUrl.hash
            );
        }

        return roomId;
    }

    private getCurrentUserName(): string {
        const currentUrl: URL = new URL(window.location.href);
        const queryUserName: string = (
            currentUrl.searchParams.get('name') || ''
        ).trim();

        return queryUserName || this.generateCollaboratorName();
    }

    private generateCollaboratorName(): string {
        return collaboratorNames[
            Math.floor(Math.random() * collaboratorNames.length)
        ];
    }

    private getShareUrl(): string {
        const currentUrl: URL = new URL(window.location.href);
        const hashQueryIndex: number = currentUrl.hash.indexOf('?');

        if (hashQueryIndex > -1) {
            currentUrl.hash = currentUrl.hash.substring(0, hashQueryIndex);
        }

        currentUrl.searchParams.set('id', this.roomName);
        currentUrl.searchParams.delete('name');

        return currentUrl.toString();
    }

    private showCopiedState(): void {
        this.copyButtonText = 'Copied!';

        if (this.copiedStateTimer) {
            window.clearTimeout(this.copiedStateTimer);
        }

        this.copiedStateTimer = window.setTimeout(
            (): void => {
                this.copyButtonText = 'Copy URL';
            },
            3000
        );
    }
}
