'use client';

/**
 * Authentication Context
 * 
 * 提供全域的身份驗證狀態管理，包含：
 * - 使用者登入/登出狀態
 * - Google 登入功能
 * - 使用者資訊 (UID, Email, DisplayName, PhotoURL)
 * 
 * 使用方式：
 * ```tsx
 * const { user, loading, signInWithGoogle, signOut } = useAuth();
 * ```
 */

import { createContext, useContext, useEffect, useState, useSyncExternalStore, ReactNode } from 'react';
import { isFirebaseConfigured, loadFirebase } from '@/lib/firebase';
import {
  clearAuthProfile,
  readAuthProfile,
  writeAuthProfile,
  type AuthUser,
} from '@/services/authProfileCache';
import { resetCollections } from '@/services/collectionSync';
import { resetDataStatus } from '@/services/dataStatusStore';

/**
 * AuthContext 的值型別定義
 */
interface AuthContextType {
  /** 當前登入的使用者，未登入時為 null */
  user: AuthUser | null;
  /** 是否正在載入驗證狀態 */
  loading: boolean;
  /** Google 登入方法 */
  signInWithGoogle: () => Promise<void>;
  /** 登出方法 */
  signOut: () => Promise<void>;
}

/**
 * 建立 AuthContext
 */
const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Firebase SDK 載入失敗後多久重試 */
const RETRY_DELAY_MS = 5000;

// ========== 上次登入的身分 ==========
// 靜態頁面產生時沒有 localStorage，要用 useSyncExternalStore 才不會跟伺服器的 HTML 對不起來
let cachedUserSnapshot: AuthUser | null | undefined;

const subscribeNothing = (): (() => void) => () => {};
const getServerCachedUser = (): AuthUser | null => null;
const getCachedUser = (): AuthUser | null => {
  // 只讀一次，之後都回傳同一個物件，React 才不會以為資料一直在變
  if (cachedUserSnapshot === undefined) {
    cachedUserSnapshot = isFirebaseConfigured ? readAuthProfile() : null;
  }
  return cachedUserSnapshot;
};

const toAuthUser = ({ uid, email, displayName, photoURL }: AuthUser): AuthUser => (
  { uid, email, displayName, photoURL }
);

const isSameUser = (a: AuthUser | null, b: AuthUser | null): boolean => (
  a?.uid === b?.uid
  && a?.email === b?.email
  && a?.displayName === b?.displayName
  && a?.photoURL === b?.photoURL
);

/**
 * AuthProvider Props
 */
interface AuthProviderProps {
  children: ReactNode;
}

/**
 * AuthProvider 元件
 * 
 * 包裹在應用程式最外層，提供全域的身份驗證狀態。
 * 會自動監聽 Firebase Auth 狀態變化。
 */
export function AuthProvider({ children }: AuthProviderProps) {
  // null 代表 Firebase 還沒回報；回報前先用上次登入的身分，畫面不用等網路
  const [session, setSession] = useState<{ user: AuthUser | null } | null>(null);
  const cachedUser = useSyncExternalStore(subscribeNothing, getCachedUser, getServerCachedUser);
  const user = session ? session.user : cachedUser;
  const loading = isFirebaseConfigured && !session && !cachedUser;

  /**
   * 監聽 Firebase Auth 狀態變化
   *
   * 當使用者登入/登出時，Firebase 會自動觸發回呼函數。
   * 這確保了即使使用者重新整理頁面，登入狀態也能保持。
   */
  useEffect(() => {
    if (!isFirebaseConfigured) return;

    let isCancelled = false;
    let unsubscribe: () => void = () => {};
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let currentUser = getCachedUser();

    const handleUser = (nextUser: AuthUser | null, hasPopupResolver: boolean): void => {
      // 換人或登出時，上一個帳號的連線、快取與狀態都不能留下
      if (nextUser?.uid !== currentUser?.uid) {
        resetCollections();
        resetDataStatus();
      }

      if (nextUser) {
        writeAuthProfile(nextUser);
      } else {
        clearAuthProfile();
        // 這次開啟時略過了彈窗登入元件，重新整理讓它先準備好，再登入才不會被手機瀏覽器擋下
        if (!hasPopupResolver && readAuthProfile() === null) {
          window.location.reload();
          return;
        }
      }

      // 身分沒變就沿用同一個物件，避免所有資料 hook 重新訂閱
      if (!isSameUser(currentUser, nextUser)) currentUser = nextUser;
      setSession({ user: currentUser });
    };

    const connect = async (): Promise<void> => {
      try {
        const { auth, hasPopupResolver, onAuthStateChanged } = await loadFirebase();
        if (isCancelled) return;
        unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
          handleUser(firebaseUser && toAuthUser(firebaseUser), hasPopupResolver);
        });
      } catch (error) {
        if (isCancelled) return;
        console.error('Firebase 載入失敗，稍後重試:', error);
        retryTimer = setTimeout(() => { void connect(); }, RETRY_DELAY_MS);
      }
    };
    void connect();

    // 清理函數：元件卸載時取消監聽
    return () => {
      isCancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      unsubscribe();
    };
  }, []);

  /**
   * Google 登入
   * 
   * 使用 Firebase 提供的 Google OAuth 登入流程。
   * 會彈出 Google 登入視窗，使用者選擇帳號後完成登入。
   */
  const signInWithGoogle = async () => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase 未設定，無法使用登入功能');
    }
    
    try {
      const { openGoogleSignIn } = await loadFirebase();
      await openGoogleSignIn();
    } catch (error) {
      // 以下錯誤碼均屬正常使用者行為，靜默處理即可，不向上拋出：
      // - cancelled-popup-request：使用者重複點擊或頁面重整觸發
      // - popup-closed-by-user：使用者主動關閉登入彈窗
      const SILENT_AUTH_ERRORS = [
        'auth/cancelled-popup-request',
        'auth/popup-closed-by-user',
      ];
      if (
        error instanceof Error &&
        'code' in error
      ) {
        const code = (error as { code: string }).code;
        if (SILENT_AUTH_ERRORS.includes(code)) {
          return;
        }
        if (code === 'auth/unauthorized-domain') {
          console.error(`[Firebase Auth Error] 當前網域 (${window.location.hostname}) 未在 Firebase Console 授權名單中。請前往 Firebase Console -> Authentication -> Settings -> Authorized domains 新增 ${window.location.hostname}`);
        }
      }
      console.error('Google 登入失敗:', error);
      throw error;
    }
  };

  /**
   * 登出
   * 
   * 清除 Firebase Auth 的登入狀態。
   */
  const signOut = async () => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase 未設定，無法使用登出功能');
    }
    
    try {
      const { auth, signOut: firebaseSignOut } = await loadFirebase();
      await firebaseSignOut(auth);
    } catch (error) {
      console.error('登出失敗:', error);
      throw error;
    }
  };

  const value = {
    user,
    loading,
    signInWithGoogle,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * useAuth Hook
 * 
 * 在任何元件中使用此 Hook 來存取身份驗證狀態。
 * 
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { user, loading, signInWithGoogle, signOut } = useAuth();
 *   
 *   if (loading) return <div>載入中...</div>;
 *   
 *   if (!user) {
 *     return <button onClick={signInWithGoogle}>登入</button>;
 *   }
 *   
 *   return (
 *     <div>
 *       <p>歡迎，{user.displayName}</p>
 *       <button onClick={signOut}>登出</button>
 *     </div>
 *   );
 * }
 * ```
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth 必須在 AuthProvider 內部使用');
  }
  return context;
}
