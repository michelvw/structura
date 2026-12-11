import type { NsdDiagram, NsdElement } from '../types/nsd';
import { createId } from './treeOps';

/**
 * Reverse-engineers structured Python, JS/C/Java-like, or Pseudocode source code
 * into an editable Nassi-Shneiderman Diagram AST.
 */
export function importSourceCodeToDiagram(source: string, fallbackName = 'ImportedAlgorithm'): NsdDiagram {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  let diagramName = fallbackName;
  let params: string[] = [];

  // Detect function / program header on first non-empty line
  const cleanedLines: { indent: number; text: string }[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    const indent = line.search(/\S/);
    cleanedLines.push({ indent: indent === -1 ? 0 : indent, text: trimmed });
  }

  if (cleanedLines.length > 0) {
    const first = cleanedLines[0].text;
    const pyDef = first.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/);
    const jsFn = first.match(/^(?:export\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{?/);
    const pseudoFn = first.match(/^(?:PROGRAM|SUBROUTINE|PROCEDURE|FUNCTION)\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?/i);
    if (pyDef) {
      diagramName = pyDef[1];
      params = pyDef[2].split(',').map((s) => s.trim()).filter(Boolean);
      cleanedLines.shift();
    } else if (jsFn) {
      diagramName = jsFn[1];
      params = jsFn[2].split(',').map((s) => s.trim()).filter(Boolean);
      cleanedLines.shift();
      if (cleanedLines[cleanedLines.length - 1]?.text === '}') cleanedLines.pop();
    } else if (pseudoFn) {
      diagramName = pseudoFn[1];
      params = (pseudoFn[2] || '').split(',').map((s) => s.trim()).filter(Boolean);
      cleanedLines.shift();
      if (/^END\s+/i.test(cleanedLines[cleanedLines.length - 1]?.text || '')) cleanedLines.pop();
    }
  }

  const usesBraces = cleanedLines.some((l) => l.text.endsWith('{') || l.text === '}');
  const children = usesBraces ? parseBraceBlocks(cleanedLines) : parseIndentBlocks(cleanedLines);

  return {
    id: createId('diag'),
    name: diagramName,
    kind: params.length > 0 ? 'sub' : 'main',
    params,
    children,
    updatedAt: Date.now(),
  };
}

function normalizeStatement(text: string): string {
  let s = text.trim().replace(/;$/, '').replace(/\{$/, '').trim();
  s = s.replace(/^(?:let|const|var|int|float|double|string|boolean|auto)\s+/, '');
  const printMatch = s.match(/^(?:print|console\.log|System\.out\.println)\s*\((.*)\)$/);
  if (printMatch) return `OUTPUT ${printMatch[1]}`;
  return s;
}

function parseIndentBlocks(lines: { indent: number; text: string }[]): NsdElement[] {
  let i = 0;

  function parseSection(minIndent: number): NsdElement[] {
    const out: NsdElement[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.indent < minIndent) break;
      const t = cur.text;

      if (/^(?:else:|elif\b|ELSE\b|END\s+IF\b|END\s+FOR\b|END\s+WHILE\b|UNTIL\b|END\s+TRY\b|except\b|finally\b)/i.test(t)) {
        break;
      }

      // IF
      const ifMatch = t.match(/^(?:if|IF)\s+(.+?)(?::|\s+THEN)?$/i);
      if (ifMatch) {
        const cond = ifMatch[1].replace(/^\((.*)\)$/, '$1').trim();
        const baseIndent = cur.indent;
        i++;
        const childIndent = i < lines.length && lines[i].indent > baseIndent ? lines[i].indent : baseIndent + 2;
        const thenBranch = parseSection(childIndent);
        let elseBranch: NsdElement[] = [];
        if (i < lines.length && lines[i].indent === baseIndent && /^(?:else:|ELSE\b)/i.test(lines[i].text)) {
          i++;
          const elseIndent = i < lines.length && lines[i].indent > baseIndent ? lines[i].indent : baseIndent + 2;
          elseBranch = parseSection(elseIndent);
        }
        if (i < lines.length && /^END\s+IF/i.test(lines[i].text)) i++;
        out.push({
          id: createId('alternative'),
          type: 'alternative',
          text: cond,
          thenBranch,
          elseBranch,
        });
        continue;
      }

      // WHILE
      const whileMatch = t.match(/^(?:while|WHILE)\s+(.+?)(?::|\s+DO)?$/i);
      if (whileMatch) {
        const cond = whileMatch[1].replace(/^\((.*)\)$/, '$1').trim();
        const baseIndent = cur.indent;
        i++;
        const childIndent = i < lines.length && lines[i].indent > baseIndent ? lines[i].indent : baseIndent + 2;
        const body = parseSection(childIndent);
        if (i < lines.length && /^END\s+WHILE/i.test(lines[i].text)) i++;
        if (cond.toLowerCase() === 'true') {
          out.push({ id: createId('forever'), type: 'forever', text: 'forever', body });
        } else {
          out.push({ id: createId('while'), type: 'while', text: cond, body });
        }
        continue;
      }

      // FOR
      const forRangeMatch = t.match(/^for\s+([A-Za-z_]\w*)\s+in\s+range\(([^,)]+)(?:,\s*([^,)]+))?(?:,\s*([^,)]+))?\)\s*:$/);
      const forGenericMatch = t.match(/^for\s+(.+?):$/i);
      if (forRangeMatch || forGenericMatch) {
        let header = t.replace(/:$/, '');
        if (forRangeMatch) {
          const [, v, a, b, step] = forRangeMatch;
          if (b === undefined) {
            header = `for ${v} <- 0 to (${a}) - 1`;
          } else {
            header = `for ${v} <- ${a} to (${b}) - 1${step ? ` by ${step}` : ''}`;
          }
        }
        const baseIndent = cur.indent;
        i++;
        const childIndent = i < lines.length && lines[i].indent > baseIndent ? lines[i].indent : baseIndent + 2;
        const body = parseSection(childIndent);
        if (i < lines.length && /^END\s+FOR/i.test(lines[i].text)) i++;
        out.push({ id: createId('for'), type: 'for', text: header, body });
        continue;
      }

      // JUMP
      if (/^(?:return\b|break\b|continue\b|exit\b)/i.test(t)) {
        out.push({ id: createId('jump'), type: 'jump', text: normalizeStatement(t) });
        i++;
        continue;
      }

      // CALL vs INSTRUCTION
      const stmt = normalizeStatement(t);
      if (/^(?:[A-Za-z_]\w*\s*(?:<-|:=|=)\s*)?[A-Za-z_]\w*\([^)]*\)$/.test(stmt) && !/^OUTPUT\b/.test(stmt)) {
        out.push({ id: createId('call'), type: 'call', text: stmt });
      } else if (stmt !== 'pass') {
        out.push({ id: createId('instruction'), type: 'instruction', text: stmt });
      }
      i++;
    }
    return out;
  }

  return parseSection(0);
}

function parseBraceBlocks(lines: { indent: number; text: string }[]): NsdElement[] {
  let i = 0;

  function readBraceBlock(): NsdElement[] {
    const out: NsdElement[] = [];
    while (i < lines.length) {
      const t = lines[i].text;
      if (t === '}' || t.startsWith('}')) {
        break;
      }

      // IF
      const ifMatch = t.match(/^if\s*\((.+)\)\s*\{$/);
      if (ifMatch) {
        i++;
        const thenBranch = readBraceBlock();
        let elseBranch: NsdElement[] = [];
        if (i < lines.length && /^\}\s*else\s*\{$/.test(lines[i].text)) {
          i++;
          elseBranch = readBraceBlock();
        }
        if (i < lines.length && lines[i].text === '}') i++;
        out.push({
          id: createId('alternative'),
          type: 'alternative',
          text: ifMatch[1].trim(),
          thenBranch,
          elseBranch,
        });
        continue;
      }

      // WHILE
      const whileMatch = t.match(/^while\s*\((.+)\)\s*\{$/);
      if (whileMatch) {
        i++;
        const body = readBraceBlock();
        if (i < lines.length && lines[i].text === '}') i++;
        const cond = whileMatch[1].trim();
        out.push({
          id: createId(cond === 'true' ? 'forever' : 'while'),
          type: cond === 'true' ? 'forever' : 'while',
          text: cond === 'true' ? 'forever' : cond,
          body,
        });
        continue;
      }

      // DO ... WHILE
      if (/^do\s*\{$/.test(t)) {
        i++;
        const body = readBraceBlock();
        let cond = 'false';
        if (i < lines.length) {
          const dw = lines[i].text.match(/^\}\s*while\s*\((.+)\);?$/);
          if (dw) cond = `!(${dw[1].trim()})`;
          i++;
        }
        out.push({ id: createId('repeat'), type: 'repeat', text: cond, body });
        continue;
      }

      // FOR (C-style or for-of)
      const forMatch = t.match(/^for\s*\((.+)\)\s*\{$/);
      if (forMatch) {
        i++;
        const body = readBraceBlock();
        if (i < lines.length && lines[i].text === '}') i++;
        const parts = forMatch[1].split(';').map((p) => p.trim());
        let header = `for ${forMatch[1]}`;
        if (parts.length === 3) {
          const init = parts[0].replace(/^(?:let|var|int|size_t)\s+/, '');
          const m = init.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
          const endM = parts[1].match(/[<>]=?\s*(.+)$/);
          if (m && endM) {
            header = `for ${m[1]} <- ${m[2]} to ${endM[1]}`;
          }
        }
        out.push({ id: createId('for'), type: 'for', text: header, body });
        continue;
      }

      // TRY
      if (/^try\s*\{$/.test(t)) {
        i++;
        const tryBranch = readBraceBlock();
        let catchVar = 'err';
        let catchBranch: NsdElement[] = [];
        if (i < lines.length && /^\}\s*catch\s*\(([^)]+)\)\s*\{$/.test(lines[i].text)) {
          const cm = lines[i].text.match(/catch\s*\(([^)]+)\)/);
          if (cm) catchVar = cm[1].split(/\s+/).pop() || 'err';
          i++;
          catchBranch = readBraceBlock();
        }
        if (i < lines.length && lines[i].text === '}') i++;
        out.push({
          id: createId('try'),
          type: 'try',
          text: 'try',
          tryBranch,
          catchVar,
          catchBranch,
          finallyBranch: [],
        });
        continue;
      }

      if (/^(?:return\b|break\b|continue\b|exit\b)/i.test(t)) {
        out.push({ id: createId('jump'), type: 'jump', text: normalizeStatement(t) });
        i++;
        continue;
      }

      const stmt = normalizeStatement(t);
      if (stmt) {
        out.push({ id: createId('instruction'), type: 'instruction', text: stmt });
      }
      i++;
    }
    return out;
  }

  return readBraceBlock();
}
