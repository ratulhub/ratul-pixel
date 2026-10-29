'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ViewRow } from '@/lib/types';

interface SelectedTagEditorProps {
  row: ViewRow | null;
  onEditApply: (key: string, nextValue: string) => void;
  onDeleteToggle: (key: string) => void;
  onRevertEdit: (key: string) => void;
  onRemoveAdded: (addedId: string) => void;
  onJumpToAiGroup: () => void;
  onClearSelection: () => void;
}

export function SelectedTagEditor({
  row,
  onEditApply,
  onDeleteToggle,
  onRevertEdit,
  onRemoveAdded,
  onJumpToAiGroup,
  onClearSelection,
}: SelectedTagEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setDraft(row?.value ?? '');
  }, [row?.key, row?.value]);

  if (!row) {
    return (
      <section className="rp-insp-section" aria-label="Selected tag">
        <h2 className="rp-insp-title">Selected tag</h2>
        <p className="rp-helper">
          Select any row in the metadata table to inspect its raw value, tag key, or edit it inline.
        </p>
      </section>
    );
  }

  const copyField = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey((p) => (p === id ? null : p)), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const downloadBinary = () => {
    if (!row.tag?.binaryData) return;
    const copy = new Uint8Array(row.tag.binaryData.byteLength);
    copy.set(row.tag.binaryData);
    const blob = new Blob([copy], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${row.group}_${row.tagName}.bin`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canModify = !row.isReadOnly && !row.isAi && row.editState !== 'removed';
  const rawSame = row.rawValue === row.value;

  return (
    <section className="rp-insp-section" aria-label="Selected tag inspector">
      <div className="rp-insp-head">
        <div className="rp-inline-actions">
          <span className="rp-tag-pill">{row.group}</span>
          <span className="rp-cell-mono">{row.tagId}</span>
        </div>
        <button
          type="button"
          className="rp-btn rp-btn--sm rp-btn--subtle"
          onClick={onClearSelection}
          aria-label="Close tag inspector"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <h2 className="rp-insp-title">{row.name}</h2>

      {row.aiFieldsCount > 0 && (
        <button
          type="button"
          className="rp-btn rp-btn--sm"
          onClick={onJumpToAiGroup}
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>Parsed into {row.aiFieldsCount} AI fields</span>
        </button>
      )}

      {isEditing ? (
        <div className="rp-field">
          <label className="rp-label" htmlFor="rp-tag-edit-area">
            Staged value
          </label>
          <textarea
            id="rp-tag-edit-area"
            className="rp-textarea"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="rp-inline-actions">
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--primary"
              onClick={() => {
                onEditApply(row.key, draft);
                setIsEditing(false);
              }}
            >
              <Check size={13} aria-hidden="true" />
              <span>Stage change</span>
            </button>
            <button
              type="button"
              className="rp-btn rp-btn--sm"
              onClick={() => {
                setDraft(row.value);
                setIsEditing(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-value-well">{row.value || '(empty)'}</div>
      )}

      {row.editState === 'edited' && row.originalValue !== undefined && (
        <p className="rp-helper">Was: {row.originalValue}</p>
      )}

      <dl className="rp-dl">
        <dt>Tag key</dt>
        <dd className="rp-cell-mono">{row.key}</dd>
        <dt>Raw (-n)</dt>
        <dd className="rp-cell-mono">
          {rawSame ? '(same as value)' : row.rawValue}
        </dd>
        <dt>Format</dt>
        <dd className="rp-cell-mono">{row.format}</dd>
      </dl>

      <div className="rp-inline-actions">
        <button
          type="button"
          className="rp-btn rp-btn--sm"
          onClick={() => copyField('value', row.value)}
        >
          {copiedKey === 'value' ? (
            <Check size={13} aria-hidden="true" />
          ) : (
            <Copy size={13} aria-hidden="true" />
          )}
          <span>{copiedKey === 'value' ? 'Copied' : 'Copy value'}</span>
        </button>

        <button
          type="button"
          className="rp-btn rp-btn--sm rp-btn--subtle"
          onClick={() => copyField('key', row.key)}
        >
          {copiedKey === 'key' ? (
            <Check size={13} aria-hidden="true" />
          ) : (
            <Copy size={13} aria-hidden="true" />
          )}
          <span>{copiedKey === 'key' ? 'Copied' : 'Copy key'}</span>
        </button>

        {row.isBinary && row.tag?.binaryData && (
          <button
            type="button"
            className="rp-btn rp-btn--sm"
            onClick={downloadBinary}
          >
            <Download size={13} aria-hidden="true" />
            <span>Save binary</span>
          </button>
        )}

        {canModify && !isEditing && row.editState !== 'deleted' && (
          <button
            type="button"
            className="rp-btn rp-btn--sm"
            onClick={() => setIsEditing(true)}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Edit</span>
          </button>
        )}

        {row.editState === 'edited' && (
          <button
            type="button"
            className="rp-btn rp-btn--sm"
            onClick={() => onRevertEdit(row.key)}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Revert</span>
          </button>
        )}

        {row.addedId ? (
          <button
            type="button"
            className="rp-btn rp-btn--sm rp-btn--danger"
            onClick={() => onRemoveAdded(row.addedId!)}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Remove</span>
          </button>
        ) : (
          canModify && (
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--danger"
              onClick={() => onDeleteToggle(row.key)}
            >
              {row.editState === 'deleted' ? (
                <>
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Undo delete</span>
                </>
              ) : (
                <>
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Delete</span>
                </>
              )}
            </button>
          )
        )}
      </div>

      {row.isReadOnly && !row.isAi && (
        <p className="rp-helper">
          This tag is derived from the file structure and cannot be edited directly.
        </p>
      )}
    </section>
  );
}
