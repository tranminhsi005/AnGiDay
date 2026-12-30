import { useEffect, useRef } from 'react';
import { EyeSlashIcon, WarningCircleIcon } from '@phosphor-icons/react';

interface ConfirmDeleteDialogProps {
  dishName: string | null;
  userEmail?: string | null;
  isDeleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteDialog({
  dishName,
  userEmail,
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
          <EyeSlashIcon size={22} weight="bold" aria-hidden="true" />
          <h2 id="confirm-delete-title">Đưa món vào Blacklist?</h2>
        </div>
        <p className="confirm-dialog__desc">
          Món <strong>{dishName}</strong> sẽ bị ẩn khỏi danh sách và vòng quay của riêng{' '}
          <strong>{userEmail ?? 'tài khoản này'}</strong>. Mọi người khác vẫn thấy bình thường và
          bạn có thể khôi phục bất cứ lúc nào trong mục <strong>Blacklist</strong>.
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
            {isDeleting ? 'Đang ẩn...' : 'Đưa vào Blacklist'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
