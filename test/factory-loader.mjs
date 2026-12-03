// Node ESM loader hooks for the headless factory sim (test/factory-sim.js): the built front end in dist/ is plain ES modules
// with bare 'three' imports (an import map in the browser). Here 'three' resolves to node_modules/three, and every .js under
// dist/ loads as an ES module although the package is commonjs.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = pathToFileURL(path.join(root, 'dist') + path.sep).href;
const threeDir = path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');

export function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: pathToFileURL(path.join(threeDir, 'build', 'three.module.js')).href, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: pathToFileURL(path.join(threeDir, 'examples', 'jsm', specifier.slice(13))).href, shortCircuit: true };
  return next(specifier, context);
}

export function load(url, context, next) {
  if (url.startsWith(dist) && url.endsWith('.js')) return { format: 'module', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true };
  return next(url, context);
}
