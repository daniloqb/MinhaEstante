import { useEffect, useRef } from 'react';
import type { Book } from '../../types/book';
import type { EntryBookLink, PersonalEntry } from '../../types/personalEntry';
import type { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import type { WoodPalette } from '../../theme/woodTheme';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { DatabaseService } from '../../services/database/databaseService';
import { entriesChanged } from '../../services/journey/context';
import { useI18n } from '../../i18n/I18nContext';
import { PersonalEntryForm } from './PersonalEntryForm';
export function InspiredReflectionForm({ entry, links, books, palette, service, catalogId, onClose, onCreated }: {
  entry:PersonalEntry; links:EntryBookLink[]; books:Book[]; palette:WoodPalette; service:Partial<PersonalEntryService>; catalogId:string;
  onClose:()=>void; onCreated:(uuid:string)=>Promise<void>;
}) {
  const {t:{journey:j}}=useI18n();
  const alive=useRef(true),permitted=useRef(false);
  useEffect(()=>{
    alive.current=true;let release:(()=>void)|undefined;
    try{release=DatabaseService.getInstance().beginLibraryInteraction();permitted.current=true;}catch{/* The save reports a context change while preserving the draft. */}
    return()=>{alive.current=false;permitted.current=false;release?.();};
  },[]);
  const primary=links.find(link=>link.isPrimary)??links[0];
  const suggestion=books.find(book=>book.uuid===primary?.bookUuid);
  return <PersonalEntryForm palette={palette} books={books} entry={null} links={[]} defaultType="reflection" allowedTypes={['reflection']}
    initialBookUuids={suggestion?.uuid?[suggestion.uuid]:[]} initialPrimary={suggestion?.uuid??null}
    notice={suggestion?j.suggestedBookHint:j.reflectionFromHint} onCancel={onClose} onSave={async(input,bookUuids,primaryBook)=>{
      if(!permitted.current||!service.createInspiredReflection||activeCatalogId()!==catalogId)throw Error('CONTEXT_CHANGED');
      const created=await service.createInspiredReflection(entry.uuid,input,bookUuids,primaryBook);
      if(!alive.current||activeCatalogId()!==catalogId)return;
      onClose();await onCreated(created.uuid);entriesChanged();
    }}/>;
}
