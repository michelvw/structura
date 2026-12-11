import type { ExportLanguage, NsdDiagram, NsdElement } from '../types/nsd';

function normalizeExpr(expr: string, lang: ExportLanguage): string {
  let s = expr.trim();
  s = s.replace(/<-|:=/g, '=');
  if (lang === 'python') {
    s = s.replace(/&&/g, ' and ').replace(/\|\|/g, ' or ').replace(/!(?!=)/g, 'not ');
    s = s.replace(/<>/g, '!=');
    s = s.replace(/\btrue\b/gi, 'True').replace(/\bfalse\b/gi, 'False');
  } else if (lang === 'pascal') {
    s = s.replace(/==/g, '=').replace(/!=/g, '<>').replace(/&&/g, ' and ').replace(/\|\|/g, ' or ');
  } else if (lang === 'pseudocode') {
    s = expr.trim();
  } else {
    s = s.replace(/<>/g, '!=');
    s = s.replace(/\band\b/gi, '&&').replace(/\bor\b/gi, '||').replace(/\bnot\b/gi, '!');
    s = s.replace(/\bmod\b/gi, '%');
  }
  return s;
}

function normalizeCondition(cond: string, lang: ExportLanguage): string {
  let s = cond.trim();
  if (lang === 'python') {
    s = s.replace(/&&/g, ' and ').replace(/\|\|/g, ' or ').replace(/!(?!=)/g, 'not ');
    s = s.replace(/(?<![=!<>])=(?!=)/g, '==').replace(/<>/g, '!=');
    s = s.replace(/\btrue\b/gi, 'True').replace(/\bfalse\b/gi, 'False');
  } else if (lang === 'pascal') {
    s = s.replace(/==/g, '=').replace(/!=/g, '<>').replace(/&&/g, ' and ').replace(/\|\|/g, ' or ');
  } else if (lang === 'pseudocode') {
    return s;
  } else {
    s = s.replace(/(?<![=!<>])=(?!=)/g, '==').replace(/<>/g, '!=');
    s = s.replace(/\band\b/gi, '&&').replace(/\bor\b/gi, '||').replace(/\bnot\b/gi, '!');
  }
  return s;
}

interface ParsedFor {
  kind: 'counter' | 'foreach';
  varName: string;
  start?: string;
  end?: string;
  step?: string;
  iterable?: string;
}

export function parseForHeader(raw: string): ParsedFor {
  const s = raw.trim().replace(/^for\s+/i, '');
  const inMatch = s.match(/^([A-Za-z_]\w*)\s+in\s+(.+)$/i);
  if (inMatch) {
    return { kind: 'foreach', varName: inMatch[1], iterable: inMatch[2].trim() };
  }
  const counterMatch = s.match(
    /^([A-Za-z_]\w*)\s*(?:<-|:=|=)\s*(.+?)\s+to\s+(.+?)(?:\s+(?:by|step)\s+(.+))?$/i
  );
  if (counterMatch) {
    return {
      kind: 'counter',
      varName: counterMatch[1],
      start: counterMatch[2].trim(),
      end: counterMatch[3].trim(),
      step: counterMatch[4]?.trim() || '1',
    };
  }
  return { kind: 'counter', varName: 'i', start: '0', end: '10', step: '1' };
}

function formatInstructionLine(line: string, lang: ExportLanguage): string {
  const t = line.trim();
  if (!t) return '';

  const outMatch = t.match(/^(?:OUTPUT|PRINT|WRITE)\s+(.+)$/i);
  if (outMatch) {
    const arg = normalizeExpr(outMatch[1], lang);
    switch (lang) {
      case 'python':
        return `print(${arg})`;
      case 'javascript':
        return `console.log(${arg});`;
      case 'java':
        return `System.out.println(${arg});`;
      case 'c':
        return `printf("%s\\n", /* ${arg} */);`;
      case 'cpp':
        return `std::cout << ${arg} << std::endl;`;
      case 'csharp':
        return `Console.WriteLine(${arg});`;
      case 'pascal':
        return `WriteLn(${arg});`;
      case 'pseudocode':
        return `OUTPUT ${arg}`;
    }
  }

  const inMatch = t.match(/^(?:INPUT|READ)\s+(?:("[^"]*"|'[^']*')\s*,?\s*)?([A-Za-z_]\w*)$/i);
  if (inMatch) {
    const prompt = inMatch[1] || `"Enter ${inMatch[2]}: "`;
    const varName = inMatch[2];
    switch (lang) {
      case 'python':
        return `${varName} = input(${prompt})`;
      case 'javascript':
        return `const ${varName} = prompt(${prompt});`;
      case 'java':
        return `System.out.print(${prompt}); var ${varName} = scanner.nextLine();`;
      case 'c':
        return `scanf("%d", &${varName});`;
      case 'cpp':
        return `std::cin >> ${varName};`;
      case 'csharp':
        return `Console.Write(${prompt}); var ${varName} = Console.ReadLine();`;
      case 'pascal':
        return `Write(${prompt.replace(/"/g, "'")}); ReadLn(${varName});`;
      case 'pseudocode':
        return `INPUT ${prompt}, ${varName}`;
    }
  }

  const assignMatch = t.match(/^([A-Za-z_]\w*(?:\[[^\]]+\])?)\s*(?:<-|:=|=)\s*(.+)$/);
  if (assignMatch) {
    const lhs = assignMatch[1];
    const rhs = normalizeExpr(assignMatch[2], lang);
    switch (lang) {
      case 'python':
        return `${lhs} = ${rhs}`;
      case 'javascript':
        return `${lhs} = ${rhs};`;
      case 'pascal':
        return `${lhs} := ${rhs};`;
      case 'pseudocode':
        return `${lhs} <- ${rhs}`;
      default:
        return `${lhs} = ${rhs};`;
    }
  }

  const expr = normalizeExpr(t, lang);
  if (lang === 'python' || lang === 'pseudocode') return expr;
  return expr.endsWith(';') ? expr : `${expr};`;
}

function emitBlock(elements: NsdElement[], lang: ExportLanguage, level: number): string[] {
  const pad = '  '.repeat(level);
  const lines: string[] = [];

  for (const el of elements) {
    if (el.disabled) {
      const prefix = lang === 'python' ? '#' : lang === 'pascal' ? '//' : '//';
      lines.push(`${pad}${prefix} [disabled] ${el.text}`);
      continue;
    }
    if (el.comment) {
      const prefix = lang === 'python' ? '#' : '//';
      lines.push(`${pad}${prefix} ${el.comment}`);
    }

    switch (el.type) {
      case 'instruction': {
        for (const rawLine of el.text.split('\n')) {
          const formatted = formatInstructionLine(rawLine, lang);
          if (formatted) lines.push(`${pad}${formatted}`);
        }
        break;
      }
      case 'call': {
        const callExpr = normalizeExpr(el.text, lang);
        if (lang === 'python' || lang === 'pseudocode') {
          lines.push(`${pad}${callExpr}`);
        } else if (lang === 'pascal') {
          lines.push(`${pad}${callExpr.replace(/=/g, ':=')};`);
        } else {
          lines.push(`${pad}${callExpr};`);
        }
        break;
      }
      case 'jump': {
        const t = el.text.trim();
        if (lang === 'python') {
          lines.push(`${pad}${t}`);
        } else if (lang === 'pascal') {
          if (/^return\s+(.+)/i.test(t)) {
            lines.push(`${pad}Exit(${t.replace(/^return\s+/i, '')});`);
          } else {
            lines.push(`${pad}${t};`);
          }
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}${t.toUpperCase()}`);
        } else {
          lines.push(`${pad}${t};`);
        }
        break;
      }
      case 'alternative': {
        const cond = normalizeCondition(el.text, lang);
        const thenLines = emitBlock(el.thenBranch || [], lang, level + 1);
        const elseLines = emitBlock(el.elseBranch || [], lang, level + 1);
        if (lang === 'python') {
          lines.push(`${pad}if ${cond}:`);
          lines.push(...(thenLines.length ? thenLines : [`${pad}  pass`]));
          if ((el.elseBranch || []).length > 0) {
            lines.push(`${pad}else:`);
            lines.push(...elseLines);
          }
        } else if (lang === 'pascal') {
          lines.push(`${pad}if ${cond} then`);
          lines.push(`${pad}begin`);
          lines.push(...thenLines);
          if ((el.elseBranch || []).length > 0) {
            lines.push(`${pad}end`);
            lines.push(`${pad}else`);
            lines.push(`${pad}begin`);
            lines.push(...elseLines);
          }
          lines.push(`${pad}end;`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}IF ${cond} THEN`);
          lines.push(...thenLines);
          if ((el.elseBranch || []).length > 0) {
            lines.push(`${pad}ELSE`);
            lines.push(...elseLines);
          }
          lines.push(`${pad}END IF`);
        } else {
          lines.push(`${pad}if (${cond}) {`);
          lines.push(...thenLines);
          if ((el.elseBranch || []).length > 0) {
            lines.push(`${pad}} else {`);
            lines.push(...elseLines);
          }
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'case': {
        const expr = normalizeExpr(el.text, lang);
        const cases = el.cases || [];
        if (lang === 'python') {
          lines.push(`${pad}match ${expr}:`);
          for (const c of cases) {
            lines.push(`${pad}  case ${c.label}:`);
            const b = emitBlock(c.body, lang, level + 2);
            lines.push(...(b.length ? b : [`${pad}    pass`]));
          }
          if (el.hasDefault) {
            lines.push(`${pad}  case _:`);
            const b = emitBlock(el.defaultBranch || [], lang, level + 2);
            lines.push(...(b.length ? b : [`${pad}    pass`]));
          }
        } else if (lang === 'pascal') {
          lines.push(`${pad}case ${expr} of`);
          for (const c of cases) {
            lines.push(`${pad}  ${c.label}: begin`);
            lines.push(...emitBlock(c.body, lang, level + 2));
            lines.push(`${pad}  end;`);
          }
          if (el.hasDefault) {
            lines.push(`${pad}  else begin`);
            lines.push(...emitBlock(el.defaultBranch || [], lang, level + 2));
            lines.push(`${pad}  end;`);
          }
          lines.push(`${pad}end;`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}CASE ${expr} OF`);
          for (const c of cases) {
            lines.push(`${pad}  ${c.label}:`);
            lines.push(...emitBlock(c.body, lang, level + 2));
          }
          if (el.hasDefault) {
            lines.push(`${pad}  OTHERWISE:`);
            lines.push(...emitBlock(el.defaultBranch || [], lang, level + 2));
          }
          lines.push(`${pad}END CASE`);
        } else {
          lines.push(`${pad}switch (${expr}) {`);
          for (const c of cases) {
            lines.push(`${pad}  case ${c.label}:`);
            lines.push(...emitBlock(c.body, lang, level + 2));
            lines.push(`${pad}    break;`);
          }
          if (el.hasDefault) {
            lines.push(`${pad}  default:`);
            lines.push(...emitBlock(el.defaultBranch || [], lang, level + 2));
          }
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'for': {
        const parsed = parseForHeader(el.text);
        const bodyLines = emitBlock(el.body || [], lang, level + 1);
        if (lang === 'python') {
          if (parsed.kind === 'foreach') {
            lines.push(`${pad}for ${parsed.varName} in ${parsed.iterable}:`);
          } else {
            const step = parsed.step && parsed.step !== '1' ? `, ${parsed.step}` : '';
            lines.push(`${pad}for ${parsed.varName} in range(${parsed.start}, (${parsed.end}) + 1${step}):`);
          }
          lines.push(...(bodyLines.length ? bodyLines : [`${pad}  pass`]));
        } else if (lang === 'pascal') {
          lines.push(`${pad}for ${parsed.varName} := ${parsed.start ?? '0'} to ${parsed.end ?? '10'} do`);
          lines.push(`${pad}begin`);
          lines.push(...bodyLines);
          lines.push(`${pad}end;`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}${el.text.toUpperCase()}`);
          lines.push(...bodyLines);
          lines.push(`${pad}END FOR`);
        } else if (lang === 'javascript') {
          if (parsed.kind === 'foreach') {
            lines.push(`${pad}for (const ${parsed.varName} of ${parsed.iterable}) {`);
          } else {
            lines.push(
              `${pad}for (let ${parsed.varName} = ${parsed.start}; ${parsed.varName} <= ${parsed.end}; ${parsed.varName} += ${parsed.step}) {`
            );
          }
          lines.push(...bodyLines);
          lines.push(`${pad}}`);
        } else {
          lines.push(
            `${pad}for (int ${parsed.varName} = ${parsed.start ?? '0'}; ${parsed.varName} <= ${parsed.end ?? '10'}; ${parsed.varName} += ${parsed.step ?? '1'}) {`
          );
          lines.push(...bodyLines);
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'while': {
        const cond = normalizeCondition(el.text, lang);
        const bodyLines = emitBlock(el.body || [], lang, level + 1);
        if (lang === 'python') {
          lines.push(`${pad}while ${cond}:`);
          lines.push(...(bodyLines.length ? bodyLines : [`${pad}  pass`]));
        } else if (lang === 'pascal') {
          lines.push(`${pad}while ${cond} do`);
          lines.push(`${pad}begin`);
          lines.push(...bodyLines);
          lines.push(`${pad}end;`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}WHILE ${cond} DO`);
          lines.push(...bodyLines);
          lines.push(`${pad}END WHILE`);
        } else {
          lines.push(`${pad}while (${cond}) {`);
          lines.push(...bodyLines);
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'repeat': {
        const cond = normalizeCondition(el.text, lang);
        const bodyLines = emitBlock(el.body || [], lang, level + 1);
        if (lang === 'python') {
          lines.push(`${pad}while True:`);
          lines.push(...bodyLines);
          lines.push(`${pad}  if ${cond}:`);
          lines.push(`${pad}    break`);
        } else if (lang === 'pascal') {
          lines.push(`${pad}repeat`);
          lines.push(...bodyLines);
          lines.push(`${pad}until ${cond};`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}REPEAT`);
          lines.push(...bodyLines);
          lines.push(`${pad}UNTIL ${cond}`);
        } else {
          lines.push(`${pad}do {`);
          lines.push(...bodyLines);
          lines.push(`${pad}} while (!(${cond}));`);
        }
        break;
      }
      case 'forever': {
        const bodyLines = emitBlock(el.body || [], lang, level + 1);
        if (lang === 'python') {
          lines.push(`${pad}while True:`);
          lines.push(...(bodyLines.length ? bodyLines : [`${pad}  pass`]));
        } else if (lang === 'pascal') {
          lines.push(`${pad}while true do`);
          lines.push(`${pad}begin`);
          lines.push(...bodyLines);
          lines.push(`${pad}end;`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}FOREVER`);
          lines.push(...bodyLines);
          lines.push(`${pad}END FOREVER`);
        } else {
          lines.push(`${pad}while (true) {`);
          lines.push(...bodyLines);
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'try': {
        const tryLines = emitBlock(el.tryBranch || [], lang, level + 1);
        const catchLines = emitBlock(el.catchBranch || [], lang, level + 1);
        const finallyLines = emitBlock(el.finallyBranch || [], lang, level + 1);
        const catchVar = el.catchVar || 'err';
        if (lang === 'python') {
          lines.push(`${pad}try:`);
          lines.push(...(tryLines.length ? tryLines : [`${pad}  pass`]));
          lines.push(`${pad}except Exception as ${catchVar}:`);
          lines.push(...(catchLines.length ? catchLines : [`${pad}  pass`]));
          if (finallyLines.length) {
            lines.push(`${pad}finally:`);
            lines.push(...finallyLines);
          }
        } else if (lang === 'javascript') {
          lines.push(`${pad}try {`);
          lines.push(...tryLines);
          lines.push(`${pad}} catch (${catchVar}) {`);
          lines.push(...catchLines);
          if (finallyLines.length) {
            lines.push(`${pad}} finally {`);
            lines.push(...finallyLines);
          }
          lines.push(`${pad}}`);
        } else if (lang === 'pseudocode') {
          lines.push(`${pad}TRY`);
          lines.push(...tryLines);
          lines.push(`${pad}CATCH ${catchVar}`);
          lines.push(...catchLines);
          if (finallyLines.length) {
            lines.push(`${pad}FINALLY`);
            lines.push(...finallyLines);
          }
          lines.push(`${pad}END TRY`);
        } else {
          lines.push(`${pad}try {`);
          lines.push(...tryLines);
          lines.push(`${pad}} catch (Exception ${catchVar}) {`);
          lines.push(...catchLines);
          if (finallyLines.length) {
            lines.push(`${pad}} finally {`);
            lines.push(...finallyLines);
          }
          lines.push(`${pad}}`);
        }
        break;
      }
      case 'parallel': {
        const branches = el.branches || [];
        lines.push(`${pad}${lang === 'python' ? '#' : '//'} Parallel section (${branches.length} concurrent branches)`);
        branches.forEach((b, idx) => {
          lines.push(`${pad}${lang === 'python' ? '#' : '//'} Branch ${idx + 1}`);
          lines.push(...emitBlock(b.body, lang, level));
        });
        break;
      }
    }
  }
  return lines;
}

export function generateCode(diagram: NsdDiagram, lang: ExportLanguage): string {
  const params = diagram.params.join(', ');
  const body = emitBlock(diagram.children, lang, lang === 'java' || lang === 'csharp' ? 2 : 1);
  const safeName = diagram.name.replace(/[^A-Za-z0-9_]/g, '_') || 'Algorithm';

  switch (lang) {
    case 'python':
      return [
        `def ${safeName}(${params}):`,
        ...(body.length ? body : ['  pass']),
        '',
        ...(diagram.kind === 'main' ? [`if __name__ == "__main__":`, `  ${safeName}(${params})`] : []),
      ].join('\n');
    case 'javascript':
      return [
        `function ${safeName}(${params}) {`,
        ...body,
        `}`,
        ...(diagram.kind === 'main' ? ['', `${safeName}(${params});`] : []),
      ].join('\n');
    case 'java':
      return [
        `public class ${safeName}Program {`,
        `  public static Object ${safeName}(${diagram.params.map((p) => `Object ${p}`).join(', ')}) {`,
        ...body,
        `    return null;`,
        `  }`,
        `}`,
      ].join('\n');
    case 'c':
      return [
        `#include <stdio.h>`,
        ``,
        `void ${safeName}(${diagram.params.map((p) => `int ${p}`).join(', ') || 'void'}) {`,
        ...body,
        `}`,
        ...(diagram.kind === 'main' ? ['', `int main(void) {`, `  ${safeName}();`, `  return 0;`, `}`] : []),
      ].join('\n');
    case 'cpp':
      return [
        `#include <iostream>`,
        ``,
        `void ${safeName}(${diagram.params.map((p) => `auto ${p}`).join(', ')}) {`,
        ...body,
        `}`,
        ...(diagram.kind === 'main' ? ['', `int main() {`, `  ${safeName}();`, `  return 0;`, `}`] : []),
      ].join('\n');
    case 'csharp':
      return [
        `using System;`,
        ``,
        `public class ${safeName}Program {`,
        `  public static void ${safeName}(${diagram.params.map((p) => `dynamic ${p}`).join(', ')}) {`,
        ...body,
        `  }`,
        `}`,
      ].join('\n');
    case 'pascal':
      return [
        diagram.kind === 'main' ? `program ${safeName};` : `procedure ${safeName}(${params});`,
        `begin`,
        ...emitBlock(diagram.children, lang, 1),
        `end.`,
      ].join('\n');
    case 'pseudocode':
      return [
        `${diagram.kind === 'main' ? 'PROGRAM' : 'SUBROUTINE'} ${safeName}(${params})`,
        ...emitBlock(diagram.children, lang, 1),
        `END ${diagram.kind === 'main' ? 'PROGRAM' : 'SUBROUTINE'}`,
      ].join('\n');
  }
}

export function getFileExtensionForLanguage(lang: ExportLanguage): string {
  switch (lang) {
    case 'python':
      return 'py';
    case 'javascript':
      return 'js';
    case 'java':
      return 'java';
    case 'c':
      return 'c';
    case 'cpp':
      return 'cpp';
    case 'csharp':
      return 'cs';
    case 'pascal':
      return 'pas';
    case 'pseudocode':
      return 'txt';
  }
}
