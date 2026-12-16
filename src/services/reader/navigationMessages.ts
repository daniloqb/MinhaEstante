import type {LocaleId} from '../../i18n/types';
const texts:Record<LocaleId,string[]>={
 'pt-BR':['Ir para','Ir','Cancelar','Localização','Calculando progresso…','Progresso indisponível','Percentual (0–100)','Informe um valor entre','e'],
 'en-US':['Go to','Go','Cancel','Location','Calculating progress…','Progress unavailable','Percentage (0–100)','Enter a value between','and'],
 'es-ES':['Ir a','Ir','Cancelar','Ubicación','Calculando progreso…','Progreso no disponible','Porcentaje (0–100)','Introduce un valor entre','y'],
 'fr-FR':['Aller à','Aller','Annuler','Position','Calcul du progrès…','Progrès indisponible','Pourcentage (0–100)','Saisissez une valeur entre','et'],
 'de-DE':['Gehe zu','Los','Abbrechen','Position','Fortschritt wird berechnet…','Fortschritt nicht verfügbar','Prozent (0–100)','Wert eingeben zwischen','und'],
 'it-IT':['Vai a','Vai','Annulla','Posizione','Calcolo avanzamento…','Avanzamento non disponibile','Percentuale (0–100)','Inserisci un valore tra','e'],
};
export function navigationMessages(locale:LocaleId){const t=texts[locale]??texts['pt-BR'];return {goTo:t[0],go:t[1],cancel:t[2],location:t[3],calculating:t[4],progressUnavailable:t[5],percentageLabel:t[6],range:t[7],rangeAnd:t[8]};}
