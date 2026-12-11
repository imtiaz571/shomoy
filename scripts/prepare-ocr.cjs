const { copyFileSync, cpSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const output = process.argv[2] || 'frontend/assets/ocr';
mkdirSync(output, { recursive: true });

function copy(source, destination) {
  copyFileSync(join('node_modules', source), join(output, destination));
}

for (const name of ['tesseract.min.js', 'worker.min.js', 'tesseract.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt']) {
  copy(`tesseract.js/dist/${name}`, name);
}
copy('tesseract.js/LICENSE.md', 'tesseract-license.md');
copy('tesseract.js-core/LICENSE', 'tesseract-core-license.txt');
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const name = `tesseract-core${variant}-lstm.wasm.js`;
  copy(`tesseract.js-core/${name}`, name);
}
for (const language of ['eng', 'ben']) {
  const name = `${language}.traineddata.gz`;
  copy(`@tesseract.js-data/${language}/4.0.0_best_int/${name}`, name);
}

const pdfAssets = join(output, 'pdf');
mkdirSync(pdfAssets, { recursive: true });
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  copy(`pdfjs-dist/legacy/build/${name}`, join('pdf', name));
}
copy('pdfjs-dist/LICENSE', join('pdf', 'LICENSE'));
copy('pdf-lib/dist/pdf-lib.min.js', join('pdf', 'pdf-lib.min.js'));
copy('pdf-lib/LICENSE.md', join('pdf', 'pdf-lib-license.md'));
for (const directory of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join('node_modules/pdfjs-dist', directory), join(pdfAssets, directory), { recursive: true });
}
