/**
 * Firebase 設定與延後載入
 *
 * 這裡只放設定值，不 import SDK，任何頁面引用都不會變重。
 * 需要 SDK 時用 `const { db, doc } = await loadFirebase()`。
 */

import { readAuthProfile } from '@/services/authProfileCache';

/**
 * Firebase 專案設定
 *
 * 值來自專案根目錄的 .env.local，可在 Firebase Console 的「專案設定 → 一般 → 你的應用程式」取得。
 */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** 沒設定環境變數時仍可 build，只是不能用 Firebase 功能 */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId
);

/** family-web 的設定，只用來同步打工月曆副本 */
export const familyFirebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FAMILY_FIREBASE_APP_ID,
};

export const isFamilyFirebaseConfigured = Boolean(
  familyFirebaseConfig.apiKey &&
  familyFirebaseConfig.authDomain &&
  familyFirebaseConfig.projectId
);

type FirebaseClient = typeof import('./firebaseClient');

let clientPromise: Promise<FirebaseClient> | null = null;

/** 載入 Firebase SDK；全站共用同一次載入 */
export function loadFirebase(): Promise<FirebaseClient> {
  if (!isFirebaseConfigured) {
    return Promise.reject(new Error('Firebase 未設定，請檢查環境變數'));
  }
  clientPromise ??= import('./firebaseClient').catch((error: unknown) => {
    // 網路斷掉時的失敗不能記住，否則恢復連線後永遠載不到
    clientPromise = null;
    throw error;
  });
  return clientPromise;
}

// 沒有登入快取就沒有東西可以先顯示，趁畫面還在啟動時同步下載，縮短等待。
// 有快取的人則等畫面出來後才載入，避免跟首屏搶主執行緒。
if (typeof window !== 'undefined' && isFirebaseConfigured && readAuthProfile() === null) {
  loadFirebase().catch(() => { /* AuthContext 會再載入一次並處理錯誤 */ });
}
