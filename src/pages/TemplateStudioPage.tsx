import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Grid,
  Image as ImageIcon,
  Layers,
  Lock,
  Minus,
  Plus,
  QrCode,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {CardCanvasPreview} from '../components/card/CardCanvasPreview';
import {
  BUILT_IN_TEMPLATES,
  cloneTemplate,
  CR80_HEIGHT_MM,
  CR80_WIDTH_MM,
} from '../features/card-generator/default-templates';
import {renderCardToCanvas} from '../features/card-generator/card-renderer';
import {triggerBlobDownload} from '../features/export/export-engine';
import {useAppState} from '../stores/AppStateContext';
import type {
  CardElement,
  CardSide,
  CardTemplate,
  FarmerFieldBinding,
} from '../types/template';

const FIELD_BINDING_OPTIONS: Array<{value: FarmerFieldBinding; label: string}> = [
  {value: 'farmerNameEnglish', label: 'Farmer Name (English)'},
  {value: 'farmerNameLocal', label: 'Farmer Name (Local / Bengali)'},
  {value: 'gender', label: 'Gender'},
  {value: 'dateOfBirth', label: 'Date of Birth'},
  {value: 'casteCategory', label: 'Caste Category'},
  {value: 'areaClassification', label: 'Area Classification'},
  {value: 'farmerId', label: 'Farmer ID (if present)'},
  {value: 'enrollmentNumber', label: 'Enrollment Number'},
  {value: 'registrationDate', label: 'Registration Date'},
  {value: 'approvalDate', label: 'Approval Date'},
  {value: 'downloadDate', label: 'Download Date (Today)'},
  {value: 'identifierNameEnglish', label: 'Identifier / Guardian Name'},
  {value: 'mobileNumber', label: 'Mobile Number (optional)'},
  {value: 'fullAddress', label: 'Full Address'},
  {value: 'careOfAddress', label: 'C/O Guardian + Address'},
  {value: 'villagePostDist', label: 'Village, PO, District'},
  {value: 'statePin', label: 'State & PIN'},
  {value: 'farmerType', label: 'Farmer Type'},
  {value: 'totalLandSummary', label: 'Total Land Summary'},
  {value: 'totalLandRecords', label: 'Total Land Count'},
  {value: 'aadhaarOptional', label: 'Aadhaar (authorized only)'},
  {value: 'websiteUrl', label: 'Footer Website Link'},
  {value: 'helplineText', label: 'Footer Helpline (optional)'},
];

const SNAP_STEP_MM = 0.5;

function snapValue(val: number, snap: boolean): number {
  const rounded = snap ? Math.round(val / SNAP_STEP_MM) * SNAP_STEP_MM : Math.round(val * 10) / 10;
  return Number(rounded.toFixed(2));
}

export const TemplateStudioPage: React.FC = () => {
  const {
    allTemplates,
    activeTemplate,
    activeRecord,
    setActiveTemplateId,
    saveTemplateLocally,
  } = useAppState();

  const [draft, setDraft] = useState<CardTemplate>(() => cloneTemplate(activeTemplate));
  const [undoStack, setUndoStack] = useState<CardTemplate[]>([]);
  const [redoStack, setRedoStack] = useState<CardTemplate[]>([]);
  const [side, setSide] = useState<CardSide>('front');
  const [selectedId, setSelectedId] = useState<string | null>(
    activeTemplate.frontElements[0]?.id ?? null,
  );
  const [leftTab, setLeftTab] = useState<'elements' | 'layers' | 'design'>('elements');
  const [zoom, setZoom] = useState<number>(1.35);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [saveName, setSaveName] = useState<string>(
    activeTemplate.isBuiltIn ? `${activeTemplate.templateName} Custom` : activeTemplate.templateName,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [guides, setGuides] = useState<{x: number | null; y: number | null}>({x: null, y: null});

  const stageRef = useRef<HTMLDivElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const elements = side === 'front' ? draft.frontElements : draft.backElements;
  const selectedElement = elements.find((el) => el.id === selectedId) ?? null;

  const commitChange = (updater: (prev: CardTemplate) => CardTemplate) => {
    setDraft((prev) => {
      const next = updater(prev);
      setUndoStack((stack) => [...stack.slice(-29), cloneTemplate(prev)]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, cloneTemplate(draft)]);
    setDraft(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, cloneTemplate(draft)]);
    setDraft(next);
  };

  const handleSwitchBaseTemplate = (templateId: string) => {
    const found = allTemplates.find((t) => t.templateId === templateId);
    if (!found) return;
    setActiveTemplateId(templateId);
    const cloned = cloneTemplate(found);
    setDraft(cloned);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedId(cloned.frontElements[0]?.id ?? null);
    setSaveName(found.isBuiltIn ? `${found.templateName} Custom` : found.templateName);
    setStatusMessage(`Loaded "${found.templateName}".`);
  };

  const handleResetToDefault = () => {
    const builtIn =
      BUILT_IN_TEMPLATES.find((t) => t.templateId === draft.templateId) ?? BUILT_IN_TEMPLATES[0];
    commitChange(() => cloneTemplate(builtIn));
    setStatusMessage(`Reset layout to "${builtIn.templateName}" default.`);
  };

  const updateSideElements = (
    updater: (els: CardElement[]) => CardElement[],
    recordHistory = true,
  ) => {
    const apply = (prev: CardTemplate): CardTemplate =>
      side === 'front'
        ? {...prev, frontElements: updater(prev.frontElements)}
        : {...prev, backElements: updater(prev.backElements)};
    if (recordHistory) commitChange(apply);
    else setDraft(apply);
  };

  const updateSelectedElement = (patch: Partial<CardElement>) => {
    if (!selectedId) return;
    updateSideElements((els) =>
      els.map((el) => (el.id === selectedId ? {...el, ...patch} : el)),
    );
  };

  const handleAddElement = (kind: 'text' | 'field' | 'shape' | 'line' | 'qr') => {
    const id = `${side}-${kind}-${Date.now().toString(36)}`;
    const maxZ = elements.reduce((m, e) => Math.max(m, e.zIndex), 1);

    let newEl: CardElement;
    if (kind === 'text') {
      newEl = {
        id,
        name: 'Custom Text',
        type: 'text',
        x: 10,
        y: 16,
        width: 34,
        height: 5,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        text: 'Custom Heading',
        fontFamily: 'sans',
        fontSize: 7,
        fontWeight: '600',
        textAlign: 'left',
        color: draft.colorPalette.text,
      };
    } else if (kind === 'field') {
      newEl = {
        id,
        name: 'Farmer Data Field',
        type: 'field',
        fieldBinding: 'farmerType',
        label: 'Farmer Type',
        showLabel: true,
        x: 10,
        y: 22,
        width: 36,
        height: 5,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        fontFamily: 'sans',
        fontSize: 6.2,
        fontWeight: '600',
        color: draft.colorPalette.text,
        labelColor: draft.colorPalette.mutedText,
      };
    } else if (kind === 'shape') {
      newEl = {
        id,
        name: 'Box Shape',
        type: 'shape',
        x: 12,
        y: 18,
        width: 24,
        height: 12,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        backgroundColor: '#f0fdf4',
        borderColor: draft.colorPalette.primary,
        borderWidth: 0.3,
        borderRadius: 1.5,
      };
    } else if (kind === 'line') {
      newEl = {
        id,
        name: 'Divider Line',
        type: 'line',
        x: 6,
        y: 36,
        width: 73,
        height: 0.35,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        backgroundColor: draft.colorPalette.border,
      };
    } else {
      newEl = {
        id,
        name: 'Optional Info QR',
        type: 'qr',
        x: 66,
        y: 16,
        width: 15,
        height: 15,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        borderColor: draft.colorPalette.border,
        borderWidth: 0.25,
        borderRadius: 1,
        backgroundColor: '#ffffff',
      };
      commitChange((prev) => ({
        ...prev,
        qrConfig: {...prev.qrConfig, enabled: true},
        [side === 'front' ? 'frontElements' : 'backElements']: [...elements, newEl],
      }));
      setSelectedId(id);
      return;
    }

    updateSideElements((els) => [...els, newEl]);
    setSelectedId(id);
  };

  const handleUploadLogo = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const existingLogo = elements.find((e) => e.type === 'logo');
      if (existingLogo) {
        updateSideElements((els) =>
          els.map((e) => (e.id === existingLogo.id ? {...e, imageDataUrl: dataUrl} : e)),
        );
        setSelectedId(existingLogo.id);
      } else {
        const id = `${side}-logo-${Date.now().toString(36)}`;
        const maxZ = elements.reduce((m, e) => Math.max(m, e.zIndex), 1);
        updateSideElements((els) => [
          ...els,
          {
            id,
            name: 'Uploaded Logo',
            type: 'logo',
            x: 4,
            y: 2,
            width: 8,
            height: 8,
            visible: true,
            locked: false,
            zIndex: maxZ + 1,
            imageDataUrl: dataUrl,
            borderRadius: 1,
          },
        ]);
        setSelectedId(id);
      }
      setStatusMessage('Logo updated locally on card template.');
    };
    reader.readAsDataURL(file);
  };

  const handleUploadBackground = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      commitChange((prev) =>
        side === 'front'
          ? {...prev, frontBackground: {...prev.frontBackground, imageDataUrl: dataUrl}}
          : {...prev, backBackground: {...prev.backBackground, imageDataUrl: dataUrl}},
      );
      setStatusMessage(`Background image applied to ${side} side.`);
    };
    reader.readAsDataURL(file);
  };

  // Drag & resize pointer interaction on CR80 canvas
  const startPointerInteraction = (
    e: React.PointerEvent,
    el: CardElement,
    mode: 'move' | 'resize',
  ) => {
    e.stopPropagation();
    setSelectedId(el.id);
    if (el.locked) return;

    const stageEl = stageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const pxPerMmX = rect.width / draft.dimensionsMm.width;
    const pxPerMmY = rect.height / draft.dimensionsMm.height;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = el.x;
    const origY = el.y;
    const origW = el.width;
    const origH = el.height;
    const snapshotBefore = cloneTemplate(draft);

    const onMove = (moveEvent: PointerEvent) => {
      const dxMm = (moveEvent.clientX - startX) / pxPerMmX;
      const dyMm = (moveEvent.clientY - startY) / pxPerMmY;

      if (mode === 'move') {
        let nextX = snapValue(origX + dxMm, snapEnabled);
        let nextY = snapValue(origY + dyMm, snapEnabled);

        // Magnetic center alignment guide snapping
        const centerX = draft.dimensionsMm.width / 2;
        const centerY = draft.dimensionsMm.height / 2;
        let gx: number | null = null;
        let gy: number | null = null;
        if (Math.abs(nextX + origW / 2 - centerX) < 1.2) {
          nextX = Number((centerX - origW / 2).toFixed(2));
          gx = centerX;
        }
        if (Math.abs(nextY + origH / 2 - centerY) < 1.2) {
          nextY = Number((centerY - origH / 2).toFixed(2));
          gy = centerY;
        }
        setGuides({x: gx, y: gy});

        nextX = Math.max(0, Math.min(draft.dimensionsMm.width - 2, nextX));
        nextY = Math.max(0, Math.min(draft.dimensionsMm.height - 1, nextY));

        updateSideElements(
          (els) => els.map((item) => (item.id === el.id ? {...item, x: nextX, y: nextY} : item)),
          false,
        );
      } else {
        const nextW = Math.max(2, snapValue(origW + dxMm, snapEnabled));
        const nextH = Math.max(0.25, snapValue(origH + dyMm, snapEnabled));
        updateSideElements(
          (els) =>
            els.map((item) =>
              item.id === el.id ? {...item, width: nextW, height: nextH} : item,
            ),
          false,
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setGuides({x: null, y: null});
      setUndoStack((s) => [...s.slice(-29), snapshotBefore]);
      setRedoStack([]);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSaveTemplate = async () => {
    const cleanName = saveName.trim() || 'Custom Farmer Card Template';
    const isNewCustom = draft.isBuiltIn || !draft.templateId.startsWith('custom-');
    const toSave: CardTemplate = {
      ...cloneTemplate(draft),
      templateId: isNewCustom
        ? `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : draft.templateId,
      templateName: cleanName,
      isBuiltIn: false,
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveTemplateLocally(toSave);
    setDraft(cloneTemplate(saved));
    setStatusMessage(`Saved "${saved.templateName}" to local IndexedDB templates.`);
  };

  const handleExportPreviewPng = async () => {
    const canvas = await renderCardToCanvas(draft, activeRecord, side, 300);
    canvas.toBlob((blob) => {
      if (!blob) return;
      triggerBlobDownload(blob, `template-preview-${side}.png`);
      setStatusMessage(`Exported 300 DPI ${side}-side preview PNG.`);
    }, 'image/png');
  };

  const moveLayerOrder = (id: string, delta: 1 | -1) => {
    updateSideElements((els) =>
      els.map((el) =>
        el.id === id ? {...el, zIndex: Math.max(0, el.zIndex + delta)} : el,
      ),
    );
  };

  const stageWidthPx = Math.round(CR80_WIDTH_MM * 4.5 * zoom);
  const stageHeightPx = Math.round(CR80_HEIGHT_MM * 4.5 * zoom);

  return (
    <div className="space-y-4">
      {/* Top Studio Toolbar */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select template to edit"
            value={draft.templateId}
            onChange={(e) => handleSwitchBaseTemplate(e.target.value)}
            className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-medium"
          >
            {allTemplates.map((t) => (
              <option key={t.templateId} value={t.templateId}>
                {t.templateName} {t.isBuiltIn ? '(Built-in)' : '(Local)'}
              </option>
            ))}
          </select>

          {/* Front / Back Tabs */}
          <div
            role="tablist"
            aria-label="Card side selector"
            className="inline-flex rounded-lg bg-stone-100 dark:bg-stone-800 p-0.5"
          >
            <button
              role="tab"
              type="button"
              aria-selected={side === 'front'}
              onClick={() => {
                setSide('front');
                setSelectedId(draft.frontElements[0]?.id ?? null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                side === 'front'
                  ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Front Side
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={side === 'back'}
              onClick={() => {
                setSide('back');
                setSelectedId(draft.backElements[0]?.id ?? null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                side === 'back'
                  ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Back Side
            </button>
          </div>

          {/* Undo / Redo / Snap / Zoom */}
          <div className="flex items-center gap-1 border-l border-stone-200 dark:border-stone-800 pl-2">
            <button
              type="button"
              aria-label="Undo template edit"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo template edit"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Toggle alignment snapping"
              aria-pressed={snapEnabled}
              onClick={() => setSnapEnabled((s) => !s)}
              className={`rounded-md p-1.5 ${
                snapEnabled
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
              title="Toggle snapping (0.5mm & center guides)"
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
              className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="font-mono text-xs tabular-nums w-11 text-center text-stone-600 dark:text-stone-400">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
              className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right Toolbar Actions: Save, Reset, Export PNG */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            aria-label="Template name to save"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Template Name"
            className="w-44 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => void handleSaveTemplate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save Template</span>
          </button>
          <button
            type="button"
            onClick={handleResetToDefault}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPreviewPng()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export PNG</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-900 dark:text-emerald-200"
        >
          {statusMessage}
        </div>
      )}

      {/* 3-Pane Visual Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Panel: Elements, Layers, Card Design */}
        <aside className="xl:col-span-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden">
          <div className="grid grid-cols-3 border-b border-stone-200 dark:border-stone-800 text-xs font-medium">
            {(['elements', 'layers', 'design'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setLeftTab(tab)}
                className={`py-2.5 capitalize transition-colors ${
                  leftTab === tab
                    ? 'border-b-2 border-emerald-700 text-emerald-800 dark:text-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800/50'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-4 max-h-[580px] overflow-y-auto">
            {leftTab === 'elements' && (
              <div className="space-y-3">
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Insert elements onto the {side} side, then drag or resize directly on the card
                  canvas.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddElement('text')}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <Type className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Add Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddElement('field')}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Data Field</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddElement('shape')}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Shape Box</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddElement('line')}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <Minus className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Divider</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddElement('qr')}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <QrCode className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Info QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Logo</span>
                  </button>
                </div>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  onChange={(e) => handleUploadLogo(e.target.files?.[0])}
                  className="sr-only"
                />
              </div>
            )}

            {leftTab === 'layers' && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 mb-2">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {elements.length} layers ({side})
                  </span>
                </div>
                {[...elements]
                  .sort((a, b) => b.zIndex - a.zIndex)
                  .map((el) => (
                    <div
                      key={el.id}
                      className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-xs ${
                        el.id === selectedId
                          ? 'border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/30'
                          : 'border-stone-200 dark:border-stone-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(el.id)}
                        className="flex-1 text-left truncate font-medium text-stone-800 dark:text-stone-200"
                      >
                        {el.name}
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Bring ${el.name} forward`}
                          onClick={() => moveLayerOrder(el.id, 1)}
                          className="p-1 text-stone-400 hover:text-stone-800"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Send ${el.name} backward`}
                          onClick={() => moveLayerOrder(el.id, -1)}
                          className="p-1 text-stone-400 hover:text-stone-800"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${el.visible ? 'Hide' : 'Show'} ${el.name}`}
                          onClick={() =>
                            updateSideElements((els) =>
                              els.map((x) => (x.id === el.id ? {...x, visible: !x.visible} : x)),
                            )
                          }
                          className="p-1 text-stone-400 hover:text-stone-800"
                        >
                          {el.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`${el.locked ? 'Unlock' : 'Lock'} ${el.name}`}
                          onClick={() =>
                            updateSideElements((els) =>
                              els.map((x) => (x.id === el.id ? {...x, locked: !x.locked} : x)),
                            )
                          }
                          className="p-1 text-stone-400 hover:text-stone-800"
                        >
                          {el.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {leftTab === 'design' && (
              <div className="space-y-4 text-xs">
                <div>
                  <label htmlFor="studio-bg-color" className="block font-medium mb-1">
                    {side === 'front' ? 'Front' : 'Back'} Background Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="studio-bg-color"
                      type="color"
                      value={
                        side === 'front' ? draft.frontBackground.color : draft.backBackground.color
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        commitChange((prev) =>
                          side === 'front'
                            ? {...prev, frontBackground: {...prev.frontBackground, color: val}}
                            : {...prev, backBackground: {...prev.backBackground, color: val}},
                        );
                      }}
                      className="h-8 w-10 rounded border border-stone-300 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => bgInputRef.current?.click()}
                      className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
                    >
                      Upload Background Image
                    </button>
                  </div>
                  <input
                    ref={bgInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => handleUploadBackground(e.target.files?.[0])}
                    className="sr-only"
                  />
                  {(side === 'front'
                    ? draft.frontBackground.imageDataUrl
                    : draft.backBackground.imageDataUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        commitChange((prev) =>
                          side === 'front'
                            ? {...prev, frontBackground: {...prev.frontBackground, imageDataUrl: null}}
                            : {...prev, backBackground: {...prev.backBackground, imageDataUrl: null}},
                        )
                      }
                      className="mt-1.5 text-[11px] text-red-700 hover:underline"
                    >
                      Remove background image
                    </button>
                  )}
                </div>

                <div>
                  <label htmlFor="studio-website-url" className="block font-medium mb-1">
                    Footer Website Link
                  </label>
                  <input
                    id="studio-website-url"
                    type="text"
                    value={draft.websiteUrl ?? 'www.wbfr.agristack.gov.in'}
                    onChange={(e) =>
                      commitChange((prev) => ({...prev, websiteUrl: e.target.value}))
                    }
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="studio-helpline" className="block font-medium mb-1">
                    Optional Helpline Text
                  </label>
                  <input
                    id="studio-helpline"
                    type="text"
                    value={draft.helplineText ?? ''}
                    placeholder="Blank by default"
                    onChange={(e) =>
                      commitChange((prev) => ({...prev, helplineText: e.target.value}))
                    }
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.includeContactOnBack}
                    onChange={(e) =>
                      commitChange((prev) => ({...prev, includeContactOnBack: e.target.checked}))
                    }
                    className="rounded border-stone-300 text-emerald-700"
                  />
                  <span>Show mobile on back side</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.qrConfig.enabled}
                    onChange={(e) =>
                      commitChange((prev) => ({
                        ...prev,
                        qrConfig: {...prev.qrConfig, enabled: e.target.checked},
                      }))
                    }
                    className="rounded border-stone-300 text-emerald-700"
                  />
                  <span>Enable optional Info QR</span>
                </label>
              </div>
            )}
          </div>
        </aside>

        {/* Center Live Interactive Canvas */}
        <section
          aria-label="Live Card Canvas Stage"
          className="xl:col-span-6 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-100/80 dark:bg-stone-950 p-6 flex flex-col items-center justify-center min-h-[460px] overflow-auto"
        >
          <div className="mb-3 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
            CR80 {draft.dimensionsMm.width.toFixed(2)} × {draft.dimensionsMm.height.toFixed(2)} mm ·{' '}
            {side.toUpperCase()} · Click any element to drag or resize
          </div>

          <div
            ref={stageRef}
            onClick={() => setSelectedId(null)}
            style={{width: `${stageWidthPx}px`, height: `${stageHeightPx}px`}}
            className="relative shrink-0 shadow-md rounded-lg overflow-hidden select-none bg-white"
          >
            <CardCanvasPreview
              template={draft}
              record={activeRecord}
              side={side}
              dpi={240}
              className="w-full h-full border-0 shadow-none rounded-none"
              testId="template-studio-canvas"
            />

            {/* Alignment Guides */}
            {guides.x !== null && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-emerald-600"
                style={{left: `${(guides.x / draft.dimensionsMm.width) * 100}%`}}
              />
            )}
            {guides.y !== null && (
              <div
                className="pointer-events-none absolute left-0 right-0 h-px bg-emerald-600"
                style={{top: `${(guides.y / draft.dimensionsMm.height) * 100}%`}}
              />
            )}

            {/* Interactive Hit Boxes Overlay */}
            {elements
              .filter((el) => el.visible)
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((el) => {
                const isSelected = el.id === selectedId;
                return (
                  <div
                    key={el.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${el.name}`}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setSelectedId(el.id);
                      }
                    }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedId(el.id);
                    }}
                    onPointerDown={(ev) => startPointerInteraction(ev, el, 'move')}
                    style={{
                      left: `${(el.x / draft.dimensionsMm.width) * 100}%`,
                      top: `${(el.y / draft.dimensionsMm.height) * 100}%`,
                      width: `${(el.width / draft.dimensionsMm.width) * 100}%`,
                      height: `${Math.max(1.5, (el.height / draft.dimensionsMm.height) * 100)}%`,
                    }}
                    className={`absolute transition-colors ${
                      el.locked ? 'cursor-not-allowed' : 'cursor-move'
                    } ${
                      isSelected
                        ? 'ring-2 ring-emerald-700 bg-emerald-500/10'
                        : 'hover:ring-1 hover:ring-emerald-600/60'
                    }`}
                  >
                    {isSelected && !el.locked && (
                      <div
                        aria-label={`Resize ${el.name}`}
                        onPointerDown={(ev) => startPointerInteraction(ev, el, 'resize')}
                        className="absolute -right-1.5 -bottom-1.5 h-3 w-3 rounded-sm bg-emerald-700 border border-white cursor-nwse-resize"
                      />
                    )}
                  </div>
                );
              })}
          </div>
        </section>

        {/* Right Panel: Selected Element Properties */}
        <aside className="xl:col-span-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-4 max-h-[580px] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
            <h2 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
              Element Properties
            </h2>
            {selectedElement && (
              <button
                type="button"
                aria-label={`Delete ${selectedElement.name}`}
                onClick={() => {
                  updateSideElements((els) => els.filter((e) => e.id !== selectedElement.id));
                  setSelectedId(null);
                }}
                className="text-red-600 hover:text-red-800 p-1"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {!selectedElement ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Select an element on the CR80 canvas or from the Layers panel to edit its typography,
              position, binding, and colors.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="prop-name" className="block font-medium mb-1">
                  Layer Name
                </label>
                <input
                  id="prop-name"
                  type="text"
                  value={selectedElement.name}
                  onChange={(e) => updateSelectedElement({name: e.target.value})}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5"
                />
              </div>

              {/* Coordinates in mm */}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['x', 'X (mm)'],
                    ['y', 'Y (mm)'],
                    ['width', 'W (mm)'],
                    ['height', 'H (mm)'],
                  ] as const
                ).map(([prop, lbl]) => (
                  <div key={prop}>
                    <label htmlFor={`prop-${prop}`} className="block text-[11px] text-stone-500 mb-0.5">
                      {lbl}
                    </label>
                    <input
                      id={`prop-${prop}`}
                      type="number"
                      step={0.5}
                      value={selectedElement[prop]}
                      onChange={(e) =>
                        updateSelectedElement({[prop]: Number(e.target.value) || 0})
                      }
                      className="w-full rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 font-mono tabular-nums"
                    />
                  </div>
                ))}
              </div>

              {selectedElement.type === 'text' && (
                <div>
                  <label htmlFor="prop-text" className="block font-medium mb-1">
                    Text Content
                  </label>
                  <textarea
                    id="prop-text"
                    rows={2}
                    value={selectedElement.text ?? ''}
                    onChange={(e) => updateSelectedElement({text: e.target.value})}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5"
                  />
                </div>
              )}

              {selectedElement.type === 'field' && (
                <>
                  <div>
                    <label htmlFor="prop-binding" className="block font-medium mb-1">
                      Bound Farmer Field
                    </label>
                    <select
                      id="prop-binding"
                      value={selectedElement.fieldBinding ?? 'farmerNameEnglish'}
                      onChange={(e) =>
                        updateSelectedElement({
                          fieldBinding: e.target.value as FarmerFieldBinding,
                        })
                      }
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1.5"
                    >
                      {FIELD_BINDING_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedElement.showLabel)}
                        onChange={(e) => updateSelectedElement({showLabel: e.target.checked})}
                        className="rounded border-stone-300 text-emerald-700"
                      />
                      <span>Show label</span>
                    </label>
                    {selectedElement.showLabel && (
                      <input
                        type="text"
                        aria-label="Field prefix label"
                        value={selectedElement.label ?? ''}
                        onChange={(e) => updateSelectedElement({label: e.target.value})}
                        className="flex-1 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1"
                      />
                    )}
                  </div>
                </>
              )}

              {(selectedElement.type === 'text' || selectedElement.type === 'field') && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="prop-font" className="block text-[11px] text-stone-500 mb-0.5">
                        Font Family
                      </label>
                      <select
                        id="prop-font"
                        value={selectedElement.fontFamily ?? 'sans'}
                        onChange={(e) =>
                          updateSelectedElement({
                            fontFamily: e.target.value as CardElement['fontFamily'],
                          })
                        }
                        className="w-full rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1"
                      >
                        <option value="serif">Classic Serif (Georgia)</option>
                        <option value="sans">DM Sans</option>
                        <option value="display">Plus Jakarta</option>
                        <option value="mono">IBM Plex Mono</option>
                        <option value="bengali">Noto Sans Bengali</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prop-size" className="block text-[11px] text-stone-500 mb-0.5">
                        Font Size (pt)
                      </label>
                      <input
                        id="prop-size"
                        type="number"
                        step={0.2}
                        min={3.5}
                        max={22}
                        value={selectedElement.fontSize ?? 7}
                        onChange={(e) =>
                          updateSelectedElement({fontSize: Number(e.target.value) || 6})
                        }
                        className="w-full rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="prop-weight" className="block text-[11px] text-stone-500 mb-0.5">
                        Weight
                      </label>
                      <select
                        id="prop-weight"
                        value={selectedElement.fontWeight ?? '500'}
                        onChange={(e) =>
                          updateSelectedElement({
                            fontWeight: e.target.value as CardElement['fontWeight'],
                          })
                        }
                        className="w-full rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1"
                      >
                        <option value="400">Regular</option>
                        <option value="500">Medium</option>
                        <option value="600">SemiBold</option>
                        <option value="700">Bold</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prop-align" className="block text-[11px] text-stone-500 mb-0.5">
                        Alignment
                      </label>
                      <select
                        id="prop-align"
                        value={selectedElement.textAlign ?? 'left'}
                        onChange={(e) =>
                          updateSelectedElement({
                            textAlign: e.target.value as CardElement['textAlign'],
                          })
                        }
                        className="w-full rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label htmlFor="prop-color" className="text-stone-600 dark:text-stone-300">
                      Text Color
                    </label>
                    <input
                      id="prop-color"
                      type="color"
                      value={selectedElement.color || '#1c1917'}
                      onChange={(e) => updateSelectedElement({color: e.target.value})}
                      className="h-7 w-10 rounded border border-stone-300 cursor-pointer"
                    />
                  </div>
                </>
              )}

              {(selectedElement.type === 'shape' ||
                selectedElement.type === 'line' ||
                selectedElement.type === 'photo') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="prop-bg" className="text-stone-600 dark:text-stone-300">
                      Fill Color
                    </label>
                    <input
                      id="prop-bg"
                      type="color"
                      value={selectedElement.backgroundColor || '#166534'}
                      onChange={(e) => updateSelectedElement({backgroundColor: e.target.value})}
                      className="h-7 w-10 rounded border border-stone-300 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="prop-radius" className="text-stone-600 dark:text-stone-300">
                      Border Radius (mm)
                    </label>
                    <input
                      id="prop-radius"
                      type="number"
                      step={0.5}
                      min={0}
                      max={10}
                      value={selectedElement.borderRadius ?? 0}
                      onChange={(e) =>
                        updateSelectedElement({borderRadius: Number(e.target.value) || 0})
                      }
                      className="w-20 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
