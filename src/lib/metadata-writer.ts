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

