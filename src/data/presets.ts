import type { NsdDiagram } from '../types/nsd';

export const PRESET_DIAGRAMS: NsdDiagram[] = [
  {
    id: 'diag_bubble_sort',
    name: 'BubbleSort',
    kind: 'main',
    params: [],
    updatedAt: 1700000000000,
    children: [
      {
        id: 'bs_1',
        type: 'instruction',
        text: 'arr <- [42, 17, 89, 5, 31, 14]\nn <- length(arr)',
        comment: 'Initialize sample array and length',
      },
      {
        id: 'bs_2',
        type: 'instruction',
        text: 'OUTPUT "Initial: " + arr',
      },
      {
        id: 'bs_3',
        type: 'for',
        text: 'for i <- 0 to n - 2',
        body: [
          {
            id: 'bs_4',
            type: 'instruction',
            text: 'swapped <- false',
          },
          {
            id: 'bs_5',
            type: 'for',
            text: 'for j <- 0 to n - i - 2',
            body: [
              {
                id: 'bs_6',
                type: 'alternative',
                text: 'arr[j] > arr[j + 1]',
                thenBranch: [
                  {
                    id: 'bs_7',
                    type: 'instruction',
                    text: 'tmp <- arr[j]\narr[j] <- arr[j + 1]\narr[j + 1] <- tmp\nswapped <- true',
                    color: '#dbeafe',
                  },
                ],
                elseBranch: [],
              },
            ],
          },
          {
            id: 'bs_8',
            type: 'alternative',
            text: 'not swapped',
            thenBranch: [
              {
                id: 'bs_9',
                type: 'jump',
                text: 'break',
              },
            ],
            elseBranch: [],
          },
        ],
      },
      {
        id: 'bs_10',
        type: 'instruction',
        text: 'OUTPUT "Sorted: " + arr',
        color: '#dcfce7',
      },
    ],
  },
  {
    id: 'diag_turtle_spiral',
    name: 'TurtleSpiral',
    kind: 'main',
    params: [],
    updatedAt: 1700000000001,
    children: [
      {
        id: 'ts_1',
        type: 'instruction',
        text: 'clear()\npenDown()\nlen <- 12',
        comment: 'Reset Turtleizer canvas',
      },
      {
        id: 'ts_2',
        type: 'for',
        text: 'for step <- 1 to 36',
        body: [
          {
            id: 'ts_3',
            type: 'alternative',
            text: 'step % 2 == 0',
            thenBranch: [
              { id: 'ts_4', type: 'instruction', text: 'setColor("#2563eb")' },
            ],
            elseBranch: [
              { id: 'ts_5', type: 'instruction', text: 'setColor("#0f172a")' },
            ],
          },
          {
            id: 'ts_6',
            type: 'instruction',
            text: 'forward(len)\nright(62)\nlen <- len + 4',
          },
        ],
      },
      {
        id: 'ts_7',
        type: 'instruction',
        text: 'OUTPUT "Spiral completed"',
      },
    ],
  },
  {
    id: 'diag_factorial_main',
    name: 'FactorialDemo',
    kind: 'main',
    params: [],
    updatedAt: 1700000000002,
    children: [
      {
        id: 'fm_1',
        type: 'instruction',
        text: 'n <- 6',
      },
      {
        id: 'fm_2',
        type: 'call',
        text: 'answer <- Factorial(n)',
        color: '#ede9fe',
      },
      {
        id: 'fm_3',
        type: 'instruction',
        text: 'OUTPUT n + "! = " + answer',
        color: '#dcfce7',
      },
    ],
  },
  {
    id: 'diag_factorial_sub',
    name: 'Factorial',
    kind: 'sub',
    params: ['n'],
    updatedAt: 1700000000003,
    children: [
      {
        id: 'fs_1',
        type: 'alternative',
        text: 'n <= 1',
        thenBranch: [
          {
            id: 'fs_2',
            type: 'jump',
            text: 'return 1',
          },
        ],
        elseBranch: [
          {
            id: 'fs_3',
            type: 'call',
            text: 'prev <- Factorial(n - 1)',
          },
          {
            id: 'fs_4',
            type: 'jump',
            text: 'return n * prev',
          },
        ],
      },
    ],
  },
  {
    id: 'diag_grade_switch',
    name: 'GradeClassifier',
    kind: 'main',
    params: [],
    updatedAt: 1700000000004,
    children: [
      {
        id: 'gc_1',
        type: 'instruction',
        text: 'INPUT "Enter score tier (1-4): ", tier',
      },
      {
        id: 'gc_2',
        type: 'case',
        text: 'tier',
        cases: [
          {
            id: 'gc_c1',
            label: '1',
            body: [{ id: 'gc_b1', type: 'instruction', text: 'grade <- "Distinction"' }],
          },
          {
            id: 'gc_c2',
            label: '2',
            body: [{ id: 'gc_b2', type: 'instruction', text: 'grade <- "Merit"' }],
          },
          {
            id: 'gc_c3',
            label: '3',
            body: [{ id: 'gc_b3', type: 'instruction', text: 'grade <- "Pass"' }],
          },
        ],
        hasDefault: true,
        defaultBranch: [
          { id: 'gc_bd', type: 'instruction', text: 'grade <- "Needs Review"' },
        ],
      },
      {
        id: 'gc_3',
        type: 'instruction',
        text: 'OUTPUT "Result: " + grade',
      },
    ],
  },
];
