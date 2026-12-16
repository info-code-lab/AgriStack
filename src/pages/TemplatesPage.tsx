import React, {useState} from 'react';
import {Check, Copy, Palette, Pencil, Trash2} from 'lucide-react';
import {CardCanvasPreview} from '../components/card/CardCanvasPreview';
import {BUILT_IN_TEMPLATES} from '../features/card-generator/default-templates';
import {useAppState} from '../stores/AppStateContext';
import type {CardTemplate} from '../types/template';

export const TemplatesPage: React.FC = () => {
  const {
    customTemplates,
    activeTemplateId,
    setActiveTemplateId,
    duplicateTemplateLocally,
    renameTemplateLocally,
    removeTemplateLocally,
    setRoute,
  } = useAppState();

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleDuplicate = async (tpl: CardTemplate) => {
    const created = await duplicateTemplateLocally(tpl);
    setFeedback(`Created local copy "${created.templateName}" in IndexedDB.`);
  };

  const handleCommitRename = async (templateId: string) => {
    if (renameDraft.trim()) {
      await renameTemplateLocally(templateId, renameDraft.trim());
      setFeedback(`Renamed template to "${renameDraft.trim()}".`);
    }
    setRenamingId(null);
  };

  const handleDelete = async (tpl: CardTemplate) => {
    await removeTemplateLocally(tpl.templateId);
    setFeedback(`Deleted local template "${tpl.templateName}".`);
  };

  const renderCard = (tpl: CardTemplate) => {
    const isActive = tpl.templateId === activeTemplateId;
    return (
      <div
        key={tpl.templateId}
        className={`rounded-xl border p-4 bg-white dark:bg-stone-900 flex flex-col justify-between gap-4 ${
          isActive
            ? 'border-emerald-700 dark:border-emerald-500'
            : 'border-stone-200 dark:border-stone-800'
        }`}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <CardCanvasPreview template={tpl} record={null} side="front" dpi={130} />
            <CardCanvasPreview template={tpl} record={null} side="back" dpi={130} />
          </div>

          <div>
            {renamingId === tpl.templateId ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="New template name"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCommitRename(tpl.templateId);
                  }}
                  className="flex-1 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleCommitRename(tpl.templateId)}
                  className="rounded bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white"
                >
                  Save
                </button>
              </div>
            ) : (
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {tpl.templateName}
                </h3>
                <span className="text-[11px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
                  {isActive ? 'Active · ' : ''}
                  {tpl.isBuiltIn ? 'Built-in' : 'Local IndexedDB'}
                </span>
              </div>
            )}
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 line-clamp-2">
              {tpl.description}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setActiveTemplateId(tpl.templateId)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isActive ? 'Selected' : 'Use'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTemplateId(tpl.templateId);
              setRoute('template-studio');
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-900"
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDuplicate(tpl)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Duplicate</span>
          </button>

          {!tpl.isBuiltIn && (
            <>
              <button
                type="button"
                aria-label={`Rename ${tpl.templateName}`}
                onClick={() => {
                  setRenamingId(tpl.templateId);
                  setRenameDraft(tpl.templateName);
                }}
                className="rounded-lg border border-stone-300 dark:border-stone-700 p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${tpl.templateName}`}
                onClick={() => void handleDelete(tpl)}
                className="rounded-lg border border-stone-300 dark:border-stone-700 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            My Templates
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Reusable CR80 card designs stored locally in IndexedDB (zero personal farmer data is
            stored in templates).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRoute('template-studio')}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap"
        >
          <Palette className="h-4 w-4" aria-hidden="true" />
          <span>Open Template Studio</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
        >
          {feedback}
        </div>
      )}

      {/* Saved Custom Local Templates */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
          Saved Custom Templates ({customTemplates.length})
        </h2>
        {customTemplates.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-8 text-center">
            <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
              No custom templates saved yet.
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Duplicate any starter template below or customize one in Template Studio to save it
              locally.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {customTemplates.map(renderCard)}
          </div>
        )}
      </section>

      {/* Built-in Starter Templates */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
          Built-in Starter Templates ({BUILT_IN_TEMPLATES.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {BUILT_IN_TEMPLATES.map(renderCard)}
        </div>
      </section>
    </div>
  );
};
