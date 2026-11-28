import { SpreadsheetComponent } from '@syncfusion/ej2-angular-spreadsheet';
import type {
    ICollaborationActionData,
    ICollaborationProvider
} from '@syncfusion/ej2-collaborator';

export class SpreadsheetEditorAdapter
    implements ICollaborationProvider {
    private spreadsheet: SpreadsheetComponent;
    private serviceUrl: string;
    private currentUser: string;
    private roomName: string;
    public currentRoomName: string = '';

    public constructor(
        spreadsheet: SpreadsheetComponent,
        serviceUrl: string,
        currentUser: string,
        roomName: string
    ) {
        this.spreadsheet = spreadsheet;
        this.serviceUrl = serviceUrl.endsWith('/')
            ? serviceUrl
            : serviceUrl + '/';
        this.currentUser = currentUser;
        this.roomName = roomName;
        this.currentRoomName = roomName;
    }

    public async loadFromServer(fileName: string): Promise<string> {
        if (!this.spreadsheet.collaborativeEditingModule) {
            throw new Error(
                'CollaborativeEditing module is unavailable. Ensure that ' +
                'CollaborativeEditingHandlerService is provided and ' +
                'enableCollaborativeEditing is set to true.'
            );
        }

        const response: Response = await fetch(
            this.serviceUrl + 'api/CollaborativeEditing/ImportFile',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    fileName: fileName,
                    roomName: this.roomName
                })
            }
        );

        if (!response.ok) {
            throw new Error(
                'Failed to load document from collaborative editing service.'
            );
        }

        const responseText: string = await response.text();
        const data: any = JSON.parse(responseText);

        this.spreadsheet.collaborativeEditingModule.updateRoomInfo(
            this.roomName,
            data.version,
            this.serviceUrl + 'api/CollaborativeEditing/'
        );

        this.spreadsheet.collaborativeEditingModule.setLocalUser(
            this.currentUser
        );

        if (data.sfdt) {
            this.spreadsheet.openFromJson({
                file: data.sfdt
            });
        }

        return this.roomName;
    }

    public sendActionToServer(action: any): void {
        if (!action) {
            return;
        }

        this.spreadsheet.collaborativeEditingModule.sendActionToServer(action);
    }

    public applyRemoteAction(
        action: string,
        data: ICollaborationActionData
    ): void {
        if (!data) {
            return;
        }

        this.spreadsheet.collaborativeEditingModule.applyRemoteAction(
            action,
            (data as any).payload
        );
    }
}
