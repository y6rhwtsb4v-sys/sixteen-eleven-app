// Builds only the test bundle (dist-test/engine.js).
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const buildTest = () => build({ entryPoints: [path.join(root, 'src/test-entry.js')], bundle: true, format: 'iife', target: 'es2020', outfile: path.join(root, 'dist-test/engine.js'), logLevel: 'warning' });
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildTest();
