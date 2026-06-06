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
