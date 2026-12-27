import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react';
import { Dialog } from './components/Dialog';
import { toUserMessage } from './lib/errors';
import { themeToggleLabel, type ResolvedTheme, type ThemePreference } from './lib/theme';
import { detectPlaceholders, inspectTemplate } from './lib/docx/validate';
import type { MergeIssue } from './lib/docx/merge';
import { DEFAULT_FILE_NAME_PATTERN, MergeCancelled } from './lib/merge/engine';
import { startMerge } from './lib/merge/client';
import { REPORT_FILE_NAME, type MergeReport } from './lib/merge/report';
import { buildDocumentsZip } from './lib/merge/zip';
import {
  blockReason,
  buildPreflightReport,
  toReportPreflight,
  type PreflightReport,
} from './lib/merge/preflight';
import { parseDataFile } from './lib/data/file';
import { resolveMapping, type MappingOverrides } from './lib/data/mapping';
import {
  applyFillValues,
  prepareMergeRows,
  countFillValues,
  fillOptions,
  findFillItems,
  type FillItemList,
  type FillValues,
} from './lib/data/fill';
import { columnStats, PREVIEW_ROW_LIMIT, previewRows } from './lib/data/preview';
import { formatRowPreview, maskDocumentText, maskValue } from './lib/data/mask';
import {
  clearAllSaved,
  createDataFile,
  deleteDataFile,
  deleteTemplate,
  listDataFiles,
  listTemplates,
  putDataFile,
  putTemplate,
  type StoredDataFile,
  type StoredTemplate,
} from './lib/storage/repositories';
import {
  clearLegacyStorage,
  migrateLocalStorageDataFiles,
  migrateLocalStorageTemplates,
} from './lib/storage/migrate';
import { isSessionOnly, setSessionOnly } from './lib/storage/session';
import { templateFile } from './lib/storage/exportTemplate';
import {
  buildTemplatePack,
  packFileName,
  readTemplatePack,
  PACK_TEMPLATE_NAME,
  type TemplatePack,
} from './lib/packs/pack';
import { describeRule, parseRuleList, type DataRule } from './lib/rules/rules';
import { UndoSlot } from './lib/storage/undo';
import { firstRunChecklist } from './lib/onboarding';
import { logEvent, recentLogEvents } from './lib/log';
import { buildIssueUrl, buildSupportDiagnostics, DIAGNOSTICS_FILE_NAME } from './lib/support';
import { APP_VERSION } from './lib/version';
import {
  buildSampleTemplate,
  SAMPLE_COLUMNS,
  SAMPLE_DATA_NAME,
  SAMPLE_FILE_NAME_PATTERN,
  SAMPLE_PLACEHOLDERS,
  SAMPLE_ROWS,
  SAMPLE_TEMPLATE_FILE,
  SAMPLE_TEMPLATE_NAME,
} from './lib/sample/project';

// Types
interface GeneratedDoc {
  fileName: string;
  bytes: Uint8Array;
  /** Row number in the data file, starting at 1. */
  rowNumber: number;
  /** Row values, for the result preview. */
  rowValues: Record<string, string>;
  /** Readable text of the merged document, for the preview. */
  text: string;
  issues: MergeIssue[];
}

type PendingDelete = { kind: 'template' | 'dataFile'; id: string; name: string };

type DeletedRecord =
  | { kind: 'template'; record: StoredTemplate; persisted?: StoredTemplate }
  | { kind: 'dataFile'; record: StoredDataFile; persisted?: StoredDataFile };

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Helper functions
function downloadBytes(bytes: Uint8Array, fileName: string, type: string = DOCX_MIME) {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function generateId() {
  return Math.random().toString(36).substring(2, 15);
}

/** One line for a merge issue, in words the user knows. */
function issueText(issue: MergeIssue): string {
  const name = issue.placeholder ? `{{${issue.placeholder}}}` : 'A placeholder';
  switch (issue.code) {
    case 'UNRESOLVED_PLACEHOLDER':
      return `${name} has no column`;
    case 'SPLIT_RUN_REPAIRED':
      return `${name} was split in Word and repaired`;
    case 'INVALID_XML_CHAR':
      return `${name} had characters Word cannot store`;
    default:
      return issue.code;
  }
}

// ---- small UI kit -------------------------------------------------------

type IconName =
  | 'doc'
  | 'table'
  | 'upload'
  | 'check'
  | 'arrow-right'
  | 'arrow-left'
  | 'search'
  | 'download'
  | 'archive'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'sliders'
  | 'x'
  | 'lock'
  | 'trash'
  | 'edit'
  | 'alert'
  | 'shield'
  | 'spark'
  | 'plus'
  | 'clock';

const ICONS: Record<IconName, ReactNode> = {
  doc: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  table: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M9.5 9.5v10" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4m0 0 4 4m-4-4L8 8" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
  ),
  check: <path d="m4.5 12.5 4.5 4.5L19.5 6.5" />,
  'arrow-right': <path d="M4.5 12h15m0 0-6-6m6 6-6 6" />,
  'arrow-left': <path d="M19.5 12h-15m0 0 6-6m-6 6 6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v12m0 0 4-4m-4 4-4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  archive: (
    <>
      <path d="M4 7h16M6.5 7v12.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V7" />
      <path d="M9.5 4h5l1 3h-7zM10 12h4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20.5 14.8A9 9 0 0 1 9.2 3.5a9 9 0 1 0 11.3 11.3Z" />,
  monitor: (
    <>
      <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
      <path d="M9 20h6M12 16.5V20" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7.5h8M16.5 7.5H20M4 16.5h3.5M12 16.5h8" />
      <circle cx="14.2" cy="7.5" r="2.2" />
      <circle cx="9.7" cy="16.5" r="2.2" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  lock: (
    <>
      <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0 0-3L17 5a2.1 2.1 0 0 0-3 0L3.5 15.5z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 21 19H3z" />
      <path d="M12 9.5v4M12 16.5h.01" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 19 5.8v5.7c0 4.2-2.9 7.5-7 9.5-4.1-2-7-5.3-7-9.5V5.8z" />
      <path d="m9.2 11.8 2 2 3.6-3.8" />
    </>
  ),
  spark: (
    <path d="m12 3 1.9 5.4L19.5 10l-5.6 1.6L12 17l-1.9-5.4L4.5 10l5.6-1.6zM18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
};

function Icon({
  name,
  size = 16,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

function MaskValuesToggle({
  masked,
  onChange,
}: {
  masked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={masked}
      className="mask-toggle"
      title="Hide cell text in the preview without changing the merge."
      onClick={() => onChange(!masked)}
    >
      <span className="mask-toggle-track" aria-hidden="true">
        <span className="mask-toggle-knob" />
      </span>
      Mask values
    </button>
  );
}

const STEPS = [
  { n: 1, label: 'Template' },
  { n: 2, label: 'Data' },
  { n: 3, label: 'Review' },
  { n: 4, label: 'Download' },
] as const;

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function App({
  onNavigate,
  theme = 'system',
  resolvedTheme = 'light',
  onCycleTheme,
}: {
  onNavigate: (page: 'home' | 'guide' | 'privacy') => void;
  theme?: ThemePreference;
  resolvedTheme?: ResolvedTheme;
  onCycleTheme?: () => void;
}) {
  // State
  const [step, setStep] = useState(1);
  // A session edit can have a different on-disk original. Undo restores each
  // version to its own location. Weak keys do not retain deleted records.
  const [savedTemplatesByRecord] = useState(() => new WeakMap<StoredTemplate, StoredTemplate>());
  const [savedDataByRecord] = useState(() => new WeakMap<StoredDataFile, StoredDataFile>());
  const [templates, setTemplates] = useState<StoredTemplate[]>([]);
  const [dataFiles, setDataFiles] = useState<StoredDataFile[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [dataFileId, setDataFileId] = useState<string | null>(null);
  const [docs, setDocs] = useState<GeneratedDoc[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<{
    columns: string[];
    rows: Record<string, string>[];
  } | null>(null);
  const [placeholders, setPlaceholders] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [mergeProgress, setMergeProgress] = useState<{ done: number; total: number } | null>(null);
  const [mergeReport, setMergeReport] = useState<MergeReport | null>(null);
  const generateButton = useRef<HTMLButtonElement>(null);

  const cancelMergeRef = useRef<(() => void) | null>(null);
  const [detectedPlaceholders, setDetectedPlaceholders] = useState<string[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [templateDragging, setTemplateDragging] = useState(false);
  const [dataDragging, setDataDragging] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPlaceholders, setEditPlaceholders] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editRulesError, setEditRulesError] = useState<string | null>(null);
  const [isReadingPack, setIsReadingPack] = useState(false);
  const [packPreview, setPackPreview] = useState<TemplatePack | null>(null);
  const [packPreviewError, setPackPreviewError] = useState<string | null>(null);
  const [packExportTemplate, setPackExportTemplate] = useState<StoredTemplate | null>(null);
  const [packExportFields, setPackExportFields] = useState({
    name: '',
    version: '1.0.0',
    licence: 'All rights reserved',
    author: '',
    testsRun: 'Not recorded',
  });
  const [packExportError, setPackExportError] = useState<string | null>(null);
  const [isExportingPack, setIsExportingPack] = useState(false);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [mappingOverrides, setMappingOverrides] = useState<MappingOverrides>({});
  const [fillState, setFillState] = useState<{
    dataFileId: string;
    values: FillValues;
  } | null>(null);
  const [preview, setPreview] = useState<{
    id: string;
    templateBytes: Uint8Array;
    columns: string[];
    rows: Record<string, string>[];
  } | null>(null);
  const [resultSearch, setResultSearch] = useState('');
  const [openPreview, setOpenPreview] = useState<string | null>(null);
  const [maskValues, setMaskValues] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');
  const [dataSearch, setDataSearch] = useState('');
  const [fileNamePattern, setFileNamePattern] = useState('{{Name}}_{{Index}}');
  const [sessionOnly, setSessionOnlyState] = useState(() => isSessionOnly());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [undoToast, setUndoToast] = useState<string | null>(null);
  const [undos] = useState(() => new UndoSlot<DeletedRecord>(() => setUndoToast(null)));
  const [isFirstRun, setIsFirstRun] = useState(false);
  const [reviewedPair, setReviewedPair] = useState<string | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [checklistDismissed, setChecklistDismissed] = useState(() => {
    try {
      return localStorage.getItem('legalmerge_checklist_hidden') === 'true';
    } catch {
      return false;
    }
  });
  const [announcement, setAnnouncement] = useState('');
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef(step);
  const confirmDeleteRef = useRef<HTMLButtonElement>(null);
  const deleteAllButtonRef = useRef<HTMLButtonElement>(null);
  const touchedConfirm = useRef(false);

  // Move focus to the new step heading, so keyboard users start at the top of the step.
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    stepHeadingRef.current?.focus();
  }, [step]);

  // The delete-all button swaps for a Cancel and Delete pair. Keep focus inside that pair.
  useEffect(() => {
    if (!settingsOpen || !touchedConfirm.current) return;
    touchedConfirm.current = false;
    (confirmDeleteAll ? confirmDeleteRef : deleteAllButtonRef).current?.focus();
  }, [confirmDeleteAll, settingsOpen]);

  // Load saved work on mount. Templates and data files both live in IndexedDB.
  useEffect(() => {
    logEvent('app:started', { version: APP_VERSION });
    let alive = true;
    void (async () => {
      try {
        await migrateLocalStorageTemplates();
        await migrateLocalStorageDataFiles();
        const [savedTemplates, savedDataFiles] = await Promise.all([
          listTemplates(),
          listDataFiles(),
        ]);
        if (alive) {
          for (const record of savedTemplates) savedTemplatesByRecord.set(record, record);
          for (const record of savedDataFiles) savedDataByRecord.set(record, record);
          setTemplates(savedTemplates);
          setDataFiles(savedDataFiles);
          if (savedTemplates.length === 0 && savedDataFiles.length === 0) setIsFirstRun(true);
        }
      } catch (error) {
        if (alive) setStorageError(toUserMessage(error));
      }
    })();

    return () => {
      alive = false;
    };
  }, [savedTemplatesByRecord, savedDataByRecord]);

  // An old report can remain visible during debounce but cannot authorise generation.
  const revision = useMemo(
    () => ({
      step,
      templateId,
      dataFileId,
      templates,
      dataFiles,
      fileNamePattern,
      mappingOverrides,
      fillState,
    }),
    [
      step,
      templateId,
      dataFileId,
      templates,
      dataFiles,
      fileNamePattern,
      mappingOverrides,
      fillState,
    ],
  );
  const [checkedRevision, setCheckedRevision] = useState<typeof revision | null>(null);
  const checking = checkedRevision !== revision;

  // Preflight check for step 3. It reads the template and the rows again, so the
  // report always matches what the merge will do.
  useEffect(() => {
    if (step !== 3) return;
    const template = templates.find((t) => t.id === templateId);
    const dataFile = dataFiles.find((f) => f.id === dataFileId);
    if (!template || !dataFile) return;

    let alive = true;

    const timer = setTimeout(() => {
      setPreflight(null);
      setPreflightError(null);
      void (async () => {
        try {
          const bytes = new Uint8Array(await template.bytes.arrayBuffer());
          const rows = JSON.parse(await dataFile.rows.text()) as Record<string, string>[];
          if (!Array.isArray(rows)) throw new Error('The saved rows are damaged.');
          const inspection = await inspectTemplate(bytes);
          const mapping = resolveMapping(
            inspection.placeholders,
            dataFile.columns,
            mappingOverrides,
          );
          const fillValues =
            fillState && fillState.dataFileId === dataFileId ? fillState.values : {};
          const filledRows = applyFillValues(
            rows,
            mapping.filter((entry) => entry.column !== null),
            fillValues,
          );
          const report = buildPreflightReport({
            parts: inspection.parts,
            placeholders: inspection.placeholders,
            blocks: inspection.blocks,
            health: inspection.health,
            columns: dataFile.columns,
            rows: filledRows,
            mergeRows: prepareMergeRows(rows, mapping, fillValues),
            mergeFields: inspection.mergeFields,
            fileNamePattern: fileNamePattern.trim() || DEFAULT_FILE_NAME_PATTERN,
            mapping: mappingOverrides,
            ...(template.rules && template.rules.length > 0 ? { rules: template.rules } : {}),
          });
          if (alive) {
            setPreflight(report);
            setCheckedRevision(revision);
            setPreview({ id: dataFile.id, templateBytes: bytes, columns: dataFile.columns, rows });
            setReviewedPair(`${dataFile.id}:${template.id}`);
          }
        } catch (error) {
          if (alive) setPreflightError(toUserMessage(error));
        }
      })();
    }, 200);

    return () => {
      alive = false;
      cancelMergeRef.current?.();
      clearTimeout(timer);
    };
  }, [
    step,
    templateId,
    dataFileId,
    templates,
    dataFiles,
    fileNamePattern,
    mappingOverrides,
    fillState,
    revision,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // A dialog is open, so the page shortcuts stay out of the way.
      if (
        isGenerating ||
        pendingDelete ||
        settingsOpen ||
        editingTemplateId ||
        packPreview ||
        packExportTemplate
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case '1':
            e.preventDefault();
            if (templateId) setStep(1);
            break;
          case '2':
            e.preventDefault();
            if (templateId && dataFileId) setStep(2);
            break;
          case '3':
            e.preventDefault();
            if (templateId && dataFileId) setStep(3);
            break;
          case 'g':
            e.preventDefault();
            onNavigate('guide');
            break;
          case 'd':
            e.preventDefault();
            onCycleTheme?.();
            break;
          case 'Enter':
            e.preventDefault();
            if (templateId && dataFileId && step === 3) {
              generateButton.current?.click();
            }
            break;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    templateId,
    dataFileId,
    step,
    onNavigate,
    onCycleTheme,
    isGenerating,
    pendingDelete,
    settingsOpen,
    editingTemplateId,
    packPreview,
    packExportTemplate,
  ]);

  // Handlers
  const loadTemplateFile = useCallback(async (f: File) => {
    if (!/\.docx$/i.test(f.name)) {
      setMergeError('Choose a .docx file. .doc, PDF and other formats are not supported.');
      return;
    }
    setMergeError(null);
    setFile(f);
    setTemplateName(f.name.replace(/\.[^/.]+$/, ''));
    setIsDetecting(true);
    try {
      const detected = await detectPlaceholders(new Uint8Array(await f.arrayBuffer()));
      setDetectedPlaceholders(detected);
      if (detected.length > 0) setPlaceholders(detected.join(', '));
      setAnnouncement(
        detected.length > 0
          ? `${detected.length} placeholder${detected.length === 1 ? '' : 's'} found.`
          : 'No placeholders found.',
      );
      logEvent('template:loaded', { placeholders: detected.length });
    } catch (error) {
      setFile(null);
      setDetectedPlaceholders([]);
      setMergeError(toUserMessage(error));
    } finally {
      setIsDetecting(false);
    }
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await loadTemplateFile(f);
  };

  const handleTemplateDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setTemplateDragging(false);
      const f = e.dataTransfer.files[0];
      if (f) await loadTemplateFile(f);
    },
    [loadTemplateFile],
  );

  const loadPackFile = useCallback(async (f: File) => {
    if (!/\.zip$/i.test(f.name)) {
      setMergeError('Choose a template pack .zip file.');
      return;
    }
    setMergeError(null);
    setIsReadingPack(true);
    try {
      const pack = await readTemplatePack(new Uint8Array(await f.arrayBuffer()));
      setPackPreviewError(null);
      setPackPreview(pack);
      logEvent('pack:opened', { placeholders: pack.detectedPlaceholders.length });
    } catch (error) {
      setPackPreview(null);
      setMergeError(toUserMessage(error));
    } finally {
      setIsReadingPack(false);
    }
  }, []);

  const handlePackSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await loadPackFile(f);
  };

  const loadDataFile = useCallback(async (f: File) => {
    setMergeError(null);
    try {
      setParsedData(await parseDataFile(f));
    } catch (error) {
      setParsedData(null);
      setMergeError(toUserMessage(error));
    }
  }, []);

  const handleDataDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDataDragging(false);
      const f = e.dataTransfer.files[0];
      if (f) await loadDataFile(f);
    },
    [loadDataFile],
  );

  const handleDragEnter = useCallback((e: React.DragEvent, type: 'template' | 'data') => {
    e.preventDefault();
    if (type === 'template') setTemplateDragging(true);
    else setDataDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent, type: 'template' | 'data') => {
    e.preventDefault();
    if (type === 'template') setTemplateDragging(false);
    else setDataDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleSaveTemplate = async () => {
    if (!templateName.trim() || !file) return;
    setStorageError(null);

    const newTemplate: StoredTemplate = {
      id: generateId(),
      name: templateName,
      originalName: file.name,
      placeholderNames: placeholders
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p),
      createdAt: Date.now(),
      size: file.size,
      bytes: file,
    };

    if (!sessionOnly) {
      try {
        await putTemplate(newTemplate);
        savedTemplatesByRecord.set(newTemplate, newTemplate);
      } catch (error) {
        setStorageError(toUserMessage(error));
        return;
      }
    }

    logEvent('template:saved');
    setTemplates([newTemplate, ...templates]);
    setFile(null);
    setTemplateName('');
    setPlaceholders('');
    setDetectedPlaceholders([]);
    // The Save button goes away, so put focus back at the top of the step.
    stepHeadingRef.current?.focus();
  };

  const closeEditDialog = () => {
    setEditingTemplateId(null);
    setEditName('');
    setEditPlaceholders('');
    setEditRules('');
    setEditRulesError(null);
  };

  const openSettings = () => {
    touchedConfirm.current = false;
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    touchedConfirm.current = false;
    setSettingsOpen(false);
    setConfirmDeleteAll(false);
  };

  const showDeleteConfirm = () => {
    touchedConfirm.current = true;
    setConfirmDeleteAll(true);
  };

  const cancelDeleteConfirm = () => {
    touchedConfirm.current = true;
    setConfirmDeleteAll(false);
  };

  const handleEditTemplate = (id: string) => {
    const template = templates.find((t) => t.id === id);
    if (!template) return;
    setEditingTemplateId(id);
    setEditName(template.name);
    setEditPlaceholders(template.placeholderNames.join(', '));
    setEditRules(template.rules?.length ? JSON.stringify(template.rules, null, 2) : '');
    setEditRulesError(null);
  };

  const handleSaveEdit = async () => {
    if (!editingTemplateId || !editName.trim()) return;
    const existing = templates.find((t) => t.id === editingTemplateId);
    if (!existing) return;

    let rules: DataRule[];
    try {
      rules = parseRuleList(editRules);
    } catch (error) {
      setEditRulesError(toUserMessage(error));
      return;
    }
    setEditRulesError(null);

    const updated: StoredTemplate = {
      ...existing,
      name: editName,
      placeholderNames: editPlaceholders
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p),
    };
    if (rules.length > 0) updated.rules = rules;
    else delete updated.rules;

    if (!sessionOnly) {
      try {
        await putTemplate(updated);
      } catch (error) {
        setStorageError(toUserMessage(error));
        return;
      }
    }

    const original = sessionOnly ? savedTemplatesByRecord.get(existing) : updated;
    if (original) savedTemplatesByRecord.set(updated, original);
    setTemplates(templates.map((t) => (t.id === editingTemplateId ? updated : t)));
    closeEditDialog();
  };

  const requestDeleteTemplate = (id: string) => {
    const template = templates.find((t) => t.id === id);
    if (template) setPendingDelete({ kind: 'template', id, name: template.name });
  };

  const requestDeleteDataFile = (id: string) => {
    const target = dataFiles.find((f) => f.id === id);
    if (target) setPendingDelete({ kind: 'dataFile', id, name: target.name });
  };

  /** Delete after the confirm dialog. The item waits 5 seconds in the undo slot. */
  const confirmDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setPendingDelete(null);
    setStorageError(null);

    if (target.kind === 'template') {
      const record = templates.find((t) => t.id === target.id);
      if (!record) return;
      const persisted = savedTemplatesByRecord.get(record);
      if (persisted) {
        try {
          await deleteTemplate(record.id);
        } catch (error) {
          setStorageError(toUserMessage(error));
          return;
        }
      }
      setTemplates((prev) => prev.filter((t) => t.id !== record.id));
      if (templateId === record.id) setTemplateId(null);
      undos?.hold({ kind: 'template', record, persisted });
    } else {
      const record = dataFiles.find((f) => f.id === target.id);
      if (!record) return;
      const persisted = savedDataByRecord.get(record);
      if (persisted) {
        try {
          await deleteDataFile(record.id);
        } catch (error) {
          setStorageError(toUserMessage(error));
          return;
        }
      }
      setDataFiles((prev) => prev.filter((f) => f.id !== record.id));
      if (dataFileId === record.id) setDataFileId(null);
      undos?.hold({ kind: 'dataFile', record, persisted });
    }

    setUndoToast(`Deleted "${target.name}".`);
  };

  const undoDelete = async () => {
    const held = undos?.take() ?? null;
    setUndoToast(null);
    if (!held) return;
    setStorageError(null);

    if (held.persisted) {
      const warnWhileRestoring = (event: BeforeUnloadEvent) => {
        event.preventDefault();
        event.returnValue = true;
      };
      setAnnouncement('Restoring the saved copy. Wait before reloading.');
      window.addEventListener('beforeunload', warnWhileRestoring);
      try {
        if (held.kind === 'template') await putTemplate(held.persisted);
        else await putDataFile(held.persisted);
      } catch (error) {
        setStorageError(toUserMessage(error));
        setAnnouncement('Restore failed.');
        if (!undos.pending) {
          undos.hold(held);
          setUndoToast('Restore failed. Try again.');
        }
        return;
      } finally {
        window.removeEventListener('beforeunload', warnWhileRestoring);
      }
    }

    setAnnouncement('Restored.');
    if (held.kind === 'template') {
      const record = held.record;
      setTemplates((prev) =>
        [record, ...prev.filter((t) => t.id !== record.id)].sort(
          (a, b) => b.createdAt - a.createdAt,
        ),
      );
    } else {
      const record = held.record;
      setDataFiles((prev) =>
        [record, ...prev.filter((f) => f.id !== record.id)].sort(
          (a, b) => b.createdAt - a.createdAt,
        ),
      );
    }
  };

  const toggleSessionOnly = (next: boolean) => {
    setSessionOnly(next);
    setSessionOnlyState(next);
  };

  const deleteAllData = async () => {
    setStorageError(null);
    try {
      await clearAllSaved();
      clearLegacyStorage();
    } catch (error) {
      setStorageError(toUserMessage(error));
      return;
    }

    cancelMergeRef.current?.();
    undos?.clear();
    setUndoToast(null);
    setPreview(null);
    setCheckedRevision(null);
    setFillState(null);
    setTemplates([]);
    setDataFiles([]);
    setTemplateId(null);
    setDataFileId(null);
    setDocs([]);
    setPreflight(null);
    setMergeReport(null);
    touchedConfirm.current = false;
    setEditingTemplateId(null);
    setSettingsOpen(false);
    setConfirmDeleteAll(false);
    setStep(1);
    setIsFirstRun(true);
    setReviewedPair(null);
    setChecklistDismissed(false);
    try {
      localStorage.removeItem('legalmerge_checklist_hidden');
    } catch {
      // The list still stays visible for this tab.
    }
  };

  const dismissChecklist = () => {
    setChecklistDismissed(true);
    try {
      localStorage.setItem('legalmerge_checklist_hidden', 'true');
    } catch {
      // The list still stays hidden for this tab.
    }
  };

  const handleExportTemplate = (template: StoredTemplate) => {
    try {
      const { fileName, blob } = templateFile(template);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setStorageError('The saved template could not be read. Upload it again.');
    }
  };

  const closePackPreview = () => {
    setPackPreview(null);
    setPackPreviewError(null);
  };

  const handleSavePack = async () => {
    const pack = packPreview;
    if (!pack) return;
    setPackPreviewError(null);

    const bytes = new Uint8Array(pack.template);
    const newTemplate: StoredTemplate = {
      id: generateId(),
      name: pack.manifest.name,
      originalName: PACK_TEMPLATE_NAME,
      placeholderNames: pack.detectedPlaceholders,
      ...(pack.manifest.rules ? { rules: pack.manifest.rules } : {}),
      createdAt: Date.now(),
      size: bytes.length,
      bytes: new Blob([bytes], { type: DOCX_MIME }),
    };

    if (!sessionOnly) {
      try {
        await putTemplate(newTemplate);
        savedTemplatesByRecord.set(newTemplate, newTemplate);
      } catch (error) {
        setPackPreviewError(toUserMessage(error));
        return;
      }
    }

    logEvent('template:saved', { fromPack: true });
    setTemplates([newTemplate, ...templates]);
    closePackPreview();
    stepHeadingRef.current?.focus();
  };

  const openPackExport = (template: StoredTemplate) => {
    setPackExportError(null);
    setPackExportFields({
      name: template.name,
      version: '1.0.0',
      licence: 'All rights reserved',
      author: '',
      testsRun: 'Not recorded',
    });
    setPackExportTemplate(template);
  };

  const closePackExport = () => {
    setPackExportTemplate(null);
    setPackExportError(null);
  };

  const handleExportPack = async () => {
    const template = packExportTemplate;
    if (!template) return;
    setPackExportError(null);
    setIsExportingPack(true);
    try {
      const bytes = new Uint8Array(await template.bytes.arrayBuffer());
      const zip = await buildTemplatePack({
        template: bytes,
        manifest: packExportFields,
        rules: template.rules ?? [],
      });
      downloadBytes(zip, packFileName(packExportFields.name), 'application/zip');
      logEvent('pack:exported');
      closePackExport();
    } catch (error) {
      setPackExportError(toUserMessage(error));
    } finally {
      setIsExportingPack(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await loadDataFile(f);
  };

  const handleSaveData = async () => {
    if (!parsedData?.rows.length) return;
    setStorageError(null);

    const newDataFile = createDataFile({
      id: generateId(),
      name: `Data_${Date.now()}`,
      columns: parsedData.columns,
      rows: parsedData.rows,
      createdAt: Date.now(),
    });

    if (!sessionOnly) {
      try {
        await putDataFile(newDataFile);
        savedDataByRecord.set(newDataFile, newDataFile);
      } catch (error) {
        // Keep the parsed rows on screen, so the user can try again or export them.
        setStorageError(toUserMessage(error));
        return;
      }
    }

    logEvent('data:saved', {
      rows: parsedData.rows.length,
      columns: parsedData.columns.length,
    });
    setDataFiles([newDataFile, ...dataFiles]);
    setParsedData(null);
    // The Save button goes away, so put focus back at the top of the step.
    stepHeadingRef.current?.focus();
  };

  const handleLoadSample = async () => {
    if (isLoadingSample) return;
    setIsLoadingSample(true);
    setMergeError(null);
    setStorageError(null);

    try {
      const bytes = await buildSampleTemplate();
      const now = Date.now();
      const template: StoredTemplate = {
        id: generateId(),
        name: SAMPLE_TEMPLATE_NAME,
        originalName: SAMPLE_TEMPLATE_FILE,
        placeholderNames: [...SAMPLE_PLACEHOLDERS],
        createdAt: now,
        size: bytes.byteLength,
        bytes: new Blob([new Uint8Array(bytes)], { type: DOCX_MIME }),
      };
      const dataFile = createDataFile({
        id: generateId(),
        name: SAMPLE_DATA_NAME,
        columns: [...SAMPLE_COLUMNS],
        rows: SAMPLE_ROWS.map((row) => ({ ...row })),
        createdAt: now,
      });

      if (!sessionOnly) {
        try {
          await putTemplate(template);
          savedTemplatesByRecord.set(template, template);
          await putDataFile(dataFile);
          savedDataByRecord.set(dataFile, dataFile);
        } catch (error) {
          setStorageError(toUserMessage(error));
          return;
        }
      }

      setTemplates((previous) => [template, ...previous]);
      setDataFiles((previous) => [dataFile, ...previous]);
      setTemplateId(template.id);
      setDataFileId(dataFile.id);
      setMappingOverrides({});
      setFillState(null);
      setFileNamePattern(SAMPLE_FILE_NAME_PATTERN);
      setTemplateSearch('');
      setDataSearch('');
      setFile(null);
      setTemplateName('');
      setPlaceholders('');
      setDetectedPlaceholders([]);
      setParsedData(null);
      setDocs([]);
      setPreflight(null);
      setMergeReport(null);
      setResultSearch('');
      setOpenPreview(null);
      setStep(3);
      setAnnouncement('Sample project loaded.');
      logEvent('sample:loaded');
    } catch (error) {
      setMergeError(toUserMessage(error));
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleGenerate = async () => {
    if (checking || !preflight?.canMerge || isGenerating || cancelMergeRef.current) return;
    const template = templates.find((t) => t.id === templateId);
    const dataFile = dataFiles.find((f) => f.id === dataFileId);
    if (!template || !dataFile) return;

    // Use the exact row snapshot that passed preflight, including for session-only files.
    if (!preview || preview.id !== dataFile.id) return;
    const rows = preview.rows;
    if (rows.length === 0) {
      setMergeError('The saved data file has no rows. Upload it again.');
      return;
    }

    const fillValues = fillState && fillState.dataFileId === dataFileId ? fillState.values : {};
    const mapping = preflight.mapping;
    const filledRows = prepareMergeRows(rows, mapping, fillValues);

    logEvent('merge:started', { rows: filledRows.length });
    setMergeError(null);
    setMergeReport(null);
    setMergeProgress({ done: 0, total: rows.length });
    setIsGenerating(true);

    const run = startMerge(
      preview.templateBytes,
      filledRows,
      {
        missing: 'keep',
        fileNamePattern: fileNamePattern.trim() || DEFAULT_FILE_NAME_PATTERN,
        columnMap: Object.fromEntries(mapping.map((entry) => [entry.placeholder, entry.column])),
      },
      {
        templateFileName: template.originalName,
        datasetFileName: dataFile.name,
        generatedAt: new Date().toISOString(),
      },
      {
        onProgress: (progress) => setMergeProgress({ done: progress.done, total: progress.total }),
      },
      preflight ? toReportPreflight(preflight) : undefined,
    );
    let cancelled = false;
    cancelMergeRef.current = () => {
      if (cancelled) return;
      cancelled = true;
      run.cancel();
    };

    try {
      const result = await run.promise;
      if (cancelled) throw new MergeCancelled();
      logEvent('merge:finished', {
        documents: result.outputs.length,
        issues: result.report.summary.documentsWithIssues,
      });

      setDocs(
        result.outputs.map((output, i) => ({
          fileName: output.fileName,
          bytes: output.bytes,
          text: output.text,
          issues: output.issues,
          rowNumber: i + 1,
          rowValues: { ...(filledRows[i] ?? {}) },
        })),
      );
      setResultSearch('');
      setOpenPreview(null);
      setMergeReport(result.report);
      setIsFirstRun(false);
      setStep(4);
      setAnnouncement(
        `Merge complete. ${result.outputs.length} document${
          result.outputs.length === 1 ? '' : 's'
        } ready.`,
      );
    } catch (error) {
      if (error instanceof MergeCancelled) {
        logEvent('merge:cancelled');
        setMergeError('The merge was cancelled. No files were made.');
      } else {
        logEvent('merge:failed');
        setMergeError(toUserMessage(error));
      }
    } finally {
      cancelMergeRef.current = null;
      setIsGenerating(false);
      setMergeProgress(null);
    }
  };

  const downloadReport = () => {
    if (!mergeReport) return;
    const json = `${JSON.stringify(mergeReport, null, 2)}\n`;
    downloadBytes(new TextEncoder().encode(json), REPORT_FILE_NAME, 'application/json');
  };

  const downloadDiagnostics = () => {
    const text = buildSupportDiagnostics({
      appVersion: APP_VERSION,
      userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
      events: recentLogEvents(),
      at: new Date(),
    });
    downloadBytes(new TextEncoder().encode(text), DIAGNOSTICS_FILE_NAME, 'text/plain');
  };

  const searchTerm = resultSearch.trim().toLowerCase();
  const visibleDocs = searchTerm
    ? docs.filter((d) =>
        `${d.fileName} ${formatRowPreview(d.rowValues)} ${d.text}`
          .toLowerCase()
          .includes(searchTerm),
      )
    : docs;
  const warnCount = preflight?.checks.filter((check) => check.status === 'warn').length ?? 0;
  const blocking = preflight?.checks.find((check) => check.status === 'block') ?? null;
  const preflightAnnouncement = preflight
    ? preflight.status === 'ok'
      ? `Preflight ready. ${preflight.rowCount} document${preflight.rowCount === 1 ? '' : 's'}.`
      : preflight.status === 'warn'
        ? `Preflight has ${warnCount} warning${warnCount === 1 ? '' : 's'}.`
        : 'Preflight found a problem that blocks the merge.'
    : preflightError
      ? ''
      : 'Checking the template and the rows.';
  const blockedReason = preflight ? blockReason(preflight) : null;
  const enteredFill = fillState && fillState.dataFileId === dataFileId ? fillState.values : {};
  const enteredCount = countFillValues(enteredFill);
  const fillItems: FillItemList =
    preflight && preview && preview.id === dataFileId
      ? findFillItems(preview.rows, preflight.mapping)
      : { items: [], total: 0 };
  const previewFilled =
    preview && preflight ? applyFillValues(preview.rows, preflight.mapping, enteredFill) : [];
  const selectedTemplate = templates.find((t) => t.id === templateId) ?? null;
  const selectedData = dataFiles.find((f) => f.id === dataFileId) ?? null;
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const issueUrl = buildIssueUrl({ appVersion: APP_VERSION, userAgent });
  const totalBytes = docs.reduce((sum, d) => sum + d.bytes.byteLength, 0);
  const issueDocs = docs.filter((d) => d.issues.length > 0).length;
  const templateQuery = templateSearch.trim().toLowerCase();
  const dataQuery = dataSearch.trim().toLowerCase();
  const visibleTemplates = templateQuery
    ? templates.filter((t) =>
        `${t.name} ${t.placeholderNames.join(' ')}`.toLowerCase().includes(templateQuery),
      )
    : templates;
  const visibleDataFiles = dataQuery
    ? dataFiles.filter((f) => `${f.name} ${f.columns.join(' ')}`.toLowerCase().includes(dataQuery))
    : dataFiles;
  const patternTokens = [
    '{{Index}}',
    '{{RowNum}}',
    ...(selectedData?.columns ?? []).slice(0, 4).map((column) => `{{${column}}}`),
  ];
  const canOpenStep = (n: number) =>
    !isGenerating &&
    (n < step || (n === 2 && !!templateId) || (n === 3 && !!templateId && !!dataFileId));
  const reviewed = !!templateId && !!dataFileId && reviewedPair === `${dataFileId}:${templateId}`;
  const checklist = firstRunChecklist({
    hasTemplate: !!selectedTemplate,
    hasData: !!selectedData,
    reviewed,
    hasDocs: docs.length > 0,
  });
  const showChecklist = isFirstRun && !checklistDismissed && docs.length === 0 && step === 1;

  const downloadAsZip = async () => {
    setIsDownloading(true);
    try {
      const bytes = await buildDocumentsZip(
        docs.map((d) => ({ fileName: d.fileName, bytes: new Uint8Array(d.bytes) })),
      );
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'documents.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="shell theme-fade">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="backdrop" aria-hidden="true">
        <span className="aurora aurora-a" />
        <span className="aurora aurora-b" />
        <span className="aurora aurora-c" />
        <span className="grain" />
      </div>

      <header className="nav">
        <div className="container nav-inner">
          <div className="flex items-center gap-2.5">
            <span className="brand-mark">
              <Icon name="shield" size={16} />
            </span>
            <span className="brand-name">LegalMerge</span>
            <span className="brand-tag">Local</span>
          </div>
          <div className="nav-links">
            <button type="button" className="nav-link" onClick={() => onNavigate('guide')}>
              Guide
            </button>
            <span className="nav-divider" aria-hidden="true" />
            {onCycleTheme && (
              <button
                type="button"
                className="icon-btn"
                onClick={onCycleTheme}
                title={themeToggleLabel(theme, resolvedTheme)}
                aria-label={themeToggleLabel(theme, resolvedTheme)}
              >
                <Icon
                  name={theme === 'system' ? 'monitor' : theme === 'dark' ? 'moon' : 'sun'}
                  size={17}
                />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              disabled={isGenerating}
              onClick={openSettings}
              title="Settings"
              aria-label="Settings"
            >
              <Icon name="sliders" size={17} />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>
        {step < 4 && (
          <>
            {step === 1 && (
              <section className="container">
                <div className="hero reveal">
                  <p className="eyebrow">
                    <span className="pulse-dot" aria-hidden="true" />
                    Runs in your browser. Files never leave this device.
                  </p>
                  <h1 className="display">
                    One template in.
                    <br />
                    <span className="display-accent">A letter for each client out.</span>
                  </h1>
                  <p className="lede">
                    Pair a Word template with a spreadsheet. LegalMerge builds one ready-to-send
                    document for every row.
                  </p>
                </div>
              </section>
            )}

            <div className="container" style={{ paddingTop: step === 1 ? 0 : 24 }}>
              <div className="stepper-wrap">
                <div className="stepper" role="group" aria-label="Steps">
                  {STEPS.map((s) => {
                    const open = canOpenStep(s.n);
                    const active = step === s.n;
                    return (
                      <button
                        key={s.n}
                        type="button"
                        className="step"
                        data-state={active ? 'active' : step > s.n ? 'done' : 'todo'}
                        data-clickable={open && !active}
                        onClick={() => {
                          if (open) setStep(s.n);
                        }}
                        disabled={!open || active}
                        aria-current={active ? 'step' : undefined}
                      >
                        <span className="step-dot">
                          {step > s.n ? <Icon name="check" size={13} /> : s.n}
                        </span>
                        <span className="step-label">{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="step-caption">
                Step {step} of 4 · {STEPS[step - 1]?.label}
              </p>
            </div>
          </>
        )}

        <div className="container" style={{ paddingBottom: 12, paddingTop: step === 4 ? 28 : 0 }}>
          <div className="card reveal" style={{ animationDelay: '120ms' }}>
            {sessionOnly && (
              <div className="notice notice-warn" style={{ marginBottom: 18 }}>
                <Icon name="clock" size={15} />
                <p>
                  Session only is on. New saves and edits disappear on reload. Previously saved
                  files remain until deleted.
                </p>
              </div>
            )}

            {mergeError && (
              <div role="alert" className="notice notice-danger" style={{ marginBottom: 18 }}>
                <Icon name="alert" size={15} />
                <p>{mergeError}</p>
              </div>
            )}

            {storageError && (
              <div role="alert" className="notice notice-warn" style={{ marginBottom: 18 }}>
                <Icon name="alert" size={15} />
                <p>{storageError}</p>
              </div>
            )}

            {/* ---------------------------------------------- Step 1 */}
            {step === 1 && (
              <div>
                <div className="card-head">
                  <div>
                    <h2 className="section-title" ref={stepHeadingRef} tabIndex={-1}>
                      Pick a template
                    </h2>
                    <p className="section-sub">
                      A Word file with placeholders like {'{{ClientName}}'}.
                    </p>
                  </div>
                  <span className="status-pill status-idle">{templates.length} saved</span>
                </div>

                <div className="grid-split">
                  <div className="stack">
                    <div
                      className={`dropzone${templateDragging ? ' is-over' : ''}`}
                      onDragOver={handleDragOver}
                      onDragEnter={(e) => handleDragEnter(e, 'template')}
                      onDragLeave={(e) => handleDragLeave(e, 'template')}
                      onDrop={handleTemplateDrop}
                    >
                      <input
                        type="file"
                        accept=".docx"
                        onChange={handleFileSelect}
                        className="sr-only"
                        id="docx"
                      />
                      <label htmlFor="docx">
                        <span className="drop-icon">
                          <Icon name={file ? 'doc' : 'upload'} size={18} />
                        </span>
                        <span className="drop-title">{file ? file.name : 'Drop a .docx here'}</span>
                        <span className="drop-hint">
                          {file
                            ? 'Drop another file to replace it'
                            : 'or click to choose from your computer'}
                        </span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2" style={{ marginTop: 12 }}>
                      <label htmlFor="pack" className="sr-only">
                        Import template pack
                      </label>
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        onChange={handlePackSelect}
                        className="sr-only"
                        id="pack"
                        disabled={isReadingPack}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => document.getElementById('pack')?.click()}
                        disabled={isReadingPack}
                      >
                        <Icon name="archive" size={14} />
                        {isReadingPack ? 'Reading pack…' : 'Import pack (.zip)'}
                      </button>
                      <span className="field-hint" style={{ margin: 0 }}>
                        A ZIP with template.docx and pack.json.
                      </span>
                    </div>

                    {isDetecting && (
                      <p className="field-hint" role="status">
                        Reading placeholders…
                      </p>
                    )}

                    {file && (
                      <div className="panel stack-sm" style={{ padding: 18 }}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="chip chip-mono">
                            <Icon name="doc" size={12} />
                            {formatBytes(file.size)}
                          </span>
                          <button
                            type="button"
                            className="row-action is-danger"
                            onClick={() => {
                              setFile(null);
                              setTemplateName('');
                              setPlaceholders('');
                              setDetectedPlaceholders([]);
                            }}
                          >
                            Remove
                          </button>
                        </div>

                        <label className="label" htmlFor="template-name">
                          Template name
                        </label>
                        <input
                          id="template-name"
                          type="text"
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          placeholder="Engagement letter"
                          className="field"
                        />

                        <label className="label" htmlFor="template-placeholders">
                          Placeholders
                        </label>
                        <input
                          id="template-placeholders"
                          type="text"
                          value={placeholders}
                          onChange={(e) => setPlaceholders(e.target.value)}
                          placeholder="ClientName, CaseNumber, Date"
                          className="field"
                        />
                        <p className="field-hint">
                          {detectedPlaceholders.length > 0
                            ? `${detectedPlaceholders.length} placeholder${
                                detectedPlaceholders.length === 1 ? '' : 's'
                              } found in the file.`
                            : 'Optional. These names are a note for your own reference.'}
                        </p>

                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          onClick={handleSaveTemplate}
                          disabled={!templateName.trim()}
                        >
                          Save template
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2.5">
                      <h3 className="label">Saved templates</h3>
                      {templates.length > 5 && (
                        <div className="search" style={{ width: 168 }}>
                          <Icon name="search" size={13} />
                          <input
                            type="search"
                            value={templateSearch}
                            onChange={(e) => setTemplateSearch(e.target.value)}
                            placeholder="Find"
                            aria-label="Find a template"
                            className="field"
                          />
                        </div>
                      )}
                    </div>

                    {templates.length === 0 ? (
                      <div className="empty">
                        <Icon name="doc" size={20} />
                        <span className="empty-title">No templates yet</span>
                        <span>
                          Upload a .docx with placeholders, or load the sample letter and three rows
                          of data.
                        </span>
                        <div className="empty-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => document.getElementById('docx')?.click()}
                          >
                            Choose a .docx
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => document.getElementById('pack')?.click()}
                            disabled={isReadingPack}
                          >
                            Import pack
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleLoadSample}
                            disabled={isLoadingSample}
                          >
                            <Icon name="spark" size={15} />
                            {isLoadingSample ? 'Loading sample…' : 'Load sample project'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ul className="list">
                        {visibleTemplates.map((t) => (
                          <li
                            key={t.id}
                            className={`list-row${templateId === t.id ? ' is-selected' : ''}`}
                          >
                            <button
                              type="button"
                              className="row-pick"
                              aria-pressed={templateId === t.id}
                              onClick={() => {
                                if (templateId !== t.id) {
                                  setMappingOverrides({});
                                  setFillState(null);
                                }
                                setTemplateId(t.id);
                              }}
                            >
                              <span className="check-dot">
                                <Icon name="check" size={11} />
                              </span>
                              <span className="list-main">
                                <span className="list-title">{t.name}</span>
                                <span className="list-meta">
                                  {t.placeholderNames.length} placeholder
                                  {t.placeholderNames.length === 1 ? '' : 's'} ·{' '}
                                  {formatBytes(t.size)} · {formatDate(t.createdAt)}
                                </span>
                              </span>
                            </button>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="row-action"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleExportTemplate(t);
                                }}
                              >
                                Export
                              </button>
                              <button
                                type="button"
                                className="row-action"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPackExport(t);
                                }}
                              >
                                Export pack
                              </button>
                              <button
                                type="button"
                                className="row-action"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditTemplate(t.id);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="row-action is-danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  requestDeleteTemplate(t.id);
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    {templates.length > 0 && visibleTemplates.length === 0 && (
                      <p className="field-hint">No template matches “{templateSearch}”.</p>
                    )}
                  </div>
                </div>

                <div
                  className="card-actions flex flex-wrap items-center justify-between gap-3"
                  style={{ marginTop: 26, paddingTop: 20, borderTop: '1px solid var(--border)' }}
                >
                  <p className="field-hint" style={{ margin: 0 }}>
                    {selectedTemplate
                      ? `Selected: ${selectedTemplate.name}`
                      : 'Choose a template to continue.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => setStep(2)}
                    disabled={!templateId}
                  >
                    Continue
                    <Icon name="arrow-right" size={15} />
                  </button>
                </div>
              </div>
            )}

            {/* ---------------------------------------------- Step 2 */}
            {step === 2 && (
              <div>
                <div className="card-head">
                  <div>
                    <h1 className="section-title" ref={stepHeadingRef} tabIndex={-1}>
                      Add your data
                    </h1>
                    <p className="section-sub">
                      A CSV, TSV or Excel file with one row per document.
                    </p>
                  </div>
                  <span className="status-pill status-idle">{dataFiles.length} saved</span>
                </div>

                <div className="grid-split">
                  <div className="stack">
                    <div
                      className={`dropzone${dataDragging ? ' is-over' : ''}`}
                      onDragOver={handleDragOver}
                      onDragEnter={(e) => handleDragEnter(e, 'data')}
                      onDragLeave={(e) => handleDragLeave(e, 'data')}
                      onDrop={handleDataDrop}
                    >
                      <input
                        type="file"
                        accept=".csv,.tsv,.txt,.xlsx"
                        onChange={handleFileUpload}
                        className="sr-only"
                        id="csv"
                      />
                      <label htmlFor="csv">
                        <span className="drop-icon">
                          <Icon name="table" size={18} />
                        </span>
                        <span className="drop-title">Drop your data here</span>
                        <span className="drop-hint">.csv, .tsv, .txt or .xlsx</span>
                      </label>
                    </div>

                    {parsedData && (
                      <div className="panel stack-sm" style={{ padding: 18 }}>
                        <div className="flex items-center justify-between gap-3">
                          <p className="check-title">
                            {parsedData.rows.length} row
                            {parsedData.rows.length === 1 ? '' : 's'} · {parsedData.columns.length}{' '}
                            column
                            {parsedData.columns.length === 1 ? '' : 's'}
                          </p>
                          <button
                            type="button"
                            className="row-action is-danger"
                            onClick={() => setParsedData(null)}
                          >
                            Remove
                          </button>
                        </div>
                        <div className="chips">
                          {parsedData.columns.slice(0, 10).map((column) => (
                            <span key={column} className="chip chip-mono">
                              {column}
                            </span>
                          ))}
                          {parsedData.columns.length > 10 && (
                            <span className="chip">+{parsedData.columns.length - 10}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          onClick={handleSaveData}
                        >
                          Save data
                        </button>
                      </div>
                    )}

                    {selectedData && (
                      <div className="panel-flat stack-sm">
                        <p className="label">Columns in {selectedData.name}</p>
                        <div className="chips">
                          {selectedData.columns.slice(0, 12).map((column) => (
                            <span key={column} className="chip chip-mono">
                              {column}
                            </span>
                          ))}
                          {selectedData.columns.length > 12 && (
                            <span className="chip">+{selectedData.columns.length - 12}</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2.5">
                      <h3 className="label">Saved data files</h3>
                      {dataFiles.length > 5 && (
                        <div className="search" style={{ width: 168 }}>
                          <Icon name="search" size={13} />
                          <input
                            type="search"
                            value={dataSearch}
                            onChange={(e) => setDataSearch(e.target.value)}
                            placeholder="Find"
                            aria-label="Find a data file"
                            className="field"
                          />
                        </div>
                      )}
                    </div>

                    {dataFiles.length === 0 ? (
                      <div className="empty">
                        <Icon name="table" size={20} />
                        <span className="empty-title">No data files yet</span>
                        <span>
                          Upload a .csv, .tsv or .xlsx file. The first row must hold the column
                          names.
                        </span>
                        <div className="empty-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => document.getElementById('csv')?.click()}
                          >
                            Choose a data file
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleLoadSample}
                            disabled={isLoadingSample}
                          >
                            <Icon name="spark" size={15} />
                            {isLoadingSample ? 'Loading sample…' : 'Load sample project'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ul className="list">
                        {visibleDataFiles.map((f) => (
                          <li
                            key={f.id}
                            className={`list-row${dataFileId === f.id ? ' is-selected' : ''}`}
                          >
                            <button
                              type="button"
                              className="row-pick"
                              aria-pressed={dataFileId === f.id}
                              onClick={() => {
                                if (dataFileId !== f.id) {
                                  setMappingOverrides({});
                                  setFillState(null);
                                }
                                setDataFileId(f.id);
                              }}
                            >
                              <span className="check-dot">
                                <Icon name="check" size={11} />
                              </span>
                              <span className="list-main">
                                <span className="list-title">{f.name}</span>
                                <span className="list-meta">
                                  {f.rowCount} row{f.rowCount === 1 ? '' : 's'} · {f.columns.length}{' '}
                                  column{f.columns.length === 1 ? '' : 's'} ·{' '}
                                  {formatDate(f.createdAt)}
                                </span>
                              </span>
                            </button>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="row-action is-danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  requestDeleteDataFile(f.id);
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    {dataFiles.length > 0 && visibleDataFiles.length === 0 && (
                      <p className="field-hint">No data file matches “{dataSearch}”.</p>
                    )}
                  </div>
                </div>

                <div
                  className="card-actions flex flex-wrap items-center justify-between gap-3"
                  style={{ marginTop: 26, paddingTop: 20, borderTop: '1px solid var(--border)' }}
                >
                  <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>
                    <Icon name="arrow-left" size={15} />
                    Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => setStep(3)}
                    disabled={!dataFileId}
                  >
                    Continue
                    <Icon name="arrow-right" size={15} />
                  </button>
                </div>
              </div>
            )}

            {/* ---------------------------------------------- Step 3 */}
            {step === 3 && (
              <div>
                <p className="sr-only" role="status" aria-live="polite">
                  {preflightAnnouncement}
                </p>
                <div className="card-head">
                  <div>
                    <h1 className="section-title" ref={stepHeadingRef} tabIndex={-1}>
                      Review and generate
                    </h1>
                    <p className="section-sub">Check the pair, then make the batch.</p>
                  </div>
                  <span className="status-pill status-idle">
                    {preflight ? `${preflight.rowCount} documents` : 'Checking'}
                  </span>
                </div>

                <div className="panel stack-sm" style={{ marginBottom: 18 }}>
                  <div className="flex items-center gap-3">
                    <span className="drop-icon" style={{ width: 34, height: 34, marginBottom: 0 }}>
                      <Icon name="doc" size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="label">Template</p>
                      <p className="list-title">{selectedTemplate?.name ?? 'None'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="drop-icon" style={{ width: 34, height: 34, marginBottom: 0 }}>
                      <Icon name="table" size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="label">Data</p>
                      <p className="list-title">
                        {selectedData?.name ?? 'None'} · {selectedData?.rowCount ?? 0} rows
                      </p>
                    </div>
                  </div>
                </div>

                <div className="stack-sm" style={{ marginBottom: 20 }}>
                  <label className="label" htmlFor="file-pattern">
                    Output file name
                  </label>
                  <input
                    id="file-pattern"
                    type="text"
                    value={fileNamePattern}
                    onChange={(e) => setFileNamePattern(e.target.value)}
                    placeholder="{{Name}}_{{Index}}"
                    className="field field-mono"
                  />
                  <div className="chips">
                    {patternTokens.map((token) => (
                      <button
                        key={token}
                        type="button"
                        className="chip chip-mono chip-token"
                        onClick={() => setFileNamePattern(fileNamePattern + token)}
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                  <p className="field-hint">
                    {'{{Index}}'} numbers each file. A missing column falls back to Document_1.docx.
                  </p>
                </div>

                {preflightError && (
                  <div role="alert" className="notice notice-danger" style={{ marginBottom: 18 }}>
                    <Icon name="alert" size={15} />
                    <p>{preflightError}</p>
                  </div>
                )}

                {preflight ? (
                  <div className="panel-flat" style={{ marginBottom: 20 }}>
                    <div
                      className="flex items-center justify-between gap-3"
                      style={{ paddingBottom: 6 }}
                    >
                      <div className="flex items-center gap-2">
                        <Icon name="shield" size={15} />
                        <p className="check-title">Preflight</p>
                      </div>
                      <span
                        className={`status-pill ${
                          preflight.status === 'ok'
                            ? 'status-ok'
                            : preflight.status === 'warn'
                              ? 'status-warn'
                              : 'status-block'
                        }`}
                      >
                        {preflight.status === 'ok'
                          ? 'Ready'
                          : preflight.status === 'warn'
                            ? `${warnCount} warning${warnCount === 1 ? '' : 's'}`
                            : 'Cannot merge'}
                      </span>
                    </div>
                    <ul className="check-list">
                      {preflight.checks.map((check) => (
                        <li key={check.id} className="check-row">
                          <span
                            className={`check-icon ${
                              check.status === 'ok'
                                ? 'check-ok'
                                : check.status === 'warn'
                                  ? 'check-warn'
                                  : 'check-block'
                            }`}
                          >
                            <Icon
                              name={
                                check.status === 'ok'
                                  ? 'check'
                                  : check.status === 'warn'
                                    ? 'alert'
                                    : 'x'
                              }
                              size={11}
                            />
                          </span>
                          <div>
                            <p className="check-title">{check.title}</p>
                            <p className="check-detail">{check.detail}</p>
                            {check.names && check.names.length > 0 && (
                              <p className="check-names">{check.names.join(', ')}</p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  !preflightError && (
                    <p className="field-hint" style={{ marginBottom: 20 }}>
                      Checking the template and the rows…
                    </p>
                  )
                )}

                {preflight && preview && preview.id === dataFileId && fillItems.total > 0 && (
                  <div className="panel-flat" style={{ marginBottom: 20 }}>
                    <div
                      className="flex items-center justify-between gap-3"
                      style={{ paddingBottom: 6 }}
                    >
                      <div className="flex items-center gap-2">
                        <Icon name="edit" size={15} />
                        <p className="check-title">Fill missing values</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setFillState(null)}
                        disabled={enteredCount === 0}
                      >
                        Clear entered values
                      </button>
                    </div>
                    <p className="check-detail" style={{ marginBottom: 10 }}>
                      Type a value for a placeholder with no column or an empty cell. Pick a saved
                      value from the list when there is one. Entered values stay in this tab and do
                      not change the saved data file.
                    </p>
                    {enteredCount > 0 && (
                      <p className="field-hint" role="status" style={{ marginBottom: 8 }}>
                        {enteredCount} entered value{enteredCount === 1 ? '' : 's'} will be used in
                        the merge.
                      </p>
                    )}
                    <div
                      className="table-scroll"
                      role="region"
                      aria-label="Fill missing values table"
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                    >
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th scope="col">Row</th>
                            <th scope="col">Placeholder</th>
                            <th scope="col">Current</th>
                            <th scope="col">Entered value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {fillItems.items.map((item, index) => {
                            const options = fillOptions(preview.rows, item.column);
                            const listId = `fill-options-${index}`;
                            return (
                              <tr key={item.key}>
                                <td className="row-number">{item.row}</td>
                                <td>
                                  <code>{`{{${item.placeholder}}}`}</code>
                                  <span className="check-detail" style={{ display: 'block' }}>
                                    {item.column ? `Column: ${item.column}` : 'No column'}
                                  </span>
                                </td>
                                <td>
                                  <span className="cell-empty">
                                    {item.column ? 'empty' : 'missing'}
                                  </span>
                                </td>
                                <td>
                                  <label className="sr-only" htmlFor={`fill-${index}`}>
                                    Value for {item.placeholder} in row {item.row}
                                  </label>
                                  <input
                                    id={`fill-${index}`}
                                    type="text"
                                    className="field"
                                    value={enteredFill[item.key] ?? ''}
                                    list={options.length > 0 ? listId : undefined}
                                    onChange={(event) => {
                                      if (!dataFileId) return;
                                      const nextValue = event.target.value;
                                      setFillState((previous) => {
                                        const values =
                                          previous && previous.dataFileId === dataFileId
                                            ? { ...previous.values }
                                            : {};
                                        if (nextValue === '') delete values[item.key];
                                        else values[item.key] = nextValue;
                                        return { dataFileId, values };
                                      });
                                    }}
                                  />
                                  {options.length > 0 && (
                                    <datalist id={listId}>
                                      {options.map((option) => (
                                        <option key={option} value={option} />
                                      ))}
                                    </datalist>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {fillItems.total > fillItems.items.length && (
                      <p className="field-hint" style={{ marginTop: 8, marginBottom: 0 }}>
                        Showing the first {fillItems.items.length} of {fillItems.total} missing or
                        empty cells.
                      </p>
                    )}
                  </div>
                )}

                {preflight && (
                  <div className="panel-flat" style={{ marginBottom: 20 }}>
                    <div className="flex items-center gap-2" style={{ paddingBottom: 6 }}>
                      <Icon name="sliders" size={15} />
                      <p className="check-title">Placeholders and columns</p>
                    </div>
                    <p className="check-detail" style={{ marginBottom: 10 }}>
                      Each placeholder takes a value from one column. Change a column when the match
                      is wrong.
                    </p>
                    <div className="table-scroll">
                      <table className="data-table map-table">
                        <thead>
                          <tr>
                            <th scope="col">Placeholder</th>
                            <th scope="col">Column</th>
                            <th scope="col">Match</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preflight.mapping.map((entry, index) => (
                            <tr key={entry.placeholder}>
                              <td>
                                <code>{`{{${entry.placeholder}}}`}</code>
                              </td>
                              <td>
                                <label className="sr-only" htmlFor={`map-column-${index}`}>
                                  Column for {entry.placeholder}
                                </label>
                                <select
                                  id={`map-column-${index}`}
                                  className="field"
                                  value={entry.column ?? ''}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    setMappingOverrides((previous) => ({
                                      ...previous,
                                      [entry.placeholder]: value || null,
                                    }));
                                  }}
                                >
                                  <option value="">No column</option>
                                  {preflight.columns.map((column) => (
                                    <option key={column} value={column}>
                                      {column}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <span
                                  className={`map-source${
                                    entry.source === 'none' ? ' is-none' : ''
                                  }`}
                                >
                                  {entry.source === 'auto'
                                    ? 'Auto'
                                    : entry.source === 'manual'
                                      ? 'Manual'
                                      : 'No column'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {preview && preview.id === dataFileId && (
                  <div className="panel-flat" style={{ marginBottom: 20 }}>
                    <div
                      className="flex flex-wrap items-center justify-between gap-3"
                      style={{ paddingBottom: 6 }}
                    >
                      <div className="flex items-center gap-2">
                        <Icon name="table" size={15} />
                        <p className="check-title">Data preview</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <MaskValuesToggle masked={maskValues} onChange={setMaskValues} />
                        <span className="status-pill status-idle">
                          {Math.min(preview.rows.length, PREVIEW_ROW_LIMIT)} of{' '}
                          {preview.rows.length} rows
                        </span>
                      </div>
                    </div>
                    {/* The preview table scrolls sideways, so it needs a tab stop for keyboards. */}
                    <div
                      className="table-scroll"
                      role="region"
                      aria-label="Data preview table"
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                    >
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th scope="col">#</th>
                            {preview.columns.map((column) => (
                              <th key={column} scope="col">
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {previewRows(previewFilled).map((row, index) => (
                            <tr key={index}>
                              <td className="row-number">{index + 1}</td>
                              {preview.columns.map((column) => {
                                const value = row[column] ?? '';
                                const text = maskValue(value, maskValues);
                                return (
                                  <td key={column}>
                                    {text ? text : <span className="cell-empty">empty</span>}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div
                      className="stats-row"
                      role="group"
                      aria-label="Empty cells for each column"
                    >
                      {columnStats(previewFilled, preview.columns).map((stat) => (
                        <span
                          key={stat.column}
                          className={`stat-chip${stat.emptyCount > 0 ? ' is-warn' : ''}`}
                        >
                          <span className="stat-name">{stat.column}</span>
                          <span className="stat-value">
                            {stat.emptyCount === 0 ? 'no empty cells' : `${stat.emptyCount} empty`}
                          </span>
                        </span>
                      ))}
                    </div>
                    {maskValues && (
                      <p className="field-hint" role="status">
                        Values are hidden in this preview. The merge uses the real values.
                      </p>
                    )}
                  </div>
                )}

                {isGenerating ? (
                  <div className="panel stack-sm" style={{ marginBottom: 20 }}>
                    <div className="flex items-center justify-between gap-3">
                      <p
                        className="check-title"
                        role="status"
                        aria-live="polite"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {mergeProgress && mergeProgress.total > 0
                          ? `Making document ${mergeProgress.done} of ${mergeProgress.total}`
                          : 'Starting…'}
                      </p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => cancelMergeRef.current?.()}
                      >
                        Cancel
                      </button>
                    </div>
                    <div
                      className="progress"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={
                        mergeProgress && mergeProgress.total > 0
                          ? Math.round((mergeProgress.done / mergeProgress.total) * 100)
                          : 0
                      }
                    >
                      <div
                        className="progress-fill"
                        style={{
                          width: `${
                            mergeProgress && mergeProgress.total > 0
                              ? Math.round((mergeProgress.done / mergeProgress.total) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <p className="field-hint" style={{ margin: 0 }}>
                      The work runs in a background thread. You can cancel at any time.
                    </p>
                  </div>
                ) : (
                  <div className="stack-sm">
                    <button
                      type="button"
                      className="btn btn-primary btn-lg btn-block"
                      ref={generateButton}
                      onClick={handleGenerate}
                      disabled={checking || !preflight?.canMerge}
                      title={blocking ? `${blocking.title}. ${blocking.detail}` : undefined}
                    >
                      <Icon name="spark" size={16} />
                      {!preflight
                        ? 'Checking the template…'
                        : blocking
                          ? `Cannot merge: ${blocking.title}`
                          : preflight.status === 'warn'
                            ? `Merge anyway (${warnCount} warning${warnCount === 1 ? '' : 's'})`
                            : `Generate ${preflight.rowCount} document${
                                preflight.rowCount === 1 ? '' : 's'
                              }`}
                    </button>
                    {blockedReason && (
                      <p
                        role="alert"
                        className="field-hint"
                        style={{ margin: 0, color: 'var(--danger)' }}
                      >
                        {blockedReason}
                      </p>
                    )}
                    {preflight?.status === 'warn' && (
                      <p className="field-hint" style={{ margin: 0 }}>
                        The warnings are written to the merge report, so you can check the batch
                        afterwards.
                      </p>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-block"
                      onClick={() => setStep(2)}
                    >
                      <Icon name="arrow-left" size={15} />
                      Back to data
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ---------------------------------------------- Step 4 */}
            {step === 4 && (
              <div>
                <div className="card-head">
                  <div>
                    <h1 className="section-title" ref={stepHeadingRef} tabIndex={-1}>
                      Your documents
                    </h1>
                    <p className="section-sub">
                      {docs.length} document{docs.length === 1 ? '' : 's'} ready
                      {mergeReport
                        ? mergeReport.summary.documentsWithIssues > 0
                          ? ` · ${mergeReport.summary.documentsWithIssues} with issues`
                          : ' · no issues found'
                        : ''}
                    </p>
                  </div>
                  <span className={`status-pill ${issueDocs === 0 ? 'status-ok' : 'status-warn'}`}>
                    {issueDocs === 0 ? 'Clean batch' : `${issueDocs} to check`}
                  </span>
                </div>

                <div className="stat-grid" style={{ marginBottom: 18 }}>
                  <div className="stat">
                    <p className="stat-value">{docs.length}</p>
                    <p className="stat-label">Documents</p>
                  </div>
                  <div className="stat">
                    <p className="stat-value">{issueDocs}</p>
                    <p className="stat-label">With issues</p>
                  </div>
                  <div className="stat">
                    <p className="stat-value">
                      {mergeReport ? mergeReport.summary.valuesChecked : '—'}
                    </p>
                    <p className="stat-label">Values checked</p>
                  </div>
                  <div className="stat">
                    <p className="stat-value">{formatBytes(totalBytes)}</p>
                    <p className="stat-label">Batch size</p>
                  </div>
                  <div className="stat">
                    <p className="stat-value">{mergeReport ? 'Yes' : '—'}</p>
                    <p className="stat-label">Merge report</p>
                  </div>
                </div>

                <div className="btn-group" style={{ marginBottom: 18 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={downloadAsZip}
                    disabled={isDownloading}
                    style={{ flex: 1 }}
                  >
                    <Icon name="archive" size={16} />
                    {isDownloading ? 'Creating ZIP…' : 'Download all (.zip)'}
                  </button>
                  {mergeReport && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-lg"
                      onClick={downloadReport}
                      style={{ flex: 1 }}
                    >
                      <Icon name="download" size={16} />
                      Report (.json)
                    </button>
                  )}
                </div>

                <div className="search" style={{ marginBottom: 10 }}>
                  <Icon name="search" size={15} />
                  <input
                    type="search"
                    value={resultSearch}
                    onChange={(e) => setResultSearch(e.target.value)}
                    placeholder="Search by file name or text"
                    aria-label="Search documents"
                    className="field"
                  />
                  {resultSearch && (
                    <button
                      type="button"
                      className="search-clear"
                      onClick={() => setResultSearch('')}
                      aria-label="Clear search"
                    >
                      <Icon name="x" size={11} />
                    </button>
                  )}
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-2"
                  style={{ marginBottom: 14 }}
                >
                  <MaskValuesToggle masked={maskValues} onChange={setMaskValues} />
                  {maskValues && (
                    <span className="field-hint" role="status" style={{ margin: 0 }}>
                      Values are hidden in this preview. Download files keep their values.
                    </span>
                  )}
                </div>

                {searchTerm && (
                  <p className="field-hint" style={{ margin: '0 0 12px' }}>
                    {visibleDocs.length} of {docs.length} documents match.
                  </p>
                )}

                <div className="stack-sm" style={{ maxHeight: 420, overflowY: 'auto', padding: 2 }}>
                  {visibleDocs.length === 0 && (
                    <div className="empty">
                      <Icon name="search" size={20} />
                      <span className="empty-title">No document matches</span>
                      <span>Clear the box to see every document.</span>
                    </div>
                  )}

                  {visibleDocs.map((d) => (
                    <div key={d.fileName} className="doc-row">
                      <div className="doc-head">
                        <span className="doc-index">{String(d.rowNumber).padStart(2, '0')}</span>
                        <div className="min-w-0 flex-1">
                          <p className="doc-name">{d.fileName}</p>
                          <p className="list-meta">{formatRowPreview(d.rowValues, maskValues)}</p>
                          {d.issues.length > 0 && (
                            <div className="chips" style={{ marginTop: 6 }}>
                              {d.issues.map((issue, n) => (
                                <span
                                  key={`${issue.code}-${issue.placeholder ?? ''}-${n}`}
                                  className="chip chip-warn"
                                >
                                  <Icon name="alert" size={10} />
                                  {issueText(issue)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div
                          className="doc-actions flex items-center gap-2"
                          style={{ flex: 'none' }}
                        >
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              setOpenPreview(openPreview === d.fileName ? null : d.fileName)
                            }
                            aria-expanded={openPreview === d.fileName}
                            aria-controls={`doc-text-${d.rowNumber}`}
                          >
                            {openPreview === d.fileName ? 'Hide text' : 'Show text'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => downloadBytes(d.bytes, d.fileName)}
                          >
                            <Icon name="download" size={13} />
                            Download
                          </button>
                        </div>
                      </div>
                      {openPreview === d.fileName && (
                        <>
                          {/* The text box scrolls, so it needs a tab stop for keyboards. */}
                          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                          <pre className="doc-text" id={`doc-text-${d.rowNumber}`} tabIndex={0}>
                            {maskDocumentText(d.text, maskValues) ||
                              'This document has no text in the body.'}
                          </pre>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <div
                  className="card-actions flex flex-wrap items-center justify-between gap-3"
                  style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--border)' }}
                >
                  <p className="field-hint" style={{ margin: 0 }}>
                    Files are made on this device. Nothing is uploaded.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setStep(1);
                      setPreview(null);
                      setCheckedRevision(null);
                      setTemplateId(null);
                      setDataFileId(null);
                      setDocs([]);
                      setPreflight(null);
                      setMergeReport(null);
                      setResultSearch('');
                      setOpenPreview(null);
                    }}
                  >
                    Start over
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {showChecklist && (
          <section className="container checklist-section" aria-labelledby="checklist-title">
            <div className="card checklist-card reveal">
              <div className="checklist-head">
                <div>
                  <p className="checklist-kicker">First time here?</p>
                  <h2 id="checklist-title" className="checklist-title">
                    Make your first letter in four steps
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm checklist-hide"
                  onClick={dismissChecklist}
                >
                  Hide list
                </button>
              </div>
              <ol className="checklist">
                {checklist.map((item, index) => (
                  <li key={item.id} className="checklist-item" data-done={item.done}>
                    <span className="checklist-mark" aria-hidden="true">
                      {item.done ? <Icon name="check" size={11} /> : index + 1}
                    </span>
                    <div className="checklist-copy">
                      <p className="checklist-label">
                        <span className="sr-only">{item.done ? 'Done: ' : 'To do: '}</span>
                        {item.title}
                      </p>
                      <p className="checklist-detail">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        <div className="container">
          <div className="shortcuts">
            <span className="flex items-center gap-1.5">
              <span className="kbd">Ctrl</span>
              <span className="kbd">1</span>
              <span className="kbd">2</span>
              <span className="kbd">3</span>
              <span>switch step</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="kbd">Ctrl</span>
              <span className="kbd">G</span>
              <span>guide</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="kbd">Ctrl</span>
              <span className="kbd">D</span>
              <span>theme</span>
            </span>
          </div>
          <p style={{ margin: 0 }}>
            LegalMerge · v{APP_VERSION} · Files stay in your browser · Created by Tarun Agarwal
          </p>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 8,
              marginTop: 8,
              flexWrap: 'wrap',
            }}
          >
            <button type="button" className="nav-link" onClick={() => onNavigate('privacy')}>
              Privacy
            </button>
            <a
              className="nav-link"
              href={issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              Report a problem
            </a>
          </div>
        </div>
      </footer>

      {editingTemplateId && (
        <Dialog titleId="edit-title" onClose={closeEditDialog}>
          <h2 id="edit-title" className="dialog-title">
            Edit template
          </h2>
          <p className="dialog-text">
            Change the name, the placeholder note or the data rules. Data rules check the rows
            before each merge and run no code.
          </p>
          <div className="stack-sm" style={{ marginBottom: 20 }}>
            <label className="label" htmlFor="edit-name">
              Template name
            </label>
            <input
              id="edit-name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="field"
              placeholder="Engagement letter"
            />
            <label className="label" htmlFor="edit-placeholders">
              Placeholders
            </label>
            <input
              id="edit-placeholders"
              type="text"
              value={editPlaceholders}
              onChange={(e) => setEditPlaceholders(e.target.value)}
              className="field"
              placeholder="ClientName, CaseNumber"
            />
            <label className="label" htmlFor="edit-rules">
              Data rules (JSON, optional)
            </label>
            <textarea
              id="edit-rules"
              value={editRules}
              onChange={(e) => setEditRules(e.target.value)}
              className="field field-mono"
              rows={4}
              spellCheck={false}
              placeholder='[{"kind": "required", "column": "ClientName", "level": "block"}]'
            />
            <p className="field-hint">
              Leave empty for no rules. Kinds: required, date, number, unique and pattern.
            </p>
            {editRulesError && (
              <div role="alert" className="notice notice-danger">
                <Icon name="alert" size={15} />
                <p>{editRulesError}</p>
              </div>
            )}
          </div>
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={closeEditDialog}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleSaveEdit}
              disabled={!editName.trim()}
            >
              Save changes
            </button>
          </div>
        </Dialog>
      )}

      {packPreview && (
        <Dialog titleId="pack-preview-title" onClose={closePackPreview}>
          <h2 id="pack-preview-title" className="dialog-title">
            Review template pack
          </h2>
          <p className="dialog-text">
            Check the pack details before you save this template to this browser.
          </p>
          <div className="stack-sm" style={{ marginBottom: 18 }}>
            <p className="check-title">{packPreview.manifest.name}</p>
            <p className="check-detail">
              Version {packPreview.manifest.version} · {formatBytes(packPreview.template.length)}
            </p>
            <p className="check-detail">Licence: {packPreview.manifest.licence}</p>
            <p className="check-detail">Author: {packPreview.manifest.author}</p>
            <p className="check-detail">Tests run: {packPreview.manifest.testsRun}</p>
            {packPreview.manifest.rules && packPreview.manifest.rules.length > 0 && (
              <div>
                <p className="label">Data rules</p>
                <ul className="check-list">
                  {packPreview.manifest.rules.map((rule, index) => (
                    <li key={`${rule.kind}-${rule.column}-${index}`} className="check-row">
                      <p className="check-title">
                        {describeRule(rule)} · {rule.level}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="chips">
              {packPreview.detectedPlaceholders.slice(0, 12).map((name) => (
                <span key={name} className="chip chip-mono">
                  {`{{${name}}}`}
                </span>
              ))}
              {packPreview.detectedPlaceholders.length > 12 && (
                <span className="chip">+{packPreview.detectedPlaceholders.length - 12}</span>
              )}
            </div>
            {packPreview.sample && (
              <p className="check-detail">
                sample.csv: {packPreview.sample.rowCount} row
                {packPreview.sample.rowCount === 1 ? '' : 's'} · {packPreview.sample.columns.length}{' '}
                column{packPreview.sample.columns.length === 1 ? '' : 's'} (for reference, not
                saved)
              </p>
            )}
            {packPreview.readme && (
              <pre
                className="check-detail"
                style={{
                  whiteSpace: 'pre-wrap',
                  maxHeight: 140,
                  overflow: 'auto',
                  margin: '4px 0 0',
                }}
              >
                {packPreview.readme}
              </pre>
            )}
          </div>
          {packPreviewError && (
            <div role="alert" className="notice notice-warn" style={{ marginBottom: 16 }}>
              <Icon name="alert" size={15} />
              <p>{packPreviewError}</p>
            </div>
          )}
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={closePackPreview}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleSavePack}
            >
              Save template
            </button>
          </div>
        </Dialog>
      )}

      {packExportTemplate && (
        <Dialog titleId="pack-export-title" onClose={closePackExport}>
          <h2 id="pack-export-title" className="dialog-title">
            Export template pack
          </h2>
          <p className="dialog-text">
            The ZIP holds template.docx, pack.json and README.md. It holds no data or saved values.
          </p>
          <div className="stack-sm" style={{ marginBottom: 20 }}>
            <label className="label" htmlFor="pack-name">
              Pack name
            </label>
            <input
              id="pack-name"
              type="text"
              value={packExportFields.name}
              onChange={(e) => setPackExportFields({ ...packExportFields, name: e.target.value })}
              className="field"
              placeholder="Engagement letter"
            />
            <label className="label" htmlFor="pack-version">
              Version
            </label>
            <input
              id="pack-version"
              type="text"
              value={packExportFields.version}
              onChange={(e) =>
                setPackExportFields({ ...packExportFields, version: e.target.value })
              }
              className="field"
              placeholder="1.0.0"
            />
            <label className="label" htmlFor="pack-licence">
              Licence
            </label>
            <input
              id="pack-licence"
              type="text"
              value={packExportFields.licence}
              onChange={(e) =>
                setPackExportFields({ ...packExportFields, licence: e.target.value })
              }
              className="field"
              placeholder="All rights reserved"
            />
            <label className="label" htmlFor="pack-author">
              Author
            </label>
            <input
              id="pack-author"
              type="text"
              value={packExportFields.author}
              onChange={(e) => setPackExportFields({ ...packExportFields, author: e.target.value })}
              className="field"
              placeholder="Your name"
            />
            <label className="label" htmlFor="pack-tests">
              Tests run
            </label>
            <input
              id="pack-tests"
              type="text"
              value={packExportFields.testsRun}
              onChange={(e) =>
                setPackExportFields({ ...packExportFields, testsRun: e.target.value })
              }
              className="field"
              placeholder="Merged 3 rows with no issues"
            />
          </div>
          {packExportError && (
            <div role="alert" className="notice notice-warn" style={{ marginBottom: 16 }}>
              <Icon name="alert" size={15} />
              <p>{packExportError}</p>
            </div>
          )}
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={closePackExport}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleExportPack}
              disabled={
                isExportingPack ||
                !packExportFields.name.trim() ||
                !packExportFields.version.trim() ||
                !packExportFields.licence.trim() ||
                !packExportFields.author.trim() ||
                !packExportFields.testsRun.trim()
              }
            >
              {isExportingPack ? 'Building pack…' : 'Download pack'}
            </button>
          </div>
        </Dialog>
      )}

      {pendingDelete && (
        <Dialog titleId="delete-title" onClose={() => setPendingDelete(null)}>
          <h2 id="delete-title" className="dialog-title">
            Delete this {pendingDelete.kind === 'template' ? 'template' : 'data file'}?
          </h2>
          <p className="dialog-text">
            “{pendingDelete.name}” is removed from this browser. You can undo for 5 seconds.
          </p>
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={() => setPendingDelete(null)}
            >
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ flex: 1 }}
              onClick={confirmDelete}
            >
              Delete
            </button>
          </div>
        </Dialog>
      )}

      {settingsOpen && (
        <Dialog titleId="settings-title" onClose={closeSettings}>
          <div className="flex items-start justify-between gap-3">
            <h2 id="settings-title" className="dialog-title">
              Settings
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={closeSettings}
              aria-label="Close settings"
            >
              <Icon name="x" size={15} />
            </button>
          </div>
          <p className="dialog-text" style={{ marginBottom: 18 }}>
            Everything stays on this device. These settings only change how this browser keeps your
            files.
          </p>

          <div
            className="flex items-start justify-between gap-4"
            style={{ paddingBottom: 18, borderBottom: '1px solid var(--border)' }}
          >
            <div>
              <p className="check-title">Session only</p>
              <p className="check-detail" style={{ marginTop: 2 }}>
                New saves and edits stay in this tab until reload. Saved files remain visible.
                Delete and Undo also apply to their saved copies.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={sessionOnly}
              aria-label="Session only"
              className="switch"
              onClick={() => toggleSessionOnly(!sessionOnly)}
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div style={{ paddingTop: 18, borderTop: '1px solid var(--border)', marginTop: 18 }}>
            <p className="check-title">Support</p>
            <p className="check-detail" style={{ margin: '2px 0 12px' }}>
              Version {APP_VERSION}. The diagnostics file holds the app version, your browser name
              and the last 50 app events. It holds no file content.
            </p>
            <div className="btn-group">
              <a
                className="btn btn-secondary"
                href={issueUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                Report a problem
              </a>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={downloadDiagnostics}
              >
                <Icon name="download" size={14} />
                Download diagnostics
              </button>
            </div>
          </div>

          <div style={{ paddingTop: 18, borderTop: '1px solid var(--border)', marginTop: 18 }}>
            <p className="check-title">Delete all data</p>
            <p className="check-detail" style={{ margin: '2px 0 12px' }}>
              Remove every saved template and data file from this browser. This cannot be undone.
            </p>
            {confirmDeleteAll ? (
              <div className="btn-group">
                <button
                  ref={confirmDeleteRef}
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  onClick={cancelDeleteConfirm}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ flex: 1 }}
                  onClick={deleteAllData}
                >
                  Delete everything
                </button>
              </div>
            ) : (
              <button
                ref={deleteAllButtonRef}
                type="button"
                className="btn btn-danger-soft btn-block"
                onClick={showDeleteConfirm}
              >
                <Icon name="trash" size={14} />
                Delete all data
              </button>
            )}
          </div>
        </Dialog>
      )}

      {undoToast && (
        <div role="status" aria-live="polite" className="toast">
          <span>{undoToast}</span>
          <button type="button" className="btn btn-sm btn-accent" onClick={undoDelete}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
