import { useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  FloppyDiskIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { ApiError, uploadDishImage } from '../api/client.ts';
import type {
  DishFormDraft,
  DishFormErrors,
  DishKind,
  DishMutationPayload,
  MealTime,
  Tag,
} from '../types.ts';
import {
  buildDishPayload,
  validateDishForm,
  validateImageFile,
} from '../utils/dishValidation.ts';
import { deriveMealTimesFromHours, MEAL_OPTIONS, TAG_LABELS } from '../utils/format.ts';
import { DishImage } from './DishImage.tsx';

interface DishFormProps {
  mode: 'create' | 'edit';
  initialDraft: DishFormDraft;
  tags: Tag[];
  isSubmitting: boolean;
  submitError: string | null;
  onCancel: () => void;
  onSubmit: (payload: DishMutationPayload) => void;
}

function YesNoField({
  idPrefix,
  legend,
  value,
  error,
  onChange,
}: {
  idPrefix: string;
  legend: string;
  value: boolean | null;
  error?: string;
  onChange: (next: boolean) => void;
}) {
  const errId = error ? `${idPrefix}-error` : undefined;
  return (
    <fieldset className="form-group" aria-describedby={errId}>
      <legend className="form-label">
        {legend} <span className="req" aria-hidden="true">*</span>
      </legend>
      <div className="yn-row">
        <label className={`yn-option ${value === true ? 'is-selected' : ''}`}>
          <input
            id={`${idPrefix}-yes`}
            type="radio"
            name={idPrefix}
            checked={value === true}
            onChange={() => onChange(true)}
          />
          <span>Có</span>
        </label>
        <label className={`yn-option ${value === false ? 'is-selected' : ''}`}>
          <input
            id={`${idPrefix}-no`}
            type="radio"
            name={idPrefix}
            checked={value === false}
            onChange={() => onChange(false)}
          />
          <span>Không</span>
        </label>
      </div>
      {error && (
        <p id={errId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function DishForm({
  mode,
  initialDraft,
  tags,
  isSubmitting,
  submitError,
  onCancel,
  onSubmit,
}: DishFormProps) {
  const [draft, setDraft] = useState<DishFormDraft>(initialDraft);
  const [errors, setErrors] = useState<DishFormErrors>({});
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const displayTags: Tag[] =
    tags.length > 0
      ? tags
      : Object.entries(TAG_LABELS).map(([slug, name]) => ({ id: slug, slug, name }));

  const clearError = (key: keyof DishFormErrors) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const toggleTag = (slug: string) => {
    clearError('tags');
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.includes(slug)
        ? prev.tags.filter((s) => s !== slug)
        : [...prev.tags, slug],
    }));
  };

  const derivedMeals =
    draft.openTime.trim() !== '' && draft.closeTime.trim() !== ''
      ? deriveMealTimesFromHours(draft.openTime, draft.closeTime)
      : [];
  const hasAutoMeals = derivedMeals.length > 0;
  const activeMeals = hasAutoMeals ? derivedMeals : draft.mealTimes;

  const toggleMeal = (meal: MealTime) => {
    if (hasAutoMeals) return;
    clearError('mealTimes');
    setDraft((prev) => ({
      ...prev,
      mealTimes: prev.mealTimes.includes(meal)
        ? prev.mealTimes.filter((m) => m !== meal)
        : [...prev.mealTimes, meal],
    }));
  };

  const handleTimeChange = (field: 'openTime' | 'closeTime', value: string) => {
    clearError('openingHours');
    clearError('mealTimes');
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      if (next.openTime.trim() !== '' && next.closeTime.trim() !== '') {
        const auto = deriveMealTimesFromHours(next.openTime, next.closeTime);
        if (auto.length > 0) {
          next.mealTimes = auto;
        }
      }
      return next;
    });
  };

  const handleKindChange = (kind: DishKind) => {
    clearError('kind');
    clearError('isSoup');
    setDraft((prev) => ({
      ...prev,
      kind,
      isSoup: kind === 'drink' ? false : prev.kind === 'drink' ? null : prev.isSoup,
    }));
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const err = validateImageFile(file);
    if (err) {
      setUploadError(err);
      return;
    }

    setUploading(true);
    try {
      const resp = await uploadDishImage(file);
      setDraft((prev) => ({ ...prev, imageUrl: resp.image_url }));
    } catch (e) {
      setUploadError(
        e instanceof ApiError ? e.message : 'Không tải ảnh lên được. Vui lòng thử lại.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (uploading || isSubmitting) return;

    const nextErrors = validateDishForm(draft);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstIdMap: Array<[keyof DishFormErrors, string]> = [
        ['name', 'dish-name'],
        ['kind', 'dish-kind-food'],
        ['price', 'dish-price-min'],
        ['tags', 'dish-tag-hen-ho'],
        ['openingHours', 'dish-open-time'],
        ['mealTimes', 'dish-meal-morning'],
        ['hasSeafood', 'dish-seafood-yes'],
        ['isSpicy', 'dish-spicy-yes'],
        ['isVegetarian', 'dish-veg-yes'],
        ['isSoup', 'dish-soup-yes'],
        ['mapsUrl', 'dish-maps-url'],
      ];
      const first = firstIdMap.find(([key]) => Boolean(nextErrors[key]));
      if (first) {
        formRef.current?.querySelector<HTMLElement>(`#${first[1]}`)?.focus();
      }
      return;
    }

    setErrors({});
    onSubmit(buildDishPayload(draft));
  };

  return (
    <section className="panel" aria-labelledby="dish-form-heading">
      <div className="panel__header">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          <ArrowLeftIcon size={17} weight="bold" aria-hidden="true" />
          <span>Quay lại danh sách</span>
        </button>
        <h2 id="dish-form-heading" className="panel__title">
          {mode === 'create' ? 'Thêm món mới' : 'Chỉnh sửa món'}
        </h2>
      </div>

      <form
        ref={formRef}
        className="dish-form"
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="dish-form-heading"
      >
        {submitError && (
          <div className="inline-note inline-note--error" role="alert">
            <WarningCircleIcon size={18} weight="bold" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="form-group">
          <label htmlFor="dish-name" className="form-label">
            Tên món <span className="req" aria-hidden="true">*</span>
          </label>
          <input
            id="dish-name"
            name="name"
            type="text"
            maxLength={100}
            required
            value={draft.name}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'dish-name-error' : undefined}
            onChange={(e) => {
              clearError('name');
              setDraft((prev) => ({ ...prev, name: e.target.value }));
            }}
          />
          {errors.name && (
            <p id="dish-name-error" className="field-error" role="alert">
              {errors.name}
            </p>
          )}
        </div>

        <fieldset className="form-group">
          <legend className="form-label">
            Loại <span className="req" aria-hidden="true">*</span>
          </legend>
          <div className="yn-row">
            <label className={`yn-option ${draft.kind === 'food' ? 'is-selected' : ''}`}>
              <input
                id="dish-kind-food"
                type="radio"
                name="kind"
                checked={draft.kind === 'food'}
                onChange={() => handleKindChange('food')}
              />
              <span>Món ăn</span>
            </label>
            <label className={`yn-option ${draft.kind === 'drink' ? 'is-selected' : ''}`}>
              <input
                id="dish-kind-drink"
                type="radio"
                name="kind"
                checked={draft.kind === 'drink'}
                onChange={() => handleKindChange('drink')}
              />
              <span>Đồ uống</span>
            </label>
          </div>
        </fieldset>

        <fieldset className="form-group">
          <legend className="form-label">
            Khoảng giá (VND) <span className="req" aria-hidden="true">*</span>
          </legend>
          <div className="price-inputs">
            <div className="price-field">
              <label htmlFor="dish-price-min">Giá thấp nhất</label>
              <input
                id="dish-price-min"
                name="price_min"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                placeholder="30000"
                value={draft.priceMin}
                aria-invalid={Boolean(errors.price)}
                aria-describedby={errors.price ? 'dish-price-error' : undefined}
                onChange={(e) => {
                  clearError('price');
                  setDraft((prev) => ({ ...prev, priceMin: e.target.value }));
                }}
              />
            </div>
            <div className="price-field">
              <label htmlFor="dish-price-max">Giá cao nhất</label>
              <input
                id="dish-price-max"
                name="price_max"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                placeholder="55000"
                value={draft.priceMax}
                aria-invalid={Boolean(errors.price)}
                aria-describedby={errors.price ? 'dish-price-error' : undefined}
                onChange={(e) => {
                  clearError('price');
                  setDraft((prev) => ({ ...prev, priceMax: e.target.value }));
                }}
              />
            </div>
          </div>
          {errors.price && (
            <p id="dish-price-error" className="field-error" role="alert">
              {errors.price}
            </p>
          )}
        </fieldset>

        <fieldset className="form-group">
          <legend className="form-label">
            Dịp (chọn ít nhất 1) <span className="req" aria-hidden="true">*</span>
          </legend>
          <div className="avoid-row">
            {displayTags.map((tag) => {
              const checked = draft.tags.includes(tag.slug);
              return (
                <label
                  key={tag.slug}
                  className={`avoid-chip ${checked ? 'is-checked' : ''}`}
                >
                  <input
                    id={`dish-tag-${tag.slug}`}
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTag(tag.slug)}
                  />
                  <span>{tag.name}</span>
                </label>
              );
            })}
          </div>
          {errors.tags && (
            <p className="field-error" role="alert">
              {errors.tags}
            </p>
          )}
        </fieldset>

        <fieldset className="form-group">
          <legend className="form-label">Khung giờ mở – đóng cửa (tùy chọn)</legend>
          <span className="field-hint">
            Nhập giờ mở/đóng cửa để hệ thống tự lọc chính xác khi quay món (hỗ trợ cả quán mở qua
            đêm, vd 18:00 đến 02:00).
          </span>
          <div className="time-inputs">
            <div className="price-field">
              <label htmlFor="dish-open-time">Giờ mở cửa</label>
              <input
                id="dish-open-time"
                name="open_time"
                type="time"
                value={draft.openTime}
                aria-invalid={Boolean(errors.openingHours)}
                aria-describedby={errors.openingHours ? 'dish-hours-error' : undefined}
                onChange={(e) => handleTimeChange('openTime', e.target.value)}
              />
            </div>
            <div className="price-field">
              <label htmlFor="dish-close-time">Giờ đóng cửa</label>
              <input
                id="dish-close-time"
                name="close_time"
                type="time"
                value={draft.closeTime}
                aria-invalid={Boolean(errors.openingHours)}
                aria-describedby={errors.openingHours ? 'dish-hours-error' : undefined}
                onChange={(e) => handleTimeChange('closeTime', e.target.value)}
              />
            </div>
          </div>
          {(draft.openTime !== '' || draft.closeTime !== '') && (
            <div className="hours-meta-row">
              {hasAutoMeals && (
                <span className="field-hint">
                  Tự khớp khung giờ:{' '}
                  <strong>
                    {MEAL_OPTIONS.filter((o) => derivedMeals.includes(o.value))
                      .map((o) => o.label)
                      .join(', ')}
                  </strong>
                </span>
              )}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  clearError('openingHours');
                  setDraft((prev) => ({ ...prev, openTime: '', closeTime: '' }));
                }}
              >
                Xóa giờ
              </button>
            </div>
          )}
          {errors.openingHours && (
            <p id="dish-hours-error" className="field-error" role="alert">
              {errors.openingHours}
            </p>
          )}
        </fieldset>

        <fieldset className="form-group">
          <legend className="form-label">
            Khung giờ / Buổi {!hasAutoMeals && <span className="req" aria-hidden="true">*</span>}
          </legend>
          {hasAutoMeals && (
            <span className="field-hint">
              Đang tự đồng bộ theo giờ mở – đóng cửa phía trên (bấm &ldquo;Xóa giờ&rdquo; nếu muốn
              chọn buổi thủ công).
            </span>
          )}
          <div className="meal-grid">
            {MEAL_OPTIONS.map((opt) => {
              const checked = activeMeals.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  className={`meal-card meal-card--check ${checked ? 'is-active' : ''} ${
                    hasAutoMeals ? 'is-locked' : ''
                  }`}
                >
                  <input
                    id={`dish-meal-${opt.value}`}
                    type="checkbox"
                    className="visually-hidden"
                    checked={checked}
                    disabled={hasAutoMeals}
                    onChange={() => toggleMeal(opt.value)}
                  />
                  <span className="meal-card__hours">{opt.hours}</span>
                  <span className="meal-card__label">{opt.label}</span>
                </label>
              );
            })}
          </div>
          {errors.mealTimes && (
            <p className="field-error" role="alert">
              {errors.mealTimes}
            </p>
          )}
        </fieldset>

        <YesNoField
          idPrefix="dish-seafood"
          legend="Có hải sản"
          value={draft.hasSeafood}
          error={errors.hasSeafood}
          onChange={(next) => {
            clearError('hasSeafood');
            clearError('isVegetarian');
            setDraft((prev) => ({ ...prev, hasSeafood: next }));
          }}
        />

        <YesNoField
          idPrefix="dish-spicy"
          legend="Cay"
          value={draft.isSpicy}
          error={errors.isSpicy}
          onChange={(next) => {
            clearError('isSpicy');
            setDraft((prev) => ({ ...prev, isSpicy: next }));
          }}
        />

        <YesNoField
          idPrefix="dish-veg"
          legend="Chay"
          value={draft.isVegetarian}
          error={errors.isVegetarian}
          onChange={(next) => {
            clearError('isVegetarian');
            setDraft((prev) => ({ ...prev, isVegetarian: next }));
          }}
        />

        {draft.kind === 'food' ? (
          <YesNoField
            idPrefix="dish-soup"
            legend="Món có nước"
            value={draft.isSoup}
            error={errors.isSoup}
            onChange={(next) => {
              clearError('isSoup');
              setDraft((prev) => ({ ...prev, isSoup: next }));
            }}
          />
        ) : (
          <p className="field-hint">Đồ uống mặc định không phải món có nước.</p>
        )}

        <div className="form-group">
          <label htmlFor="dish-image" className="form-label">
            Ảnh món (tùy chọn · JPG/PNG/WebP, tối đa 20 MB)
          </label>
          <div className="upload-box">
            <div className="upload-box__preview">
              <DishImage
                src={draft.imageUrl}
                alt="Xem trước ảnh món"
                kind={draft.kind}
                zoomLabel={draft.name.trim() || (draft.kind === 'drink' ? 'đồ uống' : 'món ăn')}
              />
            </div>
            <div className="upload-box__controls">
              <label htmlFor="dish-image" className="btn btn--secondary">
                <UploadSimpleIcon size={17} weight="bold" aria-hidden="true" />
                <span>{uploading ? 'Đang tải ảnh...' : 'Chọn ảnh'}</span>
              </label>
              <input
                id="dish-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleFileChange(file);
                }}
              />
              {draft.imageUrl && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setDraft((prev) => ({ ...prev, imageUrl: null }))}
                >
                  <TrashIcon size={16} weight="bold" aria-hidden="true" />
                  <span>Gỡ ảnh</span>
                </button>
              )}
            </div>
          </div>
          {uploadError && (
            <p className="field-error" role="alert">
              {uploadError}
            </p>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="dish-maps-url" className="form-label">
            Link Google Maps (tùy chọn)
          </label>
          <span id="dish-maps-hint" className="field-hint">
            Chỉ nhận link https:// từ Google Maps (vd: maps.app.goo.gl, google.com/maps).
          </span>
          <input
            id="dish-maps-url"
            name="maps_url"
            type="url"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://maps.app.goo.gl/..."
            value={draft.mapsUrl}
            aria-invalid={Boolean(errors.mapsUrl)}
            aria-describedby={errors.mapsUrl ? 'dish-maps-hint dish-maps-error' : 'dish-maps-hint'}
            onChange={(e) => {
              clearError('mapsUrl');
              setDraft((prev) => ({ ...prev, mapsUrl: e.target.value }));
            }}
          />
          {errors.mapsUrl && (
            <p id="dish-maps-error" className="field-error" role="alert">
              {errors.mapsUrl}
            </p>
          )}
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Hủy
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={isSubmitting || uploading}
          >
            <FloppyDiskIcon size={18} weight="bold" aria-hidden="true" />
            <span>
              {isSubmitting
                ? 'Đang lưu...'
                : mode === 'create'
                  ? 'Thêm món'
                  : 'Lưu thay đổi'}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
}
