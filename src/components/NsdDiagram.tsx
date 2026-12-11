import React, { useEffect, useRef, useState } from 'react';
import {
  CornerDownRight,
  GitBranch,
  Layers,
  ListTree,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  ShieldAlert,
  Split,
  Terminal,
} from 'lucide-react';
import type { DiagramPaletteMode, ElementType, NsdDiagram, NsdElement } from '../types/nsd';

interface InsertTarget {
  listRef: NsdElement[];
  index: number;
}

interface NsdDiagramProps {
  diagram: NsdDiagram;
  selectedId: string | null;
  activeExecId: string | null;
  paletteMode: DiagramPaletteMode;
  showComments: boolean;
  showHitCounts: boolean;
  hitCounts: Record<string, number>;
  diagnosticIds: Set<string>;
  onSelect: (id: string | null) => void;
  onUpdateElement: (id: string, updater: (el: NsdElement) => NsdElement) => void;
  onInsertAt: (targetListRef: NsdElement[], index: number, type: ElementType) => void;
  onToggleBreakpoint: (id: string) => void;
  onEditHeader: () => void;
}

const QUICK_INSERT_ITEMS: { type: ElementType; label: string; icon: React.ReactNode }[] = [
  { type: 'instruction', label: 'Instruction', icon: <Terminal className="w-3.5 h-3.5" /> },
  { type: 'alternative', label: 'IF / ELSE', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { type: 'case', label: 'Case Switch', icon: <ListTree className="w-3.5 h-3.5" /> },
  { type: 'for', label: 'FOR Loop', icon: <Repeat className="w-3.5 h-3.5" /> },
  { type: 'while', label: 'WHILE Loop', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  { type: 'repeat', label: 'REPEAT Loop', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  { type: 'forever', label: 'FOREVER', icon: <Play className="w-3.5 h-3.5" /> },
  { type: 'call', label: 'Call Sub', icon: <CornerDownRight className="w-3.5 h-3.5" /> },
  { type: 'jump', label: 'Jump / Return', icon: <Split className="w-3.5 h-3.5" /> },
  { type: 'try', label: 'Try / Catch', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
  { type: 'parallel', label: 'Parallel', icon: <Layers className="w-3.5 h-3.5" /> },
];

export const NsdDiagramView: React.FC<NsdDiagramProps> = ({
  diagram,
  selectedId,
  activeExecId,
  paletteMode,
  showComments,
  showHitCounts,
  hitCounts,
  diagnosticIds,
  onSelect,
  onUpdateElement,
  onInsertAt,
  onToggleBreakpoint,
  onEditHeader,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [insertMenu, setInsertMenu] = useState<{
    key: string;
    target: InsertTarget;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setInsertMenu(null);
      }
    };
    if (insertMenu) {
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }
  }, [insertMenu]);

  const startInlineEdit = (el: NsdElement, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(el.id);
    setDraftText(el.text);
  };

  const commitInlineEdit = (el: NsdElement) => {
    if (draftText !== el.text) {
      onUpdateElement(el.id, (prev) => ({ ...prev, text: draftText }));
    }
    setEditingId(null);
  };

  const getBlockSurface = (el: NsdElement, isHeader = false): string => {
    if (el.disabled) {
      return 'bg-slate-100/70 dark:bg-slate-900/60 opacity-55';
    }
    if (el.color && el.color !== '#ffffff' && paletteMode !== 'din') {
      return '';
    }
    if (paletteMode === 'din') {
      return 'bg-white dark:bg-slate-900';
    }
    if (paletteMode === 'classic') {
      switch (el.type) {
        case 'alternative':
        case 'case':
          return isHeader ? 'bg-amber-50 dark:bg-amber-950/35' : 'bg-white dark:bg-slate-900';
        case 'for':
        case 'while':
        case 'repeat':
        case 'forever':
          return isHeader ? 'bg-sky-50 dark:bg-sky-950/35' : 'bg-sky-50/40 dark:bg-sky-950/20';
        case 'call':
          return 'bg-violet-50 dark:bg-violet-950/30';
        case 'jump':
          return 'bg-rose-50 dark:bg-rose-950/30';
        case 'try':
          return isHeader ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-emerald-50/30 dark:bg-emerald-950/15';
        case 'parallel':
          return isHeader ? 'bg-cyan-50 dark:bg-cyan-950/30' : 'bg-white dark:bg-slate-900';
        default:
          return 'bg-white dark:bg-slate-900';
      }
    }
    // Modern architectural palette
    switch (el.type) {
      case 'alternative':
      case 'case':
        return isHeader ? 'bg-slate-50 dark:bg-slate-800/80' : 'bg-white dark:bg-slate-900';
      case 'for':
      case 'while':
      case 'repeat':
      case 'forever':
        return isHeader ? 'bg-blue-50/70 dark:bg-blue-950/35' : 'bg-blue-50/35 dark:bg-blue-950/20';
      case 'call':
        return 'bg-indigo-50/60 dark:bg-indigo-950/30';
      case 'jump':
        return 'bg-amber-50/70 dark:bg-amber-950/30';
      case 'try':
        return isHeader ? 'bg-emerald-50/60 dark:bg-emerald-950/25' : 'bg-emerald-50/25 dark:bg-emerald-950/15';
      case 'parallel':
        return isHeader ? 'bg-slate-100 dark:bg-slate-800' : 'bg-white dark:bg-slate-900';
      default:
        return 'bg-white dark:bg-slate-900';
    }
  };

  const getCustomBgStyle = (el: NsdElement): React.CSSProperties | undefined => {
    if (el.color && el.color !== '#ffffff' && paletteMode !== 'din') {
      return { backgroundColor: el.color };
    }
    return undefined;
  };

  const renderInsertSlot = (
    listRef: NsdElement[],
    index: number,
    slotKey: string,
    isEmptyBranch = false
  ) => {
    const isOpen = insertMenu?.key === slotKey;
    return (
      <div
        className={`relative group/ins ${
          isEmptyBranch
            ? 'min-h-[42px] flex items-center justify-center bg-slate-50/70 dark:bg-slate-900/50'
            : 'h-0 z-20'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setInsertMenu(isOpen ? null : { key: slotKey, target: { listRef, index } });
          }}
          title="Insert element here"
          className={
            isEmptyBranch
              ? 'flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-blue-600 dark:text-slate-500 dark:hover:text-blue-400 transition-colors rounded'
              : `absolute left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-500 hover:text-blue-600 hover:border-blue-500 shadow-xs transition-opacity ${
                  isOpen ? 'opacity-100 ring-2 ring-blue-500/30 text-blue-600' : 'opacity-0 group-hover/ins:opacity-100 focus:opacity-100'
                }`
          }
        >
          <Plus className="w-3 h-3" />
          {isEmptyBranch && <span>Add block</span>}
        </button>

        {isOpen && (
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            className="absolute left-1/2 -translate-x-1/2 top-3 z-50 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5 grid grid-cols-1 gap-0.5"
          >
            {QUICK_INSERT_ITEMS.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  onInsertAt(listRef, index, item.type);
                  setInsertMenu(null);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-left rounded-md text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 transition-colors"
              >
                <span className="text-slate-400 dark:text-slate-500">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderGutterBadges = (el: NsdElement) => {
    const hits = hitCounts[el.id] || 0;
    const hasDiag = diagnosticIds.has(el.id);
    return (
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1.5 z-10">
        {hasDiag && (
          <span
            title="Analyzer warning/error on this block"
            className="text-[10px] font-semibold text-amber-600 dark:text-amber-400"
          >
            !
          </span>
        )}
        {showHitCounts && hits > 0 && (
          <span className="font-mono text-[10px] tabular-nums text-blue-700 dark:text-blue-300 bg-blue-100/80 dark:bg-blue-900/60 px-1 rounded">
            ×{hits}
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBreakpoint(el.id);
          }}
          title={el.breakpoint ? 'Remove breakpoint' : 'Add breakpoint'}
          className={`w-3 h-3 rounded-full transition-all ${
            el.breakpoint
              ? 'bg-rose-600 ring-2 ring-rose-300 dark:ring-rose-900 opacity-100'
              : 'bg-slate-300 dark:bg-slate-600 opacity-0 group-hover/block:opacity-60 hover:!opacity-100'
          }`}
        />
      </div>
    );
  };

  const renderEditableText = (el: NsdElement, displayOverride?: string, alignCenter = false) => {
    if (editingId === el.id) {
      const multiline = el.type === 'instruction' || el.text.includes('\n');
      if (multiline) {
        return (
          <textarea
            autoFocus
            rows={Math.max(2, draftText.split('\n').length)}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onBlur={() => commitInlineEdit(el)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditingId(null);
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commitInlineEdit(el);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full font-mono text-[13px] leading-snug bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-blue-500 rounded px-1.5 py-1 outline-none resize-y"
          />
        );
      }
      return (
        <input
          autoFocus
          type="text"
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onBlur={() => commitInlineEdit(el)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditingId(null);
            if (e.key === 'Enter') commitInlineEdit(el);
          }}
          onClick={(e) => e.stopPropagation()}
          className={`w-full font-mono text-[13px] bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-blue-500 rounded px-1.5 py-0.5 outline-none ${
            alignCenter ? 'text-center' : ''
          }`}
        />
      );
    }

    const txt = displayOverride ?? el.text;
    return (
      <div
        onDoubleClick={(e) => startInlineEdit(el, e)}
        className={`font-mono text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words ${
          alignCenter ? 'text-center' : ''
        } ${el.disabled ? 'line-through' : ''}`}
      >
        {txt || <span className="text-slate-400 italic">empty</span>}
      </div>
    );
  };

  const renderElementList = (list: NsdElement[], prefix: string): React.ReactNode => {
    if (list.length === 0) {
      return renderInsertSlot(list, 0, `${prefix}-empty`, true);
    }

    return (
      <div className="flex flex-col divide-y divide-slate-800/80 dark:divide-slate-600">
        {list.map((el, idx) => (
          <React.Fragment key={el.id}>
            {idx === 0 && renderInsertSlot(list, 0, `${prefix}-before-0`)}
            {renderElement(el, `${prefix}-${el.id}`)}
            {renderInsertSlot(list, idx + 1, `${prefix}-after-${idx}`)}
          </React.Fragment>
        ))}
      </div>
    );
  };

  const renderElement = (el: NsdElement, pathKey: string): React.ReactNode => {
    const isSelected = selectedId === el.id;
    const isActiveExec = activeExecId === el.id;

    const frameClasses = [
      'relative group/block transition-shadow',
      isActiveExec
        ? 'ring-2 ring-blue-600 ring-inset bg-blue-50/70 dark:bg-blue-950/50 z-10'
        : isSelected
          ? 'ring-2 ring-slate-900 dark:ring-blue-400 ring-inset z-10'
          : '',
    ].join(' ');

    const selectHandler = (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(el.id);
    };

    const commentBanner =
      showComments && el.comment ? (
        <div className="px-3 pt-1.5 text-[11px] text-slate-500 dark:text-slate-400 italic">
          {el.comment}
        </div>
      ) : null;

    switch (el.type) {
      case 'instruction':
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el)} cursor-pointer`}
          >
            {renderGutterBadges(el)}
            {commentBanner}
            <div className="px-3.5 py-2.5 pr-8">{renderEditableText(el)}</div>
          </div>
        );

      case 'call':
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el)} cursor-pointer flex items-stretch`}
          >
            {renderGutterBadges(el)}
            <div className="w-2.5 shrink-0 border-r border-slate-800/80 dark:border-slate-600" />
            <div className="flex-1 px-3 py-2.5 pr-8">
              {commentBanner}
              {renderEditableText(el)}
            </div>
            <div className="w-2.5 shrink-0 border-l border-slate-800/80 dark:border-slate-600" />
          </div>
        );

      case 'jump':
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el)} cursor-pointer flex items-stretch`}
          >
            {renderGutterBadges(el)}
            <svg className="w-4 shrink-0 text-slate-800 dark:text-slate-500" viewBox="0 0 16 40" preserveAspectRatio="none">
              <polyline
                points="15,0 2,20 15,40"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="flex-1 px-2 py-2.5 pr-8">
              {commentBanner}
              {renderEditableText(el)}
            </div>
          </div>
        );

      case 'alternative': {
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            className={`${frameClasses} cursor-pointer`}
          >
            {renderGutterBadges(el)}
            {/* DIN 66261 Diagonal Header */}
            <div
              style={getCustomBgStyle(el)}
              className={`relative min-h-[48px] border-b border-slate-800/80 dark:border-slate-600 flex items-start justify-center px-10 pt-1.5 pb-4 ${getBlockSurface(
                el,
                true
              )}`}
            >
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none text-slate-800/75 dark:text-slate-500"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <line x1="0" y1="0" x2="50" y2="100" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
                <line x1="100" y1="0" x2="50" y2="100" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="absolute left-2.5 bottom-1 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                T
              </span>
              <span className="absolute right-2.5 bottom-1 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                F
              </span>
              <div className="relative z-10 w-full max-w-[72%]">
                {commentBanner}
                {renderEditableText(el, el.text, true)}
              </div>
            </div>

            {/* Two Branches */}
            <div className="grid grid-cols-2 divide-x divide-slate-800/80 dark:divide-slate-600">
              <div className="flex flex-col min-w-[140px]">
                {renderElementList(el.thenBranch || [], `${pathKey}-then`)}
              </div>
              <div className="flex flex-col min-w-[140px]">
                {renderElementList(el.elseBranch || [], `${pathKey}-else`)}
              </div>
            </div>
          </div>
        );
      }

      case 'case': {
        const cases = el.cases || [];
        const allCols = [
          ...cases.map((c) => ({ id: c.id, label: c.label, body: c.body })),
          ...(el.hasDefault ? [{ id: 'default', label: 'default', body: el.defaultBranch || [] }] : []),
        ];
        const colCount = Math.max(1, allCols.length);
        const splitPct = ((colCount - 1) / colCount) * 100;

        return (
          <div data-nsd-id={el.id} onClick={selectHandler} className={`${frameClasses} cursor-pointer`}>
            {renderGutterBadges(el)}
            <div
              style={getCustomBgStyle(el)}
              className={`relative border-b border-slate-800/80 dark:border-slate-600 pt-2 ${getBlockSurface(
                el,
                true
              )}`}
            >
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none text-slate-800/75 dark:text-slate-500"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <line
                  x1="0"
                  y1="0"
                  x2={splitPct}
                  y2="100"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1="100"
                  y1="0"
                  x2={splitPct}
                  y2="100"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="relative z-10 px-6 pb-2 flex justify-center">
                {renderEditableText(el, el.text, true)}
              </div>
              <div
                className="relative z-10 grid"
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(100px, 1fr))` }}
              >
                {allCols.map((col) => (
                  <div
                    key={col.id}
                    className="px-2 py-1 text-center font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-r last:border-r-0 border-slate-300/60 dark:border-slate-700/60"
                  >
                    {col.label}
                  </div>
                ))}
              </div>
            </div>
            <div
              className="grid divide-x divide-slate-800/80 dark:divide-slate-600"
              style={{ gridTemplateColumns: `repeat(${colCount}, minmax(100px, 1fr))` }}
            >
              {allCols.map((col) => (
                <div key={col.id} className="flex flex-col">
                  {renderElementList(col.body, `${pathKey}-case-${col.id}`)}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'for':
      case 'while':
      case 'forever': {
        const displayLabel =
          el.type === 'while'
            ? `while ${el.text}`
            : el.type === 'forever'
              ? 'forever'
              : el.text;
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el, false)} cursor-pointer`}
          >
            {renderGutterBadges(el)}
            <div className={`px-3.5 py-2 pr-8 ${getBlockSurface(el, true)}`}>
              {commentBanner}
              {renderEditableText(el, el.type === 'while' && editingId !== el.id ? displayLabel : undefined)}
            </div>
            <div className="flex">
              <div className="w-6 shrink-0" />
              <div className="flex-1 border-t border-l border-slate-800/80 dark:border-slate-600 bg-white dark:bg-slate-900">
                {renderElementList(el.body || [], `${pathKey}-body`)}
              </div>
            </div>
          </div>
        );
      }

      case 'repeat': {
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el, false)} cursor-pointer`}
          >
            {renderGutterBadges(el)}
            <div className="flex">
              <div className="w-6 shrink-0" />
              <div className="flex-1 border-b border-l border-slate-800/80 dark:border-slate-600 bg-white dark:bg-slate-900">
                {renderElementList(el.body || [], `${pathKey}-repeat`)}
              </div>
            </div>
            <div className={`px-3.5 py-2 pr-8 ${getBlockSurface(el, true)}`}>
              {commentBanner}
              {renderEditableText(el, editingId !== el.id ? `until ${el.text}` : undefined)}
            </div>
          </div>
        );
      }

      case 'try': {
        return (
          <div
            data-nsd-id={el.id}
            onClick={selectHandler}
            style={getCustomBgStyle(el)}
            className={`${frameClasses} ${getBlockSurface(el, false)} cursor-pointer`}
          >
            {renderGutterBadges(el)}
            <div className={`px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 ${getBlockSurface(el, true)}`}>
              try
            </div>
            <div className="flex">
              <div className="w-6 shrink-0" />
              <div className="flex-1 border-y border-l border-slate-800/80 dark:border-slate-600 bg-white dark:bg-slate-900">
                {renderElementList(el.tryBranch || [], `${pathKey}-try`)}
              </div>
            </div>
            <div className={`px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 ${getBlockSurface(el, true)}`}>
              catch ({el.catchVar || 'err'})
            </div>
            <div className="flex">
              <div className="w-6 shrink-0" />
              <div className="flex-1 border-t border-l border-slate-800/80 dark:border-slate-600 bg-white dark:bg-slate-900">
                {renderElementList(el.catchBranch || [], `${pathKey}-catch`)}
              </div>
            </div>
            {(el.finallyBranch || []).length > 0 && (
              <>
                <div className={`px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 border-t border-slate-800/80 dark:border-slate-600 ${getBlockSurface(el, true)}`}>
                  finally
                </div>
                <div className="flex">
                  <div className="w-6 shrink-0" />
                  <div className="flex-1 border-t border-l border-slate-800/80 dark:border-slate-600 bg-white dark:bg-slate-900">
                    {renderElementList(el.finallyBranch || [], `${pathKey}-finally`)}
                  </div>
                </div>
              </>
            )}
          </div>
        );
      }

      case 'parallel': {
        const branches = el.branches || [];
        return (
          <div data-nsd-id={el.id} onClick={selectHandler} className={`${frameClasses} cursor-pointer`}>
            {renderGutterBadges(el)}
            <div
              className={`relative border-b border-slate-800/80 dark:border-slate-600 py-1.5 px-6 text-center font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 ${getBlockSurface(
                el,
                true
              )}`}
            >
              <svg className="absolute inset-0 w-full h-full pointer-events-none text-slate-800/75 dark:text-slate-500" viewBox="0 0 100 100" preserveAspectRatio="none">
                <line x1="0" y1="60" x2="8" y2="0" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
                <line x1="92" y1="0" x2="100" y2="60" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
              </svg>
              parallel ({branches.length})
            </div>
            <div
              className="grid divide-x divide-slate-800/80 dark:divide-slate-600"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, branches.length)}, minmax(120px, 1fr))` }}
            >
              {branches.map((b) => (
                <div key={b.id} className="flex flex-col">
                  {renderElementList(b.body, `${pathKey}-par-${b.id}`)}
                </div>
              ))}
            </div>
          </div>
        );
      }
    }
  };

  const signature =
    diagram.kind === 'main' ? diagram.name : `${diagram.name}(${diagram.params.join(', ')})`;

  return (
    <div
      onClick={() => onSelect(null)}
      className="inline-block min-w-[460px] max-w-[920px] rounded-md border-[1.5px] border-slate-900 dark:border-slate-500 bg-white dark:bg-slate-900 shadow-sm overflow-visible"
    >
      {/* Diagram Header */}
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          onEditHeader();
        }}
        className="flex items-center justify-between gap-4 px-4 py-2.5 border-b-[1.5px] border-slate-900 dark:border-slate-500 bg-slate-100/90 dark:bg-slate-800/90 cursor-pointer"
      >
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="font-semibold text-[15px] tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {signature}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {diagram.kind === 'main' ? 'Program' : diagram.kind === 'sub' ? 'Subroutine' : 'Includable'}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEditHeader();
          }}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
        >
          Rename
        </button>
      </div>

      {/* Body Elements */}
      <div className="relative">{renderElementList(diagram.children, diagram.id)}</div>
    </div>
  );
};
