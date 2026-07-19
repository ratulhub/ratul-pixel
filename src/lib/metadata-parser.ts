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
