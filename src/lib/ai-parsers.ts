import type {
  AiCharacterPrompt,
  AiGenerationInfo,
  AiKind,
  AiModelRef,
  AiParameter,
  AiPrompt,
  AiProvenanceSection,
  AiSamplerPass,
  AiSyntheticRow,
  AiWorkflowSummary,
  MetadataTag,
} from './types';

function findTag(
  tags: MetadataTag[],
  names: string[],
  groups?: string[]
): MetadataTag | undefined {
  const lowerNames = names.map((n) => n.toLowerCase());
  return tags.find((t) => {
    const nameMatch =
      lowerNames.includes(t.tagName.toLowerCase()) ||
      lowerNames.includes(t.name.toLowerCase());
    if (!nameMatch) return false;
    if (!groups || groups.length === 0) return true;
    return groups.some((g) => g.toLowerCase() === t.group.toLowerCase());
  });
}

function tryParseJson(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function extractLorasFromPrompt(
  prompt: string,
  sourceKey?: string
): AiModelRef[] {
  const loras: AiModelRef[] = [];
  const regex = /<lora:([^:>]+):([^>]+)>/gi;
