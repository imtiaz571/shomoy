// Fixed, unversioned path: these files are large and never change between deploys, so they stay cached.
const assets = new URL("/assets/ocr/", import.meta.url);
const pdfAssets = new URL("pdf/", assets);
const maxPdfPages = 8;
const maxTextLength = 12000;
let engineScript;
let pdfWriterScript;

export class DocumentReadError extends Error {}

function loadEngine() {
  engineScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("tesseract.min.js", assets);
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      engineScript = undefined;
      reject(new Error("OCR assets are unavailable."));
    };
    document.head.append(script);
  });
  return engineScript;
}

async function loadPdf(blob) {
  const pdf = await import(new URL("pdf.min.mjs", pdfAssets));
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", pdfAssets).href;
  const loading = pdf.getDocument({
    data: await blob.arrayBuffer(),
    cMapUrl: new URL("cmaps/", pdfAssets).href,
    standardFontDataUrl: new URL("standard_fonts/", pdfAssets).href,
    wasmUrl: new URL("wasm/", pdfAssets).href,
    iccUrl: new URL("iccs/", pdfAssets).href,
    enableXfa: false,
    isEvalSupported: false,
    maxImageSize: 20000000,
  });
  return {pdf, loading};
}

export async function pdfThumbnail(blob) {
  const {pdf, loading} = await loadPdf(blob);
  try {
    const document = await loading.promise;
    const page = await document.getPage(1);
    const size = page.getViewport({scale: 1});
    const viewport = page.getViewport({scale: Math.min(1, 320 / Math.max(size.width, size.height))});
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({canvas, viewport, annotationMode: pdf.AnnotationMode.DISABLE}).promise;
    return await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  } finally { await loading.destroy(); }
}

export async function combinePrescriptionPhotos(files) {
  pdfWriterScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("pdf-lib.min.js", pdfAssets);
    script.onload = () => resolve(window.PDFLib);
    script.onerror = () => { script.remove(); pdfWriterScript = undefined; reject(new Error("Couldn’t open the PDF editor.")); };
    document.head.append(script);
  });
  const {PDFDocument} = await pdfWriterScript;
  const document = await PDFDocument.create();
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const image = bytes[0] === 0xff ? await document.embedJpg(bytes) : await document.embedPng(bytes);
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    const size = image.scale(scale);
    const page = document.addPage([size.width, size.height]);
    page.drawImage(image, {x: 0, y: 0, width: size.width, height: size.height});
  }
  return new File([await document.save()], "Prescription.pdf", {type: "application/pdf"});
}

async function readPdf(blob, recognize, progress) {
  const {pdf, loading} = await loadPdf(blob);
  try {
    const document = await loading.promise;
    if (document.numPages > maxPdfPages) {
      throw new DocumentReadError(`PDF text extraction supports up to ${maxPdfPages} pages. Upload a smaller scan or enter the details manually.`);
    }
    const pages = [];
    for (let index = 1; index <= document.numPages; index++) {
      progress(index, document.numPages);
      const page = await document.getPage(index);
      const size = page.getViewport({scale: 1});
      const scale = Math.min(3, 2400 / Math.max(size.width, size.height));
      const viewport = page.getViewport({scale});
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({canvas, viewport, annotationMode: pdf.AnnotationMode.DISABLE}).promise;
        pages.push(await recognize(canvas));
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    }
    return pages.join("\n\n");
  } catch (error) {
    if (error?.name === "PasswordException") {
      throw new DocumentReadError("This PDF is password-protected. Upload an unlocked copy or enter the details manually.");
    }
    throw error;
  } finally {
    await loading.destroy();
  }
}

export async function readDocumentText(blob, progress) {
  await loadEngine();
  let worker;
  let stopped = false;
  let timeout;
  const reading = new Promise((resolve, reject) => {
    const isPdf = blob.type === "application/pdf";
    timeout = setTimeout(() => reject(new DocumentReadError("Reading took too long. Try a shorter, clearer scan or enter the details manually.")), isPdf ? 120000 : 60000);
    window.Tesseract.createWorker(["eng", "ben"], 1, {
      workerPath: new URL("worker.min.js", assets).href,
      corePath: assets.href,
      langPath: assets.href.slice(0, -1),
      workerBlobURL: false,
      errorHandler: reject,
    }).then(async created => {
      if (stopped) return created.terminate();
      worker = created;
      await worker.setParameters({preserve_interword_spaces: "1"});
      async function recognize(image) {
        if (stopped) throw new Error("Document reading stopped.");
        const {data} = await worker.recognize(image);
        return data.text;
      }
      const text = isPdf ? await readPdf(blob, recognize, progress) : await recognize(blob);
      resolve(text);
    }).catch(reject);
  });
  try {
    const characters = Array.from((await reading).trim());
    return {text: characters.slice(0, maxTextLength).join(""), truncated: characters.length > maxTextLength};
  } finally {
    stopped = true;
    clearTimeout(timeout);
    if (worker) await worker.terminate();
  }
}
