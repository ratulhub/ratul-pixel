export type QuickFilter =
  | 'ai'
  | 'ai-prompts'
  | 'ai-models'
  | 'ai-provenance'
  | 'datetime'
  | 'gps'
  | 'converted'
  | 'has-tag-id';

export type SortColumn = 'default' | 'index' | 'tagId' | 'name' | 'value';
export type SortDirection = 'asc' | 'desc';
export type EditState = 'none' | 'edited' | 'added' | 'deleted' | 'removed';
export type ExportFormat = 'csv' | 'txt' | 'json';

export interface TableColumnsConfig {
  index: boolean;
  tagId: boolean;
  name: boolean;
  value: boolean;
}

export interface MetadataTag {
  key: string; // e.g. "EXIF:Make" or "PNG:Parameters"
  group: string; // e.g. "EXIF", "GPS", "PNG", "IPTC", "XMP", "File", "Composite", "JUMBF"
  tagId: string; // e.g. "0x010f" or "----"
  tagName: string; // canonical key e.g. "Make"
  name: string; // human display name e.g. "Camera Make"
  value: string; // converted display string
  rawValue: string; // raw / unconverted (-n) string
  format: string; // e.g. "string", "rational64u", "int16u", "json", "binary"
  isConverted: boolean;
  isBinary: boolean;
  binaryData?: Uint8Array;
  isReadOnly: boolean;
  isAiSource: boolean;
  isAiProvenance: boolean;
  sourceIndex: number;
}

export type AiKind = 'none' | 'captured' | 'edited-with-ai' | 'generated';
export type AiFieldKind = 'general' | 'prompt' | 'model' | 'parameter' | 'workflow' | 'provenance';

export interface AiPrompt {
  role: 'positive' | 'negative' | 'style' | 'character';
  label: string;
  text: string;
  sourceKey?: string;
}

export interface AiCharacterPrompt {
  index: number;
  caption: string;
  center?: string;
}

export interface AiModelRef {
  kind: 'checkpoint' | 'lora' | 'vae' | 'embedding' | 'controlnet' | 'upscaler';
  name: string;
  weight?: string;
  hash?: string;
  sourceKey?: string;
}

export interface AiParameter {
  key: string;
  value: string;
  sourceKey?: string;
}

export interface AiSamplerPass {
  title: string;
  parameters: AiParameter[];
  prompts: AiPrompt[];
}

export interface AiWorkflowSummary {
  nodeCount: number;
  samplerCount: number;
  modelCount: number;
  jsonBytes: number;
  formatLabel: string;
  workflowJson: string;
  sourceKey?: string;
}

export interface AiProvenanceRow {
  label: string;
  value: string;
  sourceKey?: string;
}

export interface AiProvenanceSection {
  title: string;
  badge?: string;
  rows: AiProvenanceRow[];
  sourceKey?: string;
}

export interface AiSyntheticRow {
  key: string;
  name: string;
  value: string;
  fieldKind: AiFieldKind;
  sourceKey?: string;
}

export interface AiGenerationInfo {
  generator: string;
  version?: string;
  kind: AiKind;
  sourceKeys: string[];
  prompts: AiPrompt[];
  characters: AiCharacterPrompt[];
  models: AiModelRef[];
  parameters: AiParameter[];
  passes: AiSamplerPass[];
  workflow?: AiWorkflowSummary;
  provenance: AiProvenanceSection[];
  warnings: string[];
  syntheticRows: AiSyntheticRow[];
}

export interface ImageSummary {
  camera?: string;
  lens?: string;
  aperture?: string;
  shutter?: string;
  iso?: string;
  focalLength?: string;
  exposureBias?: string;
  dateTaken?: string;
  colorSpace?: string;
  software?: string;
  gps?: {
    latitude: number;
    longitude: number;
    display: string;
    altitude?: string;
  };
}

export interface MetadataDocument {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  format: 'jpeg' | 'png' | 'webp' | 'gif' | 'tiff' | 'avif' | 'heic' | 'other';
  width: number;
  height: number;
  previewUrl: string;
  originalBytes: Uint8Array;
  tags: MetadataTag[];
  aiInfo: AiGenerationInfo | null;
  summary: ImageSummary;
  parseTimeMs: number;
  warnings: string[];
}

export interface AddedTagEntry {
  id: string;
  group: string;
  tagName: string;
  value: string;
}

export interface StagedEdits {
  editedValues: Record<string, string>;
  deletedKeys: string[];
  addedTags: AddedTagEntry[];
  removeGps: boolean;
  removeAi: boolean;
  stripAll: boolean;
}

export interface TextRange {
  start: number;
  length: number;
}

export interface ViewRow {
  key: string;
  index: number;
  group: string;
  tagId: string;
  tagName: string;
  name: string;
  value: string;
  rawValue: string;
  originalValue?: string;
  format: string;
  isConverted: boolean;
  isBinary: boolean;
  isReadOnly: boolean;
  isAi: boolean;
  aiFieldKind?: AiFieldKind;
  aiSourceKey?: string;
  aiFieldsCount: number;
  editState: EditState;
  tag?: MetadataTag;
  addedId?: string;
  nameMatches: TextRange[];
  valueMatches: TextRange[];
  tagIdMatches: TextRange[];
}

export interface ViewGroup {
  name: string;
  description: string;
  totalCount: number;
  visibleCount: number;
  hidden: boolean;
  collapsed: boolean;
  isAi: boolean;
  sourceKey?: string;
}

export interface ViewQuery {
  search: string;
  filters: QuickFilter[];
  hiddenGroups: string[];
  collapsedGroups: string[];
  sortColumn: SortColumn;
  sortDirection: SortDirection;
  showRawValues: boolean;
}

export interface ViewResult {
  groups: ViewGroup[];
  rowsByGroup: Record<string, ViewRow[]>;
  rowsInView: ViewRow[];
  totalTags: number;
  tagsInView: number;
  aiTotal: number;
  aiInView: number;
  isFiltering: boolean;
  filterCounts: Record<QuickFilter, number>;
}
