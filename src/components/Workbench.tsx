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
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  const [sortColumn, setSortColumn] = useState<SortColumn>('default');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [showRawValues, setShowRawValues] = useState(false);

  // Table & layout chrome
  const [columns, setColumns] = useState<TableColumnsConfig>({
    index: false,
    tagId: true,
    name: true,
    value: true,
  });
  const [showRail, setShowRail] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showCommandBar, setShowCommandBar] = useState(true);

  // Selection & editing
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [multiSelectedKeys, setMultiSelectedKeys] = useState<string[]>([]);
  const [edits, setEdits] = useState<StagedEdits>(emptyStagedEdits);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);

  // Overlays & feedback
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const prevUrlRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);

  const flashNote = useCallback((msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => {
      setStatusNote((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadBytes = useCallback(
    async (
      fileName: string,
      bytes: Uint8Array,
      mimeType: string,
      sampleId: string | null = null
    ) => {
      setStatus('loading');
      setErrorMessage('');
      setOpenMenu(null);
      try {
        const parsed = await parseImageFile(fileName, bytes, mimeType);
        if (prevUrlRef.current) {
          URL.revokeObjectURL(prevUrlRef.current);
        }
        prevUrlRef.current = parsed.previewUrl;
        setDoc(parsed);
        setActiveSampleId(sampleId);
        setEdits(emptyStagedEdits());
        setHiddenGroups([]);
        setCollapsedGroups([]);
        setSelectedKey(parsed.aiInfo?.syntheticRows[0]?.key ?? parsed.tags[0]?.key ?? null);
        setMultiSelectedKeys([]);
        setStatus('ready');
      } catch (err) {
        setDoc(null);
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'This file could not be read as a supported image format.'
        );
      }
    },
    []
  );

  const loadFile = useCallback(
    async (file: File) => {
      const buf = new Uint8Array(await file.arrayBuffer());
      await loadBytes(file.name, buf, file.type, null);
    },
    [loadBytes]
  );

  const loadSample = useCallback(
    async (sampleId: string) => {
      const preset = SAMPLE_PRESETS.find((s) => s.id === sampleId) ?? SAMPLE_PRESETS[0];
      setStatus('loading');
      try {
        const bytes = await preset.build();
        await loadBytes(preset.fileName, bytes, preset.mimeType, preset.id);
      } catch (err) {
        setStatus('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to generate the sample image.'
        );
      }
    },
    [loadBytes]
  );

  // Initial load & URL parameter hydration
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get('q');
    const filterParam = params.get('filter');
    const sampleParam = params.get('sample');

    if (qParam) setSearch(qParam);
    if (filterParam) {
      const parsedFilters = filterParam
        .split(',')
        .filter((f): f is QuickFilter =>
          QUICK_FILTER_DEFS.some((d) => d.id === f)
        );
      if (parsedFilters.length > 0) setFilters(parsedFilters);
    }

    if (sampleParam === 'empty') {
      hydratedRef.current = true;
      setStatus('empty');
      return;
    }

    const initialSample =
      SAMPLE_PRESETS.find((s) => s.id === sampleParam)?.id ?? SAMPLE_PRESETS[0].id;
    hydratedRef.current = true;
    void loadSample(initialSample);
  }, [loadSample]);

  // Sync query state to URL cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !hydratedRef.current) return;
    const params = new URLSearchParams();
    if (activeSampleId) params.set('sample', activeSampleId);
    if (search.trim()) params.set('q', search.trim());
    if (filters.length > 0) params.set('filter', filters.join(','));
    const nextUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [activeSampleId, search, filters]);

  // Close menus on outside click
  useEffect(() => {
    if (!openMenu) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.rp-menu-anchor')) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [openMenu]);

  // Global clipboard image paste (Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void loadFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadFile]);

  const viewResult = useMemo(
    () =>
      runQuery(
        doc,
        {
          search,
          filters,
          hiddenGroups,
          collapsedGroups,
          sortColumn,
          sortDirection,
          showRawValues,
        },
        edits
      ),
    [
      doc,
      search,
      filters,
      hiddenGroups,
      collapsedGroups,
      sortColumn,
      sortDirection,
      showRawValues,
      edits,
    ]
  );

  const selectedRow: ViewRow | null = useMemo(() => {
    if (!selectedKey) return null;
    return viewResult.rowsInView.find((r) => r.key === selectedKey) ?? null;
  }, [selectedKey, viewResult.rowsInView]);

  const stagedCount = useMemo(() => countStagedChanges(edits), [edits]);
  const commandInfo = useMemo(
    () => buildExifToolCommand(doc, edits, showRawValues),
    [doc, edits, showRawValues]
  );

  // Keyboard shortcuts: / for search, Escape, Up/Down row nav, Ctrl+C copy value
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        if (inInput && target === searchInputRef.current && search) {
          setSearch('');
          return;
        }
      }

      if (inInput || viewResult.rowsInView.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = viewResult.rowsInView.findIndex((r) => r.key === selectedKey);
        const nextIdx =
          e.key === 'ArrowDown'
            ? Math.min(viewResult.rowsInView.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        const nextRow = viewResult.rowsInView[nextIdx];
        if (nextRow) {
          setSelectedKey(nextRow.key);
          setMultiSelectedKeys([nextRow.key]);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const selection = window.getSelection()?.toString();
        if (selection) return;
        const rowsToCopy =
          multiSelectedKeys.length > 1
            ? viewResult.rowsInView.filter((r) => multiSelectedKeys.includes(r.key))
            : selectedRow
            ? [selectedRow]
            : [];
        if (rowsToCopy.length > 0) {
          const text =
            rowsToCopy.length === 1
              ? rowsToCopy[0].value
              : rowsToCopy.map((r) => `${r.group}:${r.tagName}\t${r.value}`).join('\n');
          void navigator.clipboard.writeText(text);
          flashNote(
            rowsToCopy.length === 1
              ? `Copied ${rowsToCopy[0].name}`
              : `Copied ${rowsToCopy.length} rows`
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenu, search, viewResult.rowsInView, selectedKey, selectedRow, multiSelectedKeys, flashNote]);

  // Handlers
  const toggleFilter = (id: QuickFilter) => {
    setFilters((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleGroupHidden = (name: string) => {
    setHiddenGroups((prev) =>
      prev.includes(name) ? prev.filter((g) => g !== name) : [...prev, name]
    );
  };

  const toggleGroupCollapsed = (name: string) => {
    setCollapsedGroups((prev) =>
      prev.includes(name) ? prev.filter((g) => g !== name) : [...prev, name]
    );
  };

  const cycleSort = (col: SortColumn) => {
    if (sortColumn !== col) {
      setSortColumn(col);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else {
      setSortColumn('default');
      setSortDirection('asc');
    }
  };

  const jumpToGroup = (groupName: string) => {
    setHiddenGroups((prev) => prev.filter((g) => g !== groupName));
    setCollapsedGroups((prev) => prev.filter((g) => g !== groupName));
    window.requestAnimationFrame(() => {
      document
        .getElementById(`rp-group-${encodeURIComponent(groupName)}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const jumpToTag = (key: string) => {
    setSearch('');
    setFilters([]);
    setHiddenGroups([]);
    setCollapsedGroups([]);
    setSelectedKey(key);
    setMultiSelectedKeys([key]);
    window.requestAnimationFrame(() => {
      document
        .getElementById(`rp-row-${encodeURIComponent(key)}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleRowClick = (row: ViewRow, e: React.MouseEvent) => {
    if (e.shiftKey && selectedKey) {
      const a = viewResult.rowsInView.findIndex((r) => r.key === selectedKey);
      const b = viewResult.rowsInView.findIndex((r) => r.key === row.key);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setMultiSelectedKeys(
          viewResult.rowsInView.slice(lo, hi + 1).map((r) => r.key)
        );
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      setMultiSelectedKeys((prev) =>
        prev.includes(row.key) ? prev.filter((k) => k !== row.key) : [...prev, row.key]
      );
      setSelectedKey(row.key);
      return;
    }
    setSelectedKey(row.key);
    setMultiSelectedKeys([row.key]);
  };

  const handleExport = (format: ExportFormat) => {
    if (!doc) return;
    const { content, mime, extension } = exportMetadata(
      format,
      viewResult.rowsInView,
      columns,
      doc.fileName
    );
    const base = doc.fileName.replace(/\.[^.]+$/, '');
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_metadata.${extension}`;
    a.click();
    URL.revokeObjectURL(url);
    setOpenMenu(null);
    flashNote(`Exported ${viewResult.rowsInView.length} rows as ${extension.toUpperCase()}`);
  };

  const handleCopyVisible = async () => {
    if (!doc) return;
    const { content } = exportMetadata('txt', viewResult.rowsInView, columns, doc.fileName);
    try {
      await navigator.clipboard.writeText(content);
      setOpenMenu(null);
      flashNote(`Copied ${viewResult.rowsInView.length} visible rows`);
    } catch {
      flashNote('Clipboard access was denied by the browser');
    }
  };

  const handleSaveModifiedImage = async () => {
    if (!doc || stagedCount === 0) return;
    setIsSavingImage(true);
    try {
      const { blob, fileName, note } = await buildModifiedImageBlob(doc, edits);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      // Re-parse the newly saved image so the user sees the verified result live
      const savedBytes = new Uint8Array(await blob.arrayBuffer());
      await loadBytes(fileName, savedBytes, blob.type, null);
      flashNote(note);
    } catch (err) {
      flashNote(
        err instanceof Error ? err.message : 'Unable to write modified metadata'
      );
    } finally {
      setIsSavingImage(false);
    }
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(commandInfo.command);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const visibleColCount =
    (columns.index ? 1 : 0) +
    (columns.tagId ? 1 : 0) +
    (columns.name ? 1 : 0) +
    (columns.value ? 1 : 0);

  const workbenchClass = [
    'rp-workbench',
    !showRail && showInspector ? 'rp-workbench--no-rail' : '',
    showRail && !showInspector ? 'rp-workbench--no-inspector' : '',
    !showRail && !showInspector ? 'rp-workbench--table-only' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const defaultAddGroup = doc?.format === 'png' ? 'PNG' : 'IFD0';

  return (
    <div
      className="rp-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void loadFile(file);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        accept="image/*,.dng,.cr2,.nef,.arw,.tif,.tiff,.heic,.avif,.webp,.png,.jpg,.jpeg"
        className="visually-hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadFile(f);
          e.target.value = '';
        }}
      />

      {/* Top Application Bar */}
      <header className="rp-topbar">
        <div className="rp-topbar-row">
          <a
            href="/"
            className="rp-brand"
            aria-label="Ratul-Pixel home"
            onClick={(e) => {
              e.preventDefault();
              void loadSample(SAMPLE_PRESETS[0].id);
            }}
          >
            <BrandMark />
            <h1 className="rp-brand-name">Ratul-Pixel</h1>
          </a>

          <span className="rp-divider-v" aria-hidden="true" />

          <button
            type="button"
            className={`rp-btn ${stagedCount === 0 ? 'rp-btn--primary' : ''}`}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>Open image</span>
          </button>

          {/* Samples Dropdown */}
          <div className="rp-menu-anchor">
            <button
              type="button"
              className="rp-btn"
              aria-expanded={openMenu === 'samples'}
              aria-haspopup="menu"
              onClick={() => setOpenMenu((m) => (m === 'samples' ? null : 'samples'))}
            >
              <span>Samples</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {openMenu === 'samples' && (
              <div className="rp-menu rp-menu--left" role="menu">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => void loadSample(preset.id)}
                  >
                    <span>{preset.label}</span>
                    <span className="rp-menu-meta">{preset.subtitle}</span>
                  </button>
                ))}
                <div className="rp-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="rp-menu-item"
                  onClick={() => {
                    setDoc(null);
                    setActiveSampleId(null);
                    setStatus('empty');
                    setOpenMenu(null);
                  }}
                >
                  <span>Clear workspace</span>
                </button>
              </div>
            )}
          </div>

          {/* Live Search Input */}
          <div className="rp-search-wrap">
            <Search size={15} className="rp-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              className="rp-input rp-input--search"
              placeholder="Search tag, ID, group, or value…"
              aria-label="Search metadata tags"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                className="rp-search-clear"
                aria-label="Clear search"
                onClick={() => setSearch('')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : (
              <span className="rp-search-kbd" aria-hidden="true">
                /
              </span>
            )}
          </div>

          {/* Right Toolbar Actions */}
          <div className="rp-btn-group">
            {/* Columns & Raw Menu */}
            <div className="rp-menu-anchor">
              <button
                type="button"
                className="rp-btn"
                aria-expanded={openMenu === 'columns'}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((m) => (m === 'columns' ? null : 'columns'))}
              >
                <Columns3 size={15} aria-hidden="true" />
                <span>View</span>
              </button>
              {openMenu === 'columns' && (
                <div className="rp-menu" role="menu">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={showRawValues}
                    className="rp-menu-item"
                    onClick={() => setShowRawValues((v) => !v)}
                  >
                    <span>Raw values (-n)</span>
                    <span className="rp-menu-meta">{showRawValues ? 'On' : 'Off'}</span>
                  </button>
                  <div className="rp-menu-sep" />
                  {(
                    [
                      ['index', 'Row index (#)'],
                      ['tagId', 'Tag ID'],
                      ['name', 'Tag name'],
                      ['value', 'Value'],
                    ] as const
                  ).map(([colKey, label]) => (
                    <button
                      key={colKey}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={columns[colKey]}
                      className="rp-menu-item"
                      onClick={() =>
                        setColumns((c) => {
                          const next = { ...c, [colKey]: !c[colKey] };
                          if (!next.name && !next.value) return c;
                          return next;
                        })
                      }
                    >
                      <span>{label}</span>
                      <span className="rp-menu-meta">
                        {columns[colKey] ? 'Shown' : 'Hidden'}
                      </span>
                    </button>
                  ))}
                  <div className="rp-menu-sep" />
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => {
                      setCollapsedGroups([]);
                      setOpenMenu(null);
                    }}
                  >
                    <span>Expand all groups</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => {
                      setCollapsedGroups(viewResult.groups.map((g) => g.name));
                      setOpenMenu(null);
                    }}
                  >
                    <span>Collapse all groups</span>
                  </button>
                </div>
              )}
            </div>

            {/* Edit & Strip Metadata Menu */}
            <div className="rp-menu-anchor">
              <button
                type="button"
                className="rp-btn"
                disabled={!doc}
                aria-expanded={openMenu === 'edit'}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
              >
                <PencilLine size={15} aria-hidden="true" />
                <span>Edit</span>
              </button>
              {openMenu === 'edit' && (
                <div className="rp-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => {
                      setOpenMenu(null);
                      setAddDialogOpen(true);
                    }}
                  >
                    <span>Add tag…</span>
                    <Plus size={14} aria-hidden="true" />
                  </button>
                  <div className="rp-menu-sep" />
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={edits.removeGps}
                    className="rp-menu-item"
                    onClick={() => {
                      setEdits((prev) => ({ ...prev, removeGps: !prev.removeGps }));
                      setOpenMenu(null);
                    }}
                  >
                    <span>Remove GPS data</span>
                    <span className="rp-menu-meta">
                      {edits.removeGps ? 'Staged' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={edits.removeAi}
                    className="rp-menu-item"
                    onClick={() => {
                      setEdits((prev) => ({ ...prev, removeAi: !prev.removeAi }));
                      setOpenMenu(null);
                    }}
                  >
                    <span>Remove AI metadata</span>
                    <span className="rp-menu-meta">
                      {edits.removeAi ? 'Staged' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={edits.stripAll}
                    className="rp-menu-item rp-menu-item--danger"
                    onClick={() => {
                      setEdits((prev) => ({ ...prev, stripAll: !prev.stripAll }));
                      setOpenMenu(null);
                    }}
                  >
                    <span>Strip all metadata</span>
                    <span className="rp-menu-meta">
                      {edits.stripAll ? 'Staged' : ''}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Export Menu */}
            <div className="rp-menu-anchor">
              <button
                type="button"
                className="rp-btn"
                disabled={!doc}
                aria-expanded={openMenu === 'export'}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
              >
                <FileDown size={15} aria-hidden="true" />
                <span>Export</span>
              </button>
              {openMenu === 'export' && (
                <div className="rp-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => handleExport('csv')}
                  >
                    <span>Export CSV</span>
                    <span className="rp-menu-meta">.csv</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => handleExport('txt')}
                  >
                    <span>Export plain text</span>
                    <span className="rp-menu-meta">.txt</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => handleExport('json')}
                  >
                    <span>ExifTool JSON</span>
                    <span className="rp-menu-meta">.json</span>
                  </button>
                  <div className="rp-menu-sep" />
                  <button
                    type="button"
                    role="menuitem"
                    className="rp-menu-item"
                    onClick={() => void handleCopyVisible()}
                  >
                    <span>Copy visible rows</span>
                    <Copy size={13} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className={`rp-btn rp-btn--subtle ${showRail ? 'rp-btn--active' : ''}`}
              aria-pressed={showRail}
              aria-label="Toggle group rail"
              onClick={() => setShowRail((v) => !v)}
            >
              <PanelLeft size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`rp-btn rp-btn--subtle ${showInspector ? 'rp-btn--active' : ''}`}
              aria-pressed={showInspector}
              aria-label="Toggle inspector panel"
              onClick={() => setShowInspector((v) => !v)}
            >
              <PanelRight size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`rp-btn rp-btn--subtle ${showCommandBar ? 'rp-btn--active' : ''}`}
              aria-pressed={showCommandBar}
              aria-label="Toggle ExifTool command bar"
              onClick={() => setShowCommandBar((v) => !v)}
            >
              <Terminal size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Quick Filter Row */}
        {doc && (
          <div className="rp-filter-row" role="toolbar" aria-label="Quick filters">
            {QUICK_FILTER_DEFS.filter(
              (f) => viewResult.filterCounts[f.id] > 0 || filters.includes(f.id)
            ).map((f) => {
              const active = filters.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  className={`rp-chip ${active ? 'rp-chip--active' : ''}`}
                  onClick={() => toggleFilter(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="rp-chip-count">{viewResult.filterCounts[f.id]}</span>
                </button>
              );
            })}
            {(filters.length > 0 || search || hiddenGroups.length > 0) && (
              <button
                type="button"
                className="rp-btn rp-btn--sm rp-btn--subtle"
                onClick={() => {
                  setFilters([]);
                  setSearch('');
                  setHiddenGroups([]);
                }}
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}
            <span className="rp-privacy-note" style={{ marginLeft: 'auto' }}>
              Processed locally in your browser
            </span>
          </div>
        )}
      </header>

      {/* Pending Staged Edits Bar */}
      {doc && stagedCount > 0 && (
        <div className="rp-staged-bar" role="status" aria-live="polite">
          <div className="rp-staged-info">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>
              {stagedCount} pending {stagedCount === 1 ? 'change' : 'changes'} waiting to be saved
            </span>
          </div>
          <div className="rp-staged-actions">
            <button
              type="button"
              className="rp-btn rp-btn--sm"
              onClick={() => setEdits(emptyStagedEdits())}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Discard</span>
            </button>
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--primary"
              disabled={isSavingImage}
              onClick={() => void handleSaveModifiedImage()}
            >
              <Download size={13} aria-hidden="true" />
              <span>{isSavingImage ? 'Writing file…' : 'Save and download image'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Three-Pane Workbench */}
      <main className={workbenchClass}>
        {/* Left Group Rail */}
        {showRail && (
          <aside className="rp-rail" aria-label="Metadata groups">
            <div className="rp-rail-header">
              <span>Groups</span>
              <span className="rp-rail-count">{viewResult.groups.length}</span>
            </div>

            {status === 'loading' ? (
              <div className="rp-rail-list" aria-busy="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="rp-skeleton-row">
                    <div className="rp-skeleton-bar" style={{ width: '75%' }} />
                  </div>
                ))}
              </div>
            ) : viewResult.groups.length === 0 ? (
              <p className="rp-helper">Open an image to browse its tag groups.</p>
            ) : (
              <ul className="rp-rail-list">
                {viewResult.groups.map((g) => (
                  <li key={g.name} className="rp-rail-item">
                    <button
                      type="button"
                      className={`rp-rail-btn ${g.isAi ? 'rp-rail-btn--ai' : ''} ${
                        g.hidden ? 'rp-rail-btn--hidden' : ''
                      }`}
                      onClick={() => jumpToGroup(g.name)}
                    >
                      <span className="rp-rail-name">{g.name}</span>
                      <span className="rp-rail-count">{g.visibleCount}</span>
                    </button>
                    <button
                      type="button"
                      className="rp-rail-eye"
                      aria-label={g.hidden ? `Show ${g.name} group` : `Hide ${g.name} group`}
                      aria-pressed={g.hidden}
                      onClick={() => toggleGroupHidden(g.name)}
                    >
                      {g.hidden ? (
                        <EyeOff size={14} aria-hidden="true" />
                      ) : (
                        <Eye size={14} aria-hidden="true" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        {/* Center Metadata Table */}
        <section className="rp-table-pane" aria-label="Metadata table">
          {doc && (
            <div className="rp-file-strip">
              <span className="rp-file-title">{doc.fileName}</span>
              <div className="rp-file-meta">
                <span>
                  {doc.width}x{doc.height}
                </span>
                <span>{formatFileSize(doc.fileSize)}</span>
                <span>
                  {viewResult.tagsInView + viewResult.aiInView} of{' '}
                  {viewResult.totalTags + viewResult.aiTotal} rows
                </span>
                <span>{doc.parseTimeMs} ms</span>
                {statusNote && <span role="status">{statusNote}</span>}
              </div>
            </div>
          )}

          {status === 'loading' && (
            <div className="rp-table-scroll" aria-busy="true" aria-label="Reading image metadata">
              {Array.from({ length: 14 }).map((_, i) => (
                <div key={i} className="rp-skeleton-row">
                  <div className="rp-skeleton-bar" style={{ width: '64px' }} />
                  <div className="rp-skeleton-bar" style={{ width: '160px' }} />
                  <div className="rp-skeleton-bar" style={{ width: '42%' }} />
                </div>
              ))}
            </div>
          )}

          {status === 'error' && (
            <div className="rp-state-box rp-state-box--error" role="alert">
              <h2>Could not read this image</h2>
              <p>{errorMessage}</p>
              <div className="rp-inline-actions">
                <button
                  type="button"
                  className="rp-btn rp-btn--primary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FolderOpen size={15} aria-hidden="true" />
                  <span>Choose another image</span>
                </button>
                <button
                  type="button"
                  className="rp-btn"
                  onClick={() => void loadSample(SAMPLE_PRESETS[0].id)}
                >
                  Load sample photo
                </button>
              </div>
            </div>
          )}

          {status === 'empty' && (
            <div className="rp-state-box">
              <h2>Drop an image to inspect its metadata</h2>
              <p>
                Ratul-Pixel reads EXIF, GPS, IPTC, XMP, ICC, PNG chunks, ComfyUI workflows, AUTOMATIC1111 prompts, and C2PA provenance directly inside your browser. Nothing leaves your device.
              </p>
              <div className="rp-inline-actions">
                <button
                  type="button"
                  className="rp-btn rp-btn--primary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} aria-hidden="true" />
                  <span>Open image</span>
                </button>
              </div>
              <div className="rp-sample-row">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="rp-btn rp-btn--sm"
                    onClick={() => void loadSample(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {status === 'ready' && doc && (
            <div className="rp-table-scroll">
              {viewResult.rowsInView.length === 0 ? (
                <div className="rp-state-box">
                  <h2>No tags match the current filter</h2>
                  <p>
                    Clear your search text or active filter chips to display all {viewResult.totalTags + viewResult.aiTotal} tags in {doc.fileName}.
                  </p>
                  <button
                    type="button"
                    className="rp-btn"
                    onClick={() => {
                      setSearch('');
                      setFilters([]);
                      setHiddenGroups([]);
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Show all tags</span>
                  </button>
                </div>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr>
                      {columns.index && (
                        <th className="rp-col-idx" scope="col">
                          <button
                            type="button"
                            className="rp-th-btn"
                            onClick={() => cycleSort('index')}
                          >
                            <span>#</span>
                            {sortColumn === 'index' &&
                              (sortDirection === 'asc' ? (
                                <ArrowUp size={12} aria-hidden="true" />
                              ) : (
                                <ArrowDown size={12} aria-hidden="true" />
                              ))}
                          </button>
                        </th>
                      )}
                      {columns.tagId && (
                        <th className="rp-col-id" scope="col">
                          <button
                            type="button"
                            className="rp-th-btn"
                            onClick={() => cycleSort('tagId')}
                          >
                            <span>Tag ID</span>
                            {sortColumn === 'tagId' &&
                              (sortDirection === 'asc' ? (
                                <ArrowUp size={12} aria-hidden="true" />
                              ) : (
                                <ArrowDown size={12} aria-hidden="true" />
                              ))}
                          </button>
                        </th>
                      )}
                      {columns.name && (
                        <th className="rp-col-name" scope="col">
                          <button
                            type="button"
                            className="rp-th-btn"
                            onClick={() => cycleSort('name')}
                          >
                            <span>Tag name</span>
                            {sortColumn === 'name' &&
                              (sortDirection === 'asc' ? (
                                <ArrowUp size={12} aria-hidden="true" />
                              ) : (
                                <ArrowDown size={12} aria-hidden="true" />
                              ))}
                          </button>
                        </th>
                      )}
                      {columns.value && (
                        <th className="rp-col-val" scope="col">
                          <button
                            type="button"
                            className="rp-th-btn"
                            onClick={() => cycleSort('value')}
                          >
                            <span>Value</span>
                            {sortColumn === 'value' &&
                              (sortDirection === 'asc' ? (
                                <ArrowUp size={12} aria-hidden="true" />
                              ) : (
                                <ArrowDown size={12} aria-hidden="true" />
                              ))}
                          </button>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {viewResult.groups
                      .filter((g) => !g.hidden && g.visibleCount > 0)
                      .map((g) => {
                        const rows = viewResult.rowsByGroup[g.name] ?? [];
                        return (
                          <GroupRowsBlock
                            key={g.name}
                            group={g}
                            rows={rows}
                            columns={columns}
                            visibleColCount={visibleColCount}
                            selectedKey={selectedKey}
                            multiSelectedKeys={multiSelectedKeys}
                            onToggleCollapse={toggleGroupCollapsed}
                            onRowClick={handleRowClick}
                          />
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>

        {/* Right Inspector Panel */}
        {showInspector && (
          <aside className="rp-inspector" aria-label="Image and tag inspector">
            {doc ? (
              <>
                <section className="rp-insp-section" aria-label="Image preview and exposure">
                  <div className="rp-preview-frame">
                    <img
                      src={doc.previewUrl}
                      alt={`Preview of ${doc.fileName}`}
                      width={doc.width || 640}
                      height={doc.height || 400}
                      className="rp-preview-img"
                    />
                  </div>

                  {(doc.summary.aperture ||
                    doc.summary.shutter ||
                    doc.summary.iso ||
                    doc.summary.focalLength) && (
                    <div className="rp-exposure-grid" aria-label="Exposure settings">
                      <div className="rp-exposure-cell">
                        <span className="rp-exposure-val">
                          {doc.summary.focalLength ?? 'n/a'}
                        </span>
                        <span className="rp-exposure-lbl">Focal</span>
                      </div>
                      <div className="rp-exposure-cell">
                        <span className="rp-exposure-val">
                          {doc.summary.aperture ?? 'n/a'}
                        </span>
                        <span className="rp-exposure-lbl">Aperture</span>
                      </div>
                      <div className="rp-exposure-cell">
                        <span className="rp-exposure-val">
                          {doc.summary.shutter ?? 'n/a'}
                        </span>
                        <span className="rp-exposure-lbl">Shutter</span>
                      </div>
                      <div className="rp-exposure-cell">
                        <span className="rp-exposure-val">
                          {doc.summary.iso ?? 'n/a'}
                        </span>
                        <span className="rp-exposure-lbl">ISO</span>
                      </div>
                    </div>
                  )}

                  <dl className="rp-dl">
                    {doc.summary.camera && (
                      <>
                        <dt>Camera</dt>
                        <dd>{doc.summary.camera}</dd>
                      </>
                    )}
                    {doc.summary.lens && (
                      <>
                        <dt>Lens</dt>
                        <dd>{doc.summary.lens}</dd>
                      </>
                    )}
                    {doc.summary.dateTaken && (
                      <>
                        <dt>Captured</dt>
                        <dd className="rp-cell-mono">{doc.summary.dateTaken}</dd>
                      </>
                    )}
                    {doc.summary.colorSpace && (
                      <>
                        <dt>Color</dt>
                        <dd>{doc.summary.colorSpace}</dd>
                      </>
                    )}
                    {doc.summary.gps && (
                      <>
                        <dt>Location</dt>
                        <dd>
                          <div className="rp-cell-mono">{doc.summary.gps.display}</div>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${doc.summary.gps.latitude}&mlon=${doc.summary.gps.longitude}#map=15/${doc.summary.gps.latitude}/${doc.summary.gps.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rp-map-link"
                          >
                            <MapPin size={13} aria-hidden="true" />
                            <span>Open in OpenStreetMap</span>
                          </a>
                        </dd>
                      </>
                    )}
                  </dl>
                </section>

                {doc.aiInfo && (
                  <AiInspectorSection
                    info={doc.aiInfo}
                    fileName={doc.fileName}
                    onJumpToTag={jumpToTag}
                  />
                )}

                <SelectedTagEditor
                  row={selectedRow}
                  onEditApply={(key, val) =>
                    setEdits((prev) => ({
                      ...prev,
                      editedValues: { ...prev.editedValues, [key]: val },
                      deletedKeys: prev.deletedKeys.filter((k) => k !== key),
                    }))
                  }
                  onDeleteToggle={(key) =>
                    setEdits((prev) => {
                      const exists = prev.deletedKeys.includes(key);
                      const nextDeleted = exists
                        ? prev.deletedKeys.filter((k) => k !== key)
                        : [...prev.deletedKeys, key];
                      return { ...prev, deletedKeys: nextDeleted };
                    })
                  }
                  onRevertEdit={(key) =>
                    setEdits((prev) => {
                      const next = { ...prev.editedValues };
                      delete next[key];
                      return { ...prev, editedValues: next };
                    })
                  }
                  onRemoveAdded={(addedId) =>
                    setEdits((prev) => ({
                      ...prev,
                      addedTags: prev.addedTags.filter((a) => a.id !== addedId),
                    }))
                  }
                  onJumpToAiGroup={() => jumpToGroup(AI_GROUP_NAME)}
                  onClearSelection={() => setSelectedKey(null)}
                />
              </>
            ) : (
              <section className="rp-insp-section">
                <h2 className="rp-insp-title">Inspector</h2>
                <p className="rp-helper">
                  Preview, exposure summary, AI generation parameters, and inline tag editing appear here once an image is open.
                </p>
              </section>
            )}
          </aside>
        )}
      </main>

      {/* Bottom ExifTool Command Bar */}
      {showCommandBar && (
        <footer className="rp-cmdbar" aria-label="ExifTool command preview">
          <span
            className={`rp-cmd-badge ${
              commandInfo.mode === 'write' ? 'rp-cmd-badge--write' : ''
            }`}
          >
            {commandInfo.mode === 'write' ? 'Write command' : 'Read command'}
          </span>
          <code className="rp-cmd-code" title={commandInfo.command}>
            {commandInfo.command}
          </code>
          <button
            type="button"
            className="rp-btn rp-btn--sm"
            onClick={() => void handleCopyCommand()}
          >
            {copiedCmd ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <Copy size={13} aria-hidden="true" />
            )}
            <span>{copiedCmd ? 'Copied' : 'Copy command'}</span>
          </button>
        </footer>
      )}

      {/* Drag & Drop Scrim */}
      {isDragging && (
        <div className="rp-drop-overlay" role="dialog" aria-label="Drop image">
          <div className="rp-drop-box">
            <Upload size={28} aria-hidden="true" />
            <h2>Drop image to inspect</h2>
            <p>Supports JPEG, PNG, WebP, TIFF, AVIF, and HEIC locally in your browser.</p>
          </div>
        </div>
      )}

      {/* Native Add Tag Dialog */}
      <AddTagDialog
        open={addDialogOpen}
        defaultGroup={defaultAddGroup}
        onClose={() => setAddDialogOpen(false)}
        onAdd={(group, tagName, value) => {
          const id = `${group}:${tagName}:${Date.now()}`;
          setEdits((prev) => ({
            ...prev,
            addedTags: [...prev.addedTags, { id, group, tagName, value }],
          }));
          setSelectedKey(`${group}:${tagName}`);
        }}
      />
    </div>
  );
}

interface GroupRowsBlockProps {
  group: {
    name: string;
    description: string;
    visibleCount: number;
    collapsed: boolean;
    isAi: boolean;
  };
  rows: ViewRow[];
  columns: TableColumnsConfig;
  visibleColCount: number;
  selectedKey: string | null;
  multiSelectedKeys: string[];
  onToggleCollapse: (name: string) => void;
  onRowClick: (row: ViewRow, e: React.MouseEvent) => void;
}

function GroupRowsBlock({
  group,
  rows,
  columns,
  visibleColCount,
  selectedKey,
  multiSelectedKeys,
  onToggleCollapse,
  onRowClick,
}: GroupRowsBlockProps) {
  return (
    <>
      <tr
        id={`rp-group-${encodeURIComponent(group.name)}`}
        className={`rp-group-row ${group.isAi ? 'rp-group-row--ai' : ''}`}
      >
        <td colSpan={Math.max(1, visibleColCount)}>
          <div className="rp-group-bar">
            <button
              type="button"
              className="rp-group-toggle"
              aria-expanded={!group.collapsed}
              onClick={() => onToggleCollapse(group.name)}
            >
              {group.collapsed ? (
                <ChevronRight size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
              {group.isAi && <Sparkles size={14} aria-hidden="true" />}
              <span>{group.name}</span>
              <span className="rp-rail-count">{group.visibleCount}</span>
            </button>
            <span className="rp-group-desc">{group.description}</span>
          </div>
        </td>
      </tr>

      {!group.collapsed &&
        rows.map((row) => {
          const isSelected =
            selectedKey === row.key || multiSelectedKeys.includes(row.key);
          const rowClasses = [
            'rp-row',
            isSelected ? 'rp-row--selected' : '',
            row.editState === 'edited' ? 'rp-row--edited' : '',
            row.editState === 'added' ? 'rp-row--added' : '',
            row.editState === 'deleted' ? 'rp-row--deleted' : '',
            row.editState === 'removed' ? 'rp-row--removed' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <tr
              key={row.key}
              id={`rp-row-${encodeURIComponent(row.key)}`}
              className={rowClasses}
              aria-selected={isSelected}
              onClick={(e) => onRowClick(row, e)}
            >
              {columns.index && (
                <td className="rp-cell-mono">{row.index}</td>
              )}
              {columns.tagId && (
                <td className="rp-cell-mono rp-col-id">
                  <HighlightText text={row.tagId} ranges={row.tagIdMatches} />
                </td>
              )}
              {columns.name && (
                <td className="rp-cell-name">
                  <HighlightText text={row.name} ranges={row.nameMatches} />
                  {row.editState !== 'none' && (
                    <span className="rp-row-badges">
                      <span
                        className={`rp-tag-pill ${
                          row.editState === 'edited'
                            ? 'rp-tag-pill--edited'
                            : row.editState === 'added'
                            ? 'rp-tag-pill--added'
                            : 'rp-tag-pill--deleted'
                        }`}
                      >
                        {row.editState === 'removed' ? 'Stripped' : row.editState}
                      </span>
                    </span>
                  )}
                </td>
              )}
              {columns.value && (
                <td>
                  <div className="rp-cell-val">
                    <HighlightText text={row.value} ranges={row.valueMatches} />
                  </div>
                </td>
              )}
            </tr>
          );
        })}
    </>
  );
}
