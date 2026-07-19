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
