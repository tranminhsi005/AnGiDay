export function validateGmail(raw: string): { normalized: string; error: string | null } {
  const email = raw.trim().toLowerCase();
  if (!email) {
    return { normalized: '', error: 'Vui lòng nhập địa chỉ Gmail.' };
  }
  if (email.length > 254 || /\s/.test(email)) {
    return { normalized: email, error: 'Địa chỉ Gmail không hợp lệ.' };
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return { normalized: email, error: 'Vui lòng nhập đúng địa chỉ @gmail.com.' };
  }

  const [local, domain] = parts;
  if (domain !== 'gmail.com') {
    return { normalized: email, error: 'Hiện chỉ hỗ trợ đăng nhập bằng địa chỉ @gmail.com.' };
  }

  if (
    local.length === 0 ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9.+_-]+$/.test(local)
  ) {
    return { normalized: email, error: 'Địa chỉ Gmail không hợp lệ.' };
  }

  return { normalized: email, error: null };
}

export function validateOtpCode(raw: string): { normalized: string; error: string | null } {
  const code = raw.trim();
  if (!/^[0-9]{6}$/.test(code)) {
    return { normalized: code, error: 'Mã OTP phải gồm đúng 6 chữ số.' };
  }
  return { normalized: code, error: null };
}
