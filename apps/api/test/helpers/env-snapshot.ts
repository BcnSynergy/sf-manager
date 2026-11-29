// EN-138: saves the given environment variables and returns a function that
// puts them back (deleting the ones that were unset), so a suite that sets
// them per test leaves the process environment as it found it.
export function snapshotEnv(keys: readonly string[]): () => void {
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  return () => {
    for (const key of keys) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  };
}
