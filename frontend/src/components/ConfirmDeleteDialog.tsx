import { useEffect, useRef } from 'react';
import { TrashIcon, WarningCircleIcon } from '@phosphor-icons/react';

interface ConfirmDeleteDialogProps {
  dishName: string | null;
  isDeleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteDialog({
  dishName,
  isDeleting,
  error,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (dishName !== null) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dishName]);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby="confirm-delete-title"
      onCancel={(e) => {
        if (isDeleting) {
          e.preventDefault();
          return;
        }
        onCancel();
      }}
    >
      <div className="confirm-dialog__body">
        <div className="confirm-dialog__header">
          <TrashIcon size={22} weight="bold" aria-hidden="true" />
          <h2 id="confirm-delete-title">Xác nhận xóa món</h2>
        </div>
        <p className="confirm-dialog__desc">
          Bạn có chắc muốn xóa <strong>{dishName}</strong>? Món sẽ được ẩn khỏi danh sách và kết
          quả quay.
        </p>

        {error && (
          <p className="inline-note inline-note--error" role="alert">
            <WarningCircleIcon size={16} weight="bold" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Hủy
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? 'Đang xóa...' : 'Xóa món'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
