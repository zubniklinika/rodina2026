import { db } from '../db/db';
import type { FileMeta, ID } from '../db/types';
import { nowIso, uid } from './id';

export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB na soubor

/** Povolené typy příloh. HTML/SVG/skripty jsou zakázány – mohly by spustit kód v kontextu aplikace. */
const ALLOWED_EXT = [
  'pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp', 'tif', 'tiff',
  'txt', 'csv', 'rtf', 'md', 'json', 'xml',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'pages', 'numbers', 'key',
  'zip', 'eml', 'msg', 'ics', 'vcf', 'mp4', 'mov', 'm4a', 'mp3',
];

const SAFE_INLINE = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'text/plain', 'video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/mp4'];

export const ACCEPT_ATTR = ALLOWED_EXT.map((e) => '.' + e).join(',') + ',image/*,application/pdf';

export function extOf(name: string) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return cleaned || 'soubor';
}

export function validateFile(file: File): string | null {
  if (file.size > MAX_FILE_SIZE) return `Soubor „${file.name}“ je větší než ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB.`;
  if (file.size === 0) return `Soubor „${file.name}“ je prázdný.`;
  const ext = extOf(file.name);
  if (!ALLOWED_EXT.includes(ext) && !file.type.startsWith('image/')) {
    return `Typ souboru „${file.name}“ není podporován.`;
  }
  return null;
}

export async function sha256Hex(data: Blob | ArrayBuffer | Uint8Array): Promise<string> {
  let buf: ArrayBuffer | Uint8Array;
  if (data instanceof Blob) buf = await data.arrayBuffer();
  else buf = data;
  const hash = await crypto.subtle.digest('SHA-256', buf as BufferSource);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isImage(meta: Pick<FileMeta, 'type' | 'name'>) {
  return meta.type.startsWith('image/') && !meta.type.includes('svg') && !['heic', 'heif', 'tif', 'tiff'].includes(extOf(meta.name));
}

export function isInlineSafe(meta: Pick<FileMeta, 'type'>) {
  return SAFE_INLINE.includes(meta.type);
}

/** Zmenší velké fotografie (šetří úložiště). PDF a ostatní soubory zůstávají beze změny. */
async function maybeCompressImage(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1.5 * 1024 * 1024) return file;
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file);
    const max = 2560;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === 'image/jpeg') return file;
    const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    return out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

export interface AddFileOptions { compressImages?: boolean }

export async function addFile(file: File, opts: AddFileOptions = {}): Promise<FileMeta> {
  const err = validateFile(file);
  if (err) throw new Error(err);
  await ensureSpace(file.size);
  let blob: Blob = file;
  let name = sanitizeFileName(file.name);
  let type = file.type || guessMime(name);
  if (opts.compressImages !== false) {
    const c = await maybeCompressImage(file);
    if (c !== file) {
      blob = c;
      type = 'image/jpeg';
      name = name.replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg';
    }
  }
  const meta: FileMeta = { id: uid(), name, type, size: blob.size, createdAt: nowIso(), sha256: await sha256Hex(blob) };
  await db.transaction('rw', db.files, db.fileData, async () => {
    await db.files.add(meta);
    await db.fileData.add({ id: meta.id, blob });
  });
  return meta;
}

export async function addFiles(files: FileList | File[], opts?: AddFileOptions): Promise<{ added: FileMeta[]; errors: string[] }> {
  const added: FileMeta[] = [];
  const errors: string[] = [];
  for (const f of Array.from(files)) {
    try {
      added.push(await addFile(f, opts));
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { added, errors };
}

export async function renameFile(id: ID, name: string) {
  await db.files.update(id, { name: sanitizeFileName(name) });
}

export async function getBlob(id: ID): Promise<Blob | undefined> {
  return (await db.fileData.get(id))?.blob;
}

export async function openFile(id: ID) {
  const meta = await db.files.get(id);
  const blob = await getBlob(id);
  if (!meta || !blob) throw new Error('Soubor nebyl nalezen.');
  const typed = new Blob([blob], { type: isInlineSafe(meta) ? meta.type : 'application/octet-stream' });
  const url = URL.createObjectURL(typed);
  if (isInlineSafe(meta)) {
    const w = window.open(url, '_blank', 'noopener');
    if (!w) downloadUrl(url, meta.name);
  } else {
    downloadUrl(url, meta.name);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFile(id: ID) {
  const meta = await db.files.get(id);
  const blob = await getBlob(id);
  if (!meta || !blob) throw new Error('Soubor nebyl nalezen.');
  const url = URL.createObjectURL(blob);
  downloadUrl(url, meta.name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function downloadUrl(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function guessMime(name: string): string {
  const map: Record<string, string> = {
    pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', txt: 'text/plain', csv: 'text/csv',
    json: 'application/json', zip: 'application/zip', mp4: 'video/mp4', mov: 'video/quicktime',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return map[extOf(name)] ?? 'application/octet-stream';
}

// ---------- Úložiště ----------

export interface StorageInfo { usage: number; quota: number; persisted: boolean; supported: boolean }

export async function storageInfo(): Promise<StorageInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false, supported: false };
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  return { usage, quota, persisted, supported: true };
}

export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export class StorageFullError extends Error {}

/** Ověří, že je dost místa. Při nedostatku vyhodí chybu s vysvětlením. */
export async function ensureSpace(bytes: number) {
  const info = await storageInfo();
  if (!info.supported || !info.quota) return;
  const free = info.quota - info.usage;
  if (bytes * 1.2 > free) {
    throw new StorageFullError('Na zařízení není dost místa pro uložení souboru. Uvolněte místo nebo vytvořte zálohu a smažte staré přílohy.');
  }
}
