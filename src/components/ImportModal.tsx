import React, { useState } from 'react';
import { Code2, FileUp, X } from 'lucide-react';
import type { NsdDiagram } from '../types/nsd';
import { importSourceCodeToDiagram } from '../utils/codeImporter';
import { importDiagramFromNsdXml } from '../utils/nsdXml';

interface ImportModalProps {
  onClose: () => void;
  onImportDiagram: (diagram: NsdDiagram) => void;
}

const SAMPLE_SNIPPET = `def binary_search(arr, target):
  low = 0
  high = len(arr) - 1
  while low <= high:
    mid = floor((low + high) / 2)
    if arr[mid] == target:
      return mid
    else:
      if arr[mid] < target:
        low = mid + 1
      else:
        high = mid - 1
  return -1`;

export const ImportModal: React.FC<ImportModalProps> = ({ onClose, onImportDiagram }) => {
  const [tab, setTab] = useState<'code' | 'file'>('code');
  const [sourceText, setSourceText] = useState(SAMPLE_SNIPPET);
  const [nameOverride, setNameOverride] = useState('BinarySearch');
  const [error, setError] = useState<string | null>(null);

  const handleImportCode = () => {
    setError(null);
    try {
      if (!sourceText.trim()) {
        setError('Paste Python, JavaScript/C, or Pseudocode source code first.');
        return;
      }
      const diag = importSourceCodeToDiagram(sourceText, nameOverride.trim() || 'ImportedAlgorithm');
      onImportDiagram(diag);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse source code.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(content) as NsdDiagram;
        if (!parsed || !Array.isArray(parsed.children)) {
          throw new Error('Invalid JSON diagram file.');
        }
        onImportDiagram({ ...parsed, updatedAt: Date.now() });
        onClose();
      } else if (file.name.toLowerCase().endsWith('.nsd') || content.trim().startsWith('<')) {
        const diag = importDiagramFromNsdXml(content);
        onImportDiagram(diag);
        onClose();
      } else {
        const diag = importSourceCodeToDiagram(content, file.name.replace(/\.[^.]+$/, ''));
        onImportDiagram(diag);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import file.');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Import Diagram or Reverse-Engineer Code
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'code'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code to Diagram</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'file'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Open .nsd / .json / Source File</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {tab === 'code' ? (
            <>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Fallback Diagram Name (if no function header)
                </label>
                <input
                  type="text"
                  value={nameOverride}
                  onChange={(e) => setNameOverride(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Paste Python, JavaScript/C/Java, or Pseudocode
                </label>
                <textarea
                  rows={11}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  className="w-full font-mono text-xs leading-relaxed p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />
              </div>
            </>
          ) : (
            <label className="flex flex-col items-center justify-center gap-3 p-10 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 cursor-pointer hover:border-blue-500 transition-colors">
              <FileUp className="w-7 h-7 text-slate-400" />
              <div className="text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Choose a Structorizer <span className="font-mono">.nsd</span>, <span className="font-mono">.json</span>, or code file
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Compatible with standard Structorizer.Desktop XML exports
                </p>
              </div>
              <input
                type="file"
                accept=".nsd,.xml,.json,.py,.js,.c,.cpp,.java,.txt"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          )}

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          {tab === 'code' && (
            <button
              type="button"
              onClick={handleImportCode}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              Generate Diagram
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
