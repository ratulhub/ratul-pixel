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

const MAX_PARAMS_COLLAPSED = 8;
const MAX_MODELS_COLLAPSED = 3;

export function AiInspectorSection({
  info,
  fileName,
  onJumpToTag,
}: AiInspectorSectionProps) {
  const [selectedPass, setSelectedPass] = useState(0);
  const [showAllParams, setShowAllParams] = useState(false);
  const [showAllModels, setShowAllModels] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activePass =
    info.passes.length > 1 ? info.passes[selectedPass] ?? info.passes[0] : null;
  const shownPrompts = activePass ? activePass.prompts : info.prompts;
  const shownParams = activePass ? activePass.parameters : info.parameters;
  const visibleParams = showAllParams
    ? shownParams
    : shownParams.slice(0, MAX_PARAMS_COLLAPSED);
  const visibleModels = showAllModels
    ? info.models
    : info.models.slice(0, MAX_MODELS_COLLAPSED);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // Clipboard blocked in insecure context
    }
  };

  const downloadWorkflow = () => {
    if (!info.workflow) return;
    const base = fileName.replace(/\.[^.]+$/, '');
    const blob = new Blob([info.workflow.workflowJson], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_workflow.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadAiJson = () => {
    const base = fileName.replace(/\.[^.]+$/, '');
    const blob = new Blob([JSON.stringify(info, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_ai_metadata.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kindLabel =
    info.kind === 'generated'
      ? 'AI generated'
      : info.kind === 'edited-with-ai'
      ? 'Edited with AI'
      : info.kind === 'captured'
      ? 'Camera capture'
      : 'AI metadata';

  return (
    <section className="rp-insp-section" aria-label="AI generation and provenance">
      <div className="rp-insp-head">
        <h2 className="rp-insp-title">
          {info.version ? `${info.generator} ${info.version}` : info.generator}
        </h2>
        <span className="rp-tag-pill">
          <Sparkles size={12} aria-hidden="true" />
          <span>{kindLabel}</span>
        </span>
      </div>

      {info.sourceKeys.length > 0 && (
        <div className="rp-inline-actions">
          {info.sourceKeys.slice(0, 2).map((srcKey) => (
            <button
              key={srcKey}
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => onJumpToTag(srcKey)}
            >
              <ExternalLink size={12} aria-hidden="true" />
              <span>Source: {srcKey}</span>
            </button>
          ))}
        </div>
      )}

      {info.passes.length > 1 && (
        <div className="rp-inline-actions">
          <div className="rp-pass-tabs" role="tablist" aria-label="Sampler passes">
            {info.passes.map((pass, idx) => (
              <button
                key={pass.title}
                type="button"
                role="tab"
                aria-selected={selectedPass === idx}
                className={`rp-pass-tab ${selectedPass === idx ? 'rp-pass-tab--active' : ''}`}
                onClick={() => setSelectedPass(idx)}
              >
                {pass.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {shownPrompts.map((p, idx) => (
        <div key={`${p.label}-${idx}`} className="rp-ai-well">
          <div className="rp-insp-head">
            <h3 className="rp-label">{p.label}</h3>
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => copyText(`prompt-${idx}`, p.text)}
            >
              {copiedId === `prompt-${idx}` ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <Copy size={12} aria-hidden="true" />
              )}
              <span>{copiedId === `prompt-${idx}` ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="rp-prompt-text">{p.text}</div>
        </div>
      ))}

      {info.characters.length > 0 && (
        <div className="rp-ai-well">
          <h3 className="rp-label">Character prompts</h3>
          {info.characters.map((ch) => (
            <div key={ch.index} className="rp-param-item">
              <span className="rp-param-k">
                Character {ch.index}
                {ch.center ? ` (${ch.center})` : ''}
              </span>
              <span className="rp-prompt-text">{ch.caption}</span>
            </div>
          ))}
        </div>
      )}

      {visibleParams.length > 0 && (
        <div>
          <div className="rp-param-grid">
            {visibleParams.map((param) => (
              <div key={`${param.key}-${param.value}`} className="rp-param-item">
                <span className="rp-param-k">{param.key}</span>
                <span className="rp-param-v">{param.value}</span>
              </div>
            ))}
          </div>
          {shownParams.length > MAX_PARAMS_COLLAPSED && (
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => setShowAllParams((v) => !v)}
            >
              {showAllParams
                ? 'Show fewer parameters'
                : `Show all ${shownParams.length} parameters`}
            </button>
          )}
        </div>
      )}

      {visibleModels.length > 0 && (
        <div>
          <h3 className="rp-label">Models and LoRAs</h3>
          <ul className="rp-model-list">
            {visibleModels.map((m, idx) => (
              <li key={`${m.kind}-${m.name}-${idx}`} className="rp-model-row">
                <div>
                  <div className="rp-model-name">{m.name}</div>
                  <div className="rp-model-sub">
                    {m.kind}
                    {m.weight ? `, weight ${m.weight}` : ''}
                    {m.hash ? `, hash ${m.hash}` : ''}
                  </div>
                </div>
                {m.hash && (
                  <button
                    type="button"
                    className="rp-btn rp-btn--sm rp-btn--subtle"
                    onClick={() => copyText(`hash-${idx}`, m.hash!)}
                  >
                    {copiedId === `hash-${idx}` ? (
                      <Check size={12} aria-hidden="true" />
                    ) : (
                      <Copy size={12} aria-hidden="true" />
                    )}
                    <span>{copiedId === `hash-${idx}` ? 'Copied' : 'Hash'}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {info.models.length > MAX_MODELS_COLLAPSED && (
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => setShowAllModels((v) => !v)}
            >
              {showAllModels
                ? 'Show fewer models'
                : `Show ${info.models.length - MAX_MODELS_COLLAPSED} more`}
            </button>
          )}
        </div>
      )}

      {info.workflow && (
        <div className="rp-ai-well">
          <div className="rp-insp-head">
            <h3 className="rp-label">ComfyUI workflow</h3>
            <span className="rp-cell-mono">
              {(info.workflow.jsonBytes / 1024).toFixed(1)} KB
            </span>
          </div>
          <div className="rp-param-grid">
            <div className="rp-param-item">
              <span className="rp-param-k">Nodes</span>
              <span className="rp-param-v">{info.workflow.nodeCount}</span>
            </div>
            <div className="rp-param-item">
              <span className="rp-param-k">Samplers</span>
              <span className="rp-param-v">{info.workflow.samplerCount}</span>
            </div>
          </div>
          <div className="rp-inline-actions">
            <button
              type="button"
              className="rp-btn rp-btn--sm"
              onClick={downloadWorkflow}
            >
              <Download size={13} aria-hidden="true" />
              <span>Save workflow .json</span>
            </button>
            <button
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => copyText('workflow', info.workflow!.workflowJson)}
            >
              {copiedId === 'workflow' ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Layers size={13} aria-hidden="true" />
              )}
              <span>{copiedId === 'workflow' ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
        </div>
      )}

      {info.provenance.map((sec) => (
        <div key={sec.title} className="rp-ai-well">
          <div className="rp-insp-head">
            <h3 className="rp-label">{sec.title}</h3>
            {sec.badge && (
              <span className="rp-tag-pill">
                <ShieldAlert size={12} aria-hidden="true" />
                <span>{sec.badge}</span>
              </span>
            )}
          </div>
          <dl className="rp-dl">
            {sec.rows.map((r) => (
              <div key={`${r.label}-${r.value}`} style={{ display: 'contents' }}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}

      <div className="rp-inline-actions">
        {info.prompts.length > 0 && (
          <button
            type="button"
            className="rp-btn rp-btn--sm"
            onClick={() => copyText('a1111', formatAiAsA1111Text(info))}
          >
            {copiedId === 'a1111' ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <Copy size={13} aria-hidden="true" />
            )}
            <span>
              {copiedId === 'a1111' ? 'Copied A1111 text' : 'Copy A1111 text'}
            </span>
          </button>
        )}
        <button
          type="button"
          className="rp-btn rp-btn--sm rp-btn--subtle"
          onClick={downloadAiJson}
        >
          <Download size={13} aria-hidden="true" />
          <span>Export AI JSON</span>
        </button>
      </div>
    </section>
  );
}
