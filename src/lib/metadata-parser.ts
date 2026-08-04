import exifr from 'exifr';
import { extractAiMetadata } from './ai-parsers';
import {
  extractXmpTagsFromXml,
  formatCamelTag,
  scanBinaryMetadata,
} from './binary-parsers';
import type { ImageSummary, MetadataDocument, MetadataTag } from './types';

// Canonical EXIF / TIFF / GPS hex tag IDs (matching ExifTool -H output)
const KNOWN_TAG_IDS: Record<string, string> = {
  Make: '0x010f',
  Model: '0x0110',
  Orientation: '0x0112',
  XResolution: '0x011a',
  YResolution: '0x011b',
  ResolutionUnit: '0x0128',
  Software: '0x0131',
  ModifyDate: '0x0132',
  DateTime: '0x0132',
  Artist: '0x013b',
  Copyright: '0x8298',
  ImageDescription: '0x010e',
  ExposureTime: '0x829a',
  FNumber: '0x829d',
  ExposureProgram: '0x8822',
  ISO: '0x8827',
  ISOSpeedRatings: '0x8827',
  ExifVersion: '0x9000',
  DateTimeOriginal: '0x9003',
  CreateDate: '0x9004',
  DateTimeDigitized: '0x9004',
  OffsetTime: '0x9010',
  OffsetTimeOriginal: '0x9011',
  ShutterSpeedValue: '0x9201',
  ApertureValue: '0x9202',
  BrightnessValue: '0x9203',
  ExposureCompensation: '0x9204',
  ExposureBiasValue: '0x9204',
  MaxApertureValue: '0x9205',
  MeteringMode: '0x9207',
  LightSource: '0x9208',
  Flash: '0x9209',
  FocalLength: '0x920a',
  UserComment: '0x9286',
  SubSecTimeOriginal: '0x9291',
  ColorSpace: '0xa001',
  ExifImageWidth: '0xa002',
  ExifImageHeight: '0xa003',
  FocalPlaneXResolution: '0xa20e',
  FocalPlaneYResolution: '0xa20f',
  SensingMethod: '0xa217',
  SceneType: '0xa301',
  CustomRendered: '0xa401',
  ExposureMode: '0xa402',
  WhiteBalance: '0xa403',
  DigitalZoomRatio: '0xa404',
  FocalLengthIn35mmFormat: '0xa405',
  SceneCaptureType: '0xa406',
  Contrast: '0xa408',
  Saturation: '0xa409',
  Sharpness: '0xa40a',
  LensMake: '0xa433',
  LensModel: '0xa434',
  LensSpecification: '0xa432',
  BodySerialNumber: '0xa431',
  GPSVersionID: '0x0000',
  GPSLatitudeRef: '0x0001',
  GPSLatitude: '0x0002',
  GPSLongitudeRef: '0x0003',
  GPSLongitude: '0x0004',
  GPSAltitudeRef: '0x0005',
  GPSAltitude: '0x0006',
  GPSTimeStamp: '0x0007',
  GPSDateStamp: '0x001d',
  GPSMapDatum: '0x0012',
};

const READONLY_GROUPS = new Set(['File', 'Composite', 'JUMBF', 'ICC_Profile', 'JFIF']);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShutter(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return String(sec);
  if (sec >= 1) return `${Number(sec.toFixed(2))} s`;
  const denom = Math.round(1 / sec);
  return `1/${denom} s`;
}

function formatDateValue(v: unknown): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}:${pad(v.getMonth() + 1)}:${pad(v.getDate())} ${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
  }
  return String(v);
}

function stringifyValue(val: unknown, tagName: string): { display: string; raw: string; format: string; isBinary: boolean; binaryData?: Uint8Array } {
  if (val === null || val === undefined) {
    return { display: '', raw: '', format: 'undef', isBinary: false };
  }
  if (val instanceof Uint8Array || ArrayBuffer.isView(val)) {
    const u8 = val instanceof Uint8Array ? val : new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
    // Decode UserComment if ASCII/Unicode
    if (tagName === 'UserComment' && u8.length > 8) {
      const prefix = new TextDecoder('latin1').decode(u8.subarray(0, 8));
      if (prefix.startsWith('ASCII')) {
        const txt = new TextDecoder('utf-8').decode(u8.subarray(8)).replace(/\0+$/, '');
        return { display: txt, raw: txt, format: 'string', isBinary: false };
      }
      if (prefix.startsWith('UNICODE')) {
        const body = u8.subarray(8);
        const txt = decodeUtf16Auto(body).replace(/\0+$/, '');
        return { display: txt, raw: txt, format: 'string', isBinary: false };
      }
    }
    if (u8.length <= 32 && Array.from(u8).every((b) => b >= 32 && b <= 126)) {
      const txt = new TextDecoder('latin1').decode(u8);
      return { display: txt, raw: txt, format: 'string', isBinary: false };
    }
    return {
      display: `(Binary data ${u8.length} bytes)`,
      raw: `${u8.length} bytes`,
      format: 'binary',
      isBinary: true,
      binaryData: u8,
    };
  }
  if (val instanceof Date) {
    const s = formatDateValue(val);
    return { display: s, raw: s, format: 'datetime', isBinary: false };
  }
  if (Array.isArray(val)) {
    const raw = val.map((x) => (typeof x === 'number' ? Number(x.toFixed(4)) : String(x))).join(', ');
    return { display: raw, raw, format: 'array', isBinary: false };
  }
  if (typeof val === 'number') {
    if (tagName === 'ExposureTime') {
      return { display: formatShutter(val), raw: String(val), format: 'rational64u', isBinary: false };
    }
    if (tagName === 'FNumber') {
      return { display: `f/${Number(val.toFixed(1))}`, raw: String(val), format: 'rational64u', isBinary: false };
    }
    if (tagName === 'FocalLength') {
      return { display: `${Number(val.toFixed(1))} mm`, raw: String(val), format: 'rational64u', isBinary: false };
    }
    if (tagName === 'FocalLengthIn35mmFormat') {
      return { display: `${Math.round(val)} mm`, raw: String(val), format: 'int16u', isBinary: false };
    }
    if (tagName === 'ExposureCompensation' || tagName === 'ExposureBiasValue') {
      const sign = val > 0 ? '+' : '';
      return { display: `${sign}${Number(val.toFixed(2))} EV`, raw: String(val), format: 'rational64s', isBinary: false };
    }
    if (tagName === 'GPSAltitude') {
      return { display: `${Number(val.toFixed(1))} m`, raw: String(val), format: 'rational64u', isBinary: false };
    }
    return {
      display: Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6))),
      raw: String(val),
      format: Number.isInteger(val) ? 'int32' : 'float',
      isBinary: false,
    };
  }
  if (typeof val === 'object') {
    const json = JSON.stringify(val);
    return { display: json, raw: json, format: 'json', isBinary: false };
  }
  const s = String(val).replace(/\0+$/, '');
  return { display: s, raw: s, format: 'string', isBinary: false };
}

function decodeUtf16Auto(bytes: Uint8Array): string {
  // Check whether big-endian or little-endian UTF-16
  let zerosEven = 0;
  let zerosOdd = 0;
  const sampleLen = Math.min(bytes.length, 64);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) {
      if (i % 2 === 0) zerosEven++;
      else zerosOdd++;
    }
  }
  const encoding = zerosEven > zerosOdd ? 'utf-16be' : 'utf-16le';
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function mapExifrSegmentToGroup(segKey: string): string {
  switch (segKey.toLowerCase()) {
    case 'ifd0':
      return 'IFD0';
    case 'ifd1':
      return 'IFD1';
    case 'exif':
      return 'ExifIFD';
    case 'gps':
      return 'GPS';
    case 'interop':
      return 'InteropIFD';
    case 'iptc':
      return 'IPTC';
    case 'xmp':
      return 'XMP';
    case 'icc':
      return 'ICC_Profile';
    case 'jfif':
      return 'JFIF';
    case 'ihdr':
      return 'PNG';
    case 'makerNote':
    case 'makernote':
      return 'MakerNotes';
    default:
      return segKey.toUpperCase();
  }
}

function formatGpsCoord(value: number, posRef: string, negRef: string): string {
  const ref = value >= 0 ? posRef : negRef;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(2);
  return `${deg}° ${min}' ${sec}" ${ref}`;
}

async function getImageDimensions(blobUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve({ width: 0, height: 0 });
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = blobUrl;
  });
}

export async function parseImageFile(
  fileName: string,
  bytes: Uint8Array,
  mimeType: string
): Promise<MetadataDocument> {
  const t0 = performance.now();
  const warnings: string[] = [];
  const binaryScan = scanBinaryMetadata(bytes);

  const resolvedMime =
    mimeType ||
    (binaryScan.format === 'jpeg'
      ? 'image/jpeg'
      : binaryScan.format === 'png'
      ? 'image/png'
      : binaryScan.format === 'webp'
      ? 'image/webp'
      : binaryScan.format === 'gif'
      ? 'image/gif'
      : 'application/octet-stream');

  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: resolvedMime });
  const previewUrl = URL.createObjectURL(blob);

  let width = binaryScan.width;
  let height = binaryScan.height;
  if (!width || !height) {
    const dims = await getImageDimensions(previewUrl);
    width = dims.width;
    height = dims.height;
  }

  const tags: MetadataTag[] = [];
  const seenKeys = new Set<string>();
  let idx = 1;

  const pushTag = (partial: Omit<MetadataTag, 'key' | 'sourceIndex' | 'isConverted' | 'isAiSource' | 'isAiProvenance'> & { isConverted?: boolean }) => {
    const key = `${partial.group}:${partial.tagName}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    tags.push({
      ...partial,
      key,
      isConverted: partial.isConverted ?? partial.value !== partial.rawValue,
      isAiSource: false,
      isAiProvenance: false,
      sourceIndex: idx++,
    });
  };

  // 1. File group tags
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase() ?? '' : binaryScan.format.toUpperCase();
  pushTag({
    group: 'File',
    tagId: '----',
    tagName: 'FileName',
    name: 'File Name',
    value: fileName,
    rawValue: fileName,
    format: 'string',
    isBinary: false,
    isReadOnly: true,
  });
  pushTag({
    group: 'File',
    tagId: '----',
    tagName: 'FileSize',
    name: 'File Size',
    value: formatBytes(bytes.byteLength),
    rawValue: String(bytes.byteLength),
    format: 'int64u',
    isBinary: false,
    isReadOnly: true,
  });
  pushTag({
    group: 'File',
    tagId: '----',
    tagName: 'FileType',
    name: 'File Type',
    value: binaryScan.format !== 'other' ? binaryScan.format.toUpperCase() : ext || 'Unknown',
    rawValue: binaryScan.format,
    format: 'string',
    isBinary: false,
    isReadOnly: true,
  });
  pushTag({
    group: 'File',
    tagId: '----',
    tagName: 'MIMEType',
    name: 'MIME Type',
    value: resolvedMime,
    rawValue: resolvedMime,
    format: 'string',
    isBinary: false,
    isReadOnly: true,
  });
  if (width > 0 && height > 0) {
    pushTag({
      group: 'File',
      tagId: '----',
      tagName: 'ImageWidth',
      name: 'Image Width',
      value: `${width} px`,
      rawValue: String(width),
      format: 'int32u',
      isBinary: false,
      isReadOnly: true,
    });
    pushTag({
      group: 'File',
      tagId: '----',
      tagName: 'ImageHeight',
      name: 'Image Height',
      value: `${height} px`,
      rawValue: String(height),
      format: 'int32u',
      isBinary: false,
      isReadOnly: true,
    });
  }

  // 2. Exifr structured pass (translated + raw)
  let gpsLat: number | undefined;
  let gpsLon: number | undefined;
  try {
    const parsedSegments = await exifr.parse(safeBytes, {
      tiff: true,
      ifd1: false,
      exif: true,
      gps: true,
      interop: true,
      iptc: true,
      xmp: true,
      icc: true,
      jfif: true,
      ihdr: true,
      makerNote: true,
      userComment: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true,
      mergeOutput: false,
    });

    const rawSegments = await exifr.parse(safeBytes, {
      tiff: true,
      ifd1: false,
      exif: true,
      gps: true,
      interop: true,
      iptc: true,
      xmp: true,
      icc: true,
      jfif: true,
      ihdr: true,
      makerNote: true,
      userComment: true,
      translateKeys: true,
      translateValues: false,
      reviveValues: false,
      mergeOutput: false,
    });

    const gpsCoords = await exifr.gps(safeBytes).catch(() => null);
    if (gpsCoords && Number.isFinite(gpsCoords.latitude) && Number.isFinite(gpsCoords.longitude)) {
      gpsLat = gpsCoords.latitude;
      gpsLon = gpsCoords.longitude;
    }

    if (parsedSegments && typeof parsedSegments === 'object') {
      for (const [segKey, segVal] of Object.entries(parsedSegments)) {
        if (!segVal || typeof segVal !== 'object') continue;
        const group = mapExifrSegmentToGroup(segKey);
        const rawSeg = (rawSegments?.[segKey] ?? {}) as Record<string, unknown>;

        for (const [tagName, val] of Object.entries(segVal as Record<string, unknown>)) {
          if (val === undefined || val === null) continue;
          const formatted = stringifyValue(val, tagName);
          if (!formatted.display) continue;
          const rawValObj = rawSeg[tagName];
          const rawFormatted =
            rawValObj !== undefined && rawValObj !== null
              ? stringifyValue(rawValObj, tagName).raw
              : formatted.raw;

          pushTag({
            group,
            tagId: KNOWN_TAG_IDS[tagName] ?? '----',
            tagName,
            name: formatCamelTag(tagName),
            value: formatted.display,
            rawValue: rawFormatted,
            format: formatted.format,
            isBinary: formatted.isBinary,
            binaryData: formatted.binaryData,
            isReadOnly: READONLY_GROUPS.has(group) || formatted.isBinary,
          });
        }
      }
    }
  } catch (err) {
    warnings.push(
      `Standard EXIF decoder skipped part of this file (${err instanceof Error ? err.message : 'unknown error'}).`
    );
  }

  // 3. Binary chunks (PNG text/iTXt/zTXt, JPEG COM/APP11, WebP C2PA)
  for (const chunk of binaryScan.chunks) {
    pushTag({
      group: chunk.group,
      tagId: chunk.tagId,
      tagName: chunk.tagName,
      name: chunk.name,
      value: chunk.value,
      rawValue: chunk.rawValue,
      format: chunk.format,
      isBinary: Boolean(chunk.isBinary),
      binaryData: chunk.binaryData,
      isReadOnly: Boolean(chunk.isReadOnly),
    });
  }

  // 4. Raw XMP XML extracted from binary segments
  for (const xml of binaryScan.xmpStrings) {
    const xmpChunks = extractXmpTagsFromXml(xml);
    for (const chunk of xmpChunks) {
      pushTag({
        group: chunk.group,
        tagId: chunk.tagId,
        tagName: chunk.tagName,
        name: chunk.name,
        value: chunk.value,
        rawValue: chunk.rawValue,
        format: chunk.format,
        isBinary: false,
        isReadOnly: false,
      });
    }
  }

  // 5. Composite calculated tags
  if (width > 0 && height > 0) {
    const mp = ((width * height) / 1_000_000).toFixed(2);
    pushTag({
      group: 'Composite',
      tagId: '----',
      tagName: 'ImageSize',
      name: 'Image Size',
      value: `${width}x${height}`,
      rawValue: `${width}x${height}`,
      format: 'string',
      isBinary: false,
      isReadOnly: true,
    });
    pushTag({
      group: 'Composite',
      tagId: '----',
      tagName: 'Megapixels',
      name: 'Megapixels',
      value: `${mp} MP`,
      rawValue: mp,
      format: 'float',
      isBinary: false,
      isReadOnly: true,
    });
  }

  if (gpsLat !== undefined && gpsLon !== undefined) {
    const display = `${formatGpsCoord(gpsLat, 'N', 'S')}, ${formatGpsCoord(gpsLon, 'E', 'W')}`;
    const rawPos = `${gpsLat.toFixed(6)}, ${gpsLon.toFixed(6)}`;
    pushTag({
      group: 'Composite',
      tagId: '----',
      tagName: 'GPSPosition',
      name: 'GPS Position',
      value: display,
      rawValue: rawPos,
      format: 'string',
      isBinary: false,
      isReadOnly: true,
    });
  }

  // 6. AI generation & Provenance extraction
  const aiInfo = extractAiMetadata(tags, binaryScan.c2paDetected, binaryScan.c2paStrings);

  // 7. Build summary for Inspector
  const findVal = (...names: string[]) => {
    const lower = names.map((n) => n.toLowerCase());
    return tags.find((t) => lower.includes(t.tagName.toLowerCase()))?.value;
  };

  const make = findVal('Make');
  const model = findVal('Model');
  const camera =
    make && model
      ? model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`
      : model || make;

  const summary: ImageSummary = {
    camera,
    lens: findVal('LensModel', 'Lens'),
    aperture: findVal('FNumber', 'ApertureValue'),
    shutter: findVal('ExposureTime', 'ShutterSpeedValue'),
    iso: findVal('ISO', 'ISOSpeedRatings') ? `ISO ${findVal('ISO', 'ISOSpeedRatings')}` : undefined,
    focalLength: findVal('FocalLength'),
    exposureBias: findVal('ExposureCompensation', 'ExposureBiasValue'),
    dateTaken: findVal('DateTimeOriginal', 'CreateDate', 'ModifyDate', 'DateTime'),
    colorSpace: findVal('ColorSpace', 'ProfileDescription', 'SRGBRendering'),
    software: findVal('Software', 'CreatorTool'),
    gps:
      gpsLat !== undefined && gpsLon !== undefined
        ? {
            latitude: gpsLat,
            longitude: gpsLon,
            display: `${formatGpsCoord(gpsLat, 'N', 'S')}, ${formatGpsCoord(gpsLon, 'E', 'W')}`,
            altitude: findVal('GPSAltitude'),
          }
        : undefined,
  };

  return {
    id: `${fileName}-${bytes.byteLength}-${Date.now()}`,
    fileName,
    fileSize: bytes.byteLength,
    mimeType: resolvedMime,
    format: binaryScan.format,
    width,
    height,
    previewUrl,
    originalBytes: safeBytes,
    tags,
    aiInfo,
    summary,
    parseTimeMs: Math.max(1, Math.round(performance.now() - t0)),
    warnings,
  };
}
