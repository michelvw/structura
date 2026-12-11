import type {
  CallFrame,
  ConsoleLine,
  ExecutionSnapshot,
  NsdDiagram,
  NsdElement,
  TurtleState,
} from '../types/nsd';
import { parseForHeader } from './codeGenerator';
import { createId } from './treeOps';

export function createInitialTurtle(): TurtleState {
  return {
    x: 0,
    y: 0,
    angle: 0,
    penDown: true,
    color: '#2563eb',
    lineWidth: 2,
    segments: [],
  };
}

export function formatRuntimeValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (val === null) return 'null';
  if (Array.isArray(val)) return `[${val.map((v) => formatRuntimeValue(v)).join(', ')}]`;
  if (typeof val === 'string') return val;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

class BreakSignal {
  constructor(public kind: 'break' | 'continue' | 'return', public value?: unknown) {}
}

export interface StepYield {
  kind: 'step' | 'input';
  diagramId: string;
  elementId: string;
  prompt?: string;
}

export class DiagramRunner {
  private diagramsByName = new Map<string, NsdDiagram>();
  private generator: Generator<StepYield, unknown, string | undefined> | null = null;
  private rootDiagram: NsdDiagram;
  private frames: CallFrame[] = [];
  private consoleLines: ConsoleLine[] = [];
  private hitCounts: Record<string, number> = {};
  private changedVars: string[] = [];
  private turtle: TurtleState = createInitialTurtle();
  private stepsExecuted = 0;
  private activeDiagramId: string;
  private activeElementId: string | null = null;
  private status: ExecutionSnapshot['status'] = 'idle';
  private inputPrompt?: string;
  private errorMessage?: string;
  private maxSteps = 25000;

  constructor(diagrams: NsdDiagram[], entryDiagramId: string) {
    for (const d of diagrams) {
      this.diagramsByName.set(d.name.toLowerCase(), d);
    }
    this.rootDiagram = diagrams.find((d) => d.id === entryDiagramId) || diagrams[0];
    this.activeDiagramId = this.rootDiagram.id;
  }

  public start(): ExecutionSnapshot {
    this.frames = [];
    this.consoleLines = [];
    this.hitCounts = {};
    this.changedVars = [];
    this.turtle = createInitialTurtle();
    this.stepsExecuted = 0;
    this.activeDiagramId = this.rootDiagram.id;
    this.activeElementId = null;
    this.errorMessage = undefined;
    this.inputPrompt = undefined;
    this.status = 'paused';
    this.generator = this.runDiagram(this.rootDiagram, []);
    return this.step();
  }

  public step(inputAnswer?: string): ExecutionSnapshot {
    if (!this.generator || this.status === 'finished' || this.status === 'error') {
      return this.getSnapshot();
    }
    try {
      const next = this.generator.next(inputAnswer);
      if (next.done) {
        this.status = 'finished';
        this.activeElementId = null;
        this.inputPrompt = undefined;
      } else {
        const y = next.value;
        this.activeDiagramId = y.diagramId;
        this.activeElementId = y.elementId;
        if (y.kind === 'input') {
          this.status = 'waiting_input';
          this.inputPrompt = y.prompt || 'Enter value:';
        } else {
          this.status = 'paused';
          this.inputPrompt = undefined;
        }
      }
    } catch (err) {
      this.status = 'error';
      this.errorMessage = err instanceof Error ? err.message : String(err);
      this.consoleLines.push({
        id: createId('con'),
        kind: 'error',
        text: this.errorMessage,
      });
    }
    return this.getSnapshot();
  }

  public getSnapshot(): ExecutionSnapshot {
    const topFrame = this.frames[this.frames.length - 1];
    return {
      status: this.status,
      activeDiagramId: this.activeDiagramId,
      activeElementId: this.activeElementId,
      variables: topFrame ? { ...topFrame.variables } : {},
      changedVars: [...this.changedVars],
      callStack: this.frames.map((f) => ({
        diagramName: f.diagramName,
        variables: { ...f.variables },
      })),
      consoleLines: [...this.consoleLines],
      hitCounts: { ...this.hitCounts },
      stepsExecuted: this.stepsExecuted,
      inputPrompt: this.inputPrompt,
      errorMessage: this.errorMessage,
      turtle: {
        ...this.turtle,
        segments: [...this.turtle.segments],
      },
    };
  }

  private recordHit(elementId: string) {
    this.stepsExecuted += 1;
    if (this.stepsExecuted > this.maxSteps) {
      throw new Error(`Execution stopped after ${this.maxSteps} steps (possible infinite loop).`);
    }
    this.hitCounts[elementId] = (this.hitCounts[elementId] || 0) + 1;
  }

  private evalExpr(rawExpr: string, vars: Record<string, unknown>): unknown {
    const trimmed = rawExpr.trim();
    if (!trimmed) return undefined;

    // Normalize pseudo operators to JS only outside quoted string literals
    const expr = trimmed.replace(
      /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|([^"']+)/g,
      (_match, quoted: string | undefined, unquoted: string | undefined) => {
        if (quoted) return quoted;
        return (unquoted || '')
          .replace(/<>/g, '!==')
          .replace(/(?<![=!<>])=(?!=)/g, '===')
          .replace(/\band\b/gi, '&&')
          .replace(/\bor\b/gi, '||')
          .replace(/\bnot\b/gi, '!')
          .replace(/\bmod\b/gi, '%')
          .replace(/\bdiv\b/gi, '/');
      }
    );

    const builtins: Record<string, unknown> = {
      sqrt: Math.sqrt,
      abs: Math.abs,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      min: Math.min,
      max: Math.max,
      pow: Math.pow,
      sin: (deg: number) => Math.sin((deg * Math.PI) / 180),
      cos: (deg: number) => Math.cos((deg * Math.PI) / 180),
      random: (n?: number) => (n !== undefined ? Math.floor(Math.random() * n) : Math.random()),
      length: (v: unknown) => (typeof v === 'string' || Array.isArray(v) ? v.length : 0),
      len: (v: unknown) => (typeof v === 'string' || Array.isArray(v) ? v.length : 0),
      toNumber: (v: unknown) => Number(v),
      toString: (v: unknown) => formatRuntimeValue(v),
      append: (arr: unknown[], val: unknown) => [...arr, val],
      str: (v: unknown) => formatRuntimeValue(v),
      PI: Math.PI,
      True: true,
      False: false,
      None: null,
    };

    const reservedWords = new Set([
      'true', 'false', 'null', 'undefined', 'break', 'case', 'catch', 'class',
      'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum',
      'export', 'extends', 'finally', 'for', 'function', 'if', 'import', 'in',
      'instanceof', 'let', 'new', 'return', 'super', 'switch', 'this', 'throw',
      'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'await',
    ]);

    const scope: Record<string, unknown> = { ...builtins, ...vars };
    const keys = Object.keys(scope).filter(
      (k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) && !reservedWords.has(k)
    );
    const values = keys.map((k) => scope[k]);

    try {
      const fn = new Function(...keys, `"use strict"; return (${expr});`);
      return fn(...values);
    } catch (e) {
      throw new Error(`Could not evaluate "${rawExpr}": ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private formatOutputExpression(rawExpr: string, vars: Record<string, unknown>): string {
    // Handle `"Sorted: " + arr` nicely by splitting top-level `+` if any side evaluates to array
    const val = this.evalExpr(rawExpr, vars);
    if (typeof val === 'string') return val;
    return formatRuntimeValue(val);
  }

  private handleTurtleCommand(cmd: string, args: unknown[]): boolean {
    const name = cmd.toLowerCase();
    const num = (idx: number, def = 0) => (typeof args[idx] === 'number' ? (args[idx] as number) : Number(args[idx] ?? def));
    switch (name) {
      case 'forward':
      case 'fd': {
        const dist = num(0, 20);
        const rad = ((this.turtle.angle - 90) * Math.PI) / 180;
        const nx = this.turtle.x + Math.cos(rad) * dist;
        const ny = this.turtle.y + Math.sin(rad) * dist;
        if (this.turtle.penDown) {
          this.turtle.segments.push({
            x1: this.turtle.x,
            y1: this.turtle.y,
            x2: nx,
            y2: ny,
            color: this.turtle.color,
            width: this.turtle.lineWidth,
          });
        }
        this.turtle.x = nx;
        this.turtle.y = ny;
        return true;
      }
      case 'backward':
      case 'bk': {
        return this.handleTurtleCommand('forward', [-num(0, 20)]);
      }
      case 'right':
      case 'rt': {
        this.turtle.angle = (this.turtle.angle + num(0, 90)) % 360;
        return true;
      }
      case 'left':
      case 'lt': {
        this.turtle.angle = (this.turtle.angle - num(0, 90) + 360) % 360;
        return true;
      }
      case 'penup':
      case 'pu': {
        this.turtle.penDown = false;
        return true;
      }
      case 'pendown':
      case 'pd': {
        this.turtle.penDown = true;
        return true;
      }
      case 'setcolor':
      case 'color': {
        if (args[0]) this.turtle.color = String(args[0]);
        return true;
      }
      case 'setwidth': {
        this.turtle.lineWidth = Math.max(1, num(0, 2));
        return true;
      }
      case 'goto': {
        const nx = num(0, 0);
        const ny = num(1, 0);
        if (this.turtle.penDown) {
          this.turtle.segments.push({
            x1: this.turtle.x,
            y1: this.turtle.y,
            x2: nx,
            y2: ny,
            color: this.turtle.color,
            width: this.turtle.lineWidth,
          });
        }
        this.turtle.x = nx;
        this.turtle.y = ny;
        return true;
      }
      case 'clear':
      case 'home': {
        this.turtle = createInitialTurtle();
        return true;
      }
      default:
        return false;
    }
  }

  private *runDiagram(
    diagram: NsdDiagram,
    args: unknown[]
  ): Generator<StepYield, unknown, string | undefined> {
    const vars: Record<string, unknown> = {};
    diagram.params.forEach((p, idx) => {
      vars[p] = args[idx];
    });
    this.frames.push({ diagramName: diagram.name, variables: vars });
    try {
      yield* this.runBlock(diagram, diagram.children, vars);
      return undefined;
    } catch (sig) {
      if (sig instanceof BreakSignal && sig.kind === 'return') {
        return sig.value;
      }
      throw sig;
    } finally {
      this.frames.pop();
    }
  }

  private *runBlock(
    diagram: NsdDiagram,
    elements: NsdElement[],
    vars: Record<string, unknown>
  ): Generator<StepYield, void, string | undefined> {
    for (const el of elements) {
      if (el.disabled) continue;

      this.recordHit(el.id);
      this.changedVars = [];
      yield { kind: 'step', diagramId: diagram.id, elementId: el.id };

      switch (el.type) {
        case 'instruction': {
          for (const rawLine of el.text.split('\n')) {
            const line = rawLine.trim();
            if (!line) continue;

            // OUTPUT / PRINT
            const outMatch = line.match(/^(?:OUTPUT|PRINT|WRITE)\s+(.+)$/i);
            if (outMatch) {
              // Special handling for `"label" + arr` so arrays print nicely
              const rawArg = outMatch[1].trim();
              const concatStrArr = rawArg.match(/^("[^"]*"|'[^']*')\s*\+\s*([A-Za-z_]\w*)$/);
              let text: string;
              if (concatStrArr) {
                const prefix = this.evalExpr(concatStrArr[1], vars);
                const val = vars[concatStrArr[2]];
                text = `${String(prefix)}${formatRuntimeValue(val)}`;
              } else {
                text = this.formatOutputExpression(rawArg, vars);
              }
              this.consoleLines.push({ id: createId('con'), kind: 'output', text });
              continue;
            }

            // INPUT / READ
            const inMatch = line.match(/^(?:INPUT|READ)\s+(?:("[^"]*"|'[^']*')\s*,?\s*)?([A-Za-z_]\w*)$/i);
            if (inMatch) {
              const promptText = inMatch[1]
                ? String(this.evalExpr(inMatch[1], vars))
                : `Enter ${inMatch[2]}:`;
              const answer = yield {
                kind: 'input',
                diagramId: diagram.id,
                elementId: el.id,
                prompt: promptText,
              };
              const trimmed = (answer ?? '').trim();
              const parsed =
                trimmed === ''
                  ? ''
                  : !Number.isNaN(Number(trimmed))
                    ? Number(trimmed)
                    : trimmed === 'true'
                      ? true
                      : trimmed === 'false'
                        ? false
                        : trimmed;
              vars[inMatch[2]] = parsed;
              this.changedVars.push(inMatch[2]);
              this.consoleLines.push({
                id: createId('con'),
                kind: 'input',
                text: `${promptText} ${String(parsed)}`,
              });
              continue;
            }

            // Array element assignment: arr[idx] <- val
            const arrAssign = line.match(/^([A-Za-z_]\w*)\[(.+?)\]\s*(?:<-|:=|=)\s*(.+)$/);
            if (arrAssign) {
              const [, arrName, idxExpr, valExpr] = arrAssign;
              const arr = vars[arrName];
              if (!Array.isArray(arr)) {
                throw new Error(`"${arrName}" is not an array.`);
              }
              const idx = Number(this.evalExpr(idxExpr, vars));
              const val = this.evalExpr(valExpr, vars);
              arr[idx] = val;
              this.changedVars.push(arrName);
              continue;
            }

            // Variable assignment: x <- expr
            const assignMatch = line.match(/^([A-Za-z_]\w*)\s*(?:<-|:=|=)\s*(.+)$/);
            if (assignMatch) {
              const [, varName, rhs] = assignMatch;
              const val = this.evalExpr(rhs, vars);
              vars[varName] = val;
              this.changedVars.push(varName);
              continue;
            }

            // Turtle or function call expression
            const callMatch = line.match(/^([A-Za-z_]\w*)\s*\(([^)]*)\)$/);
            if (callMatch) {
              const [, fnName, rawArgs] = callMatch;
              const argVals = rawArgs.trim()
                ? this.splitTopLevelArgs(rawArgs).map((a) => this.evalExpr(a, vars))
                : [];
              if (this.handleTurtleCommand(fnName, argVals)) continue;

              const targetDiag = this.diagramsByName.get(fnName.toLowerCase());
              if (targetDiag) {
                yield* this.runDiagram(targetDiag, argVals);
                continue;
              }
            }

            // Fallback evaluation
            this.evalExpr(line, vars);
          }
          break;
        }

        case 'call': {
          const text = el.text.trim();
          const assignCall = text.match(/^([A-Za-z_]\w*)\s*(?:<-|:=|=)\s*([A-Za-z_]\w*)\s*\((.*)\)$/);
          const bareCall = text.match(/^([A-Za-z_]\w*)\s*\((.*)\)$/);
          const match = assignCall || bareCall;
          if (!match) {
            throw new Error(`Invalid subroutine call syntax: "${text}"`);
          }
          const targetVar = assignCall ? assignCall[1] : null;
          const fnName = assignCall ? assignCall[2] : bareCall![1];
          const rawArgs = assignCall ? assignCall[3] : bareCall![2];
          const argVals = rawArgs.trim()
            ? this.splitTopLevelArgs(rawArgs).map((a) => this.evalExpr(a, vars))
            : [];

          if (this.handleTurtleCommand(fnName, argVals)) {
            break;
          }

          const targetDiag = this.diagramsByName.get(fnName.toLowerCase());
          if (!targetDiag) {
            throw new Error(`Subroutine "${fnName}" not found in workspace diagrams.`);
          }
          const retVal = yield* this.runDiagram(targetDiag, argVals);
          if (targetVar) {
            vars[targetVar] = retVal;
            this.changedVars.push(targetVar);
          }
          break;
        }

        case 'jump': {
          const t = el.text.trim();
          if (/^break$/i.test(t)) throw new BreakSignal('break');
          if (/^continue$/i.test(t)) throw new BreakSignal('continue');
          if (/^exit$/i.test(t)) throw new BreakSignal('return', undefined);
          const retM = t.match(/^return(?:\s+(.+))?$/i);
          if (retM) {
            const val = retM[1] ? this.evalExpr(retM[1], vars) : undefined;
            throw new BreakSignal('return', val);
          }
          break;
        }

        case 'alternative': {
          const cond = Boolean(this.evalExpr(el.text, vars));
          if (cond) {
            yield* this.runBlock(diagram, el.thenBranch || [], vars);
          } else {
            yield* this.runBlock(diagram, el.elseBranch || [], vars);
          }
          break;
        }

        case 'case': {
          const switchVal = this.evalExpr(el.text, vars);
          let matched = false;
          for (const c of el.cases || []) {
            const labels = c.label.split(',').map((s) => s.trim());
            const isMatch = labels.some((lbl) => {
              const evaluated = this.evalExpr(lbl, vars);
              return evaluated === switchVal || String(evaluated) === String(switchVal);
            });
            if (isMatch) {
              matched = true;
              yield* this.runBlock(diagram, c.body, vars);
              break;
            }
          }
          if (!matched && el.hasDefault) {
            yield* this.runBlock(diagram, el.defaultBranch || [], vars);
          }
          break;
        }

        case 'for': {
          const parsed = parseForHeader(el.text);
          if (parsed.kind === 'foreach') {
            const iter = this.evalExpr(parsed.iterable || '[]', vars);
            if (!Array.isArray(iter)) throw new Error(`"${parsed.iterable}" is not iterable.`);
            for (const item of iter) {
              vars[parsed.varName] = item;
              this.changedVars = [parsed.varName];
              try {
                yield* this.runBlock(diagram, el.body || [], vars);
              } catch (sig) {
                if (sig instanceof BreakSignal && sig.kind === 'break') break;
                if (sig instanceof BreakSignal && sig.kind === 'continue') continue;
                throw sig;
              }
            }
          } else {
            const start = Number(this.evalExpr(parsed.start || '0', vars));
            const end = Number(this.evalExpr(parsed.end || '10', vars));
            const step = Number(this.evalExpr(parsed.step || '1', vars)) || 1;
            for (
              let idx = start;
              step > 0 ? idx <= end : idx >= end;
              idx += step
            ) {
              vars[parsed.varName] = idx;
              this.changedVars = [parsed.varName];
              try {
                yield* this.runBlock(diagram, el.body || [], vars);
              } catch (sig) {
                if (sig instanceof BreakSignal && sig.kind === 'break') break;
                if (sig instanceof BreakSignal && sig.kind === 'continue') continue;
                throw sig;
              }
            }
          }
          break;
        }

        case 'while': {
          while (Boolean(this.evalExpr(el.text, vars))) {
            try {
              yield* this.runBlock(diagram, el.body || [], vars);
            } catch (sig) {
              if (sig instanceof BreakSignal && sig.kind === 'break') break;
              if (sig instanceof BreakSignal && sig.kind === 'continue') continue;
              throw sig;
            }
            this.recordHit(el.id);
          }
          break;
        }

        case 'repeat': {
          do {
            try {
              yield* this.runBlock(diagram, el.body || [], vars);
            } catch (sig) {
              if (sig instanceof BreakSignal && sig.kind === 'break') break;
              if (sig instanceof BreakSignal && sig.kind === 'continue') continue;
              throw sig;
            }
            this.recordHit(el.id);
          } while (!Boolean(this.evalExpr(el.text, vars)));
          break;
        }

        case 'forever': {
          while (true) {
            try {
              yield* this.runBlock(diagram, el.body || [], vars);
            } catch (sig) {
              if (sig instanceof BreakSignal && sig.kind === 'break') break;
              if (sig instanceof BreakSignal && sig.kind === 'continue') continue;
              throw sig;
            }
            this.recordHit(el.id);
          }
          break;
        }

        case 'try': {
          try {
            yield* this.runBlock(diagram, el.tryBranch || [], vars);
          } catch (err) {
            if (err instanceof BreakSignal) throw err;
            vars[el.catchVar || 'err'] = err instanceof Error ? err.message : String(err);
            this.changedVars = [el.catchVar || 'err'];
            yield* this.runBlock(diagram, el.catchBranch || [], vars);
          } finally {
            if ((el.finallyBranch || []).length > 0) {
              yield* this.runBlock(diagram, el.finallyBranch || [], vars);
            }
          }
          break;
        }

        case 'parallel': {
          for (const b of el.branches || []) {
            yield* this.runBlock(diagram, b.body, vars);
          }
          break;
        }
      }
    }
  }

  private splitTopLevelArgs(raw: string): string[] {
    const args: string[] = [];
    let depth = 0;
    let inQuote: string | null = null;
    let cur = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (inQuote) {
        cur += ch;
        if (ch === inQuote && raw[i - 1] !== '\\') inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
        cur += ch;
      } else if (ch === '(' || ch === '[') {
        depth++;
        cur += ch;
      } else if (ch === ')' || ch === ']') {
        depth--;
        cur += ch;
      } else if (ch === ',' && depth === 0) {
        args.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) args.push(cur.trim());
    return args;
  }
}
