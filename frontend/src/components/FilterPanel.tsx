import {
  ArrowClockwiseIcon,
  CloudRainIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { AvoidPrefs, MealTime, SpinFilters, SpinMode, Tag } from '../types.ts';
import {
  getCurrentMealTime,
  MEAL_OPTIONS,
  MODE_OPTIONS,
  PRICE_PRESETS,
  TAG_LABELS,
} from '../utils/format.ts';
import { Dice3D } from './Dice3D.tsx';

interface FilterPanelProps {
  filters: SpinFilters;
  tags: Tag[];
  tagsLoading: boolean;
  tagsError: string | null;
  priceError: string | null;
  rainAutoDetected: boolean;
  isBusy: boolean;
  onChangeMode: (mode: SpinMode) => void;
  onToggleTag: (slug: string) => void;
  onClearTags: () => void;
  onChangePrice: (minPrice: string, maxPrice: string) => void;
  onChangeMeal: (meal: MealTime | null) => void;
  onToggleRain: () => void;
  onChangeAvoid: (patch: Partial<AvoidPrefs>) => void;
  onRetryTags: () => void;
  onSpin: () => void;
}

export function FilterPanel({
  filters,
  tags,
  tagsLoading,
  tagsError,
  priceError,
  rainAutoDetected,
  isBusy,
  onChangeMode,
  onToggleTag,
  onClearTags,
  onChangePrice,
  onChangeMeal,
  onToggleRain,
  onChangeAvoid,
  onRetryTags,
  onSpin,
}: FilterPanelProps) {
  const isPresetActive = (min: string, max: string) =>
    filters.minPrice.trim() === min && filters.maxPrice.trim() === max;

  const displayTags: Tag[] =
    tags.length > 0
      ? tags
      : Object.entries(TAG_LABELS).map(([slug, name]) => ({ id: slug, slug, name }));

  return (
    <section className="filter-panel" aria-label="Bộ lọc quay món">
      <form
        className="filter-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSpin();
        }}
        noValidate
      >
        <fieldset className="filter-group">
          <legend className="filter-legend">Chế độ</legend>
          <div className="segmented">
            {MODE_OPTIONS.map((opt) => {
              const active = filters.mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`segmented__btn ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onChangeMode(opt.value)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="filter-group">
          <legend className="filter-legend">
            Dịp <span className="filter-legend__hint">(chọn được nhiều)</span>
          </legend>
          {tagsLoading ? (
            <div className="chip-row" aria-busy="true" aria-label="Đang tải danh sách dịp">
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className="chip-skeleton" />
              ))}
            </div>
          ) : (
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${filters.tags.length === 0 ? 'is-active' : ''}`}
                aria-pressed={filters.tags.length === 0}
                onClick={onClearTags}
              >
                Tất cả
              </button>
              {displayTags.map((tag) => {
                const active = filters.tags.includes(tag.slug);
                return (
                  <button
                    key={tag.slug}
                    type="button"
                    className={`chip ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => onToggleTag(tag.slug)}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          )}
          {tagsError && (
            <div className="inline-note inline-note--warn" role="status">
              <WarningCircleIcon size={16} weight="bold" aria-hidden="true" />
              <span>{tagsError}</span>
              <button type="button" className="text-btn" onClick={onRetryTags}>
                <ArrowClockwiseIcon size={14} weight="bold" aria-hidden="true" />
                Thử lại
              </button>
            </div>
          )}
        </fieldset>

        <fieldset className="filter-group">
          <legend className="filter-legend">Khoảng giá (VND)</legend>
          <div className="chip-row">
            {PRICE_PRESETS.map((preset) => {
              const active = isPresetActive(preset.min, preset.max);
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`chip chip--sm ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onChangePrice(preset.min, preset.max)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="price-inputs">
            <div className="price-field">
              <label htmlFor="price-min">Từ (đ)</label>
              <input
                id="price-min"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="0"
                value={filters.minPrice}
                aria-invalid={Boolean(priceError)}
                aria-describedby={priceError ? 'price-error' : undefined}
                onChange={(e) => onChangePrice(e.target.value, filters.maxPrice)}
              />
            </div>
            <div className="price-field">
              <label htmlFor="price-max">Đến (đ)</label>
              <input
                id="price-max"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="150000"
                value={filters.maxPrice}
                aria-invalid={Boolean(priceError)}
                aria-describedby={priceError ? 'price-error' : undefined}
                onChange={(e) => onChangePrice(filters.minPrice, e.target.value)}
              />
            </div>
          </div>
          {priceError && (
            <p id="price-error" className="field-error" role="alert">
              {priceError}
            </p>
          )}
        </fieldset>

        <fieldset className="filter-group">
          <legend className="filter-legend">Khung giờ (Buổi)</legend>
          <div className="meal-grid">
            {MEAL_OPTIONS.map((opt) => {
              const active = filters.meal === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`meal-card ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onChangeMeal(active ? null : opt.value)}
                >
                  <span className="meal-card__hours">{opt.hours}</span>
                  <span className="meal-card__label">{opt.label}</span>
                </button>
              );
            })}
          </div>
          {filters.meal !== null && filters.meal === getCurrentMealTime() && (
            <p className="field-hint">
              Đang lọc theo giờ hiện tại — tự bỏ qua quán đã đóng hoặc chưa mở cửa.
            </p>
          )}
        </fieldset>

        <div className="filter-group">
          <button
            type="button"
            className={`rain-toggle ${filters.rain ? 'is-active' : ''}`}
            aria-pressed={filters.rain}
            onClick={onToggleRain}
          >
            <CloudRainIcon size={20} weight={filters.rain ? 'fill' : 'bold'} aria-hidden="true" />
            <span className="rain-toggle__text">
              <strong>Trời đang mưa</strong>
              <small>
                {filters.rain
                  ? rainAutoDetected
                    ? 'Tự phát hiện đang mưa · ưu tiên món có nước ×3'
                    : 'Đang bật · ưu tiên món có nước ×3'
                  : 'Bật để ưu tiên món có nước ấm nóng'}
              </small>
            </span>
          </button>
        </div>

        <fieldset className="filter-group">
          <legend className="filter-legend">Né</legend>
          <div className="avoid-row">
            <label className={`avoid-chip ${filters.avoid.noSeafood ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={filters.avoid.noSeafood}
                onChange={(e) => onChangeAvoid({ noSeafood: e.target.checked })}
              />
              <span>Dị ứng hải sản</span>
            </label>
            <label className={`avoid-chip ${filters.avoid.noSpicy ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={filters.avoid.noSpicy}
                onChange={(e) => onChangeAvoid({ noSpicy: e.target.checked })}
              />
              <span>Không ăn cay</span>
            </label>
            <label className={`avoid-chip ${filters.avoid.vegetarian ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={filters.avoid.vegetarian}
                onChange={(e) => onChangeAvoid({ vegetarian: e.target.checked })}
              />
              <span>Ăn chay</span>
            </label>
          </div>
          <p className="allergy-note">
            Thông tin món do người dùng nhập. Nếu bạn bị dị ứng, hãy hỏi lại quán.
          </p>
        </fieldset>

        <button type="submit" className="btn btn--primary spin-cta" disabled={isBusy}>
          <Dice3D size="1.35em" fast={isBusy} className="spin-cta__die" />
          <span>{isBusy ? 'Đang quay...' : 'Quay'}</span>
        </button>
      </form>
    </section>
  );
}
