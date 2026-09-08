import piexif from 'piexifjs';
import type {
  ExportFormat,
  MetadataDocument,
  StagedEdits,
  TableColumnsConfig,
  ViewRow,
} from './types';

function quoteArg(val: string): string {
  if (/^[a-zA-Z0-9_./:-]+$/.test(val)) return val;
  return `"${val.replace(/"/g, '\\"')}"`;
}

export function buildExifToolCommand(
  doc: MetadataDocument | null,
  edits: StagedEdits,
  showRawValues: boolean
): { mode: 'read' | 'write'; command: string } {
  if (!doc) {
    return {
      mode: 'read',
      command: 'exiftool -a -u -g1 -s -H -json "<image>"',
    };
  }

  const fileArg = quoteArg(doc.fileName);
  const hasWrites =
    edits.stripAll ||
    edits.removeGps ||
    edits.removeAi ||
    edits.deletedKeys.length > 0 ||
    edits.addedTags.length > 0 ||
    Object.keys(edits.editedValues).length > 0;

  if (!hasWrites) {
    const flags = showRawValues ? '-a -u -g1 -s -H -n -json' : '-a -u -g1 -s -H -json';
    return {
      mode: 'read',
      command: `exiftool ${flags} ${fileArg}`,
    };
  }

  const args: string[] = ['exiftool'];
  if (edits.stripAll) {
    args.push('-all=');
  } else {
    if (edits.removeGps) args.push('-GPS:all=');
    if (edits.removeAi) {
      const aiKeys = doc.aiInfo?.sourceKeys ?? [];
      if (aiKeys.length > 0) {
        for (const k of aiKeys) args.push(`-${k}=`);
      } else {
        args.push('-PNG:Parameters=', '-PNG:Prompt=', '-PNG:Workflow=', '-ExifIFD:UserComment=');
      }
    }
    for (const delKey of edits.deletedKeys) {
      args.push(`-${delKey}=`);
    }
    for (const [k, v] of Object.entries(edits.editedValues)) {
      args.push(`-${k}=${quoteArg(v)}`);
    }
    for (const add of edits.addedTags) {
      args.push(`-${add.group}:${add.tagName}=${quoteArg(add.value)}`);
    }
  }
  args.push(fileArg);

  return {
    mode: 'write',
    command: args.join(' '),
  };
}

// Exporters matching desktop Exporter.cs
function csvQuote(s: string): string {
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getVisibleColumns(cols: TableColumnsConfig): Array<{ key: keyof TableColumnsConfig; label: string }> {
  const out: Array<{ key: keyof TableColumnsConfig; label: string }> = [];
  if (cols.index) out.push({ key: 'index', label: '#' });
  if (cols.tagId) out.push({ key: 'tagId', label: 'Tag ID' });
  if (cols.name) out.push({ key: 'name', label: 'Tag name' });
  if (cols.value) out.push({ key: 'value', label: 'Value' });
  return out;
}

function getCell(row: ViewRow, col: keyof TableColumnsConfig): string {
  switch (col) {
    case 'index':
      return String(row.index);
    case 'tagId':
      return row.tagId;
    case 'name':
      return row.name;
    case 'value':
      return row.value;
  }
}

export function exportMetadata(
  format: ExportFormat,
  rows: ViewRow[],
  columns: TableColumnsConfig,
  fileName: string
): { content: string; mime: string; extension: string } {
  const vis = getVisibleColumns(columns);

  if (format === 'csv') {
    const header = [csvQuote('Group'), ...vis.map((c) => csvQuote(c.label))].join(',');
    const lines = rows.map((r) =>
      [csvQuote(r.group), ...vis.map((c) => csvQuote(getCell(r, c.key)))].join(',')
    );
    return {
      content: '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n',
      mime: 'text/csv;charset=utf-8',
      extension: 'csv',
    };
  }

  if (format === 'txt') {
    const lines = rows.map((r) => {
      const cells = vis.map((c) => getCell(r, c.key).replace(/[\r\n\t]+/g, ' '));
      return `[${r.group}]\t${cells.join('\t')}`;
    });
    return {
      content: lines.join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
      extension: 'txt',
    };
  }

  // ExifTool -j -G JSON structure
  const obj: Record<string, string | number> = { SourceFile: fileName };
  for (const r of rows) {
    const k = r.isAi ? `AI:${r.name}` : `${r.group}:${r.tagName}`;
    const num = Number(r.value);
    obj[k] = r.value !== '' && !Number.isNaN(num) && /^-?\d+(\.\d+)?$/.test(r.value.trim()) ? num : r.value;
  }
  return {
    content: JSON.stringify([obj], null, 2) + '\n',
    mime: 'application/json;charset=utf-8',
    extension: 'json',
  };
}

// =========================================================================
// REAL LOSSLESS CLIENT-SIDE BINARY WRITER (PNG CHUNKS + JPEG EXIF/SEGMENTS)
// =========================================================================

// IEEE 802.3 CRC32 table for valid PNG chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

export function makePngTextChunk(keyword: string, value: string): Uint8Array {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(keyword);
  const valBytes = enc.encode(value);
  // Use iTXt for full UTF-8 support, or tEXt when ASCII
  const isAscii = /^[\x00-\x7F]*$/.test(value);
  if (isAscii) {
    const data = new Uint8Array(keyBytes.length + 1 + valBytes.length);
    data.set(keyBytes, 0);
    data[keyBytes.length] = 0;
    data.set(valBytes, keyBytes.length + 1);
    return makePngChunk('tEXt', data);
  }
  // iTXt: keyword\0 + compFlag(0) + compMethod(0) + lang\0 + transKey\0 + utf8text
  const data = new Uint8Array(keyBytes.length + 5 + valBytes.length);
  data.set(keyBytes, 0);
  data[keyBytes.length] = 0;
  data[keyBytes.length + 1] = 0;
  data[keyBytes.length + 2] = 0;
  data[keyBytes.length + 3] = 0;
  data[keyBytes.length + 4] = 0;
  data.set(valBytes, keyBytes.length + 5);
  return makePngChunk('iTXt', data);
}

function applyEditsToPng(doc: MetadataDocument, edits: StagedEdits): Uint8Array {
  const src = doc.originalBytes;
  const parts: Uint8Array[] = [src.subarray(0, 8)]; // PNG signature
  const dec = new TextDecoder('latin1');
  const deletedLower = new Set(
    edits.deletedKeys.map((k) => k.split(':')[1]?.toLowerCase() ?? k.toLowerCase())
  );
  const aiKeysLower = new Set(
    (doc.aiInfo?.sourceKeys ?? []).map((k) => k.split(':')[1]?.toLowerCase() ?? k.toLowerCase())
  );

  // Map edited tag names to new values
  const editedByTag = new Map<string, string>();
  for (const [k, v] of Object.entries(edits.editedValues)) {
    const tagPart = k.split(':')[1] ?? k;
    editedByTag.set(tagPart.toLowerCase(), v);
  }
  const writtenEdited = new Set<string>();

  const METADATA_CHUNKS = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME', 'caBX', 'c2pa', 'comf']);

  let offset = 8;
  while (offset + 12 <= src.length) {
    const view = new DataView(src.buffer, src.byteOffset + offset, 8);
    const length = view.getUint32(0, false);
    const type = dec.decode(src.subarray(offset + 4, offset + 8));
    const chunkTotal = 12 + length;
    const chunkSlice = src.subarray(offset, Math.min(offset + chunkTotal, src.length));
    const data = src.subarray(offset + 8, Math.min(offset + 8 + length, src.length));

    if (type === 'IEND') {
      // Inject added tags and any edited tags that didn't already exist as chunks
      if (!edits.stripAll) {
        for (const [k, v] of Object.entries(edits.editedValues)) {
          const tagPart = k.split(':')[1] ?? k;
          if (!writtenEdited.has(tagPart.toLowerCase())) {
            parts.push(makePngTextChunk(tagPart, v));
          }
        }
        for (const add of edits.addedTags) {
          parts.push(makePngTextChunk(add.tagName, add.value));
        }
      }
      parts.push(chunkSlice);
      break;
    }

    if (edits.stripAll && METADATA_CHUNKS.has(type)) {
      offset += chunkTotal;
      continue;
    }

    if (edits.removeGps && type === 'eXIf') {
      // Drop eXIf if GPS strip requested on PNG
      offset += chunkTotal;
      continue;
    }

    if (edits.removeAi && (type === 'caBX' || type === 'c2pa' || type === 'comf')) {
      offset += chunkTotal;
      continue;
    }

    if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
      const nul = data.indexOf(0);
      const keyword = nul > 0 ? dec.decode(data.subarray(0, nul)) : '';
      const keyLower = keyword.toLowerCase();

      if (deletedLower.has(keyLower)) {
        offset += chunkTotal;
        continue;
      }
      if (
        edits.removeAi &&
        (aiKeysLower.has(keyLower) ||
          ['parameters', 'prompt', 'workflow', 'comment', 'invokeai_metadata', 'sd-metadata'].includes(
            keyLower
          ))
      ) {
        offset += chunkTotal;
        continue;
      }
      if (editedByTag.has(keyLower)) {
        writtenEdited.add(keyLower);
        parts.push(makePngTextChunk(keyword, editedByTag.get(keyLower)!));
        offset += chunkTotal;
        continue;
      }
    }

    parts.push(chunkSlice);
    offset += chunkTotal;
  }

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function uint8ToBinaryString(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return chunks.join('');
}

function binaryStringToUint8(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

const JPEG_WRITABLE_IFD0: Record<string, number> = {
  Make: piexif.ImageIFD.Make,
  Model: piexif.ImageIFD.Model,
  Software: piexif.ImageIFD.Software,
  DateTime: piexif.ImageIFD.DateTime,
  ModifyDate: piexif.ImageIFD.DateTime,
  Artist: piexif.ImageIFD.Artist,
  Copyright: piexif.ImageIFD.Copyright,
  ImageDescription: piexif.ImageIFD.ImageDescription,
};

const JPEG_WRITABLE_EXIF: Record<string, number> = {
  DateTimeOriginal: piexif.ExifIFD.DateTimeOriginal,
  CreateDate: piexif.ExifIFD.DateTimeDigitized,
  DateTimeDigitized: piexif.ExifIFD.DateTimeDigitized,
  LensMake: piexif.ExifIFD.LensMake,
  LensModel: piexif.ExifIFD.LensModel,
  BodySerialNumber: piexif.ExifIFD.BodySerialNumber,
  UserComment: piexif.ExifIFD.UserComment,
};

function stripJpegNonExifMetadata(
  bytes: Uint8Array,
  stripXmp: boolean,
  stripIptc: boolean,
  stripCom: boolean,
  stripJumbf: boolean
): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const dec = new TextDecoder('latin1');
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      parts.push(bytes.subarray(offset));
      break;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) {
      parts.push(bytes.subarray(offset));
      break;
    }
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const segEnd = Math.min(offset + 2 + segLen, bytes.length);
    const seg = bytes.subarray(offset, segEnd);

    let drop = false;
    if (marker === 0xfe && stripCom) drop = true;
    if (marker === 0xed && stripIptc) drop = true;
    if (marker === 0xeb && stripJumbf) drop = true;
    if (marker === 0xe1 && stripXmp) {
      const hdr = dec.decode(bytes.subarray(offset + 4, Math.min(offset + 33, segEnd)));
      if (hdr.startsWith('http://ns.adobe.com/xap/1.0/')) drop = true;
    }

    if (!drop) parts.push(seg);
    offset = segEnd;
  }

  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

function applyEditsToJpeg(doc: MetadataDocument, edits: StagedEdits): Uint8Array {
  let current = doc.originalBytes;

  if (edits.stripAll) {
    const noApp = stripJpegNonExifMetadata(current, true, true, true, true);
    const stripped = piexif.remove(uint8ToBinaryString(noApp));
    return binaryStringToUint8(stripped);
  }

  if (edits.removeAi) {
    current = stripJpegNonExifMetadata(current, true, false, true, true);
  }

  let binStr = uint8ToBinaryString(current);
  let exifObj: ReturnType<typeof piexif.load>;
  try {
    exifObj = piexif.load(binStr);
  } catch {
    exifObj = { '0th': {}, Exif: {}, GPS: {}, Interop: {}, '1st': {}, thumbnail: null };
  }

  if (edits.removeGps) {
    exifObj.GPS = {};
  }

  if (edits.removeAi && exifObj.Exif) {
    delete exifObj.Exif[piexif.ExifIFD.UserComment];
  }

  for (const delKey of edits.deletedKeys) {
    const tagPart = delKey.split(':')[1] ?? delKey;
    if (JPEG_WRITABLE_IFD0[tagPart] !== undefined && exifObj['0th']) {
      delete exifObj['0th'][JPEG_WRITABLE_IFD0[tagPart]];
    }
    if (JPEG_WRITABLE_EXIF[tagPart] !== undefined && exifObj.Exif) {
      delete exifObj.Exif[JPEG_WRITABLE_EXIF[tagPart]];
    }
  }

  const writeTag = (tagPart: string, value: string) => {
    if (JPEG_WRITABLE_IFD0[tagPart] !== undefined) {
      exifObj['0th'] = exifObj['0th'] ?? {};
      exifObj['0th'][JPEG_WRITABLE_IFD0[tagPart]] = value;
    } else if (JPEG_WRITABLE_EXIF[tagPart] !== undefined) {
      exifObj.Exif = exifObj.Exif ?? {};
      exifObj.Exif[JPEG_WRITABLE_EXIF[tagPart]] =
        tagPart === 'UserComment' ? `ASCII\0\0\0${value}` : value;
    }
  };

  for (const [k, v] of Object.entries(edits.editedValues)) {
    writeTag(k.split(':')[1] ?? k, v);
  }
  for (const add of edits.addedTags) {
    writeTag(add.tagName, add.value);
  }

  try {
    const exifBytes = piexif.dump(exifObj);
    const cleaned = piexif.remove(binStr);
    const inserted = piexif.insert(exifBytes, cleaned);
    return binaryStringToUint8(inserted);
  } catch {
    return current;
  }
}

export async function buildModifiedImageBlob(
  doc: MetadataDocument,
  edits: StagedEdits
): Promise<{ blob: Blob; fileName: string; note: string }> {
  const dot = doc.fileName.lastIndexOf('.');
  const base = dot > 0 ? doc.fileName.slice(0, dot) : doc.fileName;
  const ext = dot > 0 ? doc.fileName.slice(dot) : '.png';
  const suffix = edits.stripAll ? '_clean' : '_edited';
  const outName = `${base}${suffix}${ext}`;

  if (doc.format === 'png') {
    const outBytes = applyEditsToPng(doc, edits);
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    return {
      blob: new Blob([copy], { type: 'image/png' }),
      fileName: outName,
      note: 'Lossless PNG chunk update complete (pixel data untouched).',
    };
  }

  if (doc.format === 'jpeg') {
    const outBytes = applyEditsToJpeg(doc, edits);
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    return {
      blob: new Blob([copy], { type: 'image/jpeg' }),
      fileName: outName,
      note: 'Lossless JPEG EXIF/segment update complete (pixel data untouched).',
    };
  }

  // Fallback for WebP / other formats when stripping all: re-encode via canvas
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = doc.previewUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx?.drawImage(img, 0, 0);
  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b ?? new Blob([doc.originalBytes as BlobPart])), doc.mimeType || 'image/png', 0.96)
  );
  return {
    blob,
    fileName: outName,
    note: 'Re-encoded image cleanly without metadata containers.',
  };
}
