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
