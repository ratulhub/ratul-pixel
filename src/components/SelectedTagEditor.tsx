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
