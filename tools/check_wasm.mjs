// Validate a built Blood Horizon module: header, size, no imports, required exports.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const path = process.argv[2] || 'game.wasm';
const bytes = readFileSync(path);
assert.equal(bytes.subarray(0, 4).toString('binary'), '\0asm', 'missing wasm magic');
assert.equal(bytes[4], 1, 'unexpected wasm version');
assert.ok(bytes.length < 100000, `${path} is ${bytes.length} bytes; must stay below 100000`);

const module = new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), [], 'game.wasm must stay freestanding');

const exports = Object.fromEntries(WebAssembly.Module.exports(module).map(entry => [entry.name, entry.kind]));
for (const [name, kind] of [
  ['memory', 'memory'],
  ['blood_alloc', 'function'],
  ['blood_free', 'function'],
  ['bh_init', 'function'],
  ['bh_tick', 'function'],
  ['bh_audio', 'function'],
  ['bh_root', 'function'],
]) {
  assert.equal(exports[name], kind, `missing export ${name}`);
}

const instance = new WebAssembly.Instance(module, {});
if (instance.exports.__wasm_call_ctors) instance.exports.__wasm_call_ctors();
assert.equal(instance.exports.bh_root(0) >>> 0, 0xB100D001);

const digest = createHash('sha256').update(bytes).digest('hex');
console.log(`${path}: ${bytes.length} bytes sha256=${digest}`);
