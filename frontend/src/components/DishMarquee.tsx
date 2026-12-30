interface DishMarqueeProps {
  items: string[];
}

export function DishMarquee({ items }: DishMarqueeProps) {
  if (items.length === 0) return null;

  return (
    <div className="marquee-band" aria-hidden="true">
      <div className="marquee-track">
        {[0, 1].map((dup) => (
          <div key={dup} className="marquee-group">
            {items.map((name, idx) => (
              <span key={`${dup}-${idx}-${name}`} className="marquee-item">
                <span className="marquee-bullet" />
                {name}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
