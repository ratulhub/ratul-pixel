import { unzlibSync } from 'fflate';

export interface ParsedBinaryChunk {
  group: string;
  tagId: string;
  tagName: string;
  name: string;
  value: string;
  rawValue: string;
  format: string;
  isBinary?: boolean;
  binaryData?: Uint8Array;
  isReadOnly?: boolean;
}

export interface BinaryScanResult {
  format: 'jpeg' | 'png' | 'webp' | 'gif' | 'tiff' | 'avif' | 'heic' | 'other';
  width: number;
  height: number;
  chunks: ParsedBinaryChunk[];
  xmpStrings: string[];
  c2paDetected: boolean;
  c2paStrings: string[];
}

const textDecoderUtf8 = new TextDecoder('utf-8', { fatal: false });
const textDecoderLatin1 = new TextDecoder('latin1');

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function readUint16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 8) | buf[offset + 1]) >>> 0;
}

function ascii(buf: Uint8Array, start: number, len: number): string {
  return textDecoderLatin1.decode(buf.subarray(start, start + len));
}

export function detectImageFormat(
  bytes: Uint8Array
): BinaryScanResult['format'] {
  if (bytes.length >= 8) {
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpeg';
    }
    if (
      ascii(bytes, 0, 4) === 'RIFF' &&
      bytes.length >= 12 &&
      ascii(bytes, 8, 4) === 'WEBP'
    ) {
      return 'webp';
    }
    if (ascii(bytes, 0, 3) === 'GIF') {
      return 'gif';
    }
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
    ) {
      return 'tiff';
    }
    if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
      const brand = ascii(bytes, 8, 4).toLowerCase();
      if (brand.includes('avif') || brand.includes('avis')) return 'avif';
      if (brand.includes('heic') || brand.includes('heix') || brand.includes('mif1')) return 'heic';
    }
  }
  return 'other';
}

function normalizeChunkKey(keyword: string): string {
  const cleaned = keyword.trim();
  if (!cleaned) return 'Text';
  const lower = cleaned.toLowerCase();
  if (lower === 'parameters') return 'Parameters';
  if (lower === 'prompt') return 'Prompt';
  if (lower === 'workflow') return 'Workflow';
  if (lower === 'comment') return 'Comment';
  if (lower === 'software') return 'Software';
  if (lower === 'description') return 'Description';
  if (lower === 'title') return 'Title';
  if (lower === 'author') return 'Author';
  if (lower === 'copyright') return 'Copyright';
  if (lower === 'source') return 'Source';
  if (lower === 'xml:com.adobe.xmp') return 'XMP';
  return cleaned;
}

function scanPng(bytes: Uint8Array): BinaryScanResult {
  const chunks: ParsedBinaryChunk[] = [];
  const xmpStrings: string[] = [];
  const c2paStrings: string[] = [];
  let c2paDetected = false;
  let width = 0;
  let height = 0;

  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + length, bytes.length);
    const data = bytes.subarray(dataStart, dataEnd);

    if (type === 'IHDR' && data.length >= 13) {
      width = readUint32BE(data, 0);
      height = readUint32BE(data, 4);
      const bitDepth = data[8];
      const colorType = data[9];
      const colorTypeMap: Record<number, string> = {
        0: 'Grayscale',
        2: 'RGB',
        3: 'Palette',
        4: 'Grayscale with Alpha',
        6: 'RGB with Alpha',
      };
      chunks.push(
        {
          group: 'PNG',
          tagId: 'IHDR',
          tagName: 'BitDepth',
          name: 'Bit Depth',
          value: String(bitDepth),
          rawValue: String(bitDepth),
          format: 'int8u',
          isReadOnly: true,
        },
        {
          group: 'PNG',
          tagId: 'IHDR',
          tagName: 'ColorType',
          name: 'Color Type',
          value: colorTypeMap[colorType] ?? String(colorType),
          rawValue: String(colorType),
          format: 'int8u',
          isReadOnly: true,
        }
      );
    } else if (type === 'tEXt') {
      const nul = data.indexOf(0);
      if (nul > 0) {
        const keyword = textDecoderLatin1.decode(data.subarray(0, nul));
        const val = textDecoderUtf8.decode(data.subarray(nul + 1));
        const tagName = normalizeChunkKey(keyword);
        if (keyword.toLowerCase() === 'xml:com.adobe.xmp' || val.includes('<x:xmpmeta')) {
          xmpStrings.push(val);
        } else {
          chunks.push({
            group: 'PNG',
            tagId: 'tEXt',
            tagName,
            name: tagName,
            value: val,
            rawValue: val,
            format: 'string',
            isReadOnly: false,
          });
        }
      }
    } else if (type === 'zTXt') {
      const nul = data.indexOf(0);
      if (nul > 0 && nul + 2 <= data.length) {
        const keyword = textDecoderLatin1.decode(data.subarray(0, nul));
        try {
          const inflated = unzlibSync(data.subarray(nul + 2));
          const val = textDecoderUtf8.decode(inflated);
          const tagName = normalizeChunkKey(keyword);
          if (keyword.toLowerCase() === 'xml:com.adobe.xmp' || val.includes('<x:xmpmeta')) {
            xmpStrings.push(val);
          } else {
            chunks.push({
              group: 'PNG',
              tagId: 'zTXt',
              tagName,
              name: tagName,
              value: val,
              rawValue: val,
              format: 'string',
              isReadOnly: false,
            });
          }
        } catch {
          chunks.push({
            group: 'PNG',
            tagId: 'zTXt',
            tagName: normalizeChunkKey(keyword),
            name: normalizeChunkKey(keyword),
            value: `(Compressed zTXt chunk, ${data.length} bytes)`,
            rawValue: `${data.length} bytes`,
            format: 'binary',
            isBinary: true,
            binaryData: data,
            isReadOnly: true,
          });
        }
      }
    } else if (type === 'iTXt') {
      const nul1 = data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 <= data.length) {
        const keyword = textDecoderLatin1.decode(data.subarray(0, nul1));
        const compressionFlag = data[nul1 + 1];
        const nul2 = data.indexOf(0, nul1 + 3);
        const nul3 = nul2 >= 0 ? data.indexOf(0, nul2 + 1) : -1;
        if (nul3 >= 0) {
          const payload = data.subarray(nul3 + 1);
          let val = '';
          try {
            val =
              compressionFlag === 1
                ? textDecoderUtf8.decode(unzlibSync(payload))
                : textDecoderUtf8.decode(payload);
          } catch {
            val = textDecoderUtf8.decode(payload);
          }
          const tagName = normalizeChunkKey(keyword);
          if (keyword.toLowerCase() === 'xml:com.adobe.xmp' || val.includes('<x:xmpmeta')) {
            xmpStrings.push(val);
          } else {
            chunks.push({
              group: 'PNG',
              tagId: 'iTXt',
              tagName,
              name: tagName,
              value: val,
              rawValue: val,
              format: 'string',
              isReadOnly: false,
            });
          }
        }
      }
    } else if (type === 'pHYs' && data.length >= 9) {
      const ppuX = readUint32BE(data, 0);
      const ppuY = readUint32BE(data, 4);
      const unit = data[8] === 1 ? 'meters' : 'unknown';
      chunks.push({
        group: 'PNG',
        tagId: 'pHYs',
        tagName: 'PixelsPerUnitX',
        name: 'Pixels Per Unit X',
        value: `${ppuX} (${unit})`,
        rawValue: String(ppuX),
        format: 'int32u',
        isReadOnly: true,
      });
      if (ppuY !== ppuX) {
        chunks.push({
          group: 'PNG',
          tagId: 'pHYs',
          tagName: 'PixelsPerUnitY',
          name: 'Pixels Per Unit Y',
          value: `${ppuY} (${unit})`,
          rawValue: String(ppuY),
          format: 'int32u',
          isReadOnly: true,
        });
      }
    } else if (type === 'sRGB' && data.length >= 1) {
      const intents = ['Perceptual', 'Relative Colorimetric', 'Saturation', 'Absolute Colorimetric'];
      chunks.push({
        group: 'PNG',
        tagId: 'sRGB',
        tagName: 'SRGBRendering',
        name: 'sRGB Rendering',
        value: intents[data[0]] ?? String(data[0]),
        rawValue: String(data[0]),
        format: 'int8u',
        isReadOnly: true,
      });
    } else if (type === 'gAMA' && data.length >= 4) {
      const rawGamma = readUint32BE(data, 0);
      chunks.push({
        group: 'PNG',
        tagId: 'gAMA',
        tagName: 'Gamma',
        name: 'Gamma',
        value: (100000 / Math.max(rawGamma, 1)).toFixed(2),
        rawValue: String(rawGamma),
        format: 'int32u',
        isReadOnly: true,
      });
    } else if (type === 'caBX' || type === 'c2pa') {
      c2paDetected = true;
      const decoded = extractPrintableStrings(data);
      c2paStrings.push(...decoded);
      chunks.push({
        group: 'JUMBF',
        tagId: type,
        tagName: 'C2PAManifestBox',
        name: 'C2PA Manifest Box',
        value: `(C2PA JUMBF container, ${data.length} bytes)`,
        rawValue: `${data.length} bytes`,
        format: 'binary',
        isBinary: true,
        binaryData: data,
        isReadOnly: true,
      });
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  return { format: 'png', width, height, chunks, xmpStrings, c2paDetected, c2paStrings };
}

function scanJpeg(bytes: Uint8Array): BinaryScanResult {
  const chunks: ParsedBinaryChunk[] = [];
  const xmpStrings: string[] = [];
  const c2paStrings: string[] = [];
  let c2paDetected = false;
  let width = 0;
  let height = 0;

  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }

    const segLen = readUint16BE(bytes, offset + 2);
    const dataStart = offset + 4;
    const dataEnd = Math.min(offset + 2 + segLen, bytes.length);
    const data = bytes.subarray(dataStart, dataEnd);

    // SOF0 / SOF1 / SOF2 frame dimensions
    if (
      (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
      data.length >= 5
    ) {
      height = readUint16BE(data, 1);
      width = readUint16BE(data, 3);
    } else if (marker === 0xfe) {
      // COM comment
      const comment = textDecoderUtf8.decode(data).replace(/\0+$/, '');
      if (comment.trim()) {
        chunks.push({
          group: 'File',
          tagId: '0xfffe',
          tagName: 'Comment',
          name: 'Comment',
          value: comment,
          rawValue: comment,
          format: 'string',
          isReadOnly: false,
        });
      }
    } else if (marker === 0xe1) {
      const header = ascii(data, 0, Math.min(29, data.length));
      if (header.startsWith('http://ns.adobe.com/xap/1.0/')) {
        const xml = textDecoderUtf8.decode(data.subarray(29));
        xmpStrings.push(xml);
      }
    } else if (marker === 0xeb) {
      // APP11 JUMBF / C2PA
      const decoded = extractPrintableStrings(data);
      if (decoded.some((s) => s.toLowerCase().includes('c2pa'))) {
        c2paDetected = true;
        c2paStrings.push(...decoded);
        chunks.push({
          group: 'JUMBF',
          tagId: 'APP11',
          tagName: 'C2PAManifestBox',
          name: 'C2PA Manifest Box',
          value: `(C2PA APP11 JUMBF segment, ${data.length} bytes)`,
          rawValue: `${data.length} bytes`,
          format: 'binary',
          isBinary: true,
          binaryData: data,
          isReadOnly: true,
        });
      }
    }

    offset = dataEnd;
  }

  return { format: 'jpeg', width, height, chunks, xmpStrings, c2paDetected, c2paStrings };
}

function scanWebp(bytes: Uint8Array): BinaryScanResult {
  const chunks: ParsedBinaryChunk[] = [];
  const xmpStrings: string[] = [];
  const c2paStrings: string[] = [];
  let c2paDetected = false;
  let width = 0;
  let height = 0;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourCC = ascii(bytes, offset, 4);
    const size = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + size, bytes.length);
    const data = bytes.subarray(dataStart, dataEnd);

    if (fourCC === 'VP8X' && data.length >= 10) {
      width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
      height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
    } else if (fourCC === 'XMP ') {
      xmpStrings.push(textDecoderUtf8.decode(data));
    } else if (fourCC === 'C2PA') {
      c2paDetected = true;
      c2paStrings.push(...extractPrintableStrings(data));
      chunks.push({
        group: 'JUMBF',
        tagId: 'C2PA',
        tagName: 'C2PAManifestBox',
        name: 'C2PA Manifest Box',
        value: `(C2PA RIFF box, ${data.length} bytes)`,
        rawValue: `${data.length} bytes`,
        format: 'binary',
        isBinary: true,
        binaryData: data,
        isReadOnly: true,
      });
    }

    offset = dataEnd + (size % 2);
  }

  return { format: 'webp', width, height, chunks, xmpStrings, c2paDetected, c2paStrings };
}

function extractPrintableStrings(data: Uint8Array): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    if (b >= 32 && b <= 126) {
      cur += String.fromCharCode(b);
    } else {
      if (cur.length >= 4) out.push(cur);
      cur = '';
    }
  }
  if (cur.length >= 4) out.push(cur);
  return out;
}

export function extractXmpTagsFromXml(xml: string): ParsedBinaryChunk[] {
  const results: ParsedBinaryChunk[] = [];
  const seen = new Set<string>();

  const attrPattern = /\b([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrPattern.exec(xml)) !== null) {
    const full = m[1];
    const value = decodeXmlEntities(m[2]).trim();
    if (!value || full.startsWith('xmlns:') || full === 'rdf:about') continue;
    const [prefix, local] = full.split(':');
    const key = `${prefix}:${local}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      group: 'XMP',
      tagId: prefix,
      tagName: local,
      name: formatCamelTag(local),
      value,
      rawValue: value,
      format: 'string',
      isReadOnly: false,
    });
  }

  const elemPattern = /<([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)(?:\s[^>]*)?>([^<]+)<\/\1>/g;
  while ((m = elemPattern.exec(xml)) !== null) {
    const full = m[1];
    const value = decodeXmlEntities(m[2]).trim();
    if (!value || full.startsWith('rdf:')) continue;
    const [prefix, local] = full.split(':');
    const key = `${prefix}:${local}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      group: 'XMP',
      tagId: prefix,
      tagName: local,
      name: formatCamelTag(local),
      value,
      rawValue: value,
      format: 'string',
      isReadOnly: false,
    });
  }

  // Extract rdf:li values inside known containers (dc:subject, dc:creator, dc:description)
  const bagPattern = /<([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)>[\s\S]*?<rdf:(?:Bag|Seq|Alt)>([\s\S]*?)<\/rdf:(?:Bag|Seq|Alt)>[\s\S]*?<\/\1>/g;
  while ((m = bagPattern.exec(xml)) !== null) {
    const [prefix, local] = m[1].split(':');
    const key = `${prefix}:${local}`;
    if (seen.has(key)) continue;
    const items: string[] = [];
    const liPattern = /<rdf:li[^>]*>([^<]+)<\/rdf:li>/g;
    let li: RegExpExecArray | null;
    while ((li = liPattern.exec(m[2])) !== null) {
      const text = decodeXmlEntities(li[1]).trim();
      if (text) items.push(text);
    }
    if (items.length > 0) {
      seen.add(key);
      const joined = items.join(', ');
      results.push({
        group: 'XMP',
        tagId: prefix,
        tagName: local,
        name: formatCamelTag(local),
        value: joined,
        rawValue: joined,
        format: 'string',
        isReadOnly: false,
      });
    }
  }

  return results;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function formatCamelTag(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\bGps\b/gi, 'GPS')
    .replace(/\bIso\b/gi, 'ISO')
    .replace(/\bIcc\b/gi, 'ICC')
    .replace(/\bXmp\b/gi, 'XMP')
    .replace(/\bExif\b/gi, 'EXIF')
    .replace(/\bC2pa\b/gi, 'C2PA')
    .replace(/\bAi\b/g, 'AI')
    .trim();
}

export function scanBinaryMetadata(bytes: Uint8Array): BinaryScanResult {
  const format = detectImageFormat(bytes);
  if (format === 'png') return scanPng(bytes);
  if (format === 'jpeg') return scanJpeg(bytes);
  if (format === 'webp') return scanWebp(bytes);
  return {
    format,
    width: 0,
    height: 0,
    chunks: [],
    xmpStrings: [],
    c2paDetected: false,
    c2paStrings: [],
  };
}
