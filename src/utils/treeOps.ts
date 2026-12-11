import type { ElementType, NsdElement } from '../types/nsd';

let uidCounter = 1;
export function createId(prefix = 'el'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultElement(type: ElementType): NsdElement {
  const id = createId(type);
  switch (type) {
    case 'instruction':
      return { id, type, text: 'x <- 0' };
    case 'alternative':
      return {
        id,
        type,
        text: 'x > 0',
        thenBranch: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Positive"' }],
        elseBranch: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Non-positive"' }],
      };
    case 'case':
      return {
        id,
        type,
        text: 'choice',
        cases: [
          {
            id: createId('caseb'),
            label: '1',
            body: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Option 1"' }],
          },
          {
            id: createId('caseb'),
            label: '2',
            body: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Option 2"' }],
          },
        ],
        hasDefault: true,
        defaultBranch: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Other"' }],
      };
    case 'for':
      return {
        id,
        type,
        text: 'for i <- 1 to 5',
        body: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT i' }],
      };
    case 'while':
      return {
        id,
        type,
        text: 'i <= 5',
        body: [{ id: createId('instruction'), type: 'instruction', text: 'i <- i + 1' }],
      };
    case 'repeat':
      return {
        id,
        type,
        text: 'i > 5',
        body: [{ id: createId('instruction'), type: 'instruction', text: 'i <- i + 1' }],
      };
    case 'forever':
      return {
        id,
        type,
        text: 'forever',
        body: [{ id: createId('jump'), type: 'jump', text: 'break' }],
      };
    case 'call':
      return { id, type, text: 'result <- helper(x)' };
    case 'jump':
      return { id, type, text: 'return result' };
    case 'try':
      return {
        id,
        type,
        text: 'try',
        tryBranch: [{ id: createId('instruction'), type: 'instruction', text: 'y <- 10 / x' }],
        catchVar: 'err',
        catchBranch: [{ id: createId('instruction'), type: 'instruction', text: 'OUTPUT "Error: " + err' }],
        finallyBranch: [],
      };
    case 'parallel':
      return {
        id,
        type,
        text: 'parallel',
        branches: [
          {
            id: createId('par'),
            body: [{ id: createId('instruction'), type: 'instruction', text: 'taskA <- 1' }],
          },
          {
            id: createId('par'),
            body: [{ id: createId('instruction'), type: 'instruction', text: 'taskB <- 2' }],
          },
        ],
      };
  }
}

export function cloneElement(el: NsdElement): NsdElement {
  return {
    ...el,
    id: createId(el.type),
    thenBranch: el.thenBranch?.map(cloneElement),
    elseBranch: el.elseBranch?.map(cloneElement),
    cases: el.cases?.map((c) => ({
      ...c,
      id: createId('caseb'),
      body: c.body.map(cloneElement),
    })),
    defaultBranch: el.defaultBranch?.map(cloneElement),
    body: el.body?.map(cloneElement),
    tryBranch: el.tryBranch?.map(cloneElement),
    catchBranch: el.catchBranch?.map(cloneElement),
    finallyBranch: el.finallyBranch?.map(cloneElement),
    branches: el.branches?.map((b) => ({
      ...b,
      id: createId('par'),
      body: b.body.map(cloneElement),
    })),
  };
}

export function findElementById(list: NsdElement[], id: string): NsdElement | null {
  for (const el of list) {
    if (el.id === id) return el;
    const nestedLists = getNestedLists(el);
    for (const sub of nestedLists) {
      const found = findElementById(sub, id);
      if (found) return found;
    }
  }
  return null;
}

export function getNestedLists(el: NsdElement): NsdElement[][] {
  const lists: NsdElement[][] = [];
  if (el.thenBranch) lists.push(el.thenBranch);
  if (el.elseBranch) lists.push(el.elseBranch);
  if (el.cases) {
    for (const c of el.cases) lists.push(c.body);
  }
  if (el.defaultBranch) lists.push(el.defaultBranch);
  if (el.body) lists.push(el.body);
  if (el.tryBranch) lists.push(el.tryBranch);
  if (el.catchBranch) lists.push(el.catchBranch);
  if (el.finallyBranch) lists.push(el.finallyBranch);
  if (el.branches) {
    for (const b of el.branches) lists.push(b.body);
  }
  return lists;
}

export function updateElementById(
  list: NsdElement[],
  id: string,
  updater: (el: NsdElement) => NsdElement
): NsdElement[] {
  return list.map((el) => {
    const updated = el.id === id ? updater(el) : el;
    return mapNestedLists(updated, (sub) => updateElementById(sub, id, updater));
  });
}

export function mapNestedLists(
  el: NsdElement,
  fn: (sub: NsdElement[]) => NsdElement[]
): NsdElement {
  return {
    ...el,
    ...(el.thenBranch ? { thenBranch: fn(el.thenBranch) } : {}),
    ...(el.elseBranch ? { elseBranch: fn(el.elseBranch) } : {}),
    ...(el.cases
      ? {
          cases: el.cases.map((c) => ({
            ...c,
            body: fn(c.body),
          })),
        }
      : {}),
    ...(el.defaultBranch ? { defaultBranch: fn(el.defaultBranch) } : {}),
    ...(el.body ? { body: fn(el.body) } : {}),
    ...(el.tryBranch ? { tryBranch: fn(el.tryBranch) } : {}),
    ...(el.catchBranch ? { catchBranch: fn(el.catchBranch) } : {}),
    ...(el.finallyBranch ? { finallyBranch: fn(el.finallyBranch) } : {}),
    ...(el.branches
      ? {
          branches: el.branches.map((b) => ({
            ...b,
            body: fn(b.body),
          })),
        }
      : {}),
  };
}

export function deleteElementById(list: NsdElement[], id: string): NsdElement[] {
  return list
    .filter((el) => el.id !== id)
    .map((el) => mapNestedLists(el, (sub) => deleteElementById(sub, id)));
}

export function insertInListAt(
  list: NsdElement[],
  targetListRef: NsdElement[],
  index: number,
  newElement: NsdElement
): NsdElement[] {
  if (list === targetListRef) {
    const next = [...list];
    next.splice(index, 0, newElement);
    return next;
  }
  return list.map((el) => mapNestedLists(el, (sub) => insertInListAt(sub, targetListRef, index, newElement)));
}

export function insertRelativeToId(
  list: NsdElement[],
  anchorId: string,
  position: 'before' | 'after',
  newElement: NsdElement
): { list: NsdElement[]; inserted: boolean } {
  const idx = list.findIndex((el) => el.id === anchorId);
  if (idx !== -1) {
    const next = [...list];
    next.splice(position === 'before' ? idx : idx + 1, 0, newElement);
    return { list: next, inserted: true };
  }
  let inserted = false;
  const nextList = list.map((el) => {
    if (inserted) return el;
    return mapNestedLists(el, (sub) => {
      if (inserted) return sub;
      const res = insertRelativeToId(sub, anchorId, position, newElement);
      if (res.inserted) inserted = true;
      return res.list;
    });
  });
  return { list: nextList, inserted };
}

export function moveElementById(
  list: NsdElement[],
  id: string,
  direction: 'up' | 'down'
): NsdElement[] {
  const idx = list.findIndex((el) => el.id === id);
  if (idx !== -1) {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return list;
    const next = [...list];
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    return next;
  }
  return list.map((el) => mapNestedLists(el, (sub) => moveElementById(sub, id, direction)));
}

export function duplicateElementById(list: NsdElement[], id: string): NsdElement[] {
  const idx = list.findIndex((el) => el.id === id);
  if (idx !== -1) {
    const next = [...list];
    next.splice(idx + 1, 0, cloneElement(list[idx]));
    return next;
  }
  return list.map((el) => mapNestedLists(el, (sub) => duplicateElementById(sub, id)));
}

export function transmuteElement(el: NsdElement, targetType: ElementType): NsdElement {
  if (el.type === targetType) return el;
  const baseBody =
    el.body ||
    el.thenBranch ||
    el.tryBranch ||
    (el.cases && el.cases[0]?.body) ||
    [];

  switch (targetType) {
    case 'instruction':
      return { id: el.id, type: 'instruction', text: el.text, comment: el.comment, color: el.color };
    case 'call':
      return { id: el.id, type: 'call', text: el.text, comment: el.comment, color: el.color };
    case 'jump':
      return { id: el.id, type: 'jump', text: el.text || 'break', comment: el.comment, color: el.color };
    case 'while':
      return {
        id: el.id,
        type: 'while',
        text: el.text || 'condition',
        body: baseBody.length ? baseBody : [createDefaultElement('instruction')],
        comment: el.comment,
        color: el.color,
      };
    case 'repeat':
      return {
        id: el.id,
        type: 'repeat',
        text: el.text || 'condition',
        body: baseBody.length ? baseBody : [createDefaultElement('instruction')],
        comment: el.comment,
        color: el.color,
      };
    case 'for':
      return {
        id: el.id,
        type: 'for',
        text: el.text.startsWith('for ') ? el.text : 'for i <- 1 to 10',
        body: baseBody.length ? baseBody : [createDefaultElement('instruction')],
        comment: el.comment,
        color: el.color,
      };
    case 'forever':
      return {
        id: el.id,
        type: 'forever',
        text: 'forever',
        body: baseBody.length ? baseBody : [createDefaultElement('instruction')],
        comment: el.comment,
        color: el.color,
      };
    case 'alternative':
      return {
        id: el.id,
        type: 'alternative',
        text: el.text || 'condition',
        thenBranch: baseBody,
        elseBranch: el.elseBranch || [],
        comment: el.comment,
        color: el.color,
      };
    case 'case':
      return {
        id: el.id,
        type: 'case',
        text: el.text || 'expr',
        cases: [
          { id: createId('caseb'), label: '1', body: baseBody },
          { id: createId('caseb'), label: '2', body: [] },
        ],
        hasDefault: true,
        defaultBranch: el.elseBranch || [],
        comment: el.comment,
        color: el.color,
      };
    case 'try':
      return {
        id: el.id,
        type: 'try',
        text: 'try',
        tryBranch: baseBody,
        catchVar: 'err',
        catchBranch: [],
        finallyBranch: [],
        comment: el.comment,
        color: el.color,
      };
    case 'parallel':
      return {
        id: el.id,
        type: 'parallel',
        text: 'parallel',
        branches: [
          { id: createId('par'), body: baseBody },
          { id: createId('par'), body: el.elseBranch || [] },
        ],
        comment: el.comment,
        color: el.color,
      };
  }
}

export function flattenElementIds(list: NsdElement[]): string[] {
  const ids: string[] = [];
  for (const el of list) {
    ids.push(el.id);
    for (const sub of getNestedLists(el)) {
      ids.push(...flattenElementIds(sub));
    }
  }
  return ids;
}
