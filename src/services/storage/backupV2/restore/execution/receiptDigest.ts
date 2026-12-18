import {canonical,digestBlob} from '../../export/prepare';
import type {RestoreExecutionRecord} from './contracts';
export function stagingDigest(record:RestoreExecutionRecord) {
  return digestBlob(new Blob([canonical({files:record.files,receipts:record.receipts})]));
}
