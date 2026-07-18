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
  let m: RegExpExecArray | null;
  while ((m = regex.exec(prompt)) !== null) {
    loras.push({
      kind: 'lora',
      name: m[1].trim(),
      weight: m[2].trim(),
      sourceKey,
    });
  }
  return loras;
}

function parseA1111Infotext(
  raw: string,
  sourceKey: string
): AiGenerationInfo | null {
  const text = raw.replace(/\r\n/g, '\n').trim();
  if (!text) return null;

  // Must look like A1111 infotext: has Steps: or Sampler: or Negative prompt:
  if (
    !/\bSteps:\s*\d+/i.test(text) &&
    !/\bSampler:\s*[^,\n]+/i.test(text) &&
    !/^Negative prompt:/im.test(text)
  ) {
    return null;
  }

  const lines = text.split('\n');
  let paramLineIndex = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/\bSteps:\s*\d+/i.test(lines[i]) || /\bSampler:\s*/i.test(lines[i])) {
      paramLineIndex = i;
      break;
    }
  }

  const headerText =
    paramLineIndex >= 0 ? lines.slice(0, paramLineIndex).join('\n') : text;
  const paramLine = paramLineIndex >= 0 ? lines.slice(paramLineIndex).join(', ') : '';

  let positive = '';
  let negative = '';
  const negIdx = headerText.search(/^Negative prompt:\s*/im);
  if (negIdx >= 0) {
    positive = headerText.slice(0, negIdx).trim();
    negative = headerText
      .slice(negIdx)
      .replace(/^Negative prompt:\s*/i, '')
      .trim();
  } else {
    positive = headerText.trim();
  }

  // Parse Key: Value pairs respecting quoted values and JSON objects
  const kv: Record<string, string> = {};
  let i = 0;
  while (i < paramLine.length) {
    while (i < paramLine.length && (paramLine[i] === ',' || paramLine[i] === ' ')) i++;
    const colon = paramLine.indexOf(':', i);
    if (colon < 0) break;
    const key = paramLine.slice(i, colon).trim();
    i = colon + 1;
    while (i < paramLine.length && paramLine[i] === ' ') i++;

    let val = '';
    if (paramLine[i] === '"' || paramLine[i] === '{' || paramLine[i] === '[') {
      const open = paramLine[i];
      const close = open === '"' ? '"' : open === '{' ? '}' : ']';
      let depth = 1;
      val += open;
      i++;
      while (i < paramLine.length && depth > 0) {
        const ch = paramLine[i];
        val += ch;
        if (ch === '\\' && i + 1 < paramLine.length) {
          i++;
          val += paramLine[i];
        } else if (open === '"') {
          if (ch === '"') depth = 0;
        } else {
          if (ch === open) depth++;
          else if (ch === close) depth--;
        }
        i++;
      }
      if (open === '"' && val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1);
      }
    } else {
      const nextComma = paramLine.indexOf(',', i);
      if (nextComma < 0) {
        val = paramLine.slice(i).trim();
        i = paramLine.length;
      } else {
        val = paramLine.slice(i, nextComma).trim();
        i = nextComma + 1;
      }
    }
    if (key) kv[key] = val;
  }

  // Detect generator from Version / App
  let generator = 'AUTOMATIC1111';
  let version = kv['Version'];
  if (kv['App']?.toLowerCase().includes('sd.next')) {
    generator = 'SD.Next';
  } else if (kv['Civitai resources'] || kv['Civitai metadata']) {
    generator = 'Civitai';
  } else if (version) {
    if (/^Fooocus/i.test(version)) {
      generator = 'Fooocus';
      version = version.replace(/^Fooocus\s*v?/i, '');
    } else if (/^f\d+(?:\.\d+)*v/i.test(version)) {
      generator = 'Forge';
    } else if (/^neo-/i.test(version)) {
      generator = 'Forge Neo';
      version = version.slice(4);
    } else if (/v\d.*RC/i.test(version)) {
      generator = 'reForge';
    }
  }

  const prompts: AiPrompt[] = [];
  if (positive) prompts.push({ role: 'positive', label: 'Prompt', text: positive, sourceKey });
  if (negative) prompts.push({ role: 'negative', label: 'Negative prompt', text: negative, sourceKey });
  if (kv['Hires prompt']) {
    prompts.push({ role: 'positive', label: 'Hires prompt', text: kv['Hires prompt'], sourceKey });
  }
  if (kv['Hires negative prompt']) {
    prompts.push({
      role: 'negative',
      label: 'Hires negative prompt',
      text: kv['Hires negative prompt'],
      sourceKey,
    });
  }

  const models: AiModelRef[] = [];
  if (kv['Model']) {
    models.push({
      kind: 'checkpoint',
      name: kv['Model'],
      hash: kv['Model hash'],
      sourceKey,
    });
  }
  if (kv['VAE']) {
    models.push({
      kind: 'vae',
      name: kv['VAE'],
      hash: kv['VAE hash'],
      sourceKey,
    });
  }
  if (kv['Hires upscaler']) {
    models.push({
      kind: 'upscaler',
      name: kv['Hires upscaler'],
      sourceKey,
    });
  }

  // Extract LoRAs from prompt and Lora hashes
  const lorasFromText = extractLorasFromPrompt(positive, sourceKey);
  const loraHashMap: Record<string, string> = {};
  if (kv['Lora hashes']) {
    for (const part of kv['Lora hashes'].split(',')) {
      const [name, hash] = part.split(':').map((s) => s.trim());
      if (name && hash) loraHashMap[name.toLowerCase()] = hash;
    }
  }
  for (const lora of lorasFromText) {
    lora.hash = loraHashMap[lora.name.toLowerCase()];
    models.push(lora);
  }
  for (const [name, hash] of Object.entries(loraHashMap)) {
    if (!models.some((m) => m.name.toLowerCase() === name)) {
      models.push({ kind: 'lora', name, hash, sourceKey });
    }
  }

  const hiddenKeys = new Set([
    'Model',
    'Model hash',
    'VAE',
    'VAE hash',
    'Lora hashes',
    'TI hashes',
    'Hashes',
    'Civitai resources',
    'Civitai metadata',
    'Hires prompt',
    'Hires negative prompt',
    'Version',
  ]);

  const preferredOrder = [
    'Sampler',
    'Schedule type',
    'Steps',
    'CFG scale',
    'Distilled CFG Scale',
    'Seed',
    'Size',
    'Clip skip',
    'Denoising strength',
    'Hires upscale',
    'Hires steps',
  ];

  const parameters: AiParameter[] = [];
  for (const k of preferredOrder) {
    if (kv[k]) parameters.push({ key: k, value: kv[k], sourceKey });
  }
  for (const [k, v] of Object.entries(kv)) {
    if (hiddenKeys.has(k) || preferredOrder.includes(k) || !v) continue;
    parameters.push({ key: k, value: v, sourceKey });
  }

  return buildAiInfo({
    generator,
    version,
    kind: 'generated',
    sourceKeys: [sourceKey],
    prompts,
    characters: [],
    models,
    parameters,
    passes: [],
    provenance: [],
    warnings: [],
  });
}

interface ComfyNode {
  id: string;
  class_type: string;
  inputs: Record<string, unknown>;
  title?: string;
}

function parseComfyUi(tags: MetadataTag[]): AiGenerationInfo | null {
  const promptTag = findTag(tags, ['Prompt', 'prompt'], ['PNG', 'ExifIFD', 'File', 'XMP']);
  const workflowTag = findTag(tags, ['Workflow', 'workflow'], ['PNG', 'ExifIFD', 'File', 'XMP']);

  let promptJsonObj: Record<string, unknown> | null = null;
  let workflowJsonObj: Record<string, unknown> | null = null;

  if (promptTag) {
    const cleaned = promptTag.value.replace(/^prompt:/i, '').trim();
    const parsed = tryParseJson(cleaned);
    if (parsed && !Array.isArray(parsed)) {
      const vals = Object.values(parsed);
      if (vals.some((v) => v && typeof v === 'object' && 'class_type' in (v as object))) {
        promptJsonObj = parsed;
      }
    }
  }

  if (workflowTag) {
    const cleaned = workflowTag.value.replace(/^workflow:/i, '').trim();
    const parsed = tryParseJson(cleaned);
    if (parsed && Array.isArray(parsed.nodes)) {
      workflowJsonObj = parsed;
    }
  }

  if (!promptJsonObj && !workflowJsonObj) return null;

  const sourceKeys: string[] = [];
  if (promptTag && promptJsonObj) sourceKeys.push(promptTag.key);
  if (workflowTag && workflowJsonObj) sourceKeys.push(workflowTag.key);

  const nodes = new Map<string, ComfyNode>();
  if (promptJsonObj) {
    for (const [id, raw] of Object.entries(promptJsonObj)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      if (typeof rec.class_type !== 'string') continue;
      const meta = rec._meta as Record<string, unknown> | undefined;
      nodes.set(id, {
        id,
        class_type: rec.class_type,
        inputs: (rec.inputs as Record<string, unknown>) ?? {},
        title: typeof meta?.title === 'string' ? meta.title : undefined,
      });
    }
  }

  const resolveLink = (val: unknown): ComfyNode | null => {
    if (Array.isArray(val) && val.length >= 1) {
      return nodes.get(String(val[0])) ?? null;
    }
    return null;
  };

  const resolveText = (val: unknown, depth = 0): string | null => {
    if (depth > 8) return null;
    if (typeof val === 'string') return val.trim() || null;
    const node = resolveLink(val);
    if (!node) return null;
    const direct =
      node.inputs.text ??
      node.inputs.prompt ??
      node.inputs.positive ??
      node.inputs.string ??
      node.inputs.text_g ??
      node.inputs.text_l;
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    if (direct) return resolveText(direct, depth + 1);
    if (node.inputs.conditioning) return resolveText(node.inputs.conditioning, depth + 1);
    return null;
  };

  const models: AiModelRef[] = [];
  const seenModels = new Set<string>();
  const addModel = (kind: AiModelRef['kind'], name: unknown, weight?: unknown) => {
    if (typeof name !== 'string' || !name.trim()) return;
    const clean = name.trim();
    const sig = `${kind}:${clean}`;
    if (seenModels.has(sig)) return;
    seenModels.add(sig);
    models.push({
      kind,
      name: clean,
      weight: weight !== undefined ? String(weight) : undefined,
      sourceKey: promptTag?.key,
    });
  };

  for (const node of nodes.values()) {
    addModel('checkpoint', node.inputs.ckpt_name);
    addModel('checkpoint', node.inputs.unet_name);
    addModel('lora', node.inputs.lora_name, node.inputs.strength_model);
    addModel('vae', node.inputs.vae_name);
    addModel('controlnet', node.inputs.control_net_name);
    addModel('upscaler', node.inputs.model_name);
  }

  const samplers = Array.from(nodes.values()).filter((n) =>
    /KSampler|SamplerCustom|SharkSampler|Detailer/i.test(n.class_type)
  );

  const prompts: AiPrompt[] = [];
  const parameters: AiParameter[] = [];
  const passes: AiSamplerPass[] = [];

  // Find image dimensions from EmptyLatentImage / EmptySD3LatentImage
  let sizeStr: string | undefined;
  for (const node of nodes.values()) {
    if (/LatentImage/i.test(node.class_type)) {
      const w = node.inputs.width;
      const h = node.inputs.height;
      if (typeof w === 'number' && typeof h === 'number') {
        sizeStr = `${w}x${h}`;
        break;
      }
    }
  }

  samplers.forEach((s, idx) => {
    const passParams: AiParameter[] = [];
    const passPrompts: AiPrompt[] = [];

    const addParam = (label: string, val: unknown) => {
      if (val === undefined || val === null || Array.isArray(val) || typeof val === 'object') return;
      passParams.push({ key: label, value: String(val), sourceKey: promptTag?.key });
    };

    addParam('Sampler', s.inputs.sampler_name);
    addParam('Scheduler', s.inputs.scheduler);
    addParam('Steps', s.inputs.steps);
    addParam('CFG scale', s.inputs.cfg);
    addParam('Seed', s.inputs.seed ?? s.inputs.noise_seed);
    addParam('Denoise', s.inputs.denoise);
    if (sizeStr && idx === 0) addParam('Size', sizeStr);

    const posText = resolveText(s.inputs.positive);
    const negText = resolveText(s.inputs.negative);
    if (posText) {
      passPrompts.push({
        role: 'positive',
        label: 'Prompt',
        text: posText,
        sourceKey: promptTag?.key,
      });
    }
    if (negText) {
      passPrompts.push({
        role: 'negative',
        label: 'Negative prompt',
        text: negText,
        sourceKey: promptTag?.key,
      });
    }

    const title = s.title && s.title !== s.class_type ? s.title : `Pass ${idx + 1}`;
    passes.push({ title, parameters: passParams, prompts: passPrompts });

    if (idx === 0) {
      parameters.push(...passParams);
      prompts.push(...passPrompts);
    }
  });

  if (samplers.length === 0) {
    for (const node of nodes.values()) {
      if (/CLIPTextEncode/i.test(node.class_type)) {
        const text = resolveText(node.inputs.text);
        if (text) {
          prompts.push({
            role: 'positive',
            label: node.title ?? 'Prompt',
            text,
            sourceKey: promptTag?.key,
          });
        }
      }
    }
  }

  const wfRaw = workflowTag && workflowJsonObj ? workflowTag.value : promptTag?.value ?? '';
  const uiNodes = Array.isArray(workflowJsonObj?.nodes) ? workflowJsonObj.nodes : [];
  const nodeCount = uiNodes.length > 0 ? uiNodes.length : nodes.size;
  const workflow: AiWorkflowSummary = {
    nodeCount,
    samplerCount: samplers.length,
    modelCount: models.length,
    jsonBytes: new TextEncoder().encode(wfRaw).length,
    formatLabel: workflowJsonObj ? 'ComfyUI UI workflow (.json)' : 'ComfyUI API prompt (.json)',
    workflowJson: wfRaw,
    sourceKey: workflowTag?.key ?? promptTag?.key,
  };

  return buildAiInfo({
    generator: 'ComfyUI',
    kind: 'generated',
    sourceKeys,
    prompts,
    characters: [],
    models,
    parameters,
    passes: passes.length > 1 ? passes : [],
    workflow,
    provenance: [],
    warnings: [],
  });
}

function parseJsonGenerators(tags: MetadataTag[]): AiGenerationInfo | null {
  // NovelAI
  const softwareTag = findTag(tags, ['Software'], ['PNG', 'EXIF', 'IFD0']);
  const commentTag = findTag(
    tags,
    ['Comment', 'UserComment', 'Description', 'invokeai_metadata', 'sd-metadata', 'Parameters'],
    ['PNG', 'ExifIFD', 'IFD0', 'File', 'XMP']
  );

  // Check SwarmUI inside parameters or comment
  for (const t of tags) {
    const obj = tryParseJson(t.value);
    if (!obj) continue;

    // SwarmUI
    if (obj.sui_image_params && typeof obj.sui_image_params === 'object') {
      const p = obj.sui_image_params as Record<string, unknown>;
      const prompts: AiPrompt[] = [];
      if (typeof p.prompt === 'string') {
        prompts.push({ role: 'positive', label: 'Prompt', text: p.prompt, sourceKey: t.key });
      }
      if (typeof p.negativeprompt === 'string' && p.negativeprompt) {
        prompts.push({
          role: 'negative',
          label: 'Negative prompt',
          text: p.negativeprompt,
          sourceKey: t.key,
        });
      }
      const models: AiModelRef[] = [];
      if (typeof p.model === 'string') {
        models.push({ kind: 'checkpoint', name: p.model, sourceKey: t.key });
      }
      const parameters: AiParameter[] = [];
      for (const [k, label] of [
        ['sampler', 'Sampler'],
        ['scheduler', 'Scheduler'],
        ['steps', 'Steps'],
        ['cfgscale', 'CFG scale'],
        ['seed', 'Seed'],
      ]) {
        if (p[k] !== undefined) {
          parameters.push({ key: label, value: String(p[k]), sourceKey: t.key });
        }
      }
      if (p.width && p.height) {
        parameters.push({ key: 'Size', value: `${p.width}x${p.height}`, sourceKey: t.key });
      }
      return buildAiInfo({
        generator: 'SwarmUI',
        version: typeof p.swarm_version === 'string' ? p.swarm_version : undefined,
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters: [],
        models,
        parameters,
        passes: [],
        provenance: [],
        warnings: [],
      });
    }

    // NovelAI
    if (
      softwareTag?.value.toLowerCase().includes('novelai') ||
      'uc' in obj && ('sm' in obj || 'v4_prompt' in obj || 'noise_schedule' in obj)
    ) {
      const prompts: AiPrompt[] = [];
      const characters: AiCharacterPrompt[] = [];
      const v4 = obj.v4_prompt as { caption?: { base_caption?: string; char_captions?: Array<{ char_caption?: string; centers?: Array<{ x: number; y: number }> }> } } | undefined;
      const basePos =
        v4?.caption?.base_caption ??
        (typeof obj.prompt === 'string' ? obj.prompt : undefined) ??
        findTag(tags, ['Description'], ['PNG'])?.value;
      if (basePos) {
        prompts.push({ role: 'positive', label: 'Prompt', text: basePos, sourceKey: t.key });
      }
      if (typeof obj.uc === 'string' && obj.uc) {
        prompts.push({ role: 'negative', label: 'Undesired content', text: obj.uc, sourceKey: t.key });
      }
      v4?.caption?.char_captions?.forEach((c, idx) => {
        if (!c.char_caption) return;
        const ctr = c.centers?.[0] ? `${c.centers[0].x.toFixed(2)}, ${c.centers[0].y.toFixed(2)}` : undefined;
        characters.push({ index: idx + 1, caption: c.char_caption, center: ctr });
      });
      const parameters: AiParameter[] = [];
      for (const [k, label] of [
        ['sampler', 'Sampler'],
        ['noise_schedule', 'Schedule'],
        ['steps', 'Steps'],
        ['scale', 'CFG scale'],
        ['seed', 'Seed'],
        ['strength', 'Strength'],
      ]) {
        if (obj[k] !== undefined) {
          parameters.push({ key: label, value: String(obj[k]), sourceKey: t.key });
        }
      }
      return buildAiInfo({
        generator: 'NovelAI',
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters,
        models: [],
        parameters,
        passes: [],
        provenance: [],
        warnings: [],
      });
    }

    // InvokeAI
    if ('positive_prompt' in obj || 'generation_mode' in obj || t.tagName.toLowerCase().includes('invokeai')) {
      const prompts: AiPrompt[] = [];
      if (typeof obj.positive_prompt === 'string') {
        prompts.push({ role: 'positive', label: 'Prompt', text: obj.positive_prompt, sourceKey: t.key });
      }
      if (typeof obj.negative_prompt === 'string' && obj.negative_prompt) {
        prompts.push({ role: 'negative', label: 'Negative prompt', text: obj.negative_prompt, sourceKey: t.key });
      }
      const models: AiModelRef[] = [];
      const modelObj = obj.model as { model_name?: string; name?: string; hash?: string } | undefined;
      if (modelObj?.model_name || modelObj?.name) {
        models.push({
          kind: 'checkpoint',
          name: modelObj.model_name ?? modelObj.name ?? '',
          hash: modelObj.hash,
          sourceKey: t.key,
        });
      }
      const parameters: AiParameter[] = [];
      for (const [k, label] of [
        ['scheduler', 'Scheduler'],
        ['steps', 'Steps'],
        ['cfg_scale', 'CFG scale'],
        ['seed', 'Seed'],
      ]) {
        if (obj[k] !== undefined) parameters.push({ key: label, value: String(obj[k]), sourceKey: t.key });
      }
      if (obj.width && obj.height) {
        parameters.push({ key: 'Size', value: `${obj.width}x${obj.height}`, sourceKey: t.key });
      }
      return buildAiInfo({
        generator: 'InvokeAI',
        version: typeof obj.app_version === 'string' ? obj.app_version : undefined,
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters: [],
        models,
        parameters,
        passes: [],
        provenance: [],
        warnings: [],
      });
    }

    // Fooocus JSON
    if ('base_model' in obj && ('guidance_scale' in obj || 'sharpness' in obj)) {
      const prompts: AiPrompt[] = [];
      if (typeof obj.prompt === 'string') {
        prompts.push({ role: 'positive', label: 'Prompt', text: obj.prompt, sourceKey: t.key });
      }
      if (typeof obj.negative_prompt === 'string' && obj.negative_prompt) {
        prompts.push({ role: 'negative', label: 'Negative prompt', text: obj.negative_prompt, sourceKey: t.key });
      }
      const models: AiModelRef[] = [];
      if (typeof obj.base_model === 'string') {
        models.push({ kind: 'checkpoint', name: obj.base_model, hash: typeof obj.base_model_hash === 'string' ? obj.base_model_hash : undefined, sourceKey: t.key });
      }
      const parameters: AiParameter[] = [];
      for (const [k, label] of [
        ['sampler', 'Sampler'],
        ['scheduler', 'Scheduler'],
        ['steps', 'Steps'],
        ['guidance_scale', 'CFG scale'],
        ['sharpness', 'Sharpness'],
        ['seed', 'Seed'],
        ['resolution', 'Size'],
      ]) {
        if (obj[k] !== undefined) parameters.push({ key: label, value: String(obj[k]), sourceKey: t.key });
      }
      return buildAiInfo({
        generator: 'Fooocus',
        version: typeof obj.version === 'string' ? obj.version : undefined,
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters: [],
        models,
        parameters,
        passes: [],
        provenance: [],
        warnings: [],
      });
    }

    // Draw Things
    if (typeof obj.c === 'string' && ('sampler' in obj || 'scale' in obj || 'model' in obj)) {
      const prompts: AiPrompt[] = [{ role: 'positive', label: 'Prompt', text: obj.c, sourceKey: t.key }];
      if (typeof obj.uc === 'string' && obj.uc) {
        prompts.push({ role: 'negative', label: 'Negative prompt', text: obj.uc, sourceKey: t.key });
      }
      const models: AiModelRef[] = [];
      if (typeof obj.model === 'string') models.push({ kind: 'checkpoint', name: obj.model, sourceKey: t.key });
      const parameters: AiParameter[] = [];
      for (const [k, label] of [
        ['sampler', 'Sampler'],
        ['steps', 'Steps'],
        ['scale', 'CFG scale'],
        ['seed', 'Seed'],
        ['size', 'Size'],
      ]) {
        if (obj[k] !== undefined) parameters.push({ key: label, value: String(obj[k]), sourceKey: t.key });
      }
      return buildAiInfo({
        generator: 'Draw Things',
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters: [],
        models,
        parameters,
        passes: [],
        provenance: [],
        warnings: [],
      });
    }

    // Easy Diffusion
    if (typeof obj.use_stable_diffusion_model === 'string') {
      const prompts: AiPrompt[] = [];
      if (typeof obj.prompt === 'string') prompts.push({ role: 'positive', label: 'Prompt', text: obj.prompt, sourceKey: t.key });
      if (typeof obj.negative_prompt === 'string' && obj.negative_prompt) {
        prompts.push({ role: 'negative', label: 'Negative prompt', text: obj.negative_prompt, sourceKey: t.key });
      }
      return buildAiInfo({
        generator: 'Easy Diffusion',
        kind: 'generated',
        sourceKeys: [t.key],
        prompts,
        characters: [],
        models: [{ kind: 'checkpoint', name: obj.use_stable_diffusion_model, sourceKey: t.key }],
        parameters: [
          ...(obj.sampler_name ? [{ key: 'Sampler', value: String(obj.sampler_name), sourceKey: t.key }] : []),
          ...(obj.num_inference_steps ? [{ key: 'Steps', value: String(obj.num_inference_steps), sourceKey: t.key }] : []),
          ...(obj.guidance_scale ? [{ key: 'CFG scale', value: String(obj.guidance_scale), sourceKey: t.key }] : []),
          ...(obj.seed !== undefined ? [{ key: 'Seed', value: String(obj.seed), sourceKey: t.key }] : []),
        ],
        passes: [],
        provenance: [],
        warnings: [],
      });
    }
  }

  // Midjourney detection in Description or Comment
  if (commentTag && /\bJob ID:\s*[0-9a-f-]{8,}/i.test(commentTag.value)) {
    const text = commentTag.value;
    const jobMatch = text.match(/\bJob ID:\s*([0-9a-f-]+)/i);
    const promptPart = text.replace(/\s*Job ID:[\s\S]*$/i, '').trim();
    const versionMatch = promptPart.match(/--v\s+([0-9.]+)/i);
    const arMatch = promptPart.match(/--ar\s+([0-9:]+)/i);
    const stylizeMatch = promptPart.match(/--s(?:tylize)?\s+(\d+)/i);
    const parameters: AiParameter[] = [];
    if (versionMatch) parameters.push({ key: 'Model version', value: `v${versionMatch[1]}`, sourceKey: commentTag.key });
    if (arMatch) parameters.push({ key: 'Aspect ratio', value: arMatch[1], sourceKey: commentTag.key });
    if (stylizeMatch) parameters.push({ key: 'Stylize', value: stylizeMatch[1], sourceKey: commentTag.key });
    if (jobMatch) parameters.push({ key: 'Job ID', value: jobMatch[1], sourceKey: commentTag.key });

    return buildAiInfo({
      generator: 'Midjourney',
      version: versionMatch ? `v${versionMatch[1]}` : undefined,
      kind: 'generated',
      sourceKeys: [commentTag.key],
      prompts: [{ role: 'positive', label: 'Prompt', text: promptPart, sourceKey: commentTag.key }],
      characters: [],
      models: [],
      parameters,
      passes: [],
      provenance: [],
      warnings: [],
    });
  }

  return null;
}

function parseProvenance(
  tags: MetadataTag[],
  c2paDetected: boolean,
  c2paStrings: string[]
): { sections: AiProvenanceSection[]; kind: AiKind; sourceKeys: string[]; generator?: string } {
  const sections: AiProvenanceSection[] = [];
  const sourceKeys: string[] = [];
  let kind: AiKind = 'none';
  let generator: string | undefined;

  // 1. C2PA Content Credentials
  const c2paTag = tags.find((t) => t.group === 'JUMBF' || t.tagName.toLowerCase().includes('c2pa'));
  if (c2paDetected || c2paTag) {
    const rows: { label: string; value: string; sourceKey?: string }[] = [
      { label: 'Signature status', value: 'Not verified (browser inspection does not verify cryptographic C2PA chains)', sourceKey: c2paTag?.key },
    ];
    const joined = c2paStrings.join(' ');
    const genMatch =
      c2paStrings.find((s) => /Adobe|OpenAI|Google|Microsoft|Midjourney|Firefly|DALL-E|Imagen|Leica|Sony|Nikon/i.test(s)) ??
      c2paStrings.find((s) => s.includes('c2pa.'));
    if (genMatch) {
      generator = genMatch.slice(0, 60);
      rows.push({ label: 'Claim generator', value: generator, sourceKey: c2paTag?.key });
    }
    if (/trainedAlgorithmicMedia/i.test(joined)) {
      kind = 'generated';
      rows.push({ label: 'Declared source', value: 'Trained algorithmic media (AI-generated)', sourceKey: c2paTag?.key });
    } else if (/compositeWithTrainedAlgorithmicMedia/i.test(joined)) {
      kind = 'edited-with-ai';
      rows.push({ label: 'Declared source', value: 'Composite with trained algorithmic media', sourceKey: c2paTag?.key });
    }
    if (c2paTag) sourceKeys.push(c2paTag.key);
    sections.push({
      title: 'Content Credentials (C2PA)',
      badge: 'Not verified',
      rows,
      sourceKey: c2paTag?.key,
    });
  }

  // 2. IPTC Digital Source Type
  const dstTag = tags.find((t) => t.tagName.toLowerCase() === 'digitalsourcetype');
  if (dstTag) {
    sourceKeys.push(dstTag.key);
    const val = dstTag.value;
    let meaning = val;
    if (/trainedAlgorithmicMedia/i.test(val)) {
      kind = 'generated';
      meaning = 'Trained algorithmic media (AI-generated)';
    } else if (/compositeWithTrainedAlgorithmicMedia/i.test(val)) {
      if (kind !== 'generated') kind = 'edited-with-ai';
      meaning = 'Composite with trained algorithmic media (AI-assisted)';
    } else if (/digitalCapture/i.test(val)) {
      if (kind === 'none') kind = 'captured';
      meaning = 'Original digital camera capture';
    }
    sections.push({
      title: 'IPTC Digital Source Type',
      rows: [
        { label: 'Classification', value: meaning, sourceKey: dstTag.key },
        { label: 'URI / Code', value: val, sourceKey: dstTag.key },
      ],
      sourceKey: dstTag.key,
    });
  }

  // 3. AI Training & Data Mining Signals (PLUS / TDMRep / XMP)
  const trainingTags = tags.filter((t) =>
    /datamining|reservation|aigc|ai_training|robots/i.test(t.tagName)
  );
  if (trainingTags.length > 0) {
    const rows = trainingTags.map((t) => {
      sourceKeys.push(t.key);
      return { label: t.name, value: t.value, sourceKey: t.key };
    });
    sections.push({
      title: 'AI training & rights signals',
      rows,
      sourceKey: trainingTags[0].key,
    });
  }

  return { sections, kind, sourceKeys, generator };
}

function buildAiInfo(input: Omit<AiGenerationInfo, 'syntheticRows'>): AiGenerationInfo {
  const syntheticRows: AiSyntheticRow[] = [];

  syntheticRows.push({
    key: 'AI:Generator',
    name: 'Generator',
    value: input.version ? `${input.generator} ${input.version}` : input.generator,
    fieldKind: 'general',
    sourceKey: input.sourceKeys[0],
  });

  for (const p of input.prompts) {
    syntheticRows.push({
      key: `AI:${p.label.replace(/\s+/g, '')}`,
      name: p.label,
      value: p.text,
      fieldKind: 'prompt',
      sourceKey: p.sourceKey,
    });
  }

  for (const m of input.models) {
    const label = m.kind === 'checkpoint' ? 'Model' : m.kind.toUpperCase();
    const detail = [m.name, m.weight ? `weight ${m.weight}` : '', m.hash ? `hash ${m.hash}` : '']
      .filter(Boolean)
      .join(', ');
    syntheticRows.push({
      key: `AI:${label}_${m.name}`,
      name: label,
      value: detail,
      fieldKind: 'model',
      sourceKey: m.sourceKey,
    });
  }

  for (const param of input.parameters) {
    syntheticRows.push({
      key: `AI:${param.key.replace(/\s+/g, '')}`,
      name: param.key,
      value: param.value,
      fieldKind: 'parameter',
      sourceKey: param.sourceKey,
    });
  }

  if (input.workflow) {
    syntheticRows.push({
      key: 'AI:Workflow',
      name: 'Workflow graph',
      value: `${input.workflow.nodeCount} nodes, ${input.workflow.samplerCount} samplers, ${input.workflow.modelCount} models (${(input.workflow.jsonBytes / 1024).toFixed(1)} KB)`,
      fieldKind: 'workflow',
      sourceKey: input.workflow.sourceKey,
    });
  }

  for (const sec of input.provenance) {
    for (const r of sec.rows) {
      syntheticRows.push({
        key: `AI:Provenance_${r.label.replace(/\s+/g, '')}`,
        name: r.label,
        value: r.value,
        fieldKind: 'provenance',
        sourceKey: r.sourceKey,
      });
    }
  }

  return { ...input, syntheticRows };
}

export function extractAiMetadata(
  tags: MetadataTag[],
  c2paDetected: boolean,
  c2paStrings: string[]
): AiGenerationInfo | null {
  const provenance = parseProvenance(tags, c2paDetected, c2paStrings);

  // Try ComfyUI first
  let info = parseComfyUi(tags);

  // Try JSON-based generators (SwarmUI, NovelAI, InvokeAI, Fooocus, Draw Things, Easy Diffusion, Midjourney)
  if (!info) {
    info = parseJsonGenerators(tags);
  }

  // Try AUTOMATIC1111 / Forge infotext
  if (!info) {
    const candidates = [
      findTag(tags, ['Parameters'], ['PNG']),
      findTag(tags, ['UserComment'], ['ExifIFD', 'EXIF', 'IFD0']),
      findTag(tags, ['Comment'], ['File', 'PNG']),
    ].filter((t): t is MetadataTag => Boolean(t));

    for (const cand of candidates) {
      const parsed = parseA1111Infotext(cand.value, cand.key);
      if (parsed) {
        info = parsed;
        break;
      }
    }
  }

  // Merge provenance into existing AI info, or create provenance-only AI info
  if (info && provenance.sections.length > 0) {
    const merged = buildAiInfo({
      ...info,
      sourceKeys: Array.from(new Set([...info.sourceKeys, ...provenance.sourceKeys])),
      provenance: provenance.sections,
    });
    markAiSourceTags(tags, merged.sourceKeys, provenance.sourceKeys);
    return merged;
  }

  if (!info && provenance.sections.length > 0) {
    const provInfo = buildAiInfo({
      generator: provenance.generator ?? 'Content Provenance',
      kind: provenance.kind,
      sourceKeys: provenance.sourceKeys,
      prompts: [],
      characters: [],
      models: [],
      parameters: [],
      passes: [],
      provenance: provenance.sections,
      warnings: [],
    });
    markAiSourceTags(tags, provInfo.sourceKeys, provenance.sourceKeys);
    return provInfo;
  }

  if (info) {
    markAiSourceTags(tags, info.sourceKeys, []);
  }

  return info;
}

function markAiSourceTags(
  tags: MetadataTag[],
  aiSourceKeys: string[],
  provenanceKeys: string[]
): void {
  const aiSet = new Set(aiSourceKeys);
  const provSet = new Set(provenanceKeys);
  for (const t of tags) {
    if (aiSet.has(t.key)) t.isAiSource = true;
    if (provSet.has(t.key)) t.isAiProvenance = true;
  }
}

export function formatAiAsA1111Text(info: AiGenerationInfo): string {
  const pos = info.prompts.find((p) => p.role === 'positive')?.text ?? '';
  const neg = info.prompts.find((p) => p.role === 'negative')?.text ?? '';
  const lines: string[] = [];
  if (pos) lines.push(pos);
  if (neg) lines.push(`Negative prompt: ${neg}`);

  const pairs: string[] = [];
  for (const p of info.parameters) {
    pairs.push(`${p.key}: ${p.value}`);
  }
  const checkpoint = info.models.find((m) => m.kind === 'checkpoint');
  if (checkpoint) {
    pairs.push(`Model: ${checkpoint.name}`);
    if (checkpoint.hash) pairs.push(`Model hash: ${checkpoint.hash}`);
  }
  if (info.generator) {
    pairs.push(`Generator: ${info.version ? `${info.generator} ${info.version}` : info.generator}`);
  }
  if (pairs.length > 0) lines.push(pairs.join(', '));
  return lines.join('\n');
}
