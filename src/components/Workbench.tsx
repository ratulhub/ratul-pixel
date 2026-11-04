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

