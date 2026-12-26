// Clean Node v22 module resolution hook for upstream boisedude/mancala-game TypeScript sources.
// Maps '@/lib/*' and '@/types/*' to upstream/src/ and resolves extensionless relative imports.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const DEFAULT_SRC_ROOT = path.resolve(import.meta.dirname, 'upstream/src');
const SRC_ROOT = process.env.MANCALA_SRC_ROOT || DEFAULT_SRC_ROOT;

function resolveWithExt(base) {
  for (const cand of [base, base + '.ts', base + '.js', base + '.mjs', path.join(base, 'index.ts')]) {
    if (existsSync(cand)) return pathToFileURL(cand).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = resolveWithExt(path.join(SRC_ROOT, specifier.slice(2)));
      if (target) return { url: target, shortCircuit: true };
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file:')
    ) {
      const parentDir = path.dirname(new URL(context.parentURL).pathname);
      const target = resolveWithExt(path.resolve(parentDir, specifier));
      if (target) return { url: target, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
