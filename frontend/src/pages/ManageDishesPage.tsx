import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CaretLeftIcon,
  CaretRightIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import {
  ApiError,
  createDish,
  deleteDish,
  fetchDishes,
  fetchTags,
  updateDish,
} from '../api/client.ts';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.tsx';
import { DishForm } from '../components/DishForm.tsx';
import { DishImage } from '../components/DishImage.tsx';
import type {
  Dish,
  DishFormDraft,
  DishKind,
  DishListResponse,
  DishMutationPayload,
  Tag,
} from '../types.ts';
import { dishToFormDraft, emptyDishFormDraft } from '../utils/dishValidation.ts';
import { formatVndRange, TAG_LABELS } from '../utils/format.ts';
import { buildPaginationItems } from '../utils/pagination.ts';

const PAGE_LIMIT = 10;

type ViewState =
  | { kind: 'list' }
  | { kind: 'create'; draft: DishFormDraft }
  | { kind: 'edit'; dishId: string; draft: DishFormDraft };

export function ManageDishesPage() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<DishKind | ''>('');
  const [tagFilter, setTagFilter] = useState('');
  const [page, setPage] = useState(1);

  const [listData, setListData] = useState<DishListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [view, setView] = useState<ViewState>({ kind: 'list' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Dish | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchTags(controller.signal)
      .then(setTags)
      .catch(() => {
        // Fallback sang TAG_LABELS nếu chưa tải được từ API.
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedQuery(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedQuery]);

  useEffect(() => {
    if (view.kind !== 'list') return;
    const controller = new AbortController();
    setListLoading(true);
    setListError(null);

    fetchDishes(
      { q: appliedQuery, kind: kindFilter, tag: tagFilter, page, limit: PAGE_LIMIT },
      controller.signal,
    )
      .then((data) => {
        setListData(data);
        setListLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setListLoading(false);
        setListError(
          err instanceof ApiError ? err.message : 'Không tải được danh sách món.',
        );
      });

    return () => controller.abort();
  }, [view.kind, appliedQuery, kindFilter, tagFilter, page, reloadKey]);

  const handleSave = useCallback(
    async (payload: DishMutationPayload) => {
      if (view.kind === 'list') return;
      setSaving(true);
      setSaveError(null);
      try {
        if (view.kind === 'create') {
          await createDish(payload);
          setStatusMessage(`Đã thêm món "${payload.name}".`);
        } else {
          await updateDish(view.dishId, payload);
          setStatusMessage(`Đã cập nhật món "${payload.name}".`);
        }
        setView({ kind: 'list' });
        setPage(1);
        setReloadKey((k) => k + 1);
      } catch (err) {
        setSaveError(
          err instanceof ApiError ? err.message : 'Lưu món thất bại. Vui lòng thử lại.',
        );
      } finally {
        setSaving(false);
      }
    },
    [view],
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDish(deleteTarget.id);
      const removedName = deleteTarget.name;
      setDeleteTarget(null);
      setStatusMessage(`Đã xóa món "${removedName}".`);
      if (listData && listData.items.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        setReloadKey((k) => k + 1);
      }
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Xóa món thất bại. Vui lòng thử lại.',
      );
    } finally {
      setDeleting(false);
    }
  };

  if (view.kind === 'create' || view.kind === 'edit') {
    return (
      <DishForm
        key={view.kind === 'create' ? 'create' : view.dishId}
        mode={view.kind}
        initialDraft={view.draft}
        tags={tags}
        isSubmitting={saving}
        submitError={saveError}
        onCancel={() => {
          setSaveError(null);
          setView({ kind: 'list' });
        }}
        onSubmit={handleSave}
      />
    );
  }

  const displayTags: Tag[] =
    tags.length > 0
      ? tags
      : Object.entries(TAG_LABELS).map(([slug, name]) => ({ id: slug, slug, name }));

  return (
    <div className="manage-page">
      <section className="panel" aria-label="Quản lý danh sách món">
        <div className="panel__header">
          <h2 className="panel__title">Danh sách món</h2>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setSaveError(null);
              setStatusMessage(null);
              setView({ kind: 'create', draft: emptyDishFormDraft() });
            }}
          >
            <PlusIcon size={18} weight="bold" aria-hidden="true" />
            <span>Thêm món</span>
          </button>
        </div>

        <search>
          <form
            className="manage-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedQuery(searchInput.trim());
            }}
          >
            <div className="search-field">
              <label htmlFor="manage-search" className="form-label">
                Tìm theo tên
              </label>
              <div className="search-input-wrap">
                <MagnifyingGlassIcon size={18} weight="bold" aria-hidden="true" />
                <input
                  id="manage-search"
                  type="search"
                  placeholder="Ví dụ: Phở, Cơm tấm..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
            </div>

            <div className="filter-selects">
              <div className="form-group">
                <label htmlFor="manage-kind" className="form-label">
                  Loại
                </label>
                <select
                  id="manage-kind"
                  value={kindFilter}
                  onChange={(e) => {
                    setKindFilter(e.target.value as DishKind | '');
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả</option>
                  <option value="food">Món ăn</option>
                  <option value="drink">Đồ uống</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="manage-tag" className="form-label">
                  Dịp
                </label>
                <select
                  id="manage-tag"
                  value={tagFilter}
                  onChange={(e) => {
                    setTagFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả</option>
                  {displayTags.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>
        </search>

        {statusMessage && (
          <p className="inline-note inline-note--ok" role="status" aria-live="polite">
            {statusMessage}
          </p>
        )}

        {listError && (
          <div className="state-box state-box--error" role="alert">
            <div className="state-box__row">
              <WarningCircleIcon size={20} weight="bold" aria-hidden="true" />
              <p className="state-box__desc">{listError}</p>
            </div>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Thử lại
            </button>
          </div>
        )}

        {!listError && listLoading && (
          <div className="manage-list" aria-busy="true" aria-label="Đang tải danh sách món">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="manage-item-skeleton" />
            ))}
          </div>
        )}

        {!listError && !listLoading && listData && listData.items.length === 0 && (
          <div className="state-box state-box--empty" role="status">
            <div>
              <p className="state-box__title">Chưa có món nào phù hợp</p>
              <p className="state-box__desc">
                Thử đổi từ khóa tìm kiếm, bỏ bớt bộ lọc hoặc bấm &ldquo;Thêm món&rdquo;.
              </p>
            </div>
            {(appliedQuery !== '' || kindFilter !== '' || tagFilter !== '') && (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setSearchInput('');
                  setAppliedQuery('');
                  setKindFilter('');
                  setTagFilter('');
                  setPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        )}

        {!listError && !listLoading && listData && listData.items.length > 0 && (
          <>
            <div ref={listTopRef} className="manage-count-row">
              <p className="manage-count">
                Hiển thị{' '}
                <strong>
                  {(listData.page - 1) * listData.limit + 1}–
                  {Math.min(listData.page * listData.limit, listData.total)}
                </strong>{' '}
                / <strong>{listData.total}</strong> món
              </p>
              {listData.total_pages > 1 && (
                <span className="manage-count">
                  Trang {listData.page} / {listData.total_pages}
                </span>
              )}
            </div>

            <ul className="manage-list">
              {listData.items.map((dish) => (
                <li key={dish.id} className="manage-item">
                  <div className="manage-item__thumb">
                    <DishImage
                      src={dish.image_url}
                      alt=""
                      kind={dish.kind}
                      zoomLabel={dish.name}
                      showZoomHint={false}
                    />
                  </div>

                  <div className="manage-item__info">
                    <h3 className="manage-item__title">{dish.name}</h3>
                    <p className="manage-item__meta">
                      <span>{dish.kind === 'drink' ? 'Đồ uống' : 'Món ăn'}</span>
                      <span aria-hidden="true">·</span>
                      <strong className="price-text">
                        {formatVndRange(dish.price_min, dish.price_max)}
                      </strong>
                      {dish.open_time && dish.close_time && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="hours-text">
                            {dish.open_time}–{dish.close_time}
                          </span>
                        </>
                      )}
                    </p>
                    <p className="manage-item__tags">
                      {dish.tags.map((slug) => TAG_LABELS[slug] ?? slug).join(', ')}
                    </p>
                  </div>

                  <div className="manage-item__actions">
                    <button
                      type="button"
                      className="btn btn--secondary btn--compact"
                      onClick={() => {
                        setSaveError(null);
                        setStatusMessage(null);
                        setView({
                          kind: 'edit',
                          dishId: dish.id,
                          draft: dishToFormDraft(dish),
                        });
                      }}
                    >
                      <PencilSimpleIcon size={16} weight="bold" aria-hidden="true" />
                      <span>Sửa</span>
                      <span className="visually-hidden"> {dish.name}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--compact btn--danger-text"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(dish);
                      }}
                    >
                      <TrashIcon size={16} weight="bold" aria-hidden="true" />
                      <span>Xóa</span>
                      <span className="visually-hidden"> {dish.name}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {listData.total_pages > 1 && (
              <nav className="pagination" aria-label="Phân trang danh sách món">
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                >
                  <CaretLeftIcon size={16} weight="bold" aria-hidden="true" />
                  <span>Trước</span>
                </button>

                <div className="pagination__pages">
                  {buildPaginationItems(listData.page, listData.total_pages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`e-${idx}`} className="pagination__ellipsis" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        className={`pagination__num ${item === listData.page ? 'is-active' : ''}`}
                        aria-current={item === listData.page ? 'page' : undefined}
                        aria-label={`Trang ${item}`}
                        onClick={() => goToPage(item)}
                      >
                        {item}
                      </button>
                    ),
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  disabled={page >= listData.total_pages}
                  onClick={() => goToPage(page + 1)}
                >
                  <span>Sau</span>
                  <CaretRightIcon size={16} weight="bold" aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
      </section>

      <ConfirmDeleteDialog
        dishName={deleteTarget?.name ?? null}
        isDeleting={deleting}
        error={deleteError}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
