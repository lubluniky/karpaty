// Кодировщик basisu 2.50 без сборки: готовый WASI из репозитория Basis Universal, запускает сам node. Один поток на процесс.
//   node tools/tex/basisu.mjs <basisu_st.wasm> <параметры basisu…>
import { readFileSync } from 'node:fs';
import { WASI } from 'node:wasi';
const [, , wasm, ...args] = process.argv, w = new WASI({ version: 'preview1', args: ['basisu', ...args], preopens: { '/': '/' } });
const { instance } = await WebAssembly.instantiate(readFileSync(wasm), w.getImportObject()); process.exitCode = w.start(instance);
