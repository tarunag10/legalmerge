import { useState, useEffect, useCallback, useRef } from 'react';
import JSZip from 'jszip';
import { toUserMessage } from './lib/errors';
import { detectPlaceholders } from './lib/docx/validate';
import type { MergeIssue } from './lib/docx/merge';
import { DEFAULT_FILE_NAME_PATTERN, MergeCancelled } from './lib/merge/engine';
import { startMerge } from './lib/merge/client';
import { REPORT_FILE_NAME, type MergeReport } from './lib/merge/report';
import { buildPreflight, type PreflightReport } from './lib/merge/preflight';
import { parseDataFile } from './lib/data/file';
import {
  clearAllSaved,
  createDataFile,
  deleteDataFile,
  deleteTemplate,
  listDataFiles,
  listTemplates,
  putDataFile,
  putTemplate,
  readDataFile,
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
import { UndoSlot } from './lib/storage/undo';

// Types
interface GeneratedDoc {
  fileName: string;
  bytes: Uint8Array;
  /** Row number in the data file, starting at 1. */
  rowNumber: number;
  /** Short summary of the row values. */
  rowPreview: string;
  /** Readable text of the merged document, for the preview. */
  text: string;
  issues: MergeIssue[];
}

type PendingDelete = { kind: 'template' | 'dataFile'; id: string; name: string };

type DeletedRecord =
  | { kind: 'template'; record: StoredTemplate; persisted: boolean }
  | { kind: 'dataFile'; record: StoredDataFile; persisted: boolean };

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

export default function App({ onNavigate, darkMode, onToggleDarkMode }: { onNavigate: (page: 'home' | 'guide') => void; darkMode?: boolean; onToggleDarkMode?: () => void }) {
  // State
  const [step, setStep] = useState(1);
  const [templates, setTemplates] = useState<StoredTemplate[]>([]);
  const [dataFiles, setDataFiles] = useState<StoredDataFile[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [dataFileId, setDataFileId] = useState<string | null>(null);
  const [docs, setDocs] = useState<GeneratedDoc[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<{ columns: string[]; rows: Record<string, string>[] } | null>(null);
  const [placeholders, setPlaceholders] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [mergeProgress, setMergeProgress] = useState<{ done: number; total: number } | null>(null);
  const [mergeReport, setMergeReport] = useState<MergeReport | null>(null);
  const cancelMergeRef = useRef<(() => void) | null>(null);
  const [detectedPlaceholders, setDetectedPlaceholders] = useState<string[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [templateDragging, setTemplateDragging] = useState(false);
  const [dataDragging, setDataDragging] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPlaceholders, setEditPlaceholders] = useState('');
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [resultSearch, setResultSearch] = useState('');
  const [openPreview, setOpenPreview] = useState<string | null>(null);
  const [templateIds, setTemplateIds] = useState<string[]>([]);
  const [templateSearch, setTemplateSearch] = useState('');
  const [dataSearch, setDataSearch] = useState('');
  const [fileNamePattern, setFileNamePattern] = useState('{{Name}}_{{Index}}');
  const [sessionOnly, setSessionOnlyState] = useState(() => isSessionOnly());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [undoToast, setUndoToast] = useState<string | null>(null);
  const undos = useRef<UndoSlot<DeletedRecord> | null>(null);
  if (!undos.current) undos.current = new UndoSlot(() => setUndoToast(null));
  const isDarkMode = darkMode ?? false;

  // Load saved work on mount. Templates and data files both live in IndexedDB.
  useEffect(() => {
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
          setTemplates(savedTemplates);
          setDataFiles(savedDataFiles);
        }
      } catch (error) {
        if (alive) setStorageError(toUserMessage(error));
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  // Preflight check for step 3. It reads the template and the rows again, so the
  // report always matches what the merge will do.
  useEffect(() => {
    if (step !== 3) return;
    const template = templates.find(t => t.id === templateId);
    const dataFile = dataFiles.find(f => f.id === dataFileId);
    if (!template || !dataFile) return;

    let alive = true;
    setPreflight(null);
    setPreflightError(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const bytes = new Uint8Array(await template.bytes.arrayBuffer());
          const rows = (await readDataFile(dataFile.id)) ??
            (JSON.parse(await dataFile.rows.text()) as Record<string, string>[]);
          const report = await buildPreflight(bytes, {
            columns: dataFile.columns,
            rows,
            fileNamePattern: fileNamePattern.trim() || DEFAULT_FILE_NAME_PATTERN,
          });
          if (alive) setPreflight(report);
        } catch (error) {
          if (alive) setPreflightError(toUserMessage(error));
        }
      })();
    }, 200);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [step, templateId, dataFileId, templates, dataFiles, fileNamePattern]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // A dialog is open, so the page shortcuts stay out of the way.
      if (pendingDelete || settingsOpen) return;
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
            onToggleDarkMode?.();
            break;
          case 'Enter':
            e.preventDefault();
            if (templateId && dataFileId && step === 3) {
              handleGenerate();
            }
            break;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [templateId, dataFileId, step, onNavigate, onToggleDarkMode, pendingDelete, settingsOpen]);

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

  const handleTemplateDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setTemplateDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) await loadTemplateFile(f);
  }, [loadTemplateFile]);

  const loadDataFile = useCallback(async (f: File) => {
    setMergeError(null);
    try {
      setParsedData(await parseDataFile(f));
    } catch (error) {
      setParsedData(null);
      setMergeError(toUserMessage(error));
    }
  }, []);

  const handleDataDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setDataDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) await loadDataFile(f);
  }, [loadDataFile]);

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
      placeholderNames: placeholders.split(',').map(p => p.trim()).filter(p => p),
      createdAt: Date.now(),
      size: file.size,
      bytes: file,
    };

    if (!sessionOnly) {
      try {
        await putTemplate(newTemplate);
      } catch (error) {
        setStorageError(toUserMessage(error));
        return;
      }
    }

    setTemplates([newTemplate, ...templates]);
    setFile(null);
    setTemplateName('');
    setPlaceholders('');
    setDetectedPlaceholders([]);
  };

  const handleEditTemplate = (id: string) => {
    const template = templates.find(t => t.id === id);
    if (!template) return;
    setEditingTemplateId(id);
    setEditName(template.name);
    setEditPlaceholders(template.placeholderNames.join(', '));
  };

  const handleSaveEdit = async () => {
    if (!editingTemplateId || !editName.trim()) return;
    const existing = templates.find(t => t.id === editingTemplateId);
    if (!existing) return;

    const updated: StoredTemplate = {
      ...existing,
      name: editName,
      placeholderNames: editPlaceholders.split(',').map(p => p.trim()).filter(p => p),
    };

    if (!sessionOnly) {
      try {
        await putTemplate(updated);
      } catch (error) {
        setStorageError(toUserMessage(error));
        return;
      }
    }

    setTemplates(templates.map(t => t.id === editingTemplateId ? updated : t));
    setEditingTemplateId(null);
    setEditName('');
    setEditPlaceholders('');
  };

  const requestDeleteTemplate = (id: string) => {
    const template = templates.find(t => t.id === id);
    if (template) setPendingDelete({ kind: 'template', id, name: template.name });
  };

  const requestDeleteDataFile = (id: string) => {
    const target = dataFiles.find(f => f.id === id);
    if (target) setPendingDelete({ kind: 'dataFile', id, name: target.name });
  };

  /** Delete after the confirm dialog. The item waits 5 seconds in the undo slot. */
  const confirmDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setPendingDelete(null);
    setStorageError(null);

    if (target.kind === 'template') {
      const record = templates.find(t => t.id === target.id);
      if (!record) return;
      if (!sessionOnly) {
        try {
          await deleteTemplate(record.id);
        } catch (error) {
          setStorageError(toUserMessage(error));
          return;
        }
      }
      setTemplates(prev => prev.filter(t => t.id !== record.id));
      if (templateId === record.id) setTemplateId(null);
      undos.current?.hold({ kind: 'template', record, persisted: !sessionOnly });
    } else {
      const record = dataFiles.find(f => f.id === target.id);
      if (!record) return;
      if (!sessionOnly) {
        try {
          await deleteDataFile(record.id);
        } catch (error) {
          setStorageError(toUserMessage(error));
          return;
        }
      }
      setDataFiles(prev => prev.filter(f => f.id !== record.id));
      if (dataFileId === record.id) setDataFileId(null);
      undos.current?.hold({ kind: 'dataFile', record, persisted: !sessionOnly });
    }

    setUndoToast(`Deleted "${target.name}".`);
  };

  const undoDelete = async () => {
    const held = undos.current?.take() ?? null;
    setUndoToast(null);
    if (!held) return;
    setStorageError(null);

    if (held.persisted) {
      try {
        if (held.kind === 'template') await putTemplate(held.record);
        else await putDataFile(held.record);
      } catch (error) {
        setStorageError(toUserMessage(error));
        return;
      }
    }

    if (held.kind === 'template') {
      const record = held.record;
      setTemplates(prev =>
        [record, ...prev.filter(t => t.id !== record.id)].sort((a, b) => b.createdAt - a.createdAt),
      );
    } else {
      const record = held.record;
      setDataFiles(prev =>
        [record, ...prev.filter(f => f.id !== record.id)].sort((a, b) => b.createdAt - a.createdAt),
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

    undos.current?.clear();
    setUndoToast(null);
    setTemplates([]);
    setDataFiles([]);
    setTemplateId(null);
    setDataFileId(null);
    setDocs([]);
    setPreflight(null);
    setMergeReport(null);
    setEditingTemplateId(null);
    setSettingsOpen(false);
    setConfirmDeleteAll(false);
    setStep(1);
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
      } catch (error) {
        // Keep the parsed rows on screen, so the user can try again or export them.
        setStorageError(toUserMessage(error));
        return;
      }
    }

    setDataFiles([newDataFile, ...dataFiles]);
    setParsedData(null);
  };

  const handleGenerate = async () => {
    const template = templates.find(t => t.id === templateId);
    const dataFile = dataFiles.find(f => f.id === dataFileId);
    if (!template || !dataFile) return;

    let templateBytes: Uint8Array;
    try {
      templateBytes = new Uint8Array(await template.bytes.arrayBuffer());
    } catch {
      setMergeError('The saved template could not be read. Upload it again.');
      return;
    }

    let rows: Record<string, string>[];
    try {
      // A session-only file is not in the database, so use the copy in memory.
      rows = (await readDataFile(dataFile.id)) ??
        (JSON.parse(await dataFile.rows.text()) as Record<string, string>[]);
    } catch (error) {
      setStorageError(toUserMessage(error));
      return;
    }
    if (rows.length === 0) {
      setMergeError('The saved data file has no rows. Upload it again.');
      return;
    }

    setMergeError(null);
    setMergeReport(null);
    setMergeProgress({ done: 0, total: rows.length });
    setIsGenerating(true);

    const run = startMerge(
      templateBytes,
      rows,
      {
        missing: 'keep',
        fileNamePattern: fileNamePattern.trim() || DEFAULT_FILE_NAME_PATTERN,
      },
      {
        templateFileName: template.originalName,
        datasetFileName: dataFile.name,
        generatedAt: new Date().toISOString(),
      },
      {
        onProgress: (progress) => setMergeProgress({ done: progress.done, total: progress.total }),
      },
    );
    cancelMergeRef.current = run.cancel;

    try {
      const result = await run.promise;

      setDocs(result.outputs.map((output, i) => ({
        fileName: output.fileName,
        bytes: output.bytes,
        text: output.text,
        issues: output.issues,
        rowNumber: i + 1,
        rowPreview: Object.entries(rows[i] ?? {})
          .map(([key, value]) => `${key}: ${value}`)
          .join(' | '),
      })));
      setResultSearch('');
      setOpenPreview(null);
      setMergeReport(result.report);
      setStep(4);
    } catch (error) {
      if (error instanceof MergeCancelled) {
        setMergeError('The merge was cancelled. No files were made.');
      } else {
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

  const searchTerm = resultSearch.trim().toLowerCase();
  const visibleDocs = searchTerm
    ? docs.filter(d => `${d.fileName} ${d.rowPreview} ${d.text}`.toLowerCase().includes(searchTerm))
    : docs;
  const warnCount = preflight?.checks.filter(check => check.status === 'warn').length ?? 0;

  const downloadAsZip = async () => {
    setIsDownloading(true);
    try {
      const zip = new JSZip();
      docs.forEach(d => {
        zip.file(d.fileName, new Uint8Array(d.bytes));
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'documents.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7]">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-200/50">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-gray-900 to-gray-700 rounded-xl flex items-center justify-center shadow-lg">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <span className="text-lg font-semibold text-gray-900">LegalMerge</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl hover:bg-gray-100 transition-colors"
              title="Settings"
              aria-label="Settings"
            >
              <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
            <button
              onClick={onToggleDarkMode}
              className="p-2 rounded-xl hover:bg-gray-100 transition-colors"
              title={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDarkMode ? (
                <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
            <button
              onClick={() => onNavigate('guide')}
              className="text-sm text-gray-500 hover:text-gray-900 transition-colors font-medium"
            >
              How to Use
            </button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-8">
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-semibold text-gray-900 text-center mb-3">
          Generate documents with<br /><span className="text-gray-400">effortless precision</span>
        </h1>
        <p className="text-sm sm:text-lg text-gray-500 text-center max-w-2xl mx-auto">
          Transform your Word templates and Excel data into polished, personalized documents in seconds.
        </p>
      </div>

      {/* Progress */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 mb-8 sm:mb-12">
        <div className="flex items-center justify-between">
          {[1, 2, 3, 4].map((s) => (
            <div key={s} className="flex items-center">
              <button
                onClick={() => {
                  if (s < step || (s === 2 && templateId) || (s === 3 && templateId && dataFileId)) {
                    setStep(s);
                  }
                }}
                className={`w-10 h-10 rounded-2xl flex items-center justify-center text-sm font-medium transition-all duration-300 ${
                  step === s ? 'bg-gray-900 text-white shadow-xl scale-110' :
                  step > s ? 'bg-gray-200 text-gray-900' : 'bg-gray-100 text-gray-400'
                }`}
              >
                {step > s ? '\u2713' : s}
              </button>
              {s < 4 && <div className={`w-16 h-0.5 mx-2 rounded-full transition-colors ${step > s ? 'bg-gray-900' : 'bg-gray-200'}`} />}
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-3">
          {['Template', 'Data', 'Generate', 'Download'].map((l, i) => (
            <span key={l} className={`text-xs font-medium ${step === i + 1 ? 'text-gray-900' : 'text-gray-400'}`}>{l}</span>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-6 pb-20">
        <div className="bg-white rounded-3xl shadow-[0_2px_20px_-4px_rgba(0,0,0,0.08)] p-8 md:p-12">

          {sessionOnly && (
            <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Session only is on. Saved files stay in this tab and are gone after a reload.
            </div>
          )}

          {mergeError && (
            <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {mergeError}
            </div>
          )}

          {storageError && (
            <div role="alert" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              {storageError}
            </div>
          )}

          {/* Step 1: Template */}
          {step === 1 && (
            <div className="animate-fadeIn">
              <div className="flex items-center gap-3 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-gray-900">Upload your template</h2>
                  <p className="text-gray-500">Start with your Word document</p>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div 
                    className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all duration-300 ${
                      templateDragging 
                        ? 'border-gray-900 bg-gray-50 scale-105' 
                        : 'border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                    }`}
                    onDragOver={handleDragOver}
                    onDragEnter={(e) => handleDragEnter(e, 'template')}
                    onDragLeave={(e) => handleDragLeave(e, 'template')}
                    onDrop={handleTemplateDrop}
                  >
                    <input type="file" accept=".docx" onChange={handleFileSelect} className="hidden" id="docx" />
                    <label htmlFor="docx" className="cursor-pointer">
                      <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
                        </svg>
                      </div>
                      <p className="font-medium text-gray-700">{file ? file.name : 'Click or drag to upload'}</p>
                      <p className="text-sm text-gray-400 mt-1">.docx files supported</p>
                    </label>
                  </div>

                  {file && (
                    <div className="bg-gray-50 rounded-2xl p-6 space-y-4 animate-slideUp">
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-gray-700 truncate">{file.name}</p>
                        <button
                          onClick={() => { setFile(null); setTemplateName(''); setPlaceholders(''); setDetectedPlaceholders([]); }}
                          className="text-sm text-gray-400 hover:text-red-500"
                        >
                          Clear
                        </button>
                      </div>
                      <input
                        type="text"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder="Template name"
                        className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                      />
                      <div>
                        <input
                          type="text"
                          value={placeholders}
                          onChange={(e) => setPlaceholders(e.target.value)}
                          placeholder="Placeholders: name, address, date"
                          className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                        />
                        {detectedPlaceholders.length > 0 && (
                          <p className="text-xs text-emerald-600 mt-2 flex items-center gap-1">
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            {isDetecting ? 'Detecting...' : `${detectedPlaceholders.length} placeholders auto-detected`}
                          </p>
                        )}
                      </div>
                      <p className="text-xs text-gray-400">Use {'{{placeholder}}'} in your document</p>
                      <button
                        onClick={handleSaveTemplate}
                        disabled={!templateName.trim()}
                        className="w-full py-3 bg-gray-900 text-white rounded-xl font-medium hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                      >
                        Save Template
                      </button>
                    </div>
                  )}
                </div>

<div>
                  <h3 className="font-medium text-gray-900 mb-4">Saved Templates</h3>
                  {templates.length === 0 ? (
                    <div className="text-center py-12 text-gray-400 bg-gray-50 rounded-2xl">
                      <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p>No templates yet</p>
                      <p className="text-sm mt-1">Upload your first template</p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-80 overflow-y-auto">
                      {templates.map((t) => (
                        <div
                          key={t.id}
                          onClick={() => setTemplateId(t.id)}
                          className={`p-4 rounded-2xl cursor-pointer transition-all duration-200 ${
                            templateId === t.id ? 'bg-gray-900 text-white shadow-xl' : 'bg-gray-50 hover:bg-gray-100'
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="font-medium">{t.name}</p>
                              <p className={`text-sm ${templateId === t.id ? 'text-gray-400' : 'text-gray-500'}`}>
                                {t.placeholderNames.join(', ') || 'No placeholders'}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={(e) => { e.stopPropagation(); handleExportTemplate(t); }}
                                className={`text-sm ${templateId === t.id ? 'text-gray-500 hover:text-gray-300' : 'text-gray-400 hover:text-blue-500'}`}
                              >
                                Export
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); handleEditTemplate(t.id); }}
                                className={`text-sm ${templateId === t.id ? 'text-gray-500 hover:text-gray-300' : 'text-gray-400 hover:text-blue-500'}`}
                              >
                                Edit
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); requestDeleteTemplate(t.id); }}
                                className={`text-sm ${templateId === t.id ? 'text-gray-500 hover:text-gray-300' : 'text-gray-400 hover:text-red-500'}`}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {editingTemplateId && (
                  <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-3xl p-6 w-full max-w-md animate-slideUp">
                      <h3 className="text-xl font-semibold text-gray-900 mb-4">Edit Template</h3>
                      <div className="space-y-4">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Template name"
                          className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                        />
                        <input
                          type="text"
                          value={editPlaceholders}
                          onChange={(e) => setEditPlaceholders(e.target.value)}
                          placeholder="Placeholders: name, address, date"
                          className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                        />
                        <div className="flex gap-3">
                          <button
                            onClick={() => setEditingTemplateId(null)}
                            className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-all"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={handleSaveEdit}
                            disabled={!editName.trim()}
                            className="flex-1 py-3 bg-gray-900 text-white rounded-xl font-medium hover:bg-gray-800 disabled:opacity-50 transition-all"
                          >
                            Save Changes
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {templateId && (
                <button
                  onClick={() => setStep(2)}
                  className="mt-8 w-full py-4 bg-gray-900 text-white rounded-2xl font-medium hover:bg-gray-800 transition-all hover:scale-[1.01] shadow-lg"
                >
                  Continue
                </button>
              )}
            </div>
          )}

          {/* Step 2: Data */}
          {step === 2 && (
            <div className="animate-fadeIn">
              <div className="flex items-center gap-3 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-gray-900">Add your data</h2>
                  <p className="text-gray-500">Upload CSV or Excel data</p>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div 
                    className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all duration-300 ${
                      dataDragging 
                        ? 'border-gray-900 bg-gray-50 scale-105' 
                        : 'border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                    }`}
                    onDragOver={handleDragOver}
                    onDragEnter={(e) => handleDragEnter(e, 'data')}
                    onDragLeave={(e) => handleDragLeave(e, 'data')}
                    onDrop={handleDataDrop}
                  >
                    <input type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={handleFileUpload} className="hidden" id="csv" />
                    <label htmlFor="csv" className="cursor-pointer">
                      <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <p className="font-medium text-gray-700">Click or drag to upload</p>
                      <p className="text-sm text-gray-400 mt-1">.csv, .tsv, .txt, .xlsx supported</p>
                    </label>
                  </div>

                  {parsedData && (
                    <div className="bg-gray-50 rounded-2xl p-6 animate-slideUp">
                      <p className="font-medium text-gray-700 mb-3">{parsedData.rows.length} rows &bull; {parsedData.columns.length} columns</p>
                      <div className="flex flex-wrap gap-2 mb-4">
                        {parsedData.columns.map((c, i) => (
                          <span key={i} className="px-3 py-1 bg-white rounded-full text-xs font-medium text-gray-600">{c}</span>
                        ))}
                      </div>
                      <button
                        onClick={handleSaveData}
                        className="w-full py-3 bg-gray-900 text-white rounded-xl font-medium hover:bg-gray-800 transition-all"
                      >
                        Save Data
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="font-medium text-gray-900 mb-4">Saved Data Files</h3>
                  {dataFiles.length === 0 ? (
                    <div className="text-center py-12 text-gray-400 bg-gray-50 rounded-2xl">
                      <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p>No data files yet</p>
                      <p className="text-sm mt-1">Upload your first data file</p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-80 overflow-y-auto">
                      {dataFiles.map((f) => (
                        <div
                          key={f.id}
                          onClick={() => setDataFileId(f.id)}
                          className={`p-4 rounded-2xl cursor-pointer transition-all duration-200 ${
                            dataFileId === f.id ? 'bg-gray-900 text-white shadow-xl' : 'bg-gray-50 hover:bg-gray-100'
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="font-medium">{f.name}</p>
                              <p className={`text-sm ${dataFileId === f.id ? 'text-gray-400' : 'text-gray-500'}`}>
                                {f.rowCount} rows &bull; {f.columns.slice(0, 3).join(', ')}{f.columns.length > 3 ? '...' : ''}
                              </p>
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); requestDeleteDataFile(f.id); }}
                              className={`text-sm ${dataFileId === f.id ? 'text-gray-500 hover:text-gray-300' : 'text-gray-400 hover:text-red-500'}`}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-4 mt-8">
                <button
                  onClick={() => setStep(1)}
                  className="flex-1 py-4 bg-gray-100 text-gray-700 rounded-2xl font-medium hover:bg-gray-200 transition-all"
                >
                  Back
                </button>
                <button
                  onClick={() => setStep(3)}
                  disabled={!dataFileId}
                  className="flex-1 py-4 bg-gray-900 text-white rounded-2xl font-medium hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-[1.01] shadow-lg"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Generate */}
          {step === 3 && (
            <div className="animate-fadeIn">
              <div className="flex items-center gap-3 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-gray-900">Review & Generate</h2>
                  <p className="text-gray-500">Almost ready</p>
                </div>
              </div>

              <div className="bg-gray-50 rounded-2xl p-6 mb-6">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-white rounded-xl p-4">
                    <p className="text-sm text-gray-500 mb-1">Template</p>
                    <p className="font-semibold text-gray-900">{templates.find(t => t.id === templateId)?.name}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4">
                    <p className="text-sm text-gray-500 mb-1">Data Source</p>
                    <p className="font-semibold text-gray-900">{dataFiles.find(f => f.id === dataFileId)?.name}</p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 mb-6">
                <p className="text-sm text-gray-500 mb-2">Output filename pattern</p>
                <input
                  type="text"
                  value={fileNamePattern}
                  onChange={(e) => setFileNamePattern(e.target.value)}
                  placeholder="{{Name}}_{{Index}}"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {['{{Name}}', '{{ClientName}}', '{{CaseNumber}}', '{{Index}}', '{{RowNum}}'].map((tag) => (
                    <button
                      key={tag}
                      onClick={() => setFileNamePattern(fileNamePattern + tag)}
                      className="text-xs px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded-full text-gray-600 transition-colors"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  Use {'{{ColumnName}}'} to include data fields. {'{{Index}}'} or {'{{RowNum}}'} adds a number.
                </p>
              </div>

              {preflightError && (
                <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {preflightError}
                </div>
              )}

              {preflight ? (
                <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-gray-900">Preflight check</p>
                    <span
                      className={`text-xs font-medium px-2 py-1 rounded-full ${
                        preflight.status === 'ok'
                          ? 'bg-emerald-100 text-emerald-700'
                          : preflight.status === 'warn'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {preflight.status === 'ok' ? 'Ready' : preflight.status === 'warn' ? 'Warnings' : 'Cannot merge'}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {preflight.checks.map((check) => (
                      <li key={check.id} className="flex gap-2 text-sm">
                        <span
                          aria-hidden="true"
                          className={
                            check.status === 'ok'
                              ? 'text-emerald-500'
                              : check.status === 'warn'
                                ? 'text-amber-500'
                                : 'text-red-500'
                          }
                        >
                          &bull;
                        </span>
                        <span>
                          <span className="font-medium text-gray-900">{check.title}</span>{' '}
                          <span className="text-gray-600">{check.detail}</span>
                          {check.names && check.names.length > 0 && (
                            <span className="block text-xs text-gray-500 mt-0.5">{check.names.join(', ')}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                !preflightError && <p className="text-sm text-gray-500 mb-6">Checking the template...</p>
              )}

              {isGenerating ? (
                <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-gray-900" role="status" aria-live="polite">
                      {mergeProgress && mergeProgress.total > 0
                        ? `Making document ${mergeProgress.done} of ${mergeProgress.total}`
                        : 'Starting...'}
                    </p>
                    <button
                      onClick={() => cancelMergeRef.current?.()}
                      className="text-sm px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-100 transition-all"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gray-900 transition-all duration-300"
                      style={{
                        width: `${mergeProgress && mergeProgress.total > 0
                          ? Math.round((mergeProgress.done / mergeProgress.total) * 100)
                          : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    onClick={handleGenerate}
                    disabled={!preflight || preflight.status === 'block'}
                    className="w-full py-4 bg-gray-900 text-white rounded-2xl font-medium hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-[1.01] shadow-lg flex items-center justify-center gap-2"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    {!preflight
                      ? 'Checking the template...'
                      : preflight.status === 'block'
                        ? 'Fix the data to continue'
                        : preflight.status === 'warn'
                          ? `Merge anyway (${warnCount} ${warnCount === 1 ? 'warning' : 'warnings'})`
                          : `Generate ${preflight.rowCount} Documents`}
                  </button>
                  {preflight?.status === 'warn' && (
                    <p className="text-xs text-amber-700 text-center">
                      The warnings are written to the merge report, so you can check the batch afterwards.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 4: Results */}
          {step === 4 && (
            <div className="animate-fadeIn">
              <div className="flex items-center gap-3 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-gray-900">Your documents</h2>
                  <p className="text-gray-500">
                    {docs.length} ready to download
                    {mergeReport
                      ? mergeReport.summary.documentsWithIssues > 0
                        ? ` \u00b7 ${mergeReport.summary.documentsWithIssues} with issues`
                        : ' \u00b7 no issues found'
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 mb-6">
                <button
                  onClick={downloadAsZip}
                  disabled={isDownloading}
                  className="flex-1 py-3 bg-gray-900 text-white rounded-xl font-medium hover:bg-gray-800 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  {isDownloading ? 'Creating ZIP...' : 'Download All (.zip)'}
                </button>
                {mergeReport && (
                  <button
                    onClick={downloadReport}
                    className="flex-1 py-3 bg-white border border-gray-200 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-all"
                  >
                    Download report (.json)
                  </button>
                )}
              </div>

              <div className="mb-4">
                <input
                  type="search"
                  value={resultSearch}
                  onChange={(e) => setResultSearch(e.target.value)}
                  placeholder="Search by file name or text"
                  aria-label="Search documents"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20 focus:border-gray-900 transition-all"
                />
                {searchTerm && (
                  <p className="text-xs text-gray-500 mt-2">
                    {visibleDocs.length} of {docs.length} documents match.
                  </p>
                )}
              </div>

              <div className="space-y-3 max-h-96 overflow-y-auto">
                {visibleDocs.length === 0 && (
                  <div className="text-center py-10 text-gray-400 bg-gray-50 rounded-2xl">
                    <p>No document matches that search.</p>
                    <p className="text-sm mt-1">Clear the box to see every document.</p>
                  </div>
                )}

                {visibleDocs.map((d) => (
                  <div key={d.fileName} className="p-4 bg-gray-50 rounded-2xl">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 truncate">{d.fileName}</p>
                        <p className="text-xs text-gray-500 truncate">Row {d.rowNumber} &bull; {d.rowPreview}</p>
                        {d.issues.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {d.issues.map((issue, n) => (
                              <span
                                key={`${issue.code}-${issue.placeholder ?? ''}-${n}`}
                                className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-xs"
                              >
                                {issueText(issue)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <button
                          onClick={() => setOpenPreview(openPreview === d.fileName ? null : d.fileName)}
                          aria-expanded={openPreview === d.fileName}
                          className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-100 transition-all"
                        >
                          {openPreview === d.fileName ? 'Hide text' : 'Show text'}
                        </button>
                        <button
                          onClick={() => downloadBytes(d.bytes, d.fileName)}
                          className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-all"
                        >
                          .docx
                        </button>
                      </div>
                    </div>
                    {openPreview === d.fileName && (
                      <pre className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-xs text-gray-700">
                        {d.text || 'This document has no text in the body.'}
                      </pre>
                    )}
                  </div>
                ))}
              </div>

              <button
                onClick={() => { setStep(1); setTemplateId(null); setDataFileId(null); setDocs([]); setPreflight(null); setMergeReport(null); setResultSearch(''); setOpenPreview(null); }}
                className="mt-8 w-full py-4 bg-gray-100 text-gray-700 rounded-2xl font-medium hover:bg-gray-200 transition-all"
              >
                Start Over
              </button>
            </div>
          )}
        </div>
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md">
            <h3 id="delete-title" className="text-xl font-semibold text-gray-900 mb-2">
              Delete this {pendingDelete.kind === 'template' ? 'template' : 'data file'}?
            </h3>
            <p className="text-sm text-gray-500 mb-6">
              {`"${pendingDelete.name}" will be removed from this browser. You can undo this for 5 seconds.`}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setPendingDelete(null)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-600 text-white rounded-xl font-medium hover:bg-red-700 transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 bg-gray-900 text-white rounded-2xl px-5 py-3 shadow-xl"
        >
          <span className="text-sm">{undoToast}</span>
          <button onClick={undoDelete} className="text-sm font-medium text-amber-300 hover:text-amber-200">
            Undo
          </button>
        </div>
      )}

      {settingsOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md space-y-6">
            <div className="flex items-center justify-between">
              <h3 id="settings-title" className="text-xl font-semibold text-gray-900">Settings</h3>
              <button
                onClick={() => { setSettingsOpen(false); setConfirmDeleteAll(false); }}
                className="text-sm text-gray-400 hover:text-gray-700"
              >
                Close
              </button>
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={sessionOnly}
                onChange={(e) => toggleSessionOnly(e.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span>
                <span className="block font-medium text-gray-900 text-sm">Session only</span>
                <span className="block text-sm text-gray-500 mt-1">
                  Save files in this tab only. Nothing is written to the browser, so a reload loses them.
                </span>
              </span>
            </label>

            <div className="border-t border-gray-100 pt-4">
              <p className="text-sm font-medium text-gray-900 mb-1">Delete all data</p>
              <p className="text-sm text-gray-500 mb-3">
                Remove every saved template and data file from this browser. This cannot be undone.
              </p>
              {confirmDeleteAll ? (
                <div className="flex gap-3">
                  <button
                    onClick={() => setConfirmDeleteAll(false)}
                    className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={deleteAllData}
                    className="flex-1 py-3 bg-red-600 text-white rounded-xl font-medium hover:bg-red-700 transition-all"
                  >
                    Delete all
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDeleteAll(true)}
                  className="w-full py-3 bg-white border border-red-200 text-red-700 rounded-xl font-medium hover:bg-red-50 transition-all"
                >
                  Delete all data
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="text-center py-8 text-gray-400 text-sm">
        <div className="flex justify-center gap-4 mb-2 text-xs">
          <span className="px-2 py-1 bg-gray-100 rounded">Ctrl+1/2/3</span>
          <span className="px-2 py-1 bg-gray-100 rounded">Ctrl+G</span>
          <span className="px-2 py-1 bg-gray-100 rounded">Ctrl+D</span>
        </div>
        <p>LegalMerge &bull; Privacy First &bull; Your Data Never Leaves Your Browser</p>
        <p className="mt-2 text-gray-300">Created by Tarun Agarwal</p>
      </footer>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fadeIn { animation: fadeIn 0.4s ease-out; }
        .animate-slideUp { animation: slideUp 0.4s ease-out; }
      `}</style>
    </div>
  );
}
