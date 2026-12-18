/** DEV connection lifecycle only. A failed existing target is never replaced or repaired. */
export function androidRestoreSession<T>(readTarget: () => string | null, open: (id: string) => Promise<T>) {
  let runtime: T | undefined, opening: Promise<T> | undefined;
  return {
    exists: () => readTarget() !== null,
    ensure(): Promise<T> {
      if (runtime !== undefined) return Promise.resolve(runtime);
      const id = readTarget();
      if (!id) return Promise.reject(Object.assign(Error('DIRECTORY_UNAVAILABLE'), {code: 'DIRECTORY_UNAVAILABLE'}));
      opening ??= open(id).then(r => runtime = r).finally(() => {opening = undefined;});
      return opening;
    },
  };
}
