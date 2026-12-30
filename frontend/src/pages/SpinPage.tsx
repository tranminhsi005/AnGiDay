import { useCallback, useEffect, useRef, useState } from 'react';
import { WarningCircleIcon } from '@phosphor-icons/react';
import { ApiError, fetchSpin, fetchTags } from '../api/client.ts';
import { detectRainFromBrowser } from '../api/weather.ts';
import { Dice3D } from '../components/Dice3D.tsx';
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
import { DEFAULT_MARQUEE_DISHES } from '../utils/landing.ts';
import { toggleTagSelection, resolveSpinNowMin } from '../utils/spinQuery.ts';
import { loadAvoidPrefs, saveAvoidPrefs } from '../utils/storage.ts';

type LoadingTarget = 'all' | 'food' | 'drink' | null;

interface SpinPageProps {
  userId?: string | null;
  previewNames?: string[];
  onRainChange?: (rain: boolean) => void;
  onSpinStart?: () => void;
  onCelebrate?: () => void;
}

export function SpinPage({
  userId = null,
  previewNames = DEFAULT_MARQUEE_DISHES,
  onRainChange,
  onSpinStart,
  onCelebrate,
}: SpinPageProps) {
  const [filters, setFilters] = useState<SpinFilters>(() => ({
    mode: 'food',
    tags: [],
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
  const [reelName, setReelName] = useState('');
  const [isShaking, setIsShaking] = useState(false);
  const [onlyOptionTarget, setOnlyOptionTarget] = useState<RerollTarget | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [spinError, setSpinError] = useState<string | null>(null);

  const spinAbortRef = useRef<AbortController | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);
  const reelTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onRainChange?.(filters.rain);
  }, [filters.rain, onRainChange]);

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

  const stopReelTimer = useCallback(() => {
    if (reelTimerRef.current !== null) {
      window.clearTimeout(reelTimerRef.current);
      reelTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      spinAbortRef.current?.abort();
      stopReelTimer();
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, [stopReelTimer]);

  const clearResultOnFilterChange = useCallback(() => {
    spinAbortRef.current?.abort();
    spinAbortRef.current = null;
    stopReelTimer();
    setLoadingTarget(null);
    setResult(null);
    setOnlyOptionTarget(null);
    setSpinError(null);
  }, [stopReelTimer]);

  const prevUserIdRef = useRef(userId);
  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId;
      clearResultOnFilterChange();
    }
  }, [userId, clearResultOnFilterChange]);

  const handleChangeMode = (mode: SpinMode) => {
    if (mode === filters.mode) return;
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, mode }));
  };

  const handleToggleTag = (slug: string) => {
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, tags: toggleTagSelection(prev.tags, slug) }));
  };

  const handleClearTags = () => {
    if (filters.tags.length === 0) return;
    clearResultOnFilterChange();
    setFilters((prev) => ({ ...prev, tags: [] }));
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
      tags: [],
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
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  };

  const triggerShake = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setIsShaking(false);
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    window.requestAnimationFrame(() => {
      setIsShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        setIsShaking(false);
        shakeTimerRef.current = null;
      }, 420);
    });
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

    onSpinStart?.();
    setPriceError(null);
    setSpinError(null);
    setOnlyOptionTarget(null);

    spinAbortRef.current?.abort();
    stopReelTimer();
    const controller = new AbortController();
    spinAbortRef.current = controller;
    setLoadingTarget(target);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useFullReel = target === 'all' || filters.mode !== 'combo';
    const names = previewNames.length > 0 ? previewNames : DEFAULT_MARQUEE_DISHES;
    const minReelMs = useFullReel && !reduceMotion ? 860 : 0;
    const startedAt = performance.now();

    if (useFullReel) {
      requestAnimationFrame(scrollResultIntoView);
      if (!reduceMotion) {
        let step = 0;
        const cycle = () => {
          setReelName(names[step % names.length]);
          step += 1;
          const delay = Math.min(140, 50 + step * 7);
          reelTimerRef.current = window.setTimeout(cycle, delay);
        };
        cycle();
      }
    }

    try {
      const data = await fetchSpin(
        {
          mode: filters.mode,
          tags: filters.tags,
          min: validated.min,
          max: validated.max,
          meal: filters.meal,
          nowMin: resolveSpinNowMin(filters.meal),
          rain: filters.rain,
          avoid: filters.avoid,
          skipped: nextSkipped,
          currentFood: target === 'all' ? undefined : result?.food?.id,
          currentDrink: target === 'all' ? undefined : result?.drink?.id,
          reroll: target === 'all' ? undefined : target,
        },
        controller.signal,
      );

      if (minReelMs > 0) {
        const elapsed = performance.now() - startedAt;
        if (elapsed < minReelMs) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, minReelMs - elapsed);
          });
        }
      }

      if (controller.signal.aborted) return;

      stopReelTimer();
      setResult(data);
      setLoadingTarget(null);

      const wonDish = data.food !== null || data.drink !== null;
      if (target !== 'all' && data.status === 'only_option') {
        setOnlyOptionTarget(target);
      }
      if (wonDish) {
        setRevealSeq((n) => n + 1);
        triggerShake();
        onCelebrate?.();
        requestAnimationFrame(scrollResultIntoView);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      stopReelTimer();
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
  const showFullReel =
    loadingTarget === 'all' || (loadingTarget !== null && filters.mode !== 'combo');
  const hasCards = result !== null && (result.food !== null || result.drink !== null);
  const loadingText =
    filters.mode === 'drink'
      ? 'Đang chọn đồ uống...'
      : filters.mode === 'food'
        ? 'Đang chọn món ăn...'
        : 'Đang ghép món ăn và đồ uống...';

  return (
    <div className={`spin-page ${isShaking ? 'is-shaking' : ''}`}>
      <FilterPanel
        filters={filters}
        tags={tags}
        tagsLoading={tagsLoading}
        tagsError={tagsError}
        priceError={priceError}
        rainAutoDetected={rainAutoDetected}
        isBusy={isBusy}
        onChangeMode={handleChangeMode}
        onToggleTag={handleToggleTag}
        onClearTags={handleClearTags}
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

        {!spinError && showFullReel && (
          <div className="reel-stage reel-stage--spinning" aria-busy="true" aria-label={loadingText}>
            <div className="spin-progress" aria-hidden="true">
              <span className="spin-progress__bar" />
            </div>
            <div className="reel-stage__die">
              <Dice3D size="3.75rem" fast />
            </div>
            <p className="reel-stage__name">{reelName || loadingText}</p>
            <p className="reel-stage__caption">{loadingText}</p>
          </div>
        )}

        {!spinError && !isBusy && result === null && (
          <div className="reel-stage reel-stage--idle" role="status">
            <div className="reel-stage__die">
              <Dice3D size="3.5rem" />
            </div>
            <h3 className="reel-stage__title">Bấm quay nào</h3>
            <p className="reel-stage__caption">
              Chọn tiêu chí ở trên rồi bấm <strong>Quay</strong> để nhận gợi ý.
            </p>
          </div>
        )}

        {!spinError && !showFullReel && result?.status === 'no_match' && (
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

        {!spinError && !showFullReel && hasCards && (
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
