import type {RestoreLocale} from '../backupRestoreUi/messages';

const pt = {
  title: 'Operações de exportação pendentes', review: 'Revisar operação', verify: 'Verificar exportação', reconcile: 'Reconciliar',
  close: 'Encerrar tentativa abandonada', start: 'Iniciar nova exportação', confirm: 'Confirmar decisão',
  notice: 'Confirmo o encerramento desta tentativa. Um documento externo desconhecido pode existir e será preservado. Esta decisão não confirma um backup válido nem altera a biblioteca.',
  reconcileNotice: 'Confirmo a reconciliação após nova leitura do ZIP e revalidação da origem. Nenhum ZIP será regravado.',
  empty: 'Nenhuma exportação pendente.', selected: 'Destino selecionado', unknown: 'Destino desconhecido', audit: 'Decisões registradas',
  reasons: {ACTIVE_OPERATION: 'Operação, callback ou lease ativo. Aguarde seu encerramento.', HISTORICAL_READ_ONLY: 'Evidência histórica protegida. Consulta somente leitura.',
    SOURCE_REVIEW_REQUIRED: 'A identidade ou o estado da origem exige revisão.', RESOLVED: 'Decisão persistida. Arquivos preservados.',
    SELECTION_ABANDONED: 'Contexto anterior encerrado, lease livre e nenhum destino ou recibo vinculado. Pode encerrar mediante confirmação.',
    VERIFIED_NOW: 'ZIP, manifesto, entradas, recibo e origem conferidos. Reconciliação disponível.', VERIFICATION_REQUIRED: 'Há destino e recibo. É necessário verificar os bytes atuais.',
    NEEDS_REVIEW: 'Estado inconclusivo. Arquivos e evidências preservados; nova exportação bloqueada.', RECOVERY_REQUIRED: 'Há exportação inconclusiva. Revise as operações.',
    PERMISSION_REQUIRED: 'Permissão persistida de leitura ausente ou revogada. Revisão pendente.', INTEGRITY_MISMATCH: 'A integridade diverge do recibo. Revisão pendente.',
    READY: 'Nova exportação independente permitida.'},
};
type Text = Omit<typeof pt, 'reasons'> & {reasons: Record<string,string>};
const baseMessages: Record<RestoreLocale,Text> = {
  'pt-BR': pt,
  'en-US': {title:'Pending export operations',review:'Review operation',verify:'Verify export',reconcile:'Reconcile',close:'Close abandoned attempt',start:'Start new export',confirm:'Confirm decision',
    notice:'I confirm closing this attempt. An unknown external document may exist and will be preserved. This decision does not confirm a valid backup or change the library.',
    reconcileNotice:'I confirm reconciliation after reading the ZIP again and revalidating the source. No ZIP will be rewritten.',empty:'No pending exports.',selected:'Destination selected',unknown:'Destination unknown',audit:'Recorded decisions',
    reasons:{ACTIVE_OPERATION:'An operation, callback or lease is active. Wait for it to end.',HISTORICAL_READ_ONLY:'Protected historical evidence. Read only.',SOURCE_REVIEW_REQUIRED:'Source identity or state needs review.',RESOLVED:'Decision persisted. Files preserved.',SELECTION_ABANDONED:'Previous context ended; lease free; no linked destination or receipt. Explicit closure is available.',VERIFIED_NOW:'ZIP, manifest, entries, receipt and source checked. Reconciliation available.',VERIFICATION_REQUIRED:'Destination and receipt recorded. Verify current bytes.',NEEDS_REVIEW:'Inconclusive state. Files preserved; new export blocked.',RECOVERY_REQUIRED:'An export is unresolved. Review operations.',PERMISSION_REQUIRED:'Persisted read permission missing or revoked.',INTEGRITY_MISMATCH:'Integrity differs from the receipt. Review required.',READY:'An independent new export is allowed.'}},
  'es-ES': {title:'Operaciones de exportación pendientes',review:'Revisar operación',verify:'Verificar exportación',reconcile:'Conciliar',close:'Cerrar intento abandonado',start:'Iniciar nueva exportación',confirm:'Confirmar decisión',
    notice:'Confirmo el cierre de este intento. Puede existir un documento externo desconocido que se conservará. Esta decisión no confirma un backup válido ni modifica la biblioteca.',
    reconcileNotice:'Confirmo la conciliación tras volver a leer el ZIP y revalidar el origen. No se reescribirá ningún ZIP.',empty:'Sin exportaciones pendientes.',selected:'Destino seleccionado',unknown:'Destino desconocido',audit:'Decisiones registradas',
    reasons:{ACTIVE_OPERATION:'Operación, callback o lease activo. Espere a que termine.',HISTORICAL_READ_ONLY:'Evidencia histórica protegida. Solo lectura.',SOURCE_REVIEW_REQUIRED:'La identidad o el estado del origen requiere revisión.',RESOLVED:'Decisión persistida. Archivos conservados.',SELECTION_ABANDONED:'Contexto anterior terminado, lease libre, sin destino ni recibo vinculado. Puede confirmar el cierre.',VERIFIED_NOW:'ZIP, manifiesto, entradas, recibo y origen verificados. Conciliación disponible.',VERIFICATION_REQUIRED:'Destino y recibo registrados. Verifique los bytes actuales.',NEEDS_REVIEW:'Estado inconcluso. Archivos conservados; nueva exportación bloqueada.',RECOVERY_REQUIRED:'Hay una exportación sin resolver. Revise las operaciones.',PERMISSION_REQUIRED:'Permiso persistente de lectura ausente o revocado.',INTEGRITY_MISMATCH:'La integridad difiere del recibo. Revisión pendiente.',READY:'Nueva exportación independiente permitida.'}},
  'fr-FR': {title:'Opérations d’exportation en attente',review:'Examiner l’opération',verify:'Vérifier l’exportation',reconcile:'Réconcilier',close:'Clore la tentative abandonnée',start:'Nouvelle exportation',confirm:'Confirmer la décision',
    notice:'Je confirme la clôture. Un document externe inconnu peut exister et sera conservé. Cette décision ne confirme pas une sauvegarde valide et ne modifie pas la bibliothèque.',
    reconcileNotice:'Je confirme la réconciliation après relecture du ZIP et nouvelle validation de la source. Aucun ZIP ne sera réécrit.',empty:'Aucune exportation en attente.',selected:'Destination sélectionnée',unknown:'Destination inconnue',audit:'Décisions enregistrées',
    reasons:{ACTIVE_OPERATION:'Opération, callback ou verrou actif. Attendez la fin.',HISTORICAL_READ_ONLY:'Preuve historique protégée. Lecture seule.',SOURCE_REVIEW_REQUIRED:'L’identité ou l’état de la source doit être examiné.',RESOLVED:'Décision persistée. Fichiers conservés.',SELECTION_ABANDONED:'Contexte précédent terminé, verrou libre, aucune destination ni reçu associé. Clôture explicite possible.',VERIFIED_NOW:'ZIP, manifeste, entrées, reçu et source vérifiés. Réconciliation disponible.',VERIFICATION_REQUIRED:'Destination et reçu enregistrés. Vérifiez les octets actuels.',NEEDS_REVIEW:'État indéterminé. Fichiers conservés ; nouvel export bloqué.',RECOVERY_REQUIRED:'Une exportation reste indéterminée. Examinez les opérations.',PERMISSION_REQUIRED:'Autorisation de lecture persistante absente ou révoquée.',INTEGRITY_MISMATCH:'L’intégrité diffère du reçu. Examen nécessaire.',READY:'Nouvelle exportation indépendante autorisée.'}},
  'de-DE': {title:'Ausstehende Exportvorgänge',review:'Vorgang prüfen',verify:'Export überprüfen',reconcile:'Abgleichen',close:'Verlassenen Versuch abschließen',start:'Neuen Export starten',confirm:'Entscheidung bestätigen',
    notice:'Ich bestätige den Abschluss. Ein unbekanntes externes Dokument kann bestehen und bleibt erhalten. Diese Entscheidung bestätigt kein gültiges Backup und ändert die Bibliothek nicht.',
    reconcileNotice:'Ich bestätige den Abgleich nach erneutem Lesen der ZIP und Prüfung der Quelle. Keine ZIP wird neu geschrieben.',empty:'Keine ausstehenden Exporte.',selected:'Ziel ausgewählt',unknown:'Ziel unbekannt',audit:'Gespeicherte Entscheidungen',
    reasons:{ACTIVE_OPERATION:'Vorgang, Callback oder Sperre aktiv. Warten Sie auf das Ende.',HISTORICAL_READ_ONLY:'Geschützter historischer Nachweis. Nur Lesen.',SOURCE_REVIEW_REQUIRED:'Identität oder Zustand der Quelle erfordert Prüfung.',RESOLVED:'Entscheidung gespeichert. Dateien erhalten.',SELECTION_ABANDONED:'Vorheriger Kontext beendet, Sperre frei, kein Ziel oder Beleg verknüpft. Expliziter Abschluss möglich.',VERIFIED_NOW:'ZIP, Manifest, Einträge, Beleg und Quelle geprüft. Abgleich verfügbar.',VERIFICATION_REQUIRED:'Ziel und Beleg gespeichert. Aktuelle Bytes prüfen.',NEEDS_REVIEW:'Unklarer Zustand. Dateien erhalten; neuer Export gesperrt.',RECOVERY_REQUIRED:'Ein Export ist ungeklärt. Vorgänge prüfen.',PERMISSION_REQUIRED:'Dauerhafte Leseberechtigung fehlt oder wurde widerrufen.',INTEGRITY_MISMATCH:'Integrität weicht vom Beleg ab. Prüfung erforderlich.',READY:'Neuer unabhängiger Export erlaubt.'}},
  'it-IT': {title:'Operazioni di esportazione in sospeso',review:'Esamina operazione',verify:'Verifica esportazione',reconcile:'Riconcilia',close:'Chiudi tentativo abbandonato',start:'Avvia nuova esportazione',confirm:'Conferma decisione',
    notice:'Confermo la chiusura. Potrebbe esistere un documento esterno sconosciuto che sarà conservato. Questa decisione non conferma un backup valido e non modifica la biblioteca.',
    reconcileNotice:'Confermo la riconciliazione dopo una nuova lettura dello ZIP e la verifica dell’origine. Nessuno ZIP sarà riscritto.',empty:'Nessuna esportazione in sospeso.',selected:'Destinazione selezionata',unknown:'Destinazione sconosciuta',audit:'Decisioni registrate',
    reasons:{ACTIVE_OPERATION:'Operazione, callback o blocco attivo. Attendere la fine.',HISTORICAL_READ_ONLY:'Evidenza storica protetta. Sola lettura.',SOURCE_REVIEW_REQUIRED:'Identità o stato dell’origine da esaminare.',RESOLVED:'Decisione persistita. File conservati.',SELECTION_ABANDONED:'Contesto precedente terminato, blocco libero, nessuna destinazione o ricevuta collegata. Chiusura esplicita disponibile.',VERIFIED_NOW:'ZIP, manifesto, voci, ricevuta e origine verificati. Riconciliazione disponibile.',VERIFICATION_REQUIRED:'Destinazione e ricevuta registrate. Verificare i byte attuali.',NEEDS_REVIEW:'Stato inconcludente. File conservati; nuova esportazione bloccata.',RECOVERY_REQUIRED:'Esportazione irrisolta. Esaminare le operazioni.',PERMISSION_REQUIRED:'Permesso persistente di lettura assente o revocato.',INTEGRITY_MISMATCH:'Integrità diversa dalla ricevuta. Verifica necessaria.',READY:'Nuova esportazione indipendente consentita.'}},
};

const decisionMessages = {
  "pt-BR": {
    "inspect": "Examinar destino sem confirmar backup",
    "retire": "Encerrar tentativa sem confirmar backup",
    "retireNotice": "Confirmo o encerramento administrativo desta tentativa já terminada. O documento externo e o journal anterior serão preservados. A saída antiga permanece NÃO CONFIRMADA e não deve ser usada como backup. Esta decisão não altera a biblioteca; uma nova exportação exigirá outro identificador e nova escolha de destino.",
    "receiptPresent": "Recibo registrado",
    "receiptAbsent": "Sem recibo confirmado",
    "closedUnconfirmed": "Tentativa encerrada; saída não confirmada",
    "reasons": {
      "ENDED_UNCONFIRMED": "A tentativa terminou e o runtime não tem sessão ou escrita ativa. O destino permanece não confirmado. É possível examinar o acesso ou confirmar o encerramento administrativo.",
      "VERIFIED_OUTPUT_ONLY": "Os bytes do ZIP conferem com o recibo. A origem ativa não possui a prova nativa necessária para reconciliação; não será declarada concluída."
    },
    "external": {
      "unchecked": "Destino ainda não examinado",
      "present-unconfirmed": "Documento acessível, conteúdo não confirmado",
      "present-empty-unconfirmed": "Documento vazio nesta leitura; não é backup confirmado",
      "inaccessible": "Destino inacessível; conteúdo preservado e não confirmado",
      "receipt-verified": "Documento verificado contra o recibo"
    },
    "stages": {
      "failed": "Falha na tentativa",
      "cancelled": "Tentativa cancelada",
      "selecting": "Selecionando destino",
      "completed": "Exportação concluída",
      "abandoned": "Tentativa abandonada encerrada",
      "closed-unconfirmed": "Tentativa encerrada; saída não confirmada"
    },
    "unavailable": "Revisão indisponível. Tente consultar novamente."
  },
  "en-US": {
    "inspect": "Inspect destination without confirming backup",
    "retire": "Close attempt without confirming backup",
    "retireNotice": "I confirm administratively closing this ended attempt. The external document and original journal will be preserved. The old output remains UNCONFIRMED and must not be used as a backup. This decision does not change the library; a new export requires another identifier and a new destination choice.",
    "receiptPresent": "Receipt recorded",
    "receiptAbsent": "No confirmed receipt",
    "closedUnconfirmed": "Attempt closed; output unconfirmed",
    "reasons": {
      "ENDED_UNCONFIRMED": "The attempt ended and the runtime has no active session or writer. The destination remains unconfirmed. You may inspect access or explicitly close the attempt.",
      "VERIFIED_OUTPUT_ONLY": "ZIP bytes match the receipt. The active source lacks the native proof required for reconciliation; the export will not be marked completed."
    },
    "external": {
      "unchecked": "Destination not inspected yet",
      "present-unconfirmed": "Document accessible; content unconfirmed",
      "present-empty-unconfirmed": "Document empty at this read; not a confirmed backup",
      "inaccessible": "Destination inaccessible; content preserved and unconfirmed",
      "receipt-verified": "Document verified against receipt"
    },
    "stages": {
      "failed": "Attempt failed",
      "cancelled": "Attempt cancelled",
      "selecting": "Selecting destination",
      "completed": "Export completed",
      "abandoned": "Abandoned attempt closed",
      "closed-unconfirmed": "Attempt closed; output unconfirmed"
    },
    "unavailable": "Review unavailable. Try checking again."
  },
  "es-ES": {
    "inspect": "Examinar destino sin confirmar copia",
    "retire": "Cerrar intento sin confirmar copia",
    "retireNotice": "Confirmo el cierre administrativo de este intento terminado. Se conservarán el documento externo y el journal original. La salida anterior sigue SIN CONFIRMAR y no debe usarse como copia. Esta decisión no modifica la biblioteca; otra exportación requiere otro identificador y una nueva elección de destino.",
    "receiptPresent": "Recibo registrado",
    "receiptAbsent": "Sin recibo confirmado",
    "closedUnconfirmed": "Intento cerrado; salida sin confirmar",
    "reasons": {
      "ENDED_UNCONFIRMED": "El intento terminó y no hay sesión ni escritura activa. El destino sigue sin confirmar. Puede examinar el acceso o confirmar el cierre administrativo.",
      "VERIFIED_OUTPUT_ONLY": "Los bytes ZIP coinciden con el recibo. Falta la prueba nativa del origen activo para conciliar; no se marcará completado."
    },
    "external": {
      "unchecked": "Destino aún no examinado",
      "present-unconfirmed": "Documento accesible; contenido sin confirmar",
      "present-empty-unconfirmed": "Documento vacío en esta lectura; no es copia confirmada",
      "inaccessible": "Destino inaccesible; contenido conservado sin confirmar",
      "receipt-verified": "Documento verificado con el recibo"
    },
    "stages": {
      "failed": "Intento fallido",
      "cancelled": "Intento cancelado",
      "selecting": "Seleccionando destino",
      "completed": "Exportación completada",
      "abandoned": "Intento abandonado cerrado",
      "closed-unconfirmed": "Intento cerrado; salida sin confirmar"
    },
    "unavailable": "Revisión no disponible. Consulte de nuevo."
  },
  "fr-FR": {
    "inspect": "Examiner la destination sans confirmer la sauvegarde",
    "retire": "Clore la tentative sans confirmer la sauvegarde",
    "retireNotice": "Je confirme la clôture administrative de cette tentative terminée. Le document externe et le journal original seront conservés. L’ancienne sortie reste NON CONFIRMÉE et ne doit pas servir de sauvegarde. La bibliothèque reste intacte ; un nouvel export exige un nouvel identifiant et un nouveau choix de destination.",
    "receiptPresent": "Reçu enregistré",
    "receiptAbsent": "Aucun reçu confirmé",
    "closedUnconfirmed": "Tentative close ; sortie non confirmée",
    "reasons": {
      "ENDED_UNCONFIRMED": "La tentative est terminée, sans session ni écriture active. La destination reste non confirmée. Vous pouvez examiner l’accès ou confirmer la clôture administrative.",
      "VERIFIED_OUTPUT_ONLY": "Les octets ZIP correspondent au reçu. La preuve native de la source active manque pour réconcilier ; aucun achèvement ne sera déclaré."
    },
    "external": {
      "unchecked": "Destination non examinée",
      "present-unconfirmed": "Document accessible ; contenu non confirmé",
      "present-empty-unconfirmed": "Document vide à cette lecture ; sauvegarde non confirmée",
      "inaccessible": "Destination inaccessible ; contenu conservé et non confirmé",
      "receipt-verified": "Document vérifié avec le reçu"
    },
    "stages": {
      "failed": "Tentative échouée",
      "cancelled": "Tentative annulée",
      "selecting": "Sélection de destination",
      "completed": "Exportation terminée",
      "abandoned": "Tentative abandonnée close",
      "closed-unconfirmed": "Tentative close ; sortie non confirmée"
    },
    "unavailable": "Examen indisponible. Réessayez."
  },
  "de-DE": {
    "inspect": "Ziel prüfen ohne Backup zu bestätigen",
    "retire": "Versuch ohne Backup-Bestätigung abschließen",
    "retireNotice": "Ich bestätige den administrativen Abschluss dieses beendeten Versuchs. Externes Dokument und ursprüngliches Journal bleiben erhalten. Die alte Ausgabe bleibt UNBESTÄTIGT und darf nicht als Backup verwendet werden. Die Bibliothek bleibt unverändert; ein neuer Export benötigt eine andere Kennung und eine neue Zielauswahl.",
    "receiptPresent": "Beleg gespeichert",
    "receiptAbsent": "Kein bestätigter Beleg",
    "closedUnconfirmed": "Versuch abgeschlossen; Ausgabe unbestätigt",
    "reasons": {
      "ENDED_UNCONFIRMED": "Der Versuch ist beendet, ohne aktive Sitzung oder Schreibvorgang. Das Ziel bleibt unbestätigt. Zugriff prüfen oder administrativen Abschluss bestätigen.",
      "VERIFIED_OUTPUT_ONLY": "ZIP-Bytes stimmen mit dem Beleg überein. Der aktive Quelle fehlt der native Nachweis für den Abgleich; kein Abschluss wird bestätigt."
    },
    "external": {
      "unchecked": "Ziel noch nicht geprüft",
      "present-unconfirmed": "Dokument zugänglich; Inhalt unbestätigt",
      "present-empty-unconfirmed": "Dokument bei diesem Lesen leer; kein bestätigtes Backup",
      "inaccessible": "Ziel unzugänglich; Inhalt erhalten und unbestätigt",
      "receipt-verified": "Dokument mit Beleg geprüft"
    },
    "stages": {
      "failed": "Versuch fehlgeschlagen",
      "cancelled": "Versuch abgebrochen",
      "selecting": "Ziel wird ausgewählt",
      "completed": "Export abgeschlossen",
      "abandoned": "Verlassener Versuch abgeschlossen",
      "closed-unconfirmed": "Versuch abgeschlossen; Ausgabe unbestätigt"
    },
    "unavailable": "Prüfung nicht verfügbar. Erneut versuchen."
  },
  "it-IT": {
    "inspect": "Esamina destinazione senza confermare il backup",
    "retire": "Chiudi tentativo senza confermare il backup",
    "retireNotice": "Confermo la chiusura amministrativa di questo tentativo terminato. Documento esterno e journal originale saranno conservati. Il vecchio risultato resta NON CONFERMATO e non deve essere usato come backup. La biblioteca rimane intatta; una nuova esportazione richiede un altro identificatore e una nuova scelta di destinazione.",
    "receiptPresent": "Ricevuta registrata",
    "receiptAbsent": "Nessuna ricevuta confermata",
    "closedUnconfirmed": "Tentativo chiuso; risultato non confermato",
    "reasons": {
      "ENDED_UNCONFIRMED": "Il tentativo è terminato senza sessione o scrittura attiva. La destinazione resta non confermata. Esamina l’accesso o conferma la chiusura amministrativa.",
      "VERIFIED_OUTPUT_ONLY": "I byte ZIP corrispondono alla ricevuta. Manca la prova nativa dell’origine attiva per riconciliare; non sarà dichiarato completato."
    },
    "external": {
      "unchecked": "Destinazione non ancora esaminata",
      "present-unconfirmed": "Documento accessibile; contenuto non confermato",
      "present-empty-unconfirmed": "Documento vuoto a questa lettura; backup non confermato",
      "inaccessible": "Destinazione inaccessibile; contenuto conservato non confermato",
      "receipt-verified": "Documento verificato con ricevuta"
    },
    "stages": {
      "failed": "Tentativo fallito",
      "cancelled": "Tentativo annullato",
      "selecting": "Selezione destinazione",
      "completed": "Esportazione completata",
      "abandoned": "Tentativo abbandonato chiuso",
      "closed-unconfirmed": "Tentativo chiuso; risultato non confermato"
    },
    "unavailable": "Revisione non disponibile. Riprova."
  }
};
type Extra = Omit<typeof decisionMessages['pt-BR'],'reasons'|'external'|'stages'> & {reasons:Record<string,string>;external:Record<string,string>;stages:Record<string,string>};
function textFor(locale:RestoreLocale):Text & Extra {
  const base=baseMessages[locale],extra=decisionMessages[locale];
  return {...base,...extra,reasons:{...base.reasons,...extra.reasons}};
}
export const exportRecoveryMessages = {
  'pt-BR':textFor('pt-BR'),'en-US':textFor('en-US'),'es-ES':textFor('es-ES'),
  'fr-FR':textFor('fr-FR'),'de-DE':textFor('de-DE'),'it-IT':textFor('it-IT'),
};
