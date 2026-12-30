export type DishKind = 'food' | 'drink';

export type MealTime = 'morning' | 'noon' | 'evening' | 'late';

export type SpinMode = 'food' | 'drink' | 'combo';

export type RerollTarget = 'food' | 'drink';

export type SpinStatus = 'ok' | 'no_match' | 'only_option';

export interface Tag {
  id: string;
  slug: string;
  name: string;
}

export interface Dish {
  id: string;
  name: string;
  kind: DishKind;
  price_min: number;
  price_max: number;
  meal_times: MealTime[];
  tags: string[];
  has_seafood: boolean;
  is_spicy: boolean;
  is_vegetarian: boolean;
  is_soup: boolean;
  image_url: string | null;
  maps_url: string | null;
  open_time: string | null;
  close_time: string | null;
  created_at: string;
  updated_at: string;
}

export interface SpinResponse {
  food: Dish | null;
  drink: Dish | null;
  total_min: number | null;
  total_max: number | null;
  status: SpinStatus;
}

export interface DishListResponse {
  items: Dish[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface DishMutationPayload {
  name: string;
  kind: DishKind;
  price_min: number;
  price_max: number;
  tags: string[];
  meal_times: MealTime[];
  has_seafood: boolean;
  is_spicy: boolean;
  is_vegetarian: boolean;
  is_soup: boolean;
  image_url: string | null;
  maps_url: string | null;
  open_time: string | null;
  close_time: string | null;
}

export interface DishFormDraft {
  name: string;
  kind: DishKind;
  priceMin: string;
  priceMax: string;
  tags: string[];
  mealTimes: MealTime[];
  hasSeafood: boolean | null;
  isSpicy: boolean | null;
  isVegetarian: boolean | null;
  isSoup: boolean | null;
  imageUrl: string | null;
  mapsUrl: string;
  openTime: string;
  closeTime: string;
}

export type DishFormErrors = Partial<
  Record<
    | 'name'
    | 'kind'
    | 'price'
    | 'tags'
    | 'mealTimes'
    | 'openingHours'
    | 'hasSeafood'
    | 'isSpicy'
    | 'isVegetarian'
    | 'isSoup'
    | 'mapsUrl',
    string
  >
>;

export interface ImageUploadResponse {
  image_url: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthMeResponse {
  user: AuthUser | null;
}

export interface RequestOtpResponse {
  email: string;
  expires_in_seconds: number;
  cooldown_seconds: number;
}

export interface BlacklistedDish extends Dish {
  blacklisted_at: string;
}

export interface BlacklistListResponse {
  items: BlacklistedDish[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

export interface AvoidPrefs {
  noSeafood: boolean;
  noSpicy: boolean;
  vegetarian: boolean;
}

export interface SpinFilters {
  mode: SpinMode;
  tags: string[];
  minPrice: string;
  maxPrice: string;
  meal: MealTime | null;
  rain: boolean;
  avoid: AvoidPrefs;
}

export interface SpinRequestInput {
  mode: SpinMode;
  tags: string[];
  min?: number;
  max?: number;
  meal: MealTime | null;
  nowMin?: number;
  rain: boolean;
  avoid: AvoidPrefs;
  skipped: string[];
  currentFood?: string | null;
  currentDrink?: string | null;
  reroll?: RerollTarget;
}
