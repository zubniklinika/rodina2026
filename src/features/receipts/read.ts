/**
 * Získání textu účtenky: sken / fotka (OCR), PDF faktura, e-mail (.eml nebo vložený text).
 * Vše běží v zařízení – soubory pro OCR hostuje aplikace sama (public/ocr), nic se neodesílá.
 */

export type Progress = (label: string, ratio?: number) => void;

const BASE = import.meta.env.BASE_URL;

// ---------- Obrázky: úprava pro OCR ----------

/** Zmenší/zvětší obrázek na rozumnou velikost a převede na kontrastní stupně šedi. */
async function prepareImage(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const longSide = Math.max(bmp.width, bmp.height);
  const scale = Math.min(2.5, Math.max(1, 2200 / longSide)) * (longSide > 3200 ? 3200 / longSide : 1);
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  // Stupně šedi + roztažení kontrastu podle 2. a 98. percentilu (účtenky bývají šedivé a vybledlé).
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = g; hist[g]++; }
  const total = w * h;
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.02) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.02) { hi = i; break; } }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------- OCR (tesseract.js, čeština) ----------

type TWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let workerPromise: Promise<TWorker> | null = null;
let progressCb: Progress | null = null;

const STATUS: Record<string, string> = {
  'loading tesseract core': 'Připravuji čtení textu…',
  'initializing tesseract': 'Připravuji čtení textu…',
  'loading language traineddata': 'Načítám češtinu (poprvé chvíli trvá)…',
  'initializing api': 'Připravuji čtení textu…',
  'recognizing text': 'Čtu účtenku…',
};

function getWorker(): Promise<TWorker> {
  workerPromise ??= (async () => {
    const { createWorker } = await import('tesseract.js');
    return createWorker('ces', 1, {
      workerPath: `${BASE}ocr/worker.min.js`,
      corePath: `${BASE}ocr/`,
      langPath: `${BASE}ocr/lang`,
      gzip: true,
      workerBlobURL: false,
      logger: (m: { status: string; progress: number }) => progressCb?.(STATUS[m.status] ?? 'Čtu účtenku…', m.progress),
    });
  })().catch((e) => { workerPromise = null; throw e; });
  return workerPromise;
}

export async function ocrImage(file: Blob, onProgress?: Progress): Promise<string> {
  progressCb = onProgress ?? null;
  onProgress?.('Upravuji fotografii…');
  const canvas = await prepareImage(file);
  try {
    const worker = await getWorker();
    const { data } = await worker.recognize(canvas);
    return data.text;
  } catch (e) {
    if (!navigator.onLine) throw new Error('Čtení účtenek je potřeba jednou spustit s připojením k internetu – pak funguje i offline.');
    throw e;
  } finally {
    progressCb = null;
  }
}

/** Uvolní paměť (worker OCR zabírá desítky MB). */
export async function releaseOcr() {
  const w = workerPromise;
  workerPromise = null;
  if (w) (await w.catch(() => null))?.terminate();
}

// ---------- PDF ----------

async function loadPdf(data: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({ data }).promise;
}

/** Text z PDF (textová vrstva). Naskenované PDF bez textu se přečte přes OCR. */
export async function pdfText(file: Blob, onProgress?: Progress): Promise<string> {
  onProgress?.('Čtu PDF…');
  const pdf = await loadPdf(await file.arrayBuffer());
  const pages = Math.min(pdf.numPages, 5);
  let text = '';
  for (let p = 1; p <= pages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    // Seskupení textových úseků do řádků podle svislé polohy.
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3);
      const row = rows.get(y) ?? [];
      row.push({ x: it.transform[4], s: it.str });
      rows.set(y, row);
    }
    text += [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ')).join('\n') + '\n';
  }
  if (text.replace(/\s/g, '').length > 30) return text;
  // Bez textové vrstvy → první stránka jako obrázek do OCR.
  onProgress?.('PDF je naskenované – čtu text z obrázku…');
  const page = await pdf.getPage(1);
  const vp = page.getViewport({ scale: 2.5 });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width; canvas.height = vp.height;
  await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, canvas } as never).promise;
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PDF nelze převést'))), 'image/png'));
  return ocrImage(blob, onProgress);
}

// ---------- E-mail (.eml) ----------

export interface EmailContent { subject?: string; from?: string; fromName?: string; date?: string; text: string; attachments: File[] }

function decodeWords(s: string): string {
  // =?utf-8?B?...?= a =?utf-8?Q?...?= v hlavičkách
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=\s*/g, (_, cs: string, enc: string, data: string) => {
    try {
      const bytes = enc.toUpperCase() === 'B' ? b64bytes(data) : qpBytes(data.replace(/_/g, ' '));
      return new TextDecoder(cs.toLowerCase()).decode(bytes);
    } catch { return data; }
  });
}

function b64bytes(s: string): Uint8Array {
  const bin = atob(s.replace(/[^A-Za-z0-9+/=]/g, ''));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function qpBytes(s: string): Uint8Array {
  const out: number[] = [];
  const t = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
    else { const c = t.charCodeAt(i); if (c < 128) out.push(c); else out.push(...new TextEncoder().encode(t[i])); }
  }
  return new Uint8Array(out);
}

function headers(block: string): Record<string, string> {
  const h: Record<string, string> = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return h;
}

const param = (v: string | undefined, name: string) => v?.match(new RegExp(`${name}\\*?=\\s*"?([^";]+)"?`, 'i'))?.[1];

export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,head').forEach((n) => n.remove());
  doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
  doc.querySelectorAll('p,div,tr,li,h1,h2,h3,h4,table').forEach((n) => n.append('\n'));
  doc.querySelectorAll('td,th').forEach((n) => n.append(' '));
  return (doc.body?.textContent ?? '').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

/** Rozebere e-mail ve formátu .eml (MIME): text, odesílatel, datum a přílohy. */
export function parseEml(raw: string): EmailContent {
  const result: EmailContent = { text: '', attachments: [] };
  let plain = '', html = '';
  const walk = (part: string, top = false) => {
    const sep = part.search(/\r?\n\r?\n/);
    const head = headers(sep >= 0 ? part.slice(0, sep) : part);
    const body = sep >= 0 ? part.slice(sep).replace(/^\r?\n\r?\n/, '') : '';
    if (top) {
      result.subject = head.subject && decodeWords(head.subject);
      const from = head.from && decodeWords(head.from);
      result.from = from;
      result.fromName = from?.replace(/<[^>]*>/, '').replace(/"/g, '').trim() || from?.match(/@([^>.]+)/)?.[1];
      if (head.date) { const d = new Date(head.date); if (!isNaN(d.getTime())) result.date = d.toISOString().slice(0, 10); }
    }
    const type = (head['content-type'] ?? 'text/plain').toLowerCase();
    const boundary = param(head['content-type'], 'boundary');
    if (type.startsWith('multipart/') && boundary) {
      const parts = body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?\\s*\\r?\\n?`));
      for (const p of parts) if (p.trim()) walk(p);
      return;
    }
    const enc = (head['content-transfer-encoding'] ?? '').toLowerCase();
    const bytes = enc === 'base64' ? b64bytes(body) : enc === 'quoted-printable' ? qpBytes(body) : new TextEncoder().encode(body);
    const disp = head['content-disposition'] ?? '';
    const filename = param(disp, 'filename') ?? param(head['content-type'], 'name');
    if (filename || /attachment/i.test(disp) || /^(image|application)\//.test(type)) {
      const name = decodeWords(filename ?? 'priloha');
      result.attachments.push(new File([bytes as BlobPart], name, { type: type.split(';')[0] }));
      return;
    }
    let text: string;
    try { text = new TextDecoder(param(head['content-type'], 'charset') ?? 'utf-8').decode(bytes); } catch { text = new TextDecoder().decode(bytes); }
    if (type.startsWith('text/html')) html += text; else if (type.startsWith('text/')) plain += text;
  };
  walk(raw, true);
  result.text = (plain.trim() ? plain : html ? htmlToText(html) : '').replace(/\r/g, '');
  return result;
}
