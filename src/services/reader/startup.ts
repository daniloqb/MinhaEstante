import {Capacitor} from '@capacitor/core';
import {attachmentsDevEnabled} from '../storage/digital/attachmentsDevGate';
import {DatabaseService} from '../database/databaseService';
import {reconcilePdfSessions} from './PdfReading';
export async function recoverPdfReading(bookIds:readonly number[]) {
  if(Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('PdfReader')&&await attachmentsDevEnabled())
    await reconcilePdfSessions(DatabaseService.getInstance(),bookIds);
}
