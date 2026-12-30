import type { CSSProperties } from 'react';
import {
  ArrowClockwiseIcon,
  BowlSteamIcon,
  ClockIcon,
  CoffeeIcon,
  DropIcon,
  EyeSlashIcon,
  FireIcon,
  LeafIcon,
  MapPinIcon,
  ShrimpIcon,
} from '@phosphor-icons/react';
import type { Dish } from '../types.ts';
import { formatVndRange, isSafeHttpsUrl } from '../utils/format.ts';
import { DishImage } from './DishImage.tsx';
import { SteamPlumes } from './SteamPlumes.tsx';

interface DishCardProps {
  dish: Dish;
  isBusy: boolean;
  isRerolling: boolean;
  onlyOption: boolean;
  staggerIndex?: number;
  onReroll: () => void;
  onSkip: () => void;
}

export function DishCard({
  dish,
  isBusy,
  isRerolling,
  onlyOption,
  staggerIndex = 0,
  onReroll,
  onSkip,
}: DishCardProps) {
  const isDrink = dish.kind === 'drink';
  const kindLabel = isDrink ? 'Đồ uống' : 'Món ăn';
  const hasValidMapsUrl = isSafeHttpsUrl(dish.maps_url);

  const traits: Array<{ key: string; label: string; icon: typeof LeafIcon; tone: string }> = [];
  if (dish.open_time && dish.close_time) {
    traits.push({
      key: 'hours',
      label: `Mở ${dish.open_time} – ${dish.close_time}`,
      icon: ClockIcon,
      tone: 'hours',
    });
  }
  if (dish.is_soup) {
    traits.push({ key: 'soup', label: 'Có nước', icon: DropIcon, tone: 'soup' });
  }
  if (dish.is_vegetarian) {
    traits.push({ key: 'veg', label: 'Chay', icon: LeafIcon, tone: 'veg' });
  }
  if (dish.is_spicy) {
    traits.push({ key: 'spicy', label: 'Cay', icon: FireIcon, tone: 'spicy' });
  }
  if (dish.has_seafood) {
    traits.push({ key: 'seafood', label: 'Có hải sản', icon: ShrimpIcon, tone: 'seafood' });
  }

  const cardStyle = {
    '--card-delay': `${staggerIndex * 70}ms`,
  } as CSSProperties;

  return (
    <article
      className={`dish-card dish-card--win ${isDrink ? 'dish-card--drink' : 'dish-card--food'} ${
        isRerolling ? 'dish-card--loading' : ''
      }`}
      style={cardStyle}
      aria-busy={isRerolling}
    >
      <div className="dish-card__media">
        <DishImage src={dish.image_url} alt={dish.name} kind={dish.kind} zoomLabel={dish.name} />
        {!isDrink && dish.is_soup && <SteamPlumes variant="card" />}
        <span className={`kind-badge ${isDrink ? 'kind-badge--drink' : 'kind-badge--food'}`}>
          {isDrink ? (
            <CoffeeIcon size={15} weight="bold" aria-hidden="true" />
          ) : (
            <BowlSteamIcon size={15} weight="bold" aria-hidden="true" />
          )}
          {kindLabel}
        </span>
        {isRerolling && (
          <div className="dish-card__overlay" role="status" aria-live="polite">
            <ArrowClockwiseIcon size={20} weight="bold" className="is-spinning" aria-hidden="true" />
            <span>Đang đổi...</span>
          </div>
        )}
      </div>

      <div className="dish-card__body">
        <h3 className="dish-card__title">{dish.name}</h3>
        <p className="dish-card__price">{formatVndRange(dish.price_min, dish.price_max)}</p>

        {traits.length > 0 && (
          <ul className="trait-list" aria-label={`Đặc điểm của ${dish.name}`}>
            {traits.map(({ key, label, icon: Icon, tone }) => (
              <li key={key} className={`trait-chip trait-chip--${tone}`}>
                <Icon size={14} weight="bold" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        )}

        {onlyOption && (
          <p className="dish-card__notice" role="status" aria-live="polite">
            Chỉ còn món này phù hợp
          </p>
        )}

        <div className="dish-card__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onReroll}
            disabled={isBusy}
          >
            <ArrowClockwiseIcon
              size={17}
              weight="bold"
              className={isRerolling ? 'is-spinning' : undefined}
              aria-hidden="true"
            />
            <span>{isRerolling ? 'Đang đổi...' : 'Quay lại'}</span>
            <span className="visually-hidden"> {kindLabel.toLowerCase()}</span>
          </button>

          <button
            type="button"
            className="btn btn--ghost"
            onClick={onSkip}
            disabled={isBusy}
          >
            <EyeSlashIcon size={17} weight="bold" aria-hidden="true" />
            <span>Bỏ qua</span>
            <span className="visually-hidden"> {kindLabel.toLowerCase()}</span>
          </button>

          {hasValidMapsUrl && (
            <a
              className="btn btn--link"
              href={dish.maps_url!}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPinIcon size={17} weight="bold" aria-hidden="true" />
              <span>Xem quán</span>
              <span className="visually-hidden"> {dish.name} trên Google Maps (mở tab mới)</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
