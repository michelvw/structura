import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  CornerDownRight,
  Download,
  EyeOff,
  FilePlus,
  FileUp,
  GitBranch,
  Layers,
  ListTree,
  Moon,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Split,
  Square,
  Sun,
  Terminal,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DiagramHeaderModal } from './components/DiagramHeaderModal';
import { ImportModal } from './components/ImportModal';
import { NsdDiagramView } from './components/NsdDiagram';
import { TurtleCanvas } from './components/TurtleCanvas';
import { PRESET_DIAGRAMS } from './data/presets';
import type {
  DiagramPaletteMode,
  ElementType,
  ExecutionSnapshot,
  ExportLanguage,
  NsdDiagram,
  NsdElement,
} from './types/nsd';
import { analyzeDiagram } from './utils/analyzer';
import { generateCode, getFileExtensionForLanguage } from './utils/codeGenerator';
import { createInitialTurtle, DiagramRunner, formatRuntimeValue } from './utils/interpreter';
import { exportDiagramToNsdXml } from './utils/nsdXml';
import { exportSvgStringToPngBlob, renderDiagramToSvgString } from './utils/svgExport';
import {
  createDefaultElement,
  createId,
  deleteElementById,
  duplicateElementById,
  findElementById,
  insertInListAt,
  insertRelativeToId,
  moveElementById,
  transmuteElement,
  updateElementById,
} from './utils/treeOps';

const STORAGE_KEY = 'structura_workspace_v1';
const THEME_KEY = 'structura_theme_v1';

type RightTab = 'inspector' | 'debug' | 'code' | 'turtle' | 'analyzer';

const PALETTE_ITEMS: { type: ElementType; label: string; shortcut: string; icon: React.ReactNode }[] = [
  { type: 'instruction', label: 'Instruction', shortcut: '1', icon: <Terminal className="w-4 h-4" /> },
  { type: 'alternative', label: 'IF / ELSE', shortcut: '2', icon: <GitBranch className="w-4 h-4" /> },
  { type: 'case', label: 'Case Switch', shortcut: '3', icon: <ListTree className="w-4 h-4" /> },
  { type: 'for', label: 'FOR Loop', shortcut: '4', icon: <Repeat className="w-4 h-4" /> },
  { type: 'while', label: 'WHILE Loop', shortcut: '5', icon: <RotateCcw className="w-4 h-4" /> },
  { type: 'repeat', label: 'REPEAT Loop', shortcut: '6', icon: <RotateCcw className="w-4 h-4" /> },
  { type: 'forever', label: 'FOREVER', shortcut: '7', icon: <Play className="w-4 h-4" /> },
  { type: 'call', label: 'Call Sub', shortcut: '8', icon: <CornerDownRight className="w-4 h-4" /> },
  { type: 'jump', label: 'Jump / Return', shortcut: '9', icon: <Split className="w-4 h-4" /> },
  { type: 'try', label: 'Try / Catch', shortcut: '0', icon: <ShieldAlert className="w-4 h-4" /> },
  { type: 'parallel', label: 'Parallel', shortcut: 'P', icon: <Layers className="w-4 h-4" /> },
];

const BLOCK_SWATCHES = [
  { label: 'Default', value: '' },
  { label: 'Blue', value: '#dbeafe' },
  { label: 'Mint', value: '#dcfce7' },
  { label: 'Amber', value: '#fef3c7' },
  { label: 'Violet', value: '#ede9fe' },
  { label: 'Rose', value: '#ffe4e6' },
];

const EXPORT_LANGUAGES: { id: ExportLanguage; label: string }[] = [
  { id: 'python', label: 'Python' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'java', label: 'Java' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'csharp', label: 'C#' },
  { id: 'pascal', label: 'Pascal' },
  { id: 'pseudocode', label: 'Pseudocode' },
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [diagrams, setDiagrams] = useState<NsdDiagram[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as NsdDiagram[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore corrupted storage
    }
    return PRESET_DIAGRAMS;
  });

  const [activeDiagramId, setActiveDiagramId] = useState<string>(() => diagrams[0]?.id || PRESET_DIAGRAMS[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyPast, setHistoryPast] = useState<NsdDiagram[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<NsdDiagram[][]>([]);

  // View settings
  const [zoom, setZoom] = useState(1);
  const [paletteMode, setPaletteMode] = useState<DiagramPaletteMode>('modern');
  const [showComments, setShowComments] = useState(true);
  const [showHitCounts, setShowHitCounts] = useState(true);
  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [exportLang, setExportLang] = useState<ExportLanguage>('python');
  const [copiedCode, setCopiedCode] = useState(false);

  // Modals & Menus
  const [showImportModal, setShowImportModal] = useState(false);
  const [showHeaderModal, setShowHeaderModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Execution / Debugger state
  const runnerRef = useRef<DiagramRunner | null>(null);
  const [execSpeedMs, setExecSpeedMs] = useState<number>(160);
  const [inputValue, setInputValue] = useState('');
  const [execSnap, setExecSnap] = useState<ExecutionSnapshot>({
    status: 'idle',
    activeDiagramId: diagrams[0]?.id || '',
    activeElementId: null,
    variables: {},
    changedVars: [],
    callStack: [],
    consoleLines: [],
    hitCounts: {},
    stepsExecuted: 0,
    turtle: createInitialTurtle(),
  });

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist diagrams
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(diagrams));
    } catch {
      // ignore
    }
  }, [diagrams]);

  // Close export dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    if (showExportMenu) {
      document.addEventListener('mousedown', handler);
      return () => document.removeEventListener('mousedown', handler);
    }
  }, [showExportMenu]);

  const activeDiagram = useMemo(
    () => diagrams.find((d) => d.id === activeDiagramId) || diagrams[0],
    [diagrams, activeDiagramId]
  );

  const selectedElement = useMemo(
    () => (selectedId && activeDiagram ? findElementById(activeDiagram.children, selectedId) : null),
    [activeDiagram, selectedId]
  );

  const diagnostics = useMemo(() => analyzeDiagram(activeDiagram), [activeDiagram]);
  const diagnosticElementIds = useMemo(
    () => new Set(diagnostics.map((d) => d.elementId).filter((id): id is string => Boolean(id))),
    [diagnostics]
  );

  const generatedCode = useMemo(
    () => generateCode(activeDiagram, exportLang),
    [activeDiagram, exportLang]
  );

  const commitDiagrams = useCallback(
    (next: NsdDiagram[]) => {
      setHistoryPast((prev) => [...prev.slice(-39), diagrams]);
      setHistoryFuture([]);
      setDiagrams(next);
    },
    [diagrams]
  );

  const mutateActiveChildren = useCallback(
    (fn: (children: NsdElement[]) => NsdElement[]) => {
      const next = diagrams.map((d) =>
        d.id === activeDiagram.id ? { ...d, children: fn(d.children), updatedAt: Date.now() } : d
      );
      commitDiagrams(next);
    },
    [activeDiagram.id, commitDiagrams, diagrams]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [diagrams, ...prev]);
    setDiagrams(previous);
  }, [diagrams, historyPast]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [...prev, diagrams]);
    setDiagrams(next);
  }, [diagrams, historyFuture]);

  const handleInsertElement = useCallback(
    (type: ElementType) => {
      const el = createDefaultElement(type);
      mutateActiveChildren((children) => {
        if (selectedId) {
          const res = insertRelativeToId(children, selectedId, 'after', el);
          if (res.inserted) return res.list;
        }
        return [...children, el];
      });
      setSelectedId(el.id);
      setRightTab('inspector');
    },
    [mutateActiveChildren, selectedId]
  );

  const handleInsertAt = useCallback(
    (targetListRef: NsdElement[], index: number, type: ElementType) => {
      const el = createDefaultElement(type);
      mutateActiveChildren((children) => insertInListAt(children, targetListRef, index, el));
      setSelectedId(el.id);
      setRightTab('inspector');
    },
    [mutateActiveChildren]
  );

  const handleUpdateElement = useCallback(
    (id: string, updater: (el: NsdElement) => NsdElement) => {
      mutateActiveChildren((children) => updateElementById(children, id, updater));
    },
    [mutateActiveChildren]
  );

  const handleToggleBreakpoint = useCallback(
    (id: string) => {
      mutateActiveChildren((children) =>
        updateElementById(children, id, (el) => ({ ...el, breakpoint: !el.breakpoint }))
      );
    },
    [mutateActiveChildren]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    mutateActiveChildren((children) => deleteElementById(children, selectedId));
    setSelectedId(null);
  }, [mutateActiveChildren, selectedId]);

  const handleMoveSelected = useCallback(
    (dir: 'up' | 'down') => {
      if (!selectedId) return;
      mutateActiveChildren((children) => moveElementById(children, selectedId, dir));
    },
    [mutateActiveChildren, selectedId]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedId) return;
    mutateActiveChildren((children) => duplicateElementById(children, selectedId));
  }, [mutateActiveChildren, selectedId]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isEditingText) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !isEditingText) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleRedo, handleUndo, selectedId]);

  // Execution Engine Controls
  const checkBreakpoints = useCallback(
    (snap: ExecutionSnapshot): boolean => {
      if (!snap.activeElementId) return false;
      const diag = diagrams.find((d) => d.id === snap.activeDiagramId);
      if (!diag) return false;
      const el = findElementById(diag.children, snap.activeElementId);
      return Boolean(el?.breakpoint);
    },
    [diagrams]
  );

  const startExecution = useCallback(
    (mode: 'run' | 'step') => {
      const runner = new DiagramRunner(diagrams, activeDiagram.id);
      runnerRef.current = runner;
      const firstSnap = runner.start();
      if (firstSnap.turtle.segments.length > 0 || activeDiagram.name.toLowerCase().includes('turtle')) {
        setRightTab('turtle');
      } else {
        setRightTab('debug');
      }
      if (mode === 'run' && firstSnap.status === 'paused') {
        setExecSnap({ ...firstSnap, status: 'running' });
      } else {
        setExecSnap(firstSnap);
      }
    },
    [activeDiagram.id, activeDiagram.name, diagrams]
  );

  const stepExecution = useCallback(() => {
    if (!runnerRef.current || execSnap.status === 'idle' || execSnap.status === 'finished' || execSnap.status === 'error') {
      startExecution('step');
      return;
    }
    const nextSnap = runnerRef.current.step();
    setExecSnap(nextSnap);
  }, [execSnap.status, startExecution]);

  const stopExecution = useCallback(() => {
    runnerRef.current = null;
    setExecSnap({
      status: 'idle',
      activeDiagramId: activeDiagram.id,
      activeElementId: null,
      variables: {},
      changedVars: [],
      callStack: [],
      consoleLines: [],
      hitCounts: {},
      stepsExecuted: 0,
      turtle: createInitialTurtle(),
    });
  }, [activeDiagram.id]);

  // Auto-advance timer when running
  useEffect(() => {
    if (execSnap.status !== 'running') return;

    const timer = window.setTimeout(() => {
      if (!runnerRef.current) return;
      // In instant mode (0ms), batch up to 25 steps per frame
      const batch = execSpeedMs === 0 ? 25 : 1;
      let latest = execSnap;
      for (let i = 0; i < batch; i++) {
        latest = runnerRef.current.step();
        if (latest.status === 'finished' || latest.status === 'error' || latest.status === 'waiting_input') {
          setExecSnap(latest);
          return;
        }
        if (checkBreakpoints(latest)) {
          setExecSnap({ ...latest, status: 'paused' });
          return;
        }
      }
      setExecSnap({ ...latest, status: 'running' });
    }, execSpeedMs);

    return () => window.clearTimeout(timer);
  }, [checkBreakpoints, execSnap, execSpeedMs]);

  // Switch diagram tab automatically if subroutine call enters another diagram
  useEffect(() => {
    if (
      (execSnap.status === 'running' || execSnap.status === 'paused' || execSnap.status === 'waiting_input') &&
      execSnap.activeDiagramId &&
      execSnap.activeDiagramId !== activeDiagramId
    ) {
      setActiveDiagramId(execSnap.activeDiagramId);
    }
  }, [activeDiagramId, execSnap.activeDiagramId, execSnap.status]);

  const handleSubmitInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!runnerRef.current || execSnap.status !== 'waiting_input') return;
    const next = runnerRef.current.step(inputValue);
    setInputValue('');
    setExecSnap(next);
  };

  // Diagram Management
  const handleCreateNewDiagram = () => {
    const newDiag: NsdDiagram = {
      id: createId('diag'),
      name: `Algorithm${diagrams.length + 1}`,
      kind: 'main',
      params: [],
      children: [createDefaultElement('instruction')],
      updatedAt: Date.now(),
    };
    commitDiagrams([...diagrams, newDiag]);
    setActiveDiagramId(newDiag.id);
    setSelectedId(null);
  };

  const handleDeleteDiagram = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (diagrams.length <= 1) return;
    const next = diagrams.filter((d) => d.id !== id);
    commitDiagrams(next);
    if (activeDiagramId === id) {
      setActiveDiagramId(next[0].id);
      setSelectedId(null);
    }
  };

  const handleImportDiagram = (diag: NsdDiagram) => {
    commitDiagrams([...diagrams, diag]);
    setActiveDiagramId(diag.id);
    setSelectedId(null);
  };

  // Exports
  const handleExportNsd = () => {
    const xml = exportDiagramToNsdXml(activeDiagram);
    downloadBlob(new Blob([xml], { type: 'application/xml;charset=utf-8' }), `${activeDiagram.name}.nsd`);
    setShowExportMenu(false);
  };

  const handleExportSvg = () => {
    const svg = renderDiagramToSvgString(activeDiagram);
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${activeDiagram.name}.svg`);
    setShowExportMenu(false);
  };

  const handleExportPng = async () => {
    const svg = renderDiagramToSvgString(activeDiagram);
    const pngBlob = await exportSvgStringToPngBlob(svg);
    downloadBlob(pngBlob, `${activeDiagram.name}.png`);
    setShowExportMenu(false);
  };

  const handleExportJson = () => {
    downloadBlob(
      new Blob([JSON.stringify(activeDiagram, null, 2)], { type: 'application/json' }),
      `${activeDiagram.name}.json`
    );
    setShowExportMenu(false);
  };

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(generatedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleDownloadCode = () => {
    const ext = getFileExtensionForLanguage(exportLang);
    downloadBlob(new Blob([generatedCode], { type: 'text/plain;charset=utf-8' }), `${activeDiagram.name}.${ext}`);
  };

  const isRunning = execSnap.status === 'running';
  const isPaused = execSnap.status === 'paused' || execSnap.status === 'waiting_input';

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-8 shrink-0">
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Structura
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
          <button
            type="button"
            onClick={() => setRightTab('inspector')}
            className={`hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
              rightTab === 'inspector' ? 'text-slate-900 dark:text-slate-100 underline underline-offset-8 decoration-2 decoration-blue-600' : ''
            }`}
          >
            Inspector
          </button>
          <button
            type="button"
            onClick={() => setRightTab('debug')}
            className={`hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
              rightTab === 'debug' ? 'text-slate-900 dark:text-slate-100 underline underline-offset-8 decoration-2 decoration-blue-600' : ''
            }`}
          >
            Debugger
          </button>
          <button
            type="button"
            onClick={() => setRightTab('code')}
            className={`hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
              rightTab === 'code' ? 'text-slate-900 dark:text-slate-100 underline underline-offset-8 decoration-2 decoration-blue-600' : ''
            }`}
          >
            Code Export
          </button>
          <button
            type="button"
            onClick={() => setRightTab('turtle')}
            className={`hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
              rightTab === 'turtle' ? 'text-slate-900 dark:text-slate-100 underline underline-offset-8 decoration-2 decoration-blue-600' : ''
            }`}
          >
            Turtleizer
          </button>
          <button
            type="button"
            onClick={() => setRightTab('analyzer')}
            className={`hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
              rightTab === 'analyzer' ? 'text-slate-900 dark:text-slate-100 underline underline-offset-8 decoration-2 decoration-blue-600' : ''
            }`}
          >
            Analyzer
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isRunning) {
                setExecSnap((prev) => ({ ...prev, status: 'paused' }));
              } else if (isPaused && runnerRef.current) {
                setExecSnap((prev) => ({ ...prev, status: 'running' }));
              } else {
                startExecution('run');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isRunning ? 'Pause' : isPaused ? 'Resume' : 'Run Diagram'}</span>
          </button>
        </div>
      </header>

      {/* Secondary Workspace Toolbar */}
      <div className="h-11 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyPast.length === 0}
            title="Undo (Ctrl+Z)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyFuture.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Redo</span>
          </button>

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {showExportMenu && (
              <div className="absolute left-0 top-full mt-1 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1 z-50">
                <button
                  type="button"
                  onClick={handleExportNsd}
                  className="w-full text-left px-3 py-1.5 text-xs font-medium rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  Structorizer XML (.nsd)
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="w-full text-left px-3 py-1.5 text-xs font-medium rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  Vector Graphic (.svg)
                </button>
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="w-full text-left px-3 py-1.5 text-xs font-medium rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  High-DPI Image (.png)
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full text-left px-3 py-1.5 text-xs font-medium rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  Workspace JSON (.json)
                </button>
              </div>
            )}
          </div>

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={stepExecution}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Step</span>
          </button>
          {execSnap.status !== 'idle' && (
            <button
              type="button"
              onClick={stopExecution}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap shrink-0"
            >
              <Square className="w-3 h-3" />
              <span>Reset Run</span>
            </button>
          )}
        </div>

        {/* Canvas Appearance & Zoom Controls */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
            {(['modern', 'classic', 'din'] as DiagramPaletteMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPaletteMode(mode)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 ${
                  paletteMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {mode === 'din' ? 'DIN Mono' : mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showComments
                ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Comments
          </button>

          <button
            type="button"
            onClick={() => setShowHitCounts((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showHitCounts
                ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Runtime Counts
          </button>

          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-md px-1 py-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}
              className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="font-mono text-[11px] tabular-nums px-1 text-slate-700 dark:text-slate-300"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))}
              className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            aria-label="Toggle dark mode"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main 3-Column Studio */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Diagrams Arranger + Element Palette */}
        <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0">
          {/* Diagrams List */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Workspace Diagrams
              </span>
              <button
                type="button"
                onClick={handleCreateNewDiagram}
                title="New diagram"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>
            <div className="space-y-0.5 max-h-48 overflow-y-auto">
              {diagrams.map((d) => {
                const isActive = d.id === activeDiagram.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => {
                      setActiveDiagramId(d.id);
                      setSelectedId(null);
                    }}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {d.name}
                        {d.params.length > 0 ? `(${d.params.join(', ')})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        {d.kind === 'main' ? 'Program' : d.kind === 'sub' ? 'Subroutine' : 'Includable'} ·{' '}
                        <span className="tabular-nums">{d.children.length}</span> blocks
                      </div>
                    </div>
                    {diagrams.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteDiagram(d.id, e)}
                        title="Delete diagram"
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* NSD Element Palette */}
          <div className="p-3 flex-1 overflow-y-auto">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Insert Element
              </span>
              <span className="text-[11px] text-slate-400">
                {selectedId ? 'After selection' : 'At end'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {PALETTE_ITEMS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleInsertElement(item.type)}
                  className="flex items-center justify-between px-2.5 py-2 text-xs font-medium rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{item.icon}</span>
                    <span>{item.label}</span>
                  </span>
                  <Plus className="w-3.5 h-3.5 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Interactive Diagram Canvas */}
        <main
          onClick={() => setSelectedId(null)}
          className="flex-1 relative overflow-auto nsd-canvas-grid p-8 flex flex-col items-center"
        >
          <div
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            className="transition-transform duration-150 pb-24"
          >
            <NsdDiagramView
              diagram={activeDiagram}
              selectedId={selectedId}
              activeExecId={
                execSnap.activeDiagramId === activeDiagram.id ? execSnap.activeElementId : null
              }
              paletteMode={paletteMode}
              showComments={showComments}
              showHitCounts={showHitCounts}
              hitCounts={execSnap.hitCounts}
              diagnosticIds={diagnosticElementIds}
              onSelect={(id) => {
                setSelectedId(id);
                if (id) setRightTab('inspector');
              }}
              onUpdateElement={handleUpdateElement}
              onInsertAt={handleInsertAt}
              onToggleBreakpoint={handleToggleBreakpoint}
              onEditHeader={() => setShowHeaderModal(true)}
            />
          </div>

          {/* Selected Element Floating Action Bar */}
          {selectedElement && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur shadow-lg"
            >
              <button
                type="button"
                onClick={() => handleMoveSelected('up')}
                title="Move Up"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMoveSelected('down')}
                title="Move Down"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDuplicateSelected}
                title="Duplicate"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateElement(selectedElement.id, (el) => ({
                    ...el,
                    disabled: !el.disabled,
                  }))
                }
                title="Disable / Enable"
                className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  selectedElement.disabled ? 'text-blue-600' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
              <button
                type="button"
                onClick={handleDeleteSelected}
                title="Delete (Del)"
                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </main>

        {/* Right Workbench Panel */}
        <aside className="w-[380px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0">
          {/* Panel Tab Strip */}
          <div className="px-3 pt-2.5 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto shrink-0">
            {(
              [
                { id: 'inspector', label: 'Inspector' },
                { id: 'debug', label: 'Debug' },
                { id: 'code', label: 'Code' },
                { id: 'turtle', label: 'Turtle' },
                { id: 'analyzer', label: `Check (${diagnostics.length})` },
              ] as { id: RightTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === t.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {/* INSPECTOR TAB */}
            {rightTab === 'inspector' && (
              selectedElement ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 capitalize">
                        {selectedElement.type} Element
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Double-click on canvas to edit inline
                      </p>
                    </div>
                  </div>

                  {/* Statement / Condition Editor */}
                  {selectedElement.type !== 'forever' && selectedElement.type !== 'try' && selectedElement.type !== 'parallel' && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {selectedElement.type === 'alternative' || selectedElement.type === 'while' || selectedElement.type === 'repeat'
                          ? 'Condition'
                          : selectedElement.type === 'case'
                            ? 'Selector Expression'
                            : 'Statements'}
                      </label>
                      <textarea
                        rows={selectedElement.type === 'instruction' ? 4 : 2}
                        value={selectedElement.text}
                        onChange={(e) =>
                          handleUpdateElement(selectedElement.id, (el) => ({
                            ...el,
                            text: e.target.value,
                          }))
                        }
                        className="w-full font-mono text-xs leading-relaxed p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                      />
                    </div>
                  )}

                  {/* Case Branches Editor */}
                  {selectedElement.type === 'case' && (
                    <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Case Branches
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateElement(selectedElement.id, (el) => ({
                              ...el,
                              cases: [
                                ...(el.cases || []),
                                {
                                  id: createId('caseb'),
                                  label: String((el.cases?.length || 0) + 1),
                                  body: [],
                                },
                              ],
                            }))
                          }
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          + Add Case
                        </button>
                      </div>
                      {(selectedElement.cases || []).map((c, idx) => (
                        <div key={c.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={c.label}
                            onChange={(e) =>
                              handleUpdateElement(selectedElement.id, (el) => ({
                                ...el,
                                cases: (el.cases || []).map((item) =>
                                  item.id === c.id ? { ...item, label: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder={`Case ${idx + 1}`}
                            className="flex-1 font-mono text-xs px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedElement.id, (el) => ({
                                ...el,
                                cases: (el.cases || []).filter((item) => item.id !== c.id),
                              }))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedElement.hasDefault)}
                          onChange={(e) =>
                            handleUpdateElement(selectedElement.id, (el) => ({
                              ...el,
                              hasDefault: e.target.checked,
                            }))
                          }
                        />
                        <span>Include default branch</span>
                      </label>
                    </div>
                  )}

                  {/* Try/Catch Variable */}
                  {selectedElement.type === 'try' && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Catch Variable Name
                      </label>
                      <input
                        type="text"
                        value={selectedElement.catchVar || 'err'}
                        onChange={(e) =>
                          handleUpdateElement(selectedElement.id, (el) => ({
                            ...el,
                            catchVar: e.target.value,
                          }))
                        }
                        className="font-mono text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  )}

                  {/* Parallel Branches */}
                  {selectedElement.type === 'parallel' && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Parallel Branches ({selectedElement.branches?.length || 0})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateElement(selectedElement.id, (el) => ({
                              ...el,
                              branches: [...(el.branches || []), { id: createId('par'), body: [] }],
                            }))
                          }
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          + Add
                        </button>
                        {(selectedElement.branches?.length || 0) > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedElement.id, (el) => ({
                                ...el,
                                branches: (el.branches || []).slice(0, -1),
                              }))
                            }
                            className="text-xs font-medium text-rose-600"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Comment */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Annotation / Comment
                    </label>
                    <input
                      type="text"
                      placeholder="Optional note..."
                      value={selectedElement.comment || ''}
                      onChange={(e) =>
                        handleUpdateElement(selectedElement.id, (el) => ({
                          ...el,
                          comment: e.target.value,
                        }))
                      }
                      className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  {/* Color Swatch */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Block Tint
                    </label>
                    <div className="flex items-center gap-2">
                      {BLOCK_SWATCHES.map((sw) => {
                        const active = (selectedElement.color || '') === sw.value;
                        return (
                          <button
                            key={sw.label}
                            type="button"
                            title={sw.label}
                            onClick={() =>
                              handleUpdateElement(selectedElement.id, (el) => ({
                                ...el,
                                color: sw.value || undefined,
                              }))
                            }
                            style={sw.value ? { backgroundColor: sw.value } : undefined}
                            className={`w-6 h-6 rounded-md border ${
                              sw.value ? '' : 'bg-white dark:bg-slate-800'
                            } ${
                              active
                                ? 'border-slate-900 dark:border-white ring-2 ring-blue-500/40'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Transmute Element */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Transmute Block Type
                    </label>
                    <select
                      value={selectedElement.type}
                      onChange={(e) => {
                        const targetType = e.target.value as ElementType;
                        handleUpdateElement(selectedElement.id, (el) =>
                          transmuteElement(el, targetType)
                        );
                      }}
                      className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    >
                      {PALETTE_ITEMS.map((item) => (
                        <option key={item.type} value={item.type}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Toggles */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedElement.breakpoint)}
                        onChange={() => handleToggleBreakpoint(selectedElement.id)}
                      />
                      <span>Breakpoint</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedElement.disabled)}
                        onChange={() =>
                          handleUpdateElement(selectedElement.id, (el) => ({
                            ...el,
                            disabled: !el.disabled,
                          }))
                        }
                      />
                      <span>Disabled</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No block selected
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[260px] mx-auto leading-relaxed">
                    Click any Nassi-Shneiderman block on the canvas to inspect, transmute, or style it, or double-click any block to edit inline.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowHeaderModal(true)}
                    className="mt-2 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Edit Diagram Properties
                  </button>
                </div>
              )
            )}

            {/* DEBUG & VARIABLES TAB */}
            {rightTab === 'debug' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startExecution('run')}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                    >
                      Run
                    </button>
                    <button
                      type="button"
                      onClick={stepExecution}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Step
                    </button>
                    {execSnap.status !== 'idle' && (
                      <button
                        type="button"
                        onClick={stopExecution}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <select
                    value={execSpeedMs}
                    onChange={(e) => setExecSpeedMs(Number(e.target.value))}
                    className="text-xs px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    aria-label="Execution speed"
                  >
                    <option value={0}>Instant</option>
                    <option value={60}>Fast</option>
                    <option value={160}>Normal</option>
                    <option value={450}>Slow</option>
                  </select>
                </div>

                {/* Execution Status Line */}
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span>
                    State: <strong className="text-slate-800 dark:text-slate-200 capitalize">{execSnap.status.replace('_', ' ')}</strong>
                  </span>
                  <span className="font-mono tabular-nums">{execSnap.stepsExecuted} steps</span>
                </div>

                {/* Interactive Input Prompt */}
                {execSnap.status === 'waiting_input' && (
                  <form
                    onSubmit={handleSubmitInput}
                    className="p-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 space-y-2"
                  >
                    <div className="text-xs font-medium text-blue-900 dark:text-blue-200">
                      {execSnap.inputPrompt}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        autoFocus
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        placeholder="Enter value..."
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950 outline-none"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                      >
                        Submit
                      </button>
                    </div>
                  </form>
                )}

                {/* Console Output */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Console Output
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 min-h-[96px] max-h-44 overflow-y-auto font-mono text-xs space-y-1">
                    {execSnap.consoleLines.length === 0 ? (
                      <span className="text-slate-400">Run or step the diagram to inspect output.</span>
                    ) : (
                      execSnap.consoleLines.map((line) => (
                        <div
                          key={line.id}
                          className={
                            line.kind === 'error'
                              ? 'text-rose-600 dark:text-rose-400'
                              : line.kind === 'input'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          {line.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Variable Watch Table */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Variables
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="text-left font-medium px-2.5 py-1.5">Name</th>
                          <th className="text-right font-medium px-2.5 py-1.5">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                        {Object.keys(execSnap.variables).length === 0 ? (
                          <tr>
                            <td colSpan={2} className="px-2.5 py-3 text-center text-slate-400 font-sans">
                              No active variables
                            </td>
                          </tr>
                        ) : (
                          Object.entries(execSnap.variables).map(([k, v]) => {
                            const changed = execSnap.changedVars.includes(k);
                            return (
                              <tr
                                key={k}
                                className={
                                  changed ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                                }
                              >
                                <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200">{k}</td>
                                <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-900 dark:text-slate-100 break-all">
                                  {formatRuntimeValue(v)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Call Stack */}
                {execSnap.callStack.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Call Stack
                    </div>
                    <div className="space-y-1">
                      {[...execSnap.callStack].reverse().map((frame, i) => (
                        <div
                          key={i}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between"
                        >
                          <span>{frame.diagramName}()</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {Object.keys(frame.variables).length} vars
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CODE EXPORT TAB */}
            {rightTab === 'code' && (
              <div className="space-y-3 flex flex-col h-full">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={exportLang}
                    onChange={(e) => setExportLang(e.target.value as ExportLanguage)}
                    className="text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {EXPORT_LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCode}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 overflow-auto font-mono text-xs leading-relaxed">
                  {generatedCode.split('\n').map((line, idx) => (
                    <div key={idx} className="flex gap-3">
                      <span className="w-6 text-right select-none text-slate-400 tabular-nums shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-slate-800 dark:text-slate-200 whitespace-pre">{line}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TURTLEIZER TAB */}
            {rightTab === 'turtle' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Turtleizer Vector Stage
                  </h3>
                  <button
                    type="button"
                    onClick={() => startExecution('run')}
                    className="px-2.5 py-1 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                  >
                    Run Diagram
                  </button>
                </div>
                <TurtleCanvas turtle={execSnap.turtle} />
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Turtle Commands
                  </div>
                  <p className="font-mono text-[11px] leading-relaxed">
                    forward(d), backward(d), left(deg), right(deg), penUp(), penDown(), setColor("#2563eb"), goto(x, y), clear()
                  </p>
                </div>
              </div>
            )}

            {/* ANALYZER TAB */}
            {rightTab === 'analyzer' && (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Static Diagram Analyzer
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Checks for empty branches, unreachable blocks, and loop hazards.
                  </p>
                </div>

                {diagnostics.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                    No structural issues found in {activeDiagram.name}.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {diagnostics.map((d) => (
                      <div
                        key={d.id}
                        onClick={() => {
                          if (d.elementId) setSelectedId(d.elementId);
                        }}
                        className={`p-3 rounded-lg border transition-colors ${
                          d.elementId ? 'cursor-pointer hover:border-blue-400' : ''
                        } ${
                          d.severity === 'error'
                            ? 'border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30'
                            : d.severity === 'warning'
                              ? 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              d.severity === 'error'
                                ? 'text-rose-600'
                                : d.severity === 'warning'
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                            }`}
                          />
                          <span className="capitalize text-slate-900 dark:text-slate-100">
                            {d.severity}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                          {d.message}
                        </p>
                        {d.hint && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {d.hint}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onImportDiagram={handleImportDiagram}
        />
      )}

      {showHeaderModal && (
        <DiagramHeaderModal
          diagram={activeDiagram}
          onClose={() => setShowHeaderModal(false)}
          onSave={(updates) => {
            const next = diagrams.map((d) =>
              d.id === activeDiagram.id ? { ...d, ...updates, updatedAt: Date.now() } : d
            );
            commitDiagrams(next);
          }}
        />
      )}
    </div>
  );
}
