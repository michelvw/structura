import type { DiagramKind, NsdDiagram, NsdElement } from '../types/nsd';
import { createId } from './treeOps';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeAttr(str: string | null): string {
  return str ?? '';
}

function serializeElement(el: NsdElement, indent = 2): string {
  const pad = ' '.repeat(indent);
  const commonAttrs = [
    `text="${escapeXml(el.text)}"`,
    `comment="${escapeXml(el.comment || '')}"`,
    `color="${escapeXml(el.color || 'ffffff')}"`,
    ...(el.disabled ? ['disabled="1"'] : []),
  ].join(' ');

  switch (el.type) {
    case 'instruction':
      return `${pad}<instruction ${commonAttrs}></instruction>`;
    case 'call':
      return `${pad}<call ${commonAttrs}></call>`;
    case 'jump':
      return `${pad}<jump ${commonAttrs}></jump>`;
    case 'alternative': {
      const qTrue = (el.thenBranch || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      const qFalse = (el.elseBranch || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<alternative ${commonAttrs}>`,
        `${pad}  <qTrue>${qTrue ? '\n' + qTrue + '\n' + pad + '  ' : ''}</qTrue>`,
        `${pad}  <qFalse>${qFalse ? '\n' + qFalse + '\n' + pad + '  ' : ''}</qFalse>`,
        `${pad}</alternative>`,
      ].join('\n');
    }
    case 'case': {
      const cases = el.cases || [];
      const textList = [el.text, ...cases.map((c) => c.label), el.hasDefault ? '%' : '']
        .filter((_, idx) => idx === 0 || idx <= cases.length || el.hasDefault)
        .map((line) => line.replace(/"/g, '""'))
        .map((line) => `"${line}"`)
        .join(',');
      const branchNodes = cases.map((c) => {
        const inner = c.body.map((b) => serializeElement(b, indent + 4)).join('\n');
        return `${pad}  <qCase>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qCase>`;
      });
      if (el.hasDefault) {
        const inner = (el.defaultBranch || []).map((b) => serializeElement(b, indent + 4)).join('\n');
        branchNodes.push(`${pad}  <qCase>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qCase>`);
      }
      return [
        `${pad}<case text="${escapeXml(textList)}" comment="${escapeXml(el.comment || '')}" color="${escapeXml(el.color || 'ffffff')}">`,
        ...branchNodes,
        `${pad}</case>`,
      ].join('\n');
    }
    case 'for': {
      const inner = (el.body || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<for ${commonAttrs} style="FREETEXT">`,
        `${pad}  <qFor>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qFor>`,
        `${pad}</for>`,
      ].join('\n');
    }
    case 'while': {
      const inner = (el.body || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<while ${commonAttrs}>`,
        `${pad}  <qWhile>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qWhile>`,
        `${pad}</while>`,
      ].join('\n');
    }
    case 'repeat': {
      const inner = (el.body || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<repeat ${commonAttrs}>`,
        `${pad}  <qRepeat>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qRepeat>`,
        `${pad}</repeat>`,
      ].join('\n');
    }
    case 'forever': {
      const inner = (el.body || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<forever ${commonAttrs}>`,
        `${pad}  <qForever>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qForever>`,
        `${pad}</forever>`,
      ].join('\n');
    }
    case 'try': {
      const qTry = (el.tryBranch || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      const qCatch = (el.catchBranch || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      const qFinally = (el.finallyBranch || []).map((c) => serializeElement(c, indent + 4)).join('\n');
      return [
        `${pad}<try text="${escapeXml(el.catchVar || 'err')}" comment="${escapeXml(el.comment || '')}" color="${escapeXml(el.color || 'ffffff')}">`,
        `${pad}  <qTry>${qTry ? '\n' + qTry + '\n' + pad + '  ' : ''}</qTry>`,
        `${pad}  <qCatch>${qCatch ? '\n' + qCatch + '\n' + pad + '  ' : ''}</qCatch>`,
        `${pad}  <qFinally>${qFinally ? '\n' + qFinally + '\n' + pad + '  ' : ''}</qFinally>`,
        `${pad}</try>`,
      ].join('\n');
    }
    case 'parallel': {
      const branchNodes = (el.branches || []).map((b) => {
        const inner = b.body.map((c) => serializeElement(c, indent + 4)).join('\n');
        return `${pad}  <qPara>${inner ? '\n' + inner + '\n' + pad + '  ' : ''}</qPara>`;
      });
      return [
        `${pad}<parallel ${commonAttrs}>`,
        ...branchNodes,
        `${pad}</parallel>`,
      ].join('\n');
    }
  }
}

export function exportDiagramToNsdXml(diagram: NsdDiagram): string {
  const headerText =
    diagram.kind === 'main'
      ? diagram.name
      : `${diagram.name}(${diagram.params.join(', ')})`;
  const typeAttr = diagram.kind === 'main' ? 'program' : diagram.kind;
  const childrenXml = diagram.children.map((c) => serializeElement(c, 4)).join('\n');

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<root xmlns:nsd="https://structorizer.fisch.lu" version="3.32" text="${escapeXml(headerText)}" comment="" color="ffffff" type="${typeAttr}" style="nice">`,
    `  <children>`,
    childrenXml,
    `  </children>`,
    `</root>`,
  ].join('\n');
}

function parseCsvQuoteList(raw: string): string[] {
  if (!raw.startsWith('"')) return raw.split('\n');
  const result: string[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '"') {
      i++;
      let val = '';
      while (i < raw.length) {
        if (raw[i] === '"' && raw[i + 1] === '"') {
          val += '"';
          i += 2;
        } else if (raw[i] === '"') {
          i++;
          break;
        } else {
          val += raw[i++];
        }
      }
      result.push(val);
      if (raw[i] === ',') i++;
    } else {
      const comma = raw.indexOf(',', i);
      if (comma === -1) {
        result.push(raw.slice(i));
        break;
      } else {
        result.push(raw.slice(i, comma));
        i = comma + 1;
      }
    }
  }
  return result;
}

function parseXmlChildren(container: Element | null): NsdElement[] {
  if (!container) return [];
  const list: NsdElement[] = [];
  for (const child of Array.from(container.children)) {
    const tag = child.tagName.toLowerCase();
    const rawText = unescapeAttr(child.getAttribute('text')).replace(/&#10;/g, '\n');
    const comment = unescapeAttr(child.getAttribute('comment'));
    const rawColor = unescapeAttr(child.getAttribute('color'));
    const color =
      rawColor && rawColor.toLowerCase() !== 'ffffff'
        ? rawColor.startsWith('#')
          ? rawColor
          : `#${rawColor}`
        : undefined;
    const disabled = child.getAttribute('disabled') === '1';

    if (tag === 'instruction') {
      list.push({ id: createId('instruction'), type: 'instruction', text: rawText, comment, color, disabled });
    } else if (tag === 'call') {
      list.push({ id: createId('call'), type: 'call', text: rawText, comment, color, disabled });
    } else if (tag === 'jump') {
      list.push({ id: createId('jump'), type: 'jump', text: rawText, comment, color, disabled });
    } else if (tag === 'alternative') {
      const qTrue = child.querySelector(':scope > qTrue');
      const qFalse = child.querySelector(':scope > qFalse');
      list.push({
        id: createId('alternative'),
        type: 'alternative',
        text: rawText,
        comment,
        color,
        disabled,
        thenBranch: parseXmlChildren(qTrue),
        elseBranch: parseXmlChildren(qFalse),
      });
    } else if (tag === 'case') {
      const items = parseCsvQuoteList(rawText);
      const switchExpr = items[0] || 'expr';
      const qCases = Array.from(child.querySelectorAll(':scope > qCase'));
      const labels = items.slice(1);
      const lastLabel = labels[labels.length - 1];
      const hasDefault = lastLabel === '%' || qCases.length > labels.length;
      const caseCount = hasDefault && lastLabel === '%' ? labels.length - 1 : qCases.length - (hasDefault ? 1 : 0);
      const cases = Array.from({ length: Math.max(0, caseCount) }, (_, idx) => ({
        id: createId('caseb'),
        label: labels[idx] || String(idx + 1),
        body: parseXmlChildren(qCases[idx] || null),
      }));
      const defaultBranch = hasDefault ? parseXmlChildren(qCases[qCases.length - 1] || null) : [];
      list.push({
        id: createId('case'),
        type: 'case',
        text: switchExpr,
        comment,
        color,
        disabled,
        cases,
        hasDefault,
        defaultBranch,
      });
    } else if (tag === 'for') {
      const qFor = child.querySelector(':scope > qFor');
      const counterVar = child.getAttribute('counterVar');
      const startValue = child.getAttribute('startValue');
      const endValue = child.getAttribute('endValue');
      const stepConst = child.getAttribute('stepConst');
      let text = rawText;
      if (!text && counterVar) {
        text = `for ${counterVar} <- ${startValue ?? '0'} to ${endValue ?? '10'}${
          stepConst && stepConst !== '1' ? ` by ${stepConst}` : ''
        }`;
      }
      list.push({
        id: createId('for'),
        type: 'for',
        text,
        comment,
        color,
        disabled,
        body: parseXmlChildren(qFor),
      });
    } else if (tag === 'while') {
      list.push({
        id: createId('while'),
        type: 'while',
        text: rawText,
        comment,
        color,
        disabled,
        body: parseXmlChildren(child.querySelector(':scope > qWhile')),
      });
    } else if (tag === 'repeat') {
      list.push({
        id: createId('repeat'),
        type: 'repeat',
        text: rawText,
        comment,
        color,
        disabled,
        body: parseXmlChildren(child.querySelector(':scope > qRepeat')),
      });
    } else if (tag === 'forever') {
      list.push({
        id: createId('forever'),
        type: 'forever',
        text: rawText || 'forever',
        comment,
        color,
        disabled,
        body: parseXmlChildren(child.querySelector(':scope > qForever')),
      });
    } else if (tag === 'try') {
      list.push({
        id: createId('try'),
        type: 'try',
        text: 'try',
        catchVar: rawText || 'err',
        comment,
        color,
        disabled,
        tryBranch: parseXmlChildren(child.querySelector(':scope > qTry')),
        catchBranch: parseXmlChildren(child.querySelector(':scope > qCatch')),
        finallyBranch: parseXmlChildren(child.querySelector(':scope > qFinally')),
      });
    } else if (tag === 'parallel') {
      const qParas = Array.from(child.querySelectorAll(':scope > qPara'));
      list.push({
        id: createId('parallel'),
        type: 'parallel',
        text: rawText || 'parallel',
        comment,
        color,
        disabled,
        branches: qParas.map((qp) => ({
          id: createId('par'),
          body: parseXmlChildren(qp),
        })),
      });
    }
  }
  return list;
}

export function importDiagramFromNsdXml(xmlString: string): NsdDiagram {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Invalid .nsd XML file');
  }
  const root = doc.querySelector('root');
  if (!root) {
    throw new Error('Missing <root> element in .nsd XML');
  }

  const rawText = (root.getAttribute('text') || 'ImportedDiagram').replace(/^"|"$/g, '');
  const rawType = root.getAttribute('type') || 'program';
  const kind: DiagramKind = rawType === 'sub' ? 'sub' : rawType === 'includable' ? 'includable' : 'main';

  let name = rawText;
  let params: string[] = [];
  const sigMatch = rawText.match(/^([A-Za-z_]\w*)\s*\(([^)]*)\)$/);
  if (sigMatch) {
    name = sigMatch[1];
    params = sigMatch[2]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const childrenEl = root.querySelector(':scope > children');
  const children = parseXmlChildren(childrenEl);

  return {
    id: createId('diag'),
    name,
    kind,
    params,
    children,
    updatedAt: Date.now(),
  };
}
