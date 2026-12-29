import type { DishKind } from '../types.ts';

interface DefaultDishArtProps {
  kind: DishKind;
}

export function DefaultDishArt({ kind }: DefaultDishArtProps) {
  if (kind === 'drink') {
    return (
      <div className="dish-art dish-art--drink" role="img" aria-label="Hình minh họa đồ uống">
        <svg viewBox="0 0 240 150" aria-hidden="true">
          <circle cx="120" cy="78" r="52" fill="#d3ebe6" />
          <path d="M132 18 L142 22 L126 60 L118 57 Z" fill="#0f766e" opacity="0.85" />
          <path
            d="M84 52 H156 L146 122 C145 128 140 132 134 132 H106 C100 132 95 128 94 122 Z"
            fill="#ffffff"
            stroke="#0f766e"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M89 72 H151 L145 118 C144.5 123 140 127 134 127 H106 C100 127 95.5 123 95 118 Z"
            fill="#2dd4bf"
            opacity="0.35"
          />
          <rect x="78" y="44" width="84" height="10" rx="5" fill="#0f766e" />
          <rect x="103" y="80" width="14" height="14" rx="3" fill="#ffffff" opacity="0.85" transform="rotate(-12 110 87)" />
          <rect x="122" y="92" width="14" height="14" rx="3" fill="#ffffff" opacity="0.85" transform="rotate(14 129 99)" />
          <circle cx="106" cy="115" r="4.5" fill="#0f766e" opacity="0.7" />
          <circle cx="120" cy="117" r="4.5" fill="#0f766e" opacity="0.7" />
          <circle cx="134" cy="114" r="4.5" fill="#0f766e" opacity="0.7" />
        </svg>
      </div>
    );
  }

  return (
    <div className="dish-art dish-art--food" role="img" aria-label="Hình minh họa món ăn">
      <svg viewBox="0 0 240 150" aria-hidden="true">
        <circle cx="120" cy="80" r="52" fill="#f7e1cf" />
        <path
          d="M95 50 C92 42 98 36 95 28"
          fill="none"
          stroke="#c2410c"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M120 46 C117 37 124 31 120 22"
          fill="none"
          stroke="#c2410c"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.7"
        />
        <path
          d="M145 50 C142 42 148 36 145 28"
          fill="none"
          stroke="#c2410c"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M62 72 H178 C176 108 153 128 120 128 C87 128 64 108 62 72 Z"
          fill="#ffffff"
          stroke="#c2410c"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path d="M70 74 H170 C166 86 148 92 120 92 C92 92 74 86 70 74 Z" fill="#fdba74" opacity="0.45" />
        <path
          d="M94 128 H146 L150 136 H90 Z"
          fill="#c2410c"
          opacity="0.85"
        />
        <line x1="142" y1="68" x2="188" y2="34" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
        <line x1="150" y1="71" x2="195" y2="42" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
        <circle cx="96" cy="70" r="6" fill="#15803d" opacity="0.75" />
        <circle cx="114" cy="68" r="5" fill="#dc2626" opacity="0.75" />
        <ellipse cx="132" cy="70" rx="10" ry="5" fill="#fbbf24" opacity="0.85" />
      </svg>
    </div>
  );
}
