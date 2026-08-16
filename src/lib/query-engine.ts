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
  XMP: 'Extensible Metadata Platform (Adobe, Dublin Core, IPTC Extension, AI rights)',
  PNG: 'PNG header, rendering intent, and embedded text chunks',
  ICC_Profile: 'Embedded color space and ICC rendering profile',
  JFIF: 'JPEG File Interchange Format density and resolution',
  JUMBF: 'JPEG Universal Metadata Box Format (C2PA Content Credentials)',
  MakerNotes: 'Manufacturer-specific camera tags',
  Composite: 'Calculated fields derived from container and camera metadata',
};

const GROUP_ORDER = [
  AI_GROUP_NAME,
  'File',
  'IFD0',
  'ExifIFD',
  'EXIF',
  'GPS',
  'IPTC',
  'XMP',
  'PNG',
  'JUMBF',
  'ICC_Profile',
  'JFIF',
  'MakerNotes',
  'Composite',
];

export function emptyStagedEdits(): StagedEdits {
  return {
    editedValues: {},
    deletedKeys: [],
    addedTags: [],
    removeGps: false,
    removeAi: false,
    stripAll: false,
  };
}

export function countStagedChanges(edits: StagedEdits): number {
  let n =
    Object.keys(edits.editedValues).length +
    edits.deletedKeys.length +
    edits.addedTags.length;
  if (edits.removeGps) n++;
  if (edits.removeAi) n++;
  if (edits.stripAll) n++;
  return n;
}

export function findMatches(text: string, query: string): TextRange[] {
  if (!query || !text) return [];
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  const ranges: TextRange[] = [];
  let pos = 0;
  while (pos <= lower.length - q.length) {
    const idx = lower.indexOf(q, pos);
    if (idx < 0) break;
    ranges.push({ start: idx, length: q.length });
    pos = idx + q.length;
  }
  return ranges;
}

function isGpsTag(group: string, tagName: string): boolean {
  return group === 'GPS' || tagName.startsWith('GPS');
}

function isDateTimeTag(tagName: string, name: string): boolean {
  const hay = `${tagName} ${name}`.toLowerCase();
  return hay.includes('date') || hay.includes('time') || hay.includes('stamp');
}

function passesQuickFilter(row: ViewRow, filter: QuickFilter): boolean {
  switch (filter) {
    case 'ai':
      return row.isAi || Boolean(row.tag?.isAiSource);
    case 'ai-prompts':
      return row.aiFieldKind === 'prompt';
    case 'ai-models':
      return row.aiFieldKind === 'model';
    case 'ai-provenance':
      return row.aiFieldKind === 'provenance' || Boolean(row.tag?.isAiProvenance);
    case 'datetime':
      return !row.isAi && isDateTimeTag(row.tagName, row.name);
    case 'gps':
      return isGpsTag(row.group, row.tagName);
    case 'converted':
      return row.isConverted;
    case 'has-tag-id':
      return row.tagId !== '----' && row.tagId !== '';
    default:
      return true;
  }
}

export function runQuery(
  doc: MetadataDocument | null,
  query: ViewQuery,
  edits: StagedEdits
): ViewResult {
  const emptyCounts: Record<QuickFilter, number> = {
    ai: 0,
    'ai-prompts': 0,
    'ai-models': 0,
    'ai-provenance': 0,
    datetime: 0,
    gps: 0,
    converted: 0,
    'has-tag-id': 0,
  };

  if (!doc) {
    return {
      groups: [],
      rowsByGroup: {},
      rowsInView: [],
      totalTags: 0,
      tagsInView: 0,
      aiTotal: 0,
      aiInView: 0,
      isFiltering: false,
      filterCounts: emptyCounts,
    };
  }

  const deletedSet = new Set(edits.deletedKeys);
  const allRows: ViewRow[] = [];
  let rowIndex = 1;

  // Count how many AI fields come from each source key
  const aiSourceCounts = new Map<string, number>();
  if (doc.aiInfo) {
    for (const sr of doc.aiInfo.syntheticRows) {
      if (sr.sourceKey) {
        aiSourceCounts.set(sr.sourceKey, (aiSourceCounts.get(sr.sourceKey) ?? 0) + 1);
      }
    }
  }

  // 1. Synthetic AI group rows
  let aiTotal = 0;
  if (doc.aiInfo) {
    for (const sr of doc.aiInfo.syntheticRows) {
      aiTotal++;
      const removed = edits.stripAll || edits.removeAi;
      allRows.push({
        key: sr.key,
        index: rowIndex++,
        group: AI_GROUP_NAME,
        tagId: 'AI',
        tagName: sr.name,
        name: sr.name,
        value: sr.value,
        rawValue: sr.value,
        format: 'ai',
        isConverted: false,
        isBinary: false,
        isReadOnly: true,
        isAi: true,
        aiFieldKind: sr.fieldKind,
        aiSourceKey: sr.sourceKey,
        aiFieldsCount: 0,
        editState: removed ? 'removed' : 'none',
        nameMatches: [],
        valueMatches: [],
        tagIdMatches: [],
      });
    }
  }

  // 2. Document tags
  for (const tag of doc.tags) {
    let editState: EditState = 'none';
    const isBulkRemoved =
      (edits.stripAll && !tag.isReadOnly && tag.group !== 'File' && tag.group !== 'Composite') ||
      (edits.removeGps && isGpsTag(tag.group, tag.tagName)) ||
      (edits.removeAi && (tag.isAiSource || tag.isAiProvenance));

    let shownValue = query.showRawValues ? tag.rawValue : tag.value;
    let originalValue: string | undefined;

    if (isBulkRemoved) {
      editState = 'removed';
    } else if (deletedSet.has(tag.key)) {
      editState = 'deleted';
    } else if (edits.editedValues[tag.key] !== undefined) {
      editState = 'edited';
      originalValue = shownValue;
      shownValue = edits.editedValues[tag.key];
    }

    allRows.push({
      key: tag.key,
      index: rowIndex++,
      group: tag.group,
      tagId: tag.tagId,
      tagName: tag.tagName,
      name: tag.name,
      value: shownValue,
      rawValue: tag.rawValue,
      originalValue,
      format: tag.format,
      isConverted: tag.isConverted,
      isBinary: tag.isBinary,
      isReadOnly: tag.isReadOnly,
      isAi: false,
      aiFieldsCount: aiSourceCounts.get(tag.key) ?? 0,
      editState,
      tag,
      nameMatches: [],
      valueMatches: [],
      tagIdMatches: [],
    });
  }

  // 3. Added tags
  for (const added of edits.addedTags) {
    allRows.push({
      key: `${added.group}:${added.tagName}`,
      index: rowIndex++,
      group: added.group,
      tagId: 'NEW',
      tagName: added.tagName,
      name: added.tagName,
      value: added.value,
      rawValue: added.value,
      format: 'string',
      isConverted: false,
      isBinary: false,
      isReadOnly: false,
      isAi: false,
      aiFieldsCount: 0,
      editState: 'added',
      addedId: added.id,
      nameMatches: [],
      valueMatches: [],
      tagIdMatches: [],
    });
  }

  // Filter counts across all rows
  const filterCounts: Record<QuickFilter, number> = { ...emptyCounts };
  const allFilterKeys: QuickFilter[] = [
    'ai',
    'ai-prompts',
    'ai-models',
    'ai-provenance',
    'datetime',
    'gps',
    'converted',
    'has-tag-id',
  ];
  for (const row of allRows) {
    for (const f of allFilterKeys) {
      if (passesQuickFilter(row, f)) filterCounts[f]++;
    }
  }

  // Group rows in canonical order
  const byGroup = new Map<string, ViewRow[]>();
  for (const row of allRows) {
    const list = byGroup.get(row.group);
    if (list) list.push(row);
    else byGroup.set(row.group, [row]);
  }

  const groupNames = Array.from(byGroup.keys()).sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a);
    const ib = GROUP_ORDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });

  const search = query.search.trim();
  const hiddenSet = new Set(query.hiddenGroups);
  const collapsedSet = new Set(query.collapsedGroups);
  const isFiltering =
    search.length > 0 || query.filters.length > 0 || query.hiddenGroups.length > 0;

  const groups: ViewGroup[] = [];
  const rowsByGroup: Record<string, ViewRow[]> = {};
  const rowsInView: ViewRow[] = [];
  let aiInView = 0;

  const sortSign = query.sortDirection === 'desc' ? -1 : 1;

  for (const groupName of groupNames) {
    const groupRows = byGroup.get(groupName) ?? [];
    const passing: ViewRow[] = [];

    for (const row of groupRows) {
      if (query.filters.length > 0 && !query.filters.every((f) => passesQuickFilter(row, f))) {
        continue;
      }

      if (search.length > 0) {
        const nameMatches = findMatches(row.name, search);
        const valueMatches = findMatches(row.value, search);
        const tagIdMatches = findMatches(row.tagId, search);
        const groupMatches = row.group.toLowerCase().includes(search.toLowerCase());
        if (
          nameMatches.length === 0 &&
          valueMatches.length === 0 &&
          tagIdMatches.length === 0 &&
          !groupMatches
        ) {
          continue;
        }
        passing.push({
          ...row,
          nameMatches,
          valueMatches,
          tagIdMatches,
        });
      } else {
        passing.push(row);
      }
    }

    if (query.sortColumn !== 'default') {
      passing.sort((a, b) => {
        let cmp = 0;
        if (query.sortColumn === 'index') cmp = a.index - b.index;
        else if (query.sortColumn === 'tagId') cmp = a.tagId.localeCompare(b.tagId);
        else if (query.sortColumn === 'name') cmp = a.name.localeCompare(b.name);
        else if (query.sortColumn === 'value') cmp = a.value.localeCompare(b.value);
        return cmp * sortSign;
      });
    }

    const hidden = hiddenSet.has(groupName);
    const collapsed = collapsedSet.has(groupName);
    const isAi = groupName === AI_GROUP_NAME;

    groups.push({
      name: groupName,
      description: GROUP_DESCRIPTIONS[groupName] ?? `${groupName} metadata tags`,
      totalCount: groupRows.length,
      visibleCount: passing.length,
      hidden,
      collapsed,
      isAi,
      sourceKey: isAi ? doc.aiInfo?.sourceKeys[0] : undefined,
    });

    if (!hidden && passing.length > 0) {
      rowsByGroup[groupName] = passing;
      rowsInView.push(...passing);
      if (isAi) aiInView += passing.length;
    }
  }

  return {
    groups,
    rowsByGroup,
    rowsInView,
    totalTags: allRows.length - aiTotal,
    tagsInView: rowsInView.length - aiInView,
    aiTotal,
    aiInView,
    isFiltering,
    filterCounts,
  };
}
