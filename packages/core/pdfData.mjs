// Writes the files pdf.js asks for while it reads a PDF into dist, as modules of base64 text: the decoders of fax,
// JBIG2 and JPEG 2000 images, and the character maps of the Chinese, Japanese and Korean fonts a PDF names without
// holding them. A module loads through every bundler a site may use, where a binary file beside a script does not.
// Each module opens with the licences of the files it holds, in a comment minifiers keep.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const pdfjs = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const target = path.join(import.meta.dirname, 'dist/attachments/pdfData');

function writeModule(name, folder, isNeeded) {
  const names = readdirSync(path.join(pdfjs, folder));
  const read = (file, encoding) => readFileSync(path.join(pdfjs, folder, file), encoding);
  const files = names.filter(isNeeded);
  const licences = names.filter((file) => /^LICENSE(_PDFJS)?(_JBIG2|_OPENJPEG)?$/.test(file));
  if (!files.length || !licences.length) {
    throw new Error(`pdfjs-dist/${folder} no longer holds the files of ${name}.js or their licences.`);
  }
  const notice = licences.map((file) => read(file, 'utf8').trim()).join('\n\n').replaceAll('*/', '* /');
  const data = Object.fromEntries(files.map((file) => [file, read(file, 'base64')]));
  writeFileSync(path.join(target, `${name}.js`), `/*!\n${notice}\n*/\nexport default ${JSON.stringify(data)};\n`);
}

mkdirSync(target, { recursive: true });
writeModule('decoders', 'wasm', (file) => file === 'jbig2.wasm' || file === 'openjpeg.wasm');
writeModule('characterMaps', 'cmaps', (file) => file.endsWith('.bcmap'));
