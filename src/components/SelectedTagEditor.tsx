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
