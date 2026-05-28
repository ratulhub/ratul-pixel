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
