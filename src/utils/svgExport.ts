import type { NsdDiagram, NsdElement } from '../types/nsd';

function escapeSvg(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PAD_X = 12;
const LINE_H = 18;
const MIN_ROW_H = 34;
const LOOP_RAIL = 26;
const HEADER_H = 34;

interface BoxSize {
  w: number;
  h: number;
}

function measureTextWidth(text: string, minW = 140): number {
  const lines = text.split('\n');
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  return Math.max(minW, longest * 7.8 + PAD_X * 2);
}

function measureList(list: NsdElement[]): BoxSize {
  if (list.length === 0) return { w: 120, h: MIN_ROW_H };
  let w = 0;
  let h = 0;
  for (const el of list) {
    const s = measureEl(el);
    w = Math.max(w, s.w);
    h += s.h;
  }
  return { w, h };
}

function measureEl(el: NsdElement): BoxSize {
  switch (el.type) {
    case 'instruction':
    case 'call':
    case 'jump': {
      const lines = Math.max(1, el.text.split('\n').length);
      return {
        w: measureTextWidth(el.text, 160),
        h: Math.max(MIN_ROW_H, lines * LINE_H + 14),
      };
    }
    case 'alternative': {
      const left = measureList(el.thenBranch || []);
      const right = measureList(el.elseBranch || []);
      const condW = measureTextWidth(el.text, 160) + 48;
      const bodyW = Math.max(condW, left.w + right.w);
      return { w: bodyW, h: 42 + Math.max(left.h, right.h) };
    }
    case 'case': {
      const branches = [...(el.cases || []).map((c) => c.body), ...(el.hasDefault ? [el.defaultBranch || []] : [])];
      const measured = branches.map(measureList);
      const sumW = measured.reduce((s, b) => s + Math.max(100, b.w), 0);
      const maxH = measured.reduce((m, b) => Math.max(m, b.h), MIN_ROW_H);
      return { w: Math.max(measureTextWidth(el.text, 220), sumW), h: 48 + maxH };
    }
    case 'for':
    case 'while':
    case 'forever': {
      const body = measureList(el.body || []);
      return {
        w: Math.max(measureTextWidth(el.text, 180) + LOOP_RAIL, body.w + LOOP_RAIL),
        h: HEADER_H + body.h,
      };
    }
    case 'repeat': {
      const body = measureList(el.body || []);
      return {
        w: Math.max(measureTextWidth(`until ${el.text}`, 180) + LOOP_RAIL, body.w + LOOP_RAIL),
        h: body.h + HEADER_H,
      };
    }
    case 'try': {
      const t = measureList(el.tryBranch || []);
      const c = measureList(el.catchBranch || []);
      const f = (el.finallyBranch || []).length ? measureList(el.finallyBranch || []) : { w: 0, h: 0 };
      const w = Math.max(220, t.w, c.w, f.w) + LOOP_RAIL;
      const h = 28 + t.h + 28 + c.h + (f.h ? 28 + f.h : 0);
      return { w, h };
    }
    case 'parallel': {
      const branches = (el.branches || []).map((b) => measureList(b.body));
      const sumW = branches.reduce((s, b) => s + Math.max(110, b.w), 0);
      const maxH = branches.reduce((m, b) => Math.max(m, b.h), MIN_ROW_H);
      return { w: Math.max(220, sumW), h: 32 + maxH };
    }
  }
}

export function renderDiagramToSvgString(diagram: NsdDiagram): string {
  const padding = 20;
  const headerText =
    diagram.kind === 'main' ? diagram.name : `${diagram.name}(${diagram.params.join(', ')})`;
  const bodySize = measureList(diagram.children);
  const totalW = Math.max(measureTextWidth(headerText, 320), bodySize.w);
  const rootHeaderH = 44;
  const totalH = rootHeaderH + bodySize.h;

  const shapes: string[] = [];

  function drawTextLines(text: string, x: number, y: number, w: number, h: number, align: 'left' | 'center' = 'left') {
    const lines = text.split('\n');
    const startY = y + h / 2 - ((lines.length - 1) * LINE_H) / 2 + 4;
    lines.forEach((line, idx) => {
      const tx = align === 'center' ? x + w / 2 : x + PAD_X;
      const anchor = align === 'center' ? 'middle' : 'start';
      shapes.push(
        `<text x="${tx}" y="${startY + idx * LINE_H}" text-anchor="${anchor}" font-family="JetBrains Mono, monospace" font-size="12" fill="#0f172a">${escapeSvg(line)}</text>`
      );
    });
  }

  function drawList(list: NsdElement[], x: number, y: number, w: number, h: number) {
    if (list.length === 0) {
      shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/>`);
      return;
    }
    let curY = y;
    list.forEach((el, idx) => {
      const m = measureEl(el);
      const itemH = idx === list.length - 1 ? Math.max(m.h, y + h - curY) : m.h;
      drawEl(el, x, curY, w, itemH);
      curY += itemH;
    });
  }

  function drawEl(el: NsdElement, x: number, y: number, w: number, h: number) {
    const fill = el.color && el.color !== '#ffffff' ? el.color : '#ffffff';
    switch (el.type) {
      case 'instruction': {
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines(el.text, x, y, w, h, 'left');
        break;
      }
      case 'call': {
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + 10}" y1="${y}" x2="${x + 10}" y2="${y + h}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + w - 10}" y1="${y}" x2="${x + w - 10}" y2="${y + h}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines(el.text, x + 10, y, w - 20, h, 'left');
        break;
      }
      case 'jump': {
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + 14}" y1="${y}" x2="${x}" y2="${y + h / 2}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x}" y1="${y + h / 2}" x2="${x + 14}" y2="${y + h}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines(el.text, x + 12, y, w - 12, h, 'left');
        break;
      }
      case 'alternative': {
        const hh = 42;
        const leftM = measureList(el.thenBranch || []);
        const rightM = measureList(el.elseBranch || []);
        const ratio = leftM.w / Math.max(1, leftM.w + rightM.w);
        const splitX = x + Math.round(w * Math.min(0.75, Math.max(0.25, ratio)));
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x}" y1="${y}" x2="${splitX}" y2="${y + hh}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + w}" y1="${y}" x2="${splitX}" y2="${y + hh}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<text x="${x + 8}" y="${y + hh - 6}" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600" fill="#475569">T</text>`);
        shapes.push(`<text x="${x + w - 14}" y="${y + hh - 6}" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600" fill="#475569">F</text>`);
        shapes.push(`<text x="${x + w / 2}" y="${y + 18}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" fill="#0f172a">${escapeSvg(el.text)}</text>`);
        drawList(el.thenBranch || [], x, y + hh, splitX - x, h - hh);
        drawList(el.elseBranch || [], splitX, y + hh, x + w - splitX, h - hh);
        break;
      }
      case 'case': {
        const hh = 48;
        const allBranches = [
          ...(el.cases || []).map((c) => ({ label: c.label, body: c.body })),
          ...(el.hasDefault ? [{ label: 'else', body: el.defaultBranch || [] }] : []),
        ];
        const count = Math.max(1, allBranches.length);
        const colW = w / count;
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x}" y1="${y}" x2="${x + w - colW}" y2="${y + hh}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + w}" y1="${y}" x2="${x + w - colW}" y2="${y + hh}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<text x="${x + w / 2}" y="${y + 17}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" fill="#0f172a">${escapeSvg(el.text)}</text>`);
        allBranches.forEach((b, idx) => {
          const bx = x + idx * colW;
          shapes.push(`<text x="${bx + colW / 2}" y="${y + hh - 6}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" fill="#334155">${escapeSvg(b.label)}</text>`);
          drawList(b.body, bx, y + hh, colW, h - hh);
        });
        break;
      }
      case 'for':
      case 'while':
      case 'forever': {
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines(el.text, x + 6, y, w - 12, HEADER_H, 'left');
        drawList(el.body || [], x + LOOP_RAIL, y + HEADER_H, w - LOOP_RAIL, h - HEADER_H);
        break;
      }
      case 'repeat': {
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        drawList(el.body || [], x + LOOP_RAIL, y, w - LOOP_RAIL, h - HEADER_H);
        drawTextLines(`until ${el.text}`, x + 6, y + h - HEADER_H, w - 12, HEADER_H, 'left');
        break;
      }
      case 'try': {
        const t = measureList(el.tryBranch || []);
        const c = measureList(el.catchBranch || []);
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines('try', x + 6, y, w - 12, 28, 'left');
        drawList(el.tryBranch || [], x + LOOP_RAIL, y + 28, w - LOOP_RAIL, t.h);
        const cy = y + 28 + t.h;
        drawTextLines(`catch (${el.catchVar || 'err'})`, x + 6, cy, w - 12, 28, 'left');
        drawList(el.catchBranch || [], x + LOOP_RAIL, cy + 28, w - LOOP_RAIL, c.h);
        if ((el.finallyBranch || []).length > 0) {
          const fy = cy + 28 + c.h;
          drawTextLines('finally', x + 6, fy, w - 12, 28, 'left');
          drawList(el.finallyBranch || [], x + LOOP_RAIL, fy + 28, w - LOOP_RAIL, y + h - (fy + 28));
        }
        break;
      }
      case 'parallel': {
        const hh = 32;
        const branches = el.branches || [];
        const colW = w / Math.max(1, branches.length);
        shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${fill}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x}" y1="${y + 18}" x2="${x + 18}" y2="${y}" stroke="#334155" stroke-width="1.2"/>`);
        shapes.push(`<line x1="${x + w - 18}" y1="${y}" x2="${x + w}" y2="${y + 18}" stroke="#334155" stroke-width="1.2"/>`);
        drawTextLines('parallel', x, y, w, hh, 'center');
        branches.forEach((b, idx) => {
          drawList(b.body, x + idx * colW, y + hh, colW, h - hh);
        });
        break;
      }
    }
  }

  // Root container
  shapes.push(`<rect x="${padding}" y="${padding}" width="${totalW}" height="${rootHeaderH}" fill="#f1f5f9" stroke="#0f172a" stroke-width="1.5"/>`);
  shapes.push(
    `<text x="${padding + 14}" y="${padding + 27}" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="700" fill="#0f172a">${escapeSvg(headerText)}</text>`
  );
  drawList(diagram.children, padding, padding + rootHeaderH, totalW, bodySize.h);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW + padding * 2}" height="${totalH + padding * 2}" viewBox="0 0 ${totalW + padding * 2} ${totalH + padding * 2}">`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...shapes,
    `</svg>`,
  ].join('\n');
}

export async function exportSvgStringToPngBlob(svgString: string): Promise<Blob> {
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Failed to rasterize SVG'));
      i.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
