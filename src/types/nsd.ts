export type ElementType =
  | 'instruction'
  | 'alternative'
  | 'case'
  | 'for'
  | 'while'
  | 'repeat'
  | 'forever'
  | 'call'
  | 'jump'
  | 'try'
  | 'parallel';

export type DiagramKind = 'main' | 'sub' | 'includable';

export interface CaseBranch {
  id: string;
  label: string;
  body: NsdElement[];
}

export interface ParallelBranch {
  id: string;
  body: NsdElement[];
}

export interface NsdElement {
  id: string;
  type: ElementType;
  text: string;
  comment?: string;
  color?: string;
  disabled?: boolean;
  breakpoint?: boolean;
  // Alternative (IF / THEN / ELSE)
  thenBranch?: NsdElement[];
  elseBranch?: NsdElement[];
  // Case (SWITCH)
  cases?: CaseBranch[];
  defaultBranch?: NsdElement[];
  hasDefault?: boolean;
  // Loops (FOR / WHILE / REPEAT / FOREVER)
  body?: NsdElement[];
  // Try / Catch / Finally
  tryBranch?: NsdElement[];
  catchVar?: string;
  catchBranch?: NsdElement[];
  finallyBranch?: NsdElement[];
  // Parallel
  branches?: ParallelBranch[];
}

export interface NsdDiagram {
  id: string;
  name: string;
  kind: DiagramKind;
  params: string[];
  returnType?: string;
  originNote?: string;
  children: NsdElement[];
  updatedAt: number;
}

export type DiagramPaletteMode = 'modern' | 'classic' | 'din';

export type ExportLanguage =
  | 'python'
  | 'javascript'
  | 'java'
  | 'c'
  | 'cpp'
  | 'csharp'
  | 'pascal'
  | 'pseudocode';

export interface DiagnosticItem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  elementId?: string;
  message: string;
  hint?: string;
}

export interface TurtleSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

export interface TurtleState {
  x: number;
  y: number;
  angle: number; // degrees, 0 = up (north), 90 = right (east)
  penDown: boolean;
  color: string;
  lineWidth: number;
  segments: TurtleSegment[];
}

export interface ConsoleLine {
  id: string;
  kind: 'output' | 'input' | 'error' | 'system';
  text: string;
}

export interface CallFrame {
  diagramName: string;
  variables: Record<string, unknown>;
}

export interface ExecutionSnapshot {
  status: 'idle' | 'running' | 'paused' | 'waiting_input' | 'finished' | 'error';
  activeDiagramId: string;
  activeElementId: string | null;
  variables: Record<string, unknown>;
  changedVars: string[];
  callStack: CallFrame[];
  consoleLines: ConsoleLine[];
  hitCounts: Record<string, number>;
  stepsExecuted: number;
  inputPrompt?: string;
  errorMessage?: string;
  turtle: TurtleState;
}
