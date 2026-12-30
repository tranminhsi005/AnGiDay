import { useEffect, useRef, useState } from 'react';
import {
  EnvelopeSimpleIcon,
  KeyIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { ApiError, requestGmailOtp, verifyGmailOtp } from '../api/client.ts';
import type { AuthUser } from '../types.ts';
import { validateGmail, validateOtpCode } from '../utils/authValidation.ts';

interface GmailOtpDialogProps {
  open: boolean;
  reason: string | null;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function GmailOtpDialog({
  open,
  reason,
  onClose,
  onAuthenticated,
}: GmailOtpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setStep('email');
      setOtpInput('');
      setError(null);
      setInfo(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendOtp = async (targetEmail: string) => {
    const validated = validateGmail(targetEmail);
    if (validated.error) {
      setError(validated.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    setInfo(null);
    try {
      const res = await requestGmailOtp(validated.normalized);
      setSentEmail(res.email);
      setEmailInput(res.email);
      setOtpInput('');
      setStep('otp');
      setCooldown(res.cooldown_seconds);
      setInfo('Đã gửi mã OTP 6 số tới hộp thư Gmail của bạn (kiểm tra cả mục Thư rác nếu chưa thấy).');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể gửi mã OTP lúc này. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const validated = validateOtpCode(otpInput);
    if (validated.error) {
      setError(validated.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await verifyGmailOtp(sentEmail, validated.normalized);
      if (!res.user) {
        setError('Xác thực thất bại. Vui lòng thử lại.');
        return;
      }
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Mã OTP chưa đúng hoặc đã hết hạn.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog auth-dialog"
      aria-labelledby="gmail-otp-title"
      onCancel={(e) => {
        if (submitting) {
          e.preventDefault();
          return;
        }
        onClose();
      }}
    >
      <div className="confirm-dialog__body">
        <div className="auth-dialog__head">
          <div className="auth-dialog__title-row">
            {step === 'email' ? (
              <EnvelopeSimpleIcon size={22} weight="bold" aria-hidden="true" />
            ) : (
              <KeyIcon size={22} weight="bold" aria-hidden="true" />
            )}
            <h2 id="gmail-otp-title">
              {step === 'email' ? 'Đăng nhập bằng Gmail' : 'Nhập mã OTP'}
            </h2>
          </div>
          <button
            type="button"
            className="auth-dialog__close"
            aria-label="Đóng hộp đăng nhập"
            onClick={onClose}
            disabled={submitting}
          >
            <XIcon size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {reason && <p className="confirm-dialog__desc">{reason}</p>}

        {info && (
          <p className="inline-note inline-note--ok" role="status" aria-live="polite">
            {info}
          </p>
        )}

        {error && (
          <p className="inline-note inline-note--error" role="alert">
            <WarningCircleIcon size={16} weight="bold" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        {step === 'email' ? (
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              void sendOtp(emailInput);
            }}
            noValidate
          >
            <div className="form-group">
              <label htmlFor="otp-gmail-input" className="form-label">
                Địa chỉ Gmail
              </label>
              <input
                id="otp-gmail-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="tenban@gmail.com"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  setError(null);
                }}
                disabled={submitting}
                required
              />
            </div>

            <p className="field-hint">
              Mã OTP 6 số có hiệu lực 5 phút và chỉ dùng để xác thực tài khoản Gmail của bạn.
            </p>

            <div className="confirm-dialog__actions">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Hủy
              </button>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? 'Đang gửi mã...' : 'Gửi mã OTP'}
              </button>
            </div>
          </form>
        ) : (
          <form className="auth-form" onSubmit={(e) => void handleVerify(e)} noValidate>
            <p className="field-hint">
              Nhập mã 6 số đã gửi tới <strong>{sentEmail}</strong>.
            </p>

            <div className="form-group">
              <label htmlFor="otp-code-input" className="form-label">
                Mã xác thực OTP
              </label>
              <input
                id="otp-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="••••••"
                className="otp-input"
                value={otpInput}
                onChange={(e) => {
                  setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError(null);
                }}
                disabled={submitting}
                required
              />
            </div>

            <div className="auth-otp-links">
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setStep('email');
                  setError(null);
                  setInfo(null);
                }}
                disabled={submitting}
              >
                Đổi Gmail khác
              </button>
              <button
                type="button"
                className="text-btn"
                onClick={() => void sendOtp(sentEmail)}
                disabled={submitting || cooldown > 0}
              >
                {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}
              </button>
            </div>

            <div className="confirm-dialog__actions">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Hủy
              </button>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? 'Đang xác thực...' : 'Xác nhận đăng nhập'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
