import type {
  EditState,
  MetadataDocument,
  QuickFilter,
  StagedEdits,
  TextRange,
  ViewGroup,
  ViewQuery,
  ViewResult,
  ViewRow,
} from './types';

export const AI_GROUP_NAME = 'AI generation';

const GROUP_DESCRIPTIONS: Record<string, string> = {
  [AI_GROUP_NAME]: 'Parsed AI generation prompts, models, sampler parameters, workflows, and provenance',
  File: 'Container format, file size, MIME type, and image geometry',
  IFD0: 'Primary image directory (camera make, model, artist, copyright, orientation)',
  ExifIFD: 'Exposure, shutter, aperture, ISO, lens, capture timestamps, and user comment',
  EXIF: 'Exchangeable image file metadata',
  GPS: 'Global positioning coordinates, altitude, and UTC timestamp',
  IPTC: 'Press, caption, credit, keywords, and digital source classification',
