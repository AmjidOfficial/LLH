import { useEffect, useState } from 'react';
import { api, errorMessage } from '../../lib/api';

interface Suggestion {
  field: string;
  label: string;
  value: string | string[];
  confidence: number;
  note: string | null;
}

interface AtelierOnly {
  field: string;
  label: string;
  reason: string;
}

interface AssistantReply {
  status: 'ok' | 'unavailable';
  provider: string;
  reason?: string | null;
  suggestions?: Suggestion[];
  notes?: string[];
  atelierOnly: AtelierOnly[];
  context?: { categories: { id: string; name: string }[] };
}

export type AssistantPatch = Record<string, string>;

function displayValue(value: string | string[]): string {
  return Array.isArray(value) ? value.join(', ') : value;
}

export function PhotoAssistant({
  onApply,
  notify,
  heading = 'Photograph assistant',
  guidance = 'Optional. Reads the image you choose and drafts catalogue fields as suggestions. Nothing is saved or published until you review it and press Save.',
  file: externalFile
}: {
  onApply: (patch: AssistantPatch) => void;
  notify: (message: string, tone?: 'info' | 'error') => void;
  heading?: string;
  guidance?: string;
  file?: File | null;
}) {
  const controlled = externalFile !== undefined;
  const [internalFile, setInternalFile] = useState<File | null>(null);
  const file = controlled ? externalFile ?? null : internalFile;
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    setReply(null);
    setError(null);
  }, [file]);

  function choose(next: File | null) {
    setInternalFile(next);
  }

  async function read() {
    if (!file) return;
    setReading(true);
    setError(null);
    setReply(null);
    try {
      const body = new FormData();
      body.append('photo', file);
      const data = await api<AssistantReply>('/api/admin/assistant/product-suggestions', {
        method: 'POST',
        body
      });
      setReply(data);
      if (data.status === 'unavailable') {
        notify('The photo assistant is not connected in this environment.', 'error');
      }
    } catch (err) {
      setError(errorMessage(err));
      notify(errorMessage(err), 'error');
    } finally {
      setReading(false);
    }
  }

  function patchFrom(suggestions: Suggestion[]): AssistantPatch {
    const patch: AssistantPatch = {};
    for (const suggestion of suggestions) patch[suggestion.field] = displayValue(suggestion.value);
    return patch;
  }

  const suggestions = reply?.status === 'ok' ? reply.suggestions ?? [] : [];
  const categoryNames = new Map((reply?.context?.categories ?? []).map((cat) => [cat.id, cat.name]));

  function display(suggestion: Suggestion): string {
    if (suggestion.field === 'categoryId' && typeof suggestion.value === 'string') {
      return categoryNames.get(suggestion.value) ?? suggestion.value;
    }
    return displayValue(suggestion.value);
  }

  return (
    <section className="photo-assistant panel panel--flat stack">
      <div>
        <h2 style={{ fontSize: 'var(--fs-lg)' }}>{heading}</h2>
        <p className="hint" style={{ margin: 0 }}>
          {guidance}
        </p>
      </div>

      {!controlled && (
        <div className="field">
          <label htmlFor="assistant-file">Photograph to read</label>
          <input
            id="assistant-file"
            className="input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => choose(event.target.files?.[0] ?? null)}
          />
        </div>
      )}

      {preview && <img className="photo-assistant__preview" src={preview} alt="Chosen photograph preview" />}

      <div className="row">
        <button type="button" className="btn btn--outline" disabled={!file || reading} onClick={read}>
          {reading ? 'Reading the photograph…' : file ? 'Read this photograph' : 'Choose a photograph above first'}
        </button>
        {!controlled && file && !reading && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => choose(null)}>
            Clear
          </button>
        )}
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      {reply?.status === 'unavailable' && (
        <div className="notice notice--info">
          <strong>No vision model is connected.</strong> {reply.reason} The form can still be filled by hand — the
          assistant will start working as soon as the atelier connects a self-hosted model.
        </div>
      )}

      {reply?.status === 'ok' && (
        <div className="stack">
          <div className="between" style={{ marginTop: '0.4rem' }}>
            <p className="tiny" style={{ margin: 0 }}>
              {suggestions.length === 0
                ? 'The model could not read any field confidently.'
                : `${suggestions.length} suggestion${suggestions.length === 1 ? '' : 's'} — check each one before saving.`}
            </p>
            {suggestions.length > 0 && (
              <button
                type="button"
                className="btn btn--gold btn--sm"
                onClick={() => {
                  onApply(patchFrom(suggestions));
                  notify('Suggestions applied to the Details form — review each field, then save.');
                }}
              >
                Apply all
              </button>
            )}
          </div>

          <div className="photo-assistant__grid">
            {suggestions.map((suggestion) => (
              <article key={suggestion.field} className="photo-assistant__card">
                <div className="between">
                  <span className="tiny">{suggestion.label}</span>
                  <span className="chip chip--plain">≈{Math.round(suggestion.confidence * 100)}% match</span>
                </div>
                <p className="photo-assistant__value">{display(suggestion)}</p>
                {suggestion.note && <p className="hint" style={{ margin: 0 }}>{suggestion.note}</p>}
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    onApply(patchFrom([suggestion]));
                    notify(`${suggestion.label} suggestion applied to the Details form.`);
                  }}
                >
                  Apply
                </button>
              </article>
            ))}
          </div>

          {(reply.notes ?? []).length > 0 && (
            <ul className="hint" style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {reply.notes!.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <details className="photo-assistant__atelier">
        <summary className="tiny">What the assistant will never fill in</summary>
        <ul className="hint" style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem' }}>
          {(reply?.atelierOnly ?? [
            { field: 'pricePkr', label: 'Price', reason: 'Prices are set by the atelier.' },
            { field: 'stockStatus', label: 'Stock', reason: 'Stock is counted in the atelier.' }
          ]).map((item) => (
            <li key={item.field}>
              <strong>{item.label}:</strong> {item.reason}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
