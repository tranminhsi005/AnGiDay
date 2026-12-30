import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  EnvelopeSimpleIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import {
  ApiError,
  createDish,
  deleteDish,
  fetchBlacklist,
  fetchDishes,
  fetchTags,
  restoreBlacklistedDish,
  updateDish,
} from '../api/client.ts';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.tsx';
import { DishForm } from '../components/DishForm.tsx';
import { DishImage } from '../components/DishImage.tsx';
import type {
  AuthUser,
  BlacklistListResponse,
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
import { toggleTagSelection } from '../utils/spinQuery.ts';

const PAGE_LIMIT = 10;

type ManageTab = 'dishes' | 'blacklist';

type ViewState =
  | { kind: 'list' }
  | { kind: 'create'; draft: DishFormDraft }
  | { kind: 'edit'; dishId: string; draft: DishFormDraft };

interface ManageDishesPageProps {
  user: AuthUser | null;
  onRequireAuth: (reason: string, onSuccess?: (user: AuthUser) => void) => void;
  onAuthExpired: () => void;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function ManageDishesPage({
  user,
  onRequireAuth,
  onAuthExpired,
}: ManageDishesPageProps) {
  const [activeTab, setActiveTab] = useState<ManageTab>('dishes');
  const [tags, setTags] = useState<Tag[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<DishKind | ''>('');
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);

  const [listData, setListData] = useState<DishListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [blacklistData, setBlacklistData] = useState<BlacklistListResponse | null>(null);
  const [blacklistLoading, setBlacklistLoading] = useState(false);
  const [blacklistError, setBlacklistError] = useState<string | null>(null);
  const [blacklistTotal, setBlacklistTotal] = useState<number | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  const [view, setView] = useState<ViewState>({ kind: 'list' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showBlacklistShortcut, setShowBlacklistShortcut] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Dish | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const userId = user?.id ?? null;

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const switchTab = (next: ManageTab) => {
    if (next === activeTab) return;
    setActiveTab(next);
    setPage(1);
    setStatusMessage(null);
    setShowBlacklistShortcut(false);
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
    if (!userId) {
      setBlacklistData(null);
      setBlacklistTotal(null);
      setBlacklistError(null);
    }
  }, [userId]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedQuery(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedQuery]);

  // Load main dish list
  useEffect(() => {
    if (view.kind !== 'list' || activeTab !== 'dishes') return;
    const controller = new AbortController();
    setListLoading(true);
    setListError(null);

    fetchDishes(
      { q: appliedQuery, kind: kindFilter, tags: tagFilter, page, limit: PAGE_LIMIT },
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
  }, [view.kind, activeTab, appliedQuery, kindFilter, tagFilter, page, reloadKey, userId]);

  // Keep blacklist badge count updated when logged in
  useEffect(() => {
    if (!userId || view.kind !== 'list') return;
    const controller = new AbortController();
    fetchBlacklist({ page: 1, limit: 1 }, controller.signal)
      .then((data) => setBlacklistTotal(data.total))
      .catch(() => {
        // Không chặn giao diện nếu chỉ tải badge count thất bại.
      });
    return () => controller.abort();
  }, [userId, view.kind, reloadKey]);

  // Load blacklist tab items
  useEffect(() => {
    if (view.kind !== 'list' || activeTab !== 'blacklist' || !userId) return;
    const controller = new AbortController();
    setBlacklistLoading(true);
    setBlacklistError(null);

    fetchBlacklist(
      { q: appliedQuery, kind: kindFilter, tags: tagFilter, page, limit: PAGE_LIMIT },
      controller.signal,
    )
      .then((data) => {
        setBlacklistData(data);
        setBlacklistTotal(data.total);
        setBlacklistLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setBlacklistLoading(false);
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setBlacklistError(
          err instanceof ApiError ? err.message : 'Không tải được danh sách Blacklist.',
        );
      });

    return () => controller.abort();
  }, [
    view.kind,
    activeTab,
    userId,
    appliedQuery,
    kindFilter,
    tagFilter,
    page,
    reloadKey,
    onAuthExpired,
  ]);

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
        setShowBlacklistShortcut(false);
        setView({ kind: 'list' });
        setActiveTab('dishes');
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

  const handleRequestDelete = (dish: Dish) => {
    setDeleteError(null);
    if (!user) {
      onRequireAuth(
        `Đăng nhập bằng Gmail để đưa "${dish.name}" vào Blacklist của riêng bạn. Người khác vẫn thấy món bình thường.`,
        () => {
          setDeleteError(null);
          setDeleteTarget(dish);
        },
      );
      return;
    }
    setDeleteTarget(dish);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDish(deleteTarget.id);
      const removedName = deleteTarget.name;
      setDeleteTarget(null);
      setStatusMessage(
        `Đã đưa món "${removedName}" vào Blacklist của bạn. Người khác vẫn thấy bình thường.`,
      );
      setShowBlacklistShortcut(true);
      if (listData && listData.items.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        const pendingDish = deleteTarget;
        setDeleteTarget(null);
        onAuthExpired();
        onRequireAuth(
          `Phiên đăng nhập đã hết hạn. Vui lòng xác thực lại Gmail để đưa "${pendingDish.name}" vào Blacklist.`,
          () => setDeleteTarget(pendingDish),
        );
        return;
      }
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : 'Không thể đưa món vào Blacklist. Vui lòng thử lại.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (dish: Dish) => {
    setRestoringId(dish.id);
    setBlacklistError(null);
    setStatusMessage(null);
    setShowBlacklistShortcut(false);
    try {
      await restoreBlacklistedDish(dish.id);
      setStatusMessage(`Đã khôi phục món "${dish.name}" về danh sách và vòng quay của bạn.`);
      if (blacklistData && blacklistData.items.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        onRequireAuth('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại Gmail để khôi phục món.');
        return;
      }
      setBlacklistError(
        err instanceof ApiError ? err.message : 'Khôi phục món thất bại. Vui lòng thử lại.',
      );
    } finally {
      setRestoringId(null);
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

  const activeData = activeTab === 'dishes' ? listData : blacklistData;
  const activeLoading = activeTab === 'dishes' ? listLoading : blacklistLoading;
  const activeError = activeTab === 'dishes' ? listError : blacklistError;

  return (
    <div className="manage-page">
      <section className="panel" aria-label="Quản lý danh sách món">
        <div className="panel__header">
          <h2 className="panel__title">
            {activeTab === 'dishes' ? 'Danh sách món' : 'Blacklist của tôi'}
          </h2>
          {activeTab === 'dishes' && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setSaveError(null);
                setStatusMessage(null);
                setShowBlacklistShortcut(false);
                setView({ kind: 'create', draft: emptyDishFormDraft() });
              }}
            >
              <PlusIcon size={18} weight="bold" aria-hidden="true" />
              <span>Thêm món</span>
            </button>
          )}
        </div>

        <div className="sub-tabs" role="tablist" aria-label="Chế độ xem quản lý">
          <button
            type="button"
            role="tab"
            className={`sub-tab ${activeTab === 'dishes' ? 'is-active' : ''}`}
            aria-selected={activeTab === 'dishes'}
            onClick={() => switchTab('dishes')}
          >
            <span>Danh sách món</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`sub-tab ${activeTab === 'blacklist' ? 'is-active' : ''}`}
            aria-selected={activeTab === 'blacklist'}
            onClick={() => switchTab('blacklist')}
          >
            <ProhibitIcon size={16} weight="bold" aria-hidden="true" />
            <span>Blacklist của tôi</span>
            {user && blacklistTotal !== null && (
              <span className="sub-tab__badge">{blacklistTotal}</span>
            )}
          </button>
        </div>

        {activeTab === 'blacklist' && !user ? (
          <div className="state-box state-box--empty blacklist-locked" role="status">
            <ProhibitIcon size={32} weight="duotone" aria-hidden="true" />
            <div>
              <p className="state-box__title">Đăng nhập Gmail để xem Blacklist</p>
              <p className="state-box__desc">
                Mỗi tài khoản Gmail có danh sách món đã ẩn riêng, không bao giờ tự xóa và có thể
                khôi phục bất cứ lúc nào.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() =>
                onRequireAuth(
                  'Đăng nhập bằng Gmail để xem và khôi phục các món trong Blacklist của bạn.',
                )
              }
            >
              <EnvelopeSimpleIcon size={18} weight="bold" aria-hidden="true" />
              <span>Đăng nhập bằng Gmail</span>
            </button>
          </div>
        ) : (
          <>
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

                <fieldset className="form-group">
                  <legend className="form-label">
                    Dịp <span className="filter-legend__hint">(chọn được nhiều)</span>
                  </legend>
                  <div className="chip-row">
                    <button
                      type="button"
                      className={`chip chip--sm ${tagFilter.length === 0 ? 'is-active' : ''}`}
                      aria-pressed={tagFilter.length === 0}
                      onClick={() => {
                        setTagFilter([]);
                        setPage(1);
                      }}
                    >
                      Tất cả
                    </button>
                    {displayTags.map((t) => {
                      const active = tagFilter.includes(t.slug);
                      return (
                        <button
                          key={t.slug}
                          type="button"
                          className={`chip chip--sm ${active ? 'is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => {
                            setTagFilter((prev) => toggleTagSelection(prev, t.slug));
                            setPage(1);
                          }}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </form>
            </search>

            {statusMessage && (
              <div className="inline-note inline-note--ok" role="status" aria-live="polite">
                <span>{statusMessage}</span>
                {showBlacklistShortcut && (
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => switchTab('blacklist')}
                  >
                    Xem Blacklist
                  </button>
                )}
              </div>
            )}

            {activeError && (
              <div className="state-box state-box--error" role="alert">
                <div className="state-box__row">
                  <WarningCircleIcon size={20} weight="bold" aria-hidden="true" />
                  <p className="state-box__desc">{activeError}</p>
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

            {!activeError && activeLoading && (
              <div className="manage-list" aria-busy="true" aria-label="Đang tải danh sách">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="manage-item-skeleton" />
                ))}
              </div>
            )}

            {!activeError && !activeLoading && activeData && activeData.items.length === 0 && (
              <div className="state-box state-box--empty" role="status">
                <div>
                  <p className="state-box__title">
                    {activeTab === 'dishes'
                      ? 'Chưa có món nào phù hợp'
                      : 'Blacklist của bạn đang trống'}
                  </p>
                  <p className="state-box__desc">
                    {activeTab === 'dishes'
                      ? 'Thử đổi từ khóa tìm kiếm, bỏ bớt bộ lọc hoặc bấm "Thêm món".'
                      : 'Khi bạn bấm Xóa một món ở tab Danh sách món, món sẽ được lưu vĩnh viễn tại đây để bạn khôi phục bất cứ lúc nào.'}
                  </p>
                </div>
                {(appliedQuery !== '' || kindFilter !== '' || tagFilter.length > 0) && (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => {
                      setSearchInput('');
                      setAppliedQuery('');
                      setKindFilter('');
                      setTagFilter([]);
                      setPage(1);
                    }}
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            )}

            {!activeError && !activeLoading && activeData && activeData.items.length > 0 && (
              <>
                <div ref={listTopRef} className="manage-count-row">
                  <p className="manage-count">
                    Hiển thị{' '}
                    <strong>
                      {(activeData.page - 1) * activeData.limit + 1}–
                      {Math.min(activeData.page * activeData.limit, activeData.total)}
                    </strong>{' '}
                    / <strong>{activeData.total}</strong>{' '}
                    {activeTab === 'dishes' ? 'món' : 'món trong Blacklist'}
                  </p>
                  {activeData.total_pages > 1 && (
                    <span className="manage-count">
                      Trang {activeData.page} / {activeData.total_pages}
                    </span>
                  )}
                </div>

                {activeTab === 'dishes' && listData && (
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
                              setShowBlacklistShortcut(false);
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
                            onClick={() => handleRequestDelete(dish)}
                          >
                            <TrashIcon size={16} weight="bold" aria-hidden="true" />
                            <span>Xóa</span>
                            <span className="visually-hidden"> {dish.name}</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {activeTab === 'blacklist' && blacklistData && (
                  <ul className="manage-list">
                    {blacklistData.items.map((dish) => (
                      <li key={dish.id} className="manage-item manage-item--blacklisted">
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
                            {dish.blacklisted_at && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="hours-text">
                                  Đã ẩn {formatShortDate(dish.blacklisted_at)}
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
                            className="btn btn--secondary btn--compact btn--restore"
                            disabled={restoringId === dish.id}
                            onClick={() => void handleRestore(dish)}
                          >
                            <ArrowCounterClockwiseIcon size={16} weight="bold" aria-hidden="true" />
                            <span>{restoringId === dish.id ? 'Đang khôi phục...' : 'Khôi phục'}</span>
                            <span className="visually-hidden"> {dish.name}</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {activeData.total_pages > 1 && (
                  <nav className="pagination" aria-label="Phân trang danh sách">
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
                      {buildPaginationItems(activeData.page, activeData.total_pages).map(
                        (item, idx) =>
                          item === 'ellipsis' ? (
                            <span
                              key={`e-${idx}`}
                              className="pagination__ellipsis"
                              aria-hidden="true"
                            >
                              …
                            </span>
                          ) : (
                            <button
                              key={item}
                              type="button"
                              className={`pagination__num ${
                                item === activeData.page ? 'is-active' : ''
                              }`}
                              aria-current={item === activeData.page ? 'page' : undefined}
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
                      disabled={page >= activeData.total_pages}
                      onClick={() => goToPage(page + 1)}
                    >
                      <span>Sau</span>
                      <CaretRightIcon size={16} weight="bold" aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </>
        )}
      </section>

      <ConfirmDeleteDialog
        dishName={deleteTarget?.name ?? null}
        userEmail={user?.email ?? null}
        isDeleting={deleting}
        error={deleteError}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
