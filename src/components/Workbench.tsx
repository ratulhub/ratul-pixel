'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FolderOpen,
  MapPin,
  PanelLeft,
  PanelRight,
  PencilLine,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { parseImageFile } from '@/lib/metadata-parser';
import {
  buildExifToolCommand,
  buildModifiedImageBlob,
  exportMetadata,
} from '@/lib/metadata-writer';
import {
  AI_GROUP_NAME,
  countStagedChanges,
  emptyStagedEdits,
  runQuery,
} from '@/lib/query-engine';
import { SAMPLE_PRESETS } from '@/lib/sample-generator';
import type {
  ExportFormat,
  MetadataDocument,
  QuickFilter,
  SortColumn,
  SortDirection,
  StagedEdits,
  TableColumnsConfig,
  ViewRow,
} from '@/lib/types';
import { AddTagDialog } from './AddTagDialog';
import { AiInspectorSection } from './AiInspectorSection';
import { BrandMark } from './BrandMark';
import { HighlightText } from './HighlightText';
import { SelectedTagEditor } from './SelectedTagEditor';

const QUICK_FILTER_DEFS: Array<{ id: QuickFilter; label: string }> = [
  { id: 'ai', label: 'AI' },
  { id: 'ai-prompts', label: 'Prompts' },
  { id: 'ai-models', label: 'Models' },
  { id: 'ai-provenance', label: 'Provenance' },
  { id: 'datetime', label: 'Dates and times' },
  { id: 'gps', label: 'GPS' },
  { id: 'converted', label: 'Converted' },
  { id: 'has-tag-id', label: 'Tag ID' },
];

type OpenMenu = null | 'samples' | 'columns' | 'edit' | 'export';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}\u00A0B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}\u00A0KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}\u00A0MB`;
}

export function Workbench() {
  const [doc, setDoc] = useState<MetadataDocument | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Query state
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<QuickFilter[]>([]);
  const [hiddenGroups, setHiddenGroups] = useState<string[]>([]);
