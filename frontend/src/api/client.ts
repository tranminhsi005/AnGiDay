import type {
  ApiErrorEnvelope,
  AuthMeResponse,
  BlacklistListResponse,
  Dish,
  DishKind,
  DishListResponse,
  DishMutationPayload,
  ImageUploadResponse,
  RequestOtpResponse,
  SpinRequestInput,
  SpinResponse,
  Tag,
} from '../types.ts';
import { buildSpinSearchParams } from '../utils/spinQuery.ts';

const RAW_API_URL = (import.meta.env.VITE_API_URL ?? '').trim();
const API_BASE_URL = (RAW_API_URL === '' ? 'http://localhost:3000' : RAW_API_URL).replace(/\/+$/, '');
const CSRF_HEADER_NAME = 'X-Requested-With';
const CSRF_HEADER_VALUE = 'AnGi';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (method === 'POST' || method === 'PUT' || method === 'DELETE') {
      headers.set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE);
    }
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không kết nối được tới máy chủ. Vui lòng kiểm tra backend và thử lại.',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const envelope = payload as ApiErrorEnvelope | null;
    const code = envelope?.error?.code ?? 'HTTP_ERROR';
    const message =
      envelope?.error?.message ?? 'Yêu cầu thất bại. Vui lòng thử lại sau.';
    throw new ApiError(response.status, code, message);
  }

  return payload as T;
}

export function fetchTags(signal?: AbortSignal): Promise<Tag[]> {
  return requestJson<Tag[]>('/api/tags', { method: 'GET', signal });
}

export function fetchSpin(input: SpinRequestInput, signal?: AbortSignal): Promise<SpinResponse> {
  const qs = buildSpinSearchParams(input).toString();
  return requestJson<SpinResponse>(`/api/spin?${qs}`, { method: 'GET', signal });
}

export interface ListDishesInput {
  q?: string;
  kind?: DishKind | '';
  tags?: string[];
  page?: number;
  limit?: number;
}

function buildListQuery(input: ListDishesInput): string {
  const params = new URLSearchParams();
  if (input.q && input.q.trim() !== '') params.set('q', input.q.trim());
  if (input.kind) params.set('kind', input.kind);
  if (input.tags && input.tags.length > 0) params.set('tags', input.tags.join(','));
  if (input.page !== undefined) params.set('page', String(input.page));
  if (input.limit !== undefined) params.set('limit', String(input.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function fetchDishes(
  input: ListDishesInput,
  signal?: AbortSignal,
): Promise<DishListResponse> {
  return requestJson<DishListResponse>(`/api/dishes${buildListQuery(input)}`, {
    method: 'GET',
    signal,
  });
}

export function fetchDish(id: string, signal?: AbortSignal): Promise<Dish> {
  return requestJson<Dish>(`/api/dishes/${encodeURIComponent(id)}`, { method: 'GET', signal });
}

export function createDish(payload: DishMutationPayload): Promise<Dish> {
  return requestJson<Dish>('/api/dishes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateDish(id: string, payload: DishMutationPayload): Promise<Dish> {
  return requestJson<Dish>(`/api/dishes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteDish(id: string): Promise<void> {
  return requestJson<void>(`/api/dishes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function uploadDishImage(file: File): Promise<ImageUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return requestJson<ImageUploadResponse>('/api/images', {
    method: 'POST',
    body: formData,
  });
}

export function fetchCurrentUser(signal?: AbortSignal): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>('/api/auth/me', { method: 'GET', signal });
}

export function requestGmailOtp(email: string): Promise<RequestOtpResponse> {
  return requestJson<RequestOtpResponse>('/api/auth/request-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

export function verifyGmailOtp(email: string, code: string): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
}

export function logoutUser(): Promise<void> {
  return requestJson<void>('/api/auth/logout', { method: 'POST' });
}

export function fetchBlacklist(
  input: ListDishesInput,
  signal?: AbortSignal,
): Promise<BlacklistListResponse> {
  return requestJson<BlacklistListResponse>(`/api/blacklist${buildListQuery(input)}`, {
    method: 'GET',
    signal,
  });
}

export function restoreBlacklistedDish(id: string): Promise<void> {
  return requestJson<void>(`/api/blacklist/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
