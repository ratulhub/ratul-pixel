'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Layers,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatAiAsA1111Text } from '@/lib/ai-parsers';
import type { AiGenerationInfo } from '@/lib/types';

interface AiInspectorSectionProps {
  info: AiGenerationInfo;
  fileName: string;
  onJumpToTag: (key: string) => void;
}

