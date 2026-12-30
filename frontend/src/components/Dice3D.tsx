import type { CSSProperties } from 'react';

interface Dice3DProps {
  size?: string;
  fast?: boolean;
  className?: string;
}

const DIE_FACES: ReadonlyArray<{ faceClass: string; pips: ReadonlyArray<[number, number]> }> = [
  { faceClass: 'f1', pips: [[2, 2]] },
  { faceClass: 'f2', pips: [[1, 1], [3, 3]] },
  { faceClass: 'f3', pips: [[1, 1], [2, 2], [3, 3]] },
  { faceClass: 'f4', pips: [[1, 1], [1, 3], [3, 1], [3, 3]] },
  { faceClass: 'f5', pips: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]] },
  {
    faceClass: 'f6',
    pips: [
      [1, 1],
      [1, 3],
      [2, 1],
      [2, 3],
      [3, 1],
      [3, 3],
    ],
  },
];

export function Dice3D({ size = '1em', fast = false, className }: Dice3DProps) {
  const style = { fontSize: size } as CSSProperties;
  const classes = ['die', fast ? 'die--fast' : '', className ?? ''].filter(Boolean).join(' ');

  return (
    <span className={classes} style={style} aria-hidden="true">
      <span className="die__cube">
        {DIE_FACES.map((face) => (
          <span key={face.faceClass} className={`die__face ${face.faceClass}`}>
            {face.pips.map(([row, col]) => (
              <b key={`${row}-${col}`} style={{ gridArea: `${row} / ${col}` }} />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
