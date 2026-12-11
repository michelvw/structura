import React from 'react';
import type { TurtleState } from '../types/nsd';

interface TurtleCanvasProps {
  turtle: TurtleState;
}

export const TurtleCanvas: React.FC<TurtleCanvasProps> = ({ turtle }) => {
  const half = 220;
  const viewBox = `${-half} ${-half} ${half * 2} ${half * 2}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden aspect-square w-full">
        <svg viewBox={viewBox} className="w-full h-full">
          {/* Subtle coordinate axes */}
          <line x1={-half} y1={0} x2={half} y2={0} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" />
          <line x1={0} y1={-half} x2={0} y2={half} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" />
          <circle cx={0} cy={0} r={3} className="fill-slate-300 dark:fill-slate-700" />

          {/* Drawn Turtle Paths */}
          {turtle.segments.map((seg, idx) => (
            <line
              key={idx}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke={seg.color}
              strokeWidth={seg.width}
              strokeLinecap="round"
            />
          ))}

          {/* Turtle Cursor */}
          <g transform={`translate(${turtle.x}, ${turtle.y}) rotate(${turtle.angle})`}>
            <polygon
              points="0,-10 7,8 0,4 -7,8"
              fill={turtle.penDown ? turtle.color : 'transparent'}
              stroke={turtle.color}
              strokeWidth="1.75"
            />
          </g>
        </svg>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums px-1">
        <span>
          Pos ({Math.round(turtle.x)}, {Math.round(-turtle.y)})
        </span>
        <span>Heading {Math.round(turtle.angle)}°</span>
        <span>{turtle.penDown ? 'Pen Down' : 'Pen Up'}</span>
      </div>
    </div>
  );
};
