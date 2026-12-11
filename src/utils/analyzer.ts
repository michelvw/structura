import type { DiagnosticItem, NsdDiagram, NsdElement } from '../types/nsd';
import { createId } from './treeOps';
import { parseForHeader } from './codeGenerator';

export function analyzeDiagram(diagram: NsdDiagram): DiagnosticItem[] {
  const diagnostics: DiagnosticItem[] = [];
  const declaredVars = new Set<string>(diagram.params);

  function add(
    severity: DiagnosticItem['severity'],
    message: string,
    elementId?: string,
    hint?: string
  ) {
    diagnostics.push({ id: createId('diag'), severity, message, elementId, hint });
  }

  function scanBlock(list: NsdElement[]) {
    let terminated = false;

    for (const el of list) {
      if (el.disabled) continue;

      if (terminated) {
        add(
          'warning',
          `Unreachable block "${el.text.slice(0, 32)}" after jump/return statement.`,
          el.id,
          'Move this element before the return/break statement or remove it.'
        );
      }

      if (!el.text.trim() && el.type !== 'forever' && el.type !== 'try' && el.type !== 'parallel') {
        add('error', `Empty ${el.type} statement.`, el.id, 'Enter an expression or condition.');
      }

      if (el.type === 'instruction') {
        for (const line of el.text.split('\n')) {
          const assign = line.trim().match(/^([A-Za-z_]\w*)(?:\[[^\]]+\])?\s*(?:<-|:=|=)\s*(.+)$/);
          if (assign) declaredVars.add(assign[1]);
          const inp = line.trim().match(/^(?:INPUT|READ)\s+(?:(?:"[^"]*"|'[^']*')\s*,?\s*)?([A-Za-z_]\w*)$/i);
          if (inp) declaredVars.add(inp[1]);
        }
      } else if (el.type === 'call') {
        const assign = el.text.trim().match(/^([A-Za-z_]\w*)\s*(?:<-|:=|=)\s*/);
        if (assign) declaredVars.add(assign[1]);
      } else if (el.type === 'alternative') {
        if ((el.thenBranch || []).length === 0 && (el.elseBranch || []).length === 0) {
          add('warning', `Alternative "${el.text}" has no statements in either branch.`, el.id);
        }
        scanBlock(el.thenBranch || []);
        scanBlock(el.elseBranch || []);
      } else if (el.type === 'case') {
        if (!el.cases || el.cases.length === 0) {
          add('error', `Case block "${el.text}" has no case branches.`, el.id);
        }
        for (const c of el.cases || []) {
          if (c.body.length === 0) {
            add('info', `Case branch "${c.label}" is empty.`, el.id);
          }
          scanBlock(c.body);
        }
        if (el.hasDefault) scanBlock(el.defaultBranch || []);
      } else if (el.type === 'for') {
        const parsed = parseForHeader(el.text);
        declaredVars.add(parsed.varName);
        if ((el.body || []).length === 0) {
          add('warning', `FOR loop "${el.text}" has an empty body.`, el.id);
        }
        scanBlock(el.body || []);
      } else if (el.type === 'while' || el.type === 'repeat' || el.type === 'forever') {
        if ((el.body || []).length === 0) {
          add('warning', `${el.type.toUpperCase()} loop has an empty body.`, el.id);
        }
        if (el.type === 'forever') {
          const hasJump = containsJump(el.body || []);
          if (!hasJump) {
            add(
              'warning',
              'FOREVER loop has no break or return statement inside it.',
              el.id,
              'Add a Jump element (break or return) so the loop can terminate.'
            );
          }
        }
        if (/^\s*true\s*$/i.test(el.text) && el.type === 'while' && !containsJump(el.body || [])) {
          add('warning', 'WHILE true loop has no break or return inside.', el.id);
        }
        scanBlock(el.body || []);
      } else if (el.type === 'try') {
        if ((el.tryBranch || []).length === 0) {
          add('warning', 'TRY block is empty.', el.id);
        }
        scanBlock(el.tryBranch || []);
        if (el.catchVar) declaredVars.add(el.catchVar);
        scanBlock(el.catchBranch || []);
        scanBlock(el.finallyBranch || []);
      } else if (el.type === 'parallel') {
        for (const b of el.branches || []) {
          scanBlock(b.body);
        }
      } else if (el.type === 'jump') {
        if (/^(?:return|break|continue|exit)\b/i.test(el.text.trim())) {
          terminated = true;
        }
      }
    }
  }

  scanBlock(diagram.children);

  if (diagram.children.length === 0) {
    add('info', 'Diagram has no elements yet.', undefined, 'Insert an instruction or control block from the palette.');
  }

  return diagnostics;
}

function containsJump(list: NsdElement[]): boolean {
  for (const el of list) {
    if (el.type === 'jump') return true;
    if (el.thenBranch && containsJump(el.thenBranch)) return true;
    if (el.elseBranch && containsJump(el.elseBranch)) return true;
    if (el.body && containsJump(el.body)) return true;
    if (el.tryBranch && containsJump(el.tryBranch)) return true;
  }
  return false;
}
