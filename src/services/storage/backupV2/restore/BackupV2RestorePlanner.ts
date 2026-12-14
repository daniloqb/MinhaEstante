import type { BackupRestoreMode } from '../contracts';
import type { RestoreCatalogSnapshot } from './catalog';
import { restoreCatalogDigest } from './digest';
import type { BackupV2RestoreCapabilities, BackupV2RestoreInspection, BackupV2RestorePlan, RestoreInspectionOptions } from './contracts';
import { checkRestoreCancelled, RestoreFailure } from './validation';
import { createRestorePlan, revalidateRestorePlan } from './planning';

/** The coordinator accepts ONLY read ports. There is deliberately no execute/confirm/restore method. */
export class BackupV2RestorePlanner<Source> {
  constructor(private readonly ports: {
    readonly catalog: { read(signal?: AbortSignal): Promise<RestoreCatalogSnapshot> };
    readonly inspect: (source: Source, options: RestoreInspectionOptions) => Promise<BackupV2RestoreInspection>;
    readonly capabilities: () => Promise<BackupV2RestoreCapabilities>;
  }) {}
  inspect(source: Source, options: RestoreInspectionOptions = {}) { return this.ports.inspect(source, options); }
  async analyze(source: Source, planId: string, options: RestoreInspectionOptions & { mode?: BackupRestoreMode } = {}) {
    const inspection = await this.inspect(source, options); checkRestoreCancelled(options.signal);
    const target = await this.ports.catalog.read(options.signal); checkRestoreCancelled(options.signal);
    const before = await restoreCatalogDigest(target), capabilities = await this.ports.capabilities(); checkRestoreCancelled(options.signal);
    const plan = await createRestorePlan({ planId, inspection, target, capabilities, mode: options.mode });
    // Do not hold a transaction while hashing ZIPs or while a user reviews the plan.
    const after = await this.ports.catalog.read(options.signal);
    if (await restoreCatalogDigest(after) !== before || after.domainRevision !== target.domainRevision) throw new RestoreFailure('CONFLICT', 'target.changed');
    checkRestoreCancelled(options.signal); return { inspection, plan };
  }
  async revalidate(plan: BackupV2RestorePlan, source: Source, options: Omit<RestoreInspectionOptions, 'complete'> = {}) {
    const inspection = await this.inspect(source, { ...options, complete: true }); checkRestoreCancelled(options.signal);
    const target = await this.ports.catalog.read(options.signal), capabilities = await this.ports.capabilities(); checkRestoreCancelled(options.signal);
    const result = await revalidateRestorePlan(plan, { inspection, target, capabilities });
    // Capability queries and digesting can yield while another tab/operation edits the library.
    // Revalidation needs the same closing snapshot boundary as initial planning.
    const after = await this.ports.catalog.read(options.signal); checkRestoreCancelled(options.signal);
    if (await restoreCatalogDigest(after) !== await restoreCatalogDigest(target) || after.domainRevision !== target.domainRevision) {
      return { current: false, reasons: [...new Set([...result.reasons, 'catalog-changed'])] };
    }
    checkRestoreCancelled(options.signal); return result;
  }
}
