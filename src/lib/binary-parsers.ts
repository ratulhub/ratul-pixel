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
