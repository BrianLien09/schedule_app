/**
 * 登入身分的本機快取
 *
 * Firebase 每次開啟都要先連網確認帳號，這段時間畫面只能轉圈。
 * 記住上次是誰登入，就能立刻顯示這個人的快取資料；真正的權限仍由 Firestore Rules 決定。
 */

/** 畫面會用到的使用者欄位，不含任何 token */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

const PROFILE_KEY = 'schedule-app:auth-profile';

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) return false;
  const profile = value as Partial<Record<keyof AuthUser, unknown>>;
  return typeof profile.uid === 'string'
    && profile.uid.length > 0
    && isNullableString(profile.email)
    && isNullableString(profile.displayName)
    && isNullableString(profile.photoURL);
}

export function readAuthProfile(): AuthUser | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PROFILE_KEY) ?? 'null');
    return isAuthUser(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeAuthProfile({ uid, email, displayName, photoURL }: AuthUser): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ uid, email, displayName, photoURL }));
  } catch {
    // 存不進去只是下次開啟要多等一下，不影響登入
  }
}

export function clearAuthProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    // 瀏覽器禁用儲存空間時本來就沒有東西可清
  }
}
