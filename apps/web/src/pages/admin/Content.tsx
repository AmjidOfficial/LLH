import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { Post } from '../../lib/types';
import { date } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage } from './AdminUI';

const KINDS = ['post', 'announcement', 'promotion'] as const;
const STATUSES = ['draft', 'published', 'archived'] as const;

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return '';
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function AdminContent() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { data, loading, error, reload } = useApi<{ items: Post[] }>('/api/admin/posts');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: '',
    body: '',
    kind: 'post' as (typeof KINDS)[number],
    status: 'draft' as (typeof STATUSES)[number],
    pinned: false,
    startsAt: '',
    endsAt: ''
  });
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const writable = can(user?.role, 'content:write');

  const selected = creating ? null : data?.items.find((post) => post.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    setForm({
      title: selected.title,
      body: selected.body,
      kind: selected.kind,
      status: (selected.status as (typeof STATUSES)[number]) ?? 'draft',
      pinned: selected.pinned,
      startsAt: toLocalInput(selected.startsAt ?? null),
      endsAt: toLocalInput(selected.endsAt ?? null)
    });
  }, [selected?.id]);

  function startNew() {
    setCreating(true);
    setSelectedId(null);
    setFile(null);
    setForm({ title: '', body: '', kind: 'post', status: 'draft', pinned: false, startsAt: '', endsAt: '' });
  }

  function select(post: Post) {
    setCreating(false);
    setSelectedId(post.id);
    setFile(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const body = {
      title: form.title,
      body: form.body,
      kind: form.kind,
      status: form.status,
      pinned: form.pinned,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null
    };
    try {
      if (creating) {
        const result = await api<{ post: Post }>('/api/admin/posts', { method: 'POST', body });
        notify('Post created.');
        setCreating(false);
        setSelectedId(result.post.id);
      } else if (selected) {
        await api(`/api/admin/posts/${selected.id}`, { method: 'PATCH', body });
        notify('Post saved.');
      }
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage() {
    if (!selected || !file) {
      notify('Choose an image first.', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = new FormData();
      body.append('image', file);
      await api(`/api/admin/posts/${selected.id}/image`, { method: 'POST', body });
      notify('Post image uploaded.');
      setFile(null);
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove(post: Post) {
    if (!window.confirm(`Delete “${post.title}”? The image is removed from private storage too.`)) return;
    try {
      await api(`/api/admin/posts/${post.id}`, { method: 'DELETE' });
      notify('Post deleted.');
      if (selectedId === post.id) setSelectedId(null);
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  return (
    <AdminPage
      eyebrow="Content"
      title="Notes, announcements, promotions."
      lead="Posts appear on the home page in their published state. Nothing is auto-published by scheduling — the status you choose is the status the storefront reads."
      actions={
        writable ? (
          <button type="button" className="btn btn--gold btn--sm" onClick={startNew}>
            <Icon name="arrow" size={15} /> New post
          </button>
        ) : null
      }
    >
      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading posts…" />}

      <div className="admin-content-layout">
        <section className="panel panel--flat admin-post-list">
          {(data?.items ?? []).length === 0 && <p className="muted small" style={{ padding: '1rem' }}>No posts yet.</p>}
          {(data?.items ?? []).map((post) => (
            <button
              key={post.id}
              type="button"
              className={`admin-post ${selectedId === post.id ? 'is-on' : ''}`}
              onClick={() => select(post)}
            >
              <span className="between" style={{ gap: '0.5rem' }}>
                <strong>{post.title}</strong>
                {post.pinned && <span className="chip chip--gold">Pinned</span>}
              </span>
              <span className="row" style={{ gap: '0.5rem', marginTop: '0.35rem' }}>
                <StatusChip status={post.status ?? 'draft'} />
                <span className="tiny">{post.kind} · {date(post.createdAt ?? null)}</span>
              </span>
            </button>
          ))}
        </section>

        <div className="stack" style={{ gap: '1.4rem' }}>
          {(selected || creating) && (
            <form className="panel panel--pad stack" onSubmit={save}>
              <div className="between">
                <h2 style={{ fontSize: 'var(--fs-lg)' }}>{creating ? 'New post' : 'Edit post'}</h2>
                {selected && (
                  <div className="row">
                    {selected.imageUrl && <img className="admin-thumb" src={selected.imageUrl} alt="" />}
                    {writable && (
                      <button type="button" className="btn btn--danger btn--sm" onClick={() => remove(selected)}>
                        <Icon name="trash" size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="field">
                <label htmlFor="c-title">Title</label>
                <input id="c-title" className="input" required value={form.title} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} />
              </div>
              <div className="field">
                <label htmlFor="c-body">Body</label>
                <textarea id="c-body" className="textarea" required minLength={10} value={form.body} onChange={(e) => setForm((current) => ({ ...current, body: e.target.value }))} />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="c-kind">Kind</label>
                  <select id="c-kind" className="select" value={form.kind} onChange={(e) => setForm((current) => ({ ...current, kind: e.target.value as (typeof KINDS)[number] }))}>
                    {KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="c-status">Status</label>
                  <select id="c-status" className="select" value={form.status} onChange={(e) => setForm((current) => ({ ...current, status: e.target.value as (typeof STATUSES)[number] }))}>
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="c-starts">Starts (optional)</label>
                  <input id="c-starts" className="input" type="datetime-local" value={form.startsAt} onChange={(e) => setForm((current) => ({ ...current, startsAt: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="c-ends">Ends (optional)</label>
                  <input id="c-ends" className="input" type="datetime-local" value={form.endsAt} onChange={(e) => setForm((current) => ({ ...current, endsAt: e.target.value }))} />
                </div>
              </div>
              <label className="check">
                <input type="checkbox" checked={form.pinned} onChange={(e) => setForm((current) => ({ ...current, pinned: e.target.checked }))} />
                <span>Pin this post</span>
              </label>
              {writable && (
                <button type="submit" className="btn btn--gold" disabled={saving}>
                  {saving ? 'Saving…' : creating ? 'Create post' : 'Save post'}
                </button>
              )}
            </form>
          )}

          {selected && writable && (
            <div className="panel panel--pad stack">
              <h2 style={{ fontSize: 'var(--fs-lg)' }}>Post image</h2>
              <div className="field">
                <label htmlFor="c-image">Upload image</label>
                <input id="c-image" className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
              <button type="button" className="btn btn--outline" disabled={saving || !file} onClick={uploadImage}>
                Upload
              </button>
              <p className="hint">Replacing the image deletes the previous stored file.</p>
            </div>
          )}

          {!selected && !creating && (
            <div className="panel panel--pad">
              <p className="muted">Choose a post on the left, or create a new one.</p>
            </div>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
