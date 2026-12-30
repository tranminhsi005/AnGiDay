interface SteamPlumesProps {
  variant?: 'hot' | 'cool' | 'card';
}

export function SteamPlumes({ variant = 'hot' }: SteamPlumesProps) {
  if (variant === 'cool') {
    return (
      <span className="fx fx-ice" aria-hidden="true">
        <i className="fx-ice__cube fx-ice__cube--1" />
        <i className="fx-ice__cube fx-ice__cube--2" />
        <i className="fx-ice__cube fx-ice__cube--3" />
        <span className="fx-ice__mist fx-ice__mist--1" />
        <span className="fx-ice__mist fx-ice__mist--2" />
      </span>
    );
  }

  if (variant === 'card') {
    return (
      <span className="fx fx-steam fx-steam--card" aria-hidden="true">
        <span className="fx-steam__puff fx-steam__puff--1" />
        <span className="fx-steam__puff fx-steam__puff--2" />
        <span className="fx-steam__puff fx-steam__puff--3" />
      </span>
    );
  }

  return (
    <span className="fx fx-steam fx-steam--hero" aria-hidden="true">
      <span className="fx-steam__puff fx-steam__puff--1" />
      <span className="fx-steam__puff fx-steam__puff--2" />
      <span className="fx-steam__puff fx-steam__puff--3" />
      <span className="fx-steam__puff fx-steam__puff--4" />
      <svg className="fx-steam__wisp" viewBox="0 0 120 140" fill="none">
        <path
          d="M42 132 C22 98, 66 76, 38 40 C26 24, 42 12, 48 6"
          stroke="rgba(255,248,236,0.55)"
          strokeWidth="11"
          strokeLinecap="round"
        />
        <path
          d="M78 134 C96 100, 56 72, 82 38 C94 22, 78 10, 72 4"
          stroke="rgba(255,240,220,0.45)"
          strokeWidth="9"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
