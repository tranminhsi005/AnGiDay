import { useCallback, useEffect, useRef, useState } from 'react';
import { ShuffleIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { ApiError, fetchSpin, fetchTags } from '../api/client.ts';
import { detectRainFromBrowser } from '../api/weather.ts';
import { DishCard } from '../components/DishCard.tsx';
import { FilterPanel } from '../components/FilterPanel.tsx';
import type {
  AvoidPrefs,
  MealTime,
  RerollTarget,
  SpinFilters,
  SpinMode,
  SpinResponse,
  Tag,
} from '../types.ts';
import {
  appendSkippedId,
  formatVndRange,
  getCurrentMealTime,
  validatePriceRange,
} from '../utils/format.ts';
import { loadAvoidPrefs, saveAvoidPrefs } from '../utils/storage.ts';

type LoadingTarget = 'all' | 'food' | 'drink' | null;

export function SpinPage() {
  const [filters, setFilters] = useState<SpinFilters>(() => ({
    mode: 'combo',
    tag: null,
    minPrice: '',
    maxPrice: '',
    meal: getCurrentMealTime(),
    rain: false,
    avoid: loadAvoidPrefs(),
  }));

  const [tags, setTags] = useState<Tag[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);
  const [tagsError, setTagsError] = useState<string | null>(null);
  const [tagsReloadKey, setTagsReloadKey] = useState(0);

  const [rainAutoDetected, setRainAutoDetected] = useState(false);
  const userToggledRainRef = useRef(false);

  const [skipped, setSkipped] = useState<string[]>([]);
  const [result, setResult] = useState<SpinResponse | null>(null);
  const [revealSeq, setRevealSeq] = useState(0);
  const [loadingTarget, setLoadingTarget] = useState<LoadingTarget>(null);
  const [onlyOptionTarget, setOnlyOptionTarget] = useState<RerollTarget | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [spinError, setSpinError] = useState<string | null>(null);

  const spinAbortRef = useRef<AbortController | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setTagsLoading(true);
    setTagsError(null);

    fetchTags(controller.signal)
      .then((data) => {
        setTags(data);
        setTagsLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setTagsLoading(false);
        setTagsError('Chưa tải được danh sách dịp từ máy chủ.');
      });

    return () => controller.abort();
  }, [tagsReloadKey]);

  useEffect(() => {
    const controller = new AbortController();

    detectRainFromBrowser(controller.signal).then((raining) => {
      if (raining !== true || userToggledRainRef.current) return;
      setRainAutoDetected(true);
      setFilters((prev) => ({ ...prev, rain: true }));
    });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => spinAbortRef.current?.abort();
  }, []);

  const clearResultOnFilterChange = useCallback(() => {
    spinAbortRef.current?.abort();
    spinAbortRef.current = null;
    setLoadingTarget(null);
    setResult(null);
    setOnlyOptionTarget(null);
    setSpinError(null);
  }, []);

  const handleChangeMode = (mode: SpinMode) => {
    if (mode === filters.mode) return;
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, mode }));
  };

  const handleChangeTag = (tag: string | null) => {
    if (tag === filters.tag) return;
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, tag }));
  };

  const handleChangePrice = (minPrice: string, maxPrice: string) => {
    clearResultOnFilterChange();
    setPriceError(null);
    setFilters((prev) => ({ ...prev, minPrice, maxPrice }));
  };

  const handleChangeMeal = (meal: MealTime | null) => {
    if (meal === filters.meal) return;
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, meal }));
  };

  const handleToggleRain = () => {
    userToggledRainRef.current = true;
    setRainAutoDetected(false);
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, rain: !prev.rain }));
  };

  const handleChangeAvoid = (patch: Partial<AvoidPrefs>) => {
    clearResultOnFilterChange();
    setFilters((prev) => {
      const nextAvoid = { ...prev.avoid, ...patch };
      saveAvoidPrefs(nextAvoid);
      return { ...prev, avoid: nextAvoid };
    });
  };

  // Chỉ nới các bộ lọc tìm kiếm; giữ nguyên danh sách Né để đảm bảo an toàn dị ứng.
  const handleResetSearchFilters = () => {
    userToggledRainRef.current = true;
    setRainAutoDetected(false);
    clearResultOnFilterChange();
    setPriceError(null);
    setFilters((prev) => ({
      ...prev,
      tag: null,
      minPrice: '',
      maxPrice: '',
      meal: null,
      rain: false,
    }));
  };

  const scrollResultIntoView = () => {
    const el = resultSectionRef.current;
    if (!el) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  };

  const runSpin = async (
    target: 'all' | RerollTarget,
    nextSkipped: string[],
  ) => {
    const validated = validatePriceRange(filters.minPrice, filters.maxPrice);
    if (validated.error) {
      setPriceError(validated.error);
      return;
    }

    setPriceError(null);
    setSpinError(null);
    setOnlyOptionTarget(null);

    spinAbortRef.current?.abort();
    const controller = new AbortController();
    spinAbortRef.current = controller;
    setLoadingTarget(target);

    try {
      const data = await fetchSpin(
        {
          mode: filters.mode,
          tag: filters.tag,
          min: validated.min,
          max: validated.max,
          meal: filters.meal,
          rain: filters.rain,
          avoid: filters.avoid,
          skipped: nextSkipped,
          currentFood: target === 'all' ? undefined : result?.food?.id,
          currentDrink: target === 'all' ? undefined : result?.drink?.id,
          reroll: target === 'all' ? undefined : target,
        },
        controller.signal,
      );

      setResult(data);
      setLoadingTarget(null);
      if (target === 'all') {
        setRevealSeq((n) => n + 1);
        requestAnimationFrame(scrollResultIntoView);
      } else if (data.status === 'only_option') {
        setOnlyOptionTarget(target);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLoadingTarget(null);
      setSpinError(
        err instanceof ApiError
          ? err.message
          : 'Có lỗi xảy ra khi quay món. Vui lòng thử lại.',
      );
    }
  };

  const handleSpin = () => {
    void runSpin('all', skipped);
  };

  const handleReroll = (target: RerollTarget) => {
    void runSpin(target, skipped);
  };

  const handleSkip = (target: RerollTarget, dishId: string) => {
    const nextSkipped = appendSkippedId(skipped, dishId);
    setSkipped(nextSkipped);
    void runSpin(target, nextSkipped);
  };

  const isBusy = loadingTarget !== null;
  const hasCards = result !== null && (result.food !== null || result.drink !== null);
  const loadingText =
    filters.mode === 'drink'
      ? 'Đang chọn đồ uống...'
      : filters.mode === 'food'
        ? 'Đang chọn món ăn...'
        : 'Đang ghép món ăn và đồ uống...';

  return (
    <div className="spin-page">
      <FilterPanel
        filters={filters}
        tags={tags}
        tagsLoading={tagsLoading}
        tagsError={tagsError}
        priceError={priceError}
        rainAutoDetected={rainAutoDetected}
        isBusy={isBusy}
        onChangeMode={handleChangeMode}
        onChangeTag={handleChangeTag}
        onChangePrice={handleChangePrice}
        onChangeMeal={handleChangeMeal}
        onToggleRain={handleToggleRain}
        onChangeAvoid={handleChangeAvoid}
        onRetryTags={() => setTagsReloadKey((k) => k + 1)}
        onSpin={handleSpin}
      />

      <section
        ref={resultSectionRef}
        className="result-section"
        aria-label="Kết quả quay món"
        aria-live="polite"
      >
        {spinError && (
          <div className="state-box state-box--error" role="alert">
            <div className="state-box__row">
              <WarningCircleIcon size={22} weight="bold" aria-hidden="true" />
              <div>
                <p className="state-box__title">Không thể quay lúc này</p>
                <p className="state-box__desc">{spinError}</p>
              </div>
            </div>
            <button type="button" className="btn btn--secondary" onClick={handleSpin}>
              Thử lại
            </button>
          </div>
        )}

        {!spinError && loadingTarget === 'all' && (
          <div className="loading-wrap" aria-busy="true" aria-label={loadingText}>
            <div className="spin-progress" aria-hidden="true">
              <span className="spin-progress__bar" />
            </div>
            <p className="loading-caption">{loadingText}</p>
            <div className={`result-grid ${filters.mode === 'combo' ? 'result-grid--combo' : ''}`}>
              {(filters.mode === 'combo' ? ['food', 'drink'] : [filters.mode]).map((slot) => (
                <div key={slot} className="dish-card-skeleton">
                  <div className="skeleton-media" />
                  <div className="skeleton-line skeleton-line--lg" />
                  <div className="skeleton-line skeleton-line--sm" />
                  <div className="skeleton-actions" />
                </div>
              ))}
            </div>
          </div>
        )}

        {!spinError && !isBusy && result === null && (
          <div className="state-box state-box--idle" role="status">
            <ShuffleIcon size={22} weight="bold" aria-hidden="true" />
            <div>
              <p className="state-box__title">Sẵn sàng chọn món</p>
              <p className="state-box__desc">
                Chọn tiêu chí ở trên rồi bấm <strong>Quay</strong> để nhận gợi ý.
              </p>
            </div>
          </div>
        )}

        {!spinError && loadingTarget !== 'all' && result?.status === 'no_match' && (
          <div className="state-box state-box--empty" role="status">
            <div>
              <p className="state-box__title">Không tìm thấy món phù hợp</p>
              <p className="state-box__desc">
                Hãy thử đổi dịp, nới khoảng giá hoặc bỏ bớt bộ lọc buổi rồi quay lại.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleResetSearchFilters}
            >
              Đặt lại bộ lọc
            </button>
          </div>
        )}

        {!spinError && loadingTarget !== 'all' && hasCards && (
          <>
            {filters.mode === 'combo' &&
              result.total_min !== null &&
              result.total_max !== null && (
                <div className="combo-summary">
                  <span>Tổng chi phí ước tính</span>
                  <strong>{formatVndRange(result.total_min, result.total_max)}</strong>
                </div>
              )}

            <div className={`result-grid ${filters.mode === 'combo' ? 'result-grid--combo' : ''}`}>
              {result.food && (
                <DishCard
                  key={`${result.food.id}-${revealSeq}`}
                  dish={result.food}
                  isBusy={isBusy}
                  isRerolling={loadingTarget === 'food'}
                  onlyOption={onlyOptionTarget === 'food'}
                  staggerIndex={0}
                  onReroll={() => handleReroll('food')}
                  onSkip={() => handleSkip('food', result.food!.id)}
                />
              )}

              {result.drink && (
                <DishCard
                  key={`${result.drink.id}-${revealSeq}`}
                  dish={result.drink}
                  isBusy={isBusy}
                  isRerolling={loadingTarget === 'drink'}
                  onlyOption={onlyOptionTarget === 'drink'}
                  staggerIndex={result.food ? 1 : 0}
                  onReroll={() => handleReroll('drink')}
                  onSkip={() => handleSkip('drink', result.drink!.id)}
                />
              )}
            </div>
          </>
        )}

        {skipped.length > 0 && (
          <p className="skipped-hint">
            Đang tạm giảm tần suất xuất hiện của <strong>{skipped.length}</strong> món bạn đã bỏ
            qua trong phiên này.
          </p>
        )}
      </section>
    </div>
  );
}
