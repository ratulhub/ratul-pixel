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
