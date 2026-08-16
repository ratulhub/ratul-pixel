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
