/**
 * Firebase SDK 的實際載入點
 *
 * Firebase 解壓後約 460KB，直接 import 會讓每一頁都要等它下載完才能互動。
 * 所以只有這個檔案能 import SDK，其他地方一律透過 lib/firebase 的 loadFirebase() 動態載入。
 */

import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithPopup,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { familyFirebaseConfig, firebaseConfig, isFamilyFirebaseConfigured } from '@/lib/firebase';
import { readAuthProfile } from '@/services/authProfileCache';

// 明列用到的函式而不是整包轉出，打包工具才能把沒用到的 Firestore 功能刪掉
export {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
export { onAuthStateChanged, signOut } from 'firebase/auth';

/** 熱更新會重跑這個檔案，已經初始化過的 App 要沿用，不然 SDK 會報重複初始化 */
function getOrCreateApp(config: FirebaseOptions, name: string): FirebaseApp {
  return getApps().find((app) => app.name === name) ?? initializeApp(config, name);
}

const app = getOrCreateApp(firebaseConfig, '[DEFAULT]');

/**
 * 彈窗登入元件是否已經先準備好
 *
 * 手機瀏覽器會為了它多載入一個 Google iframe，已登入的人用不到，所以略過。
 * 沒登入的人仍然要先準備，否則按下登入時才載入，彈窗會被 Safari 擋掉。
 */
export const hasPopupResolver = readAuthProfile() === null;

// Auth 要比 Firestore 先初始化，Firestore 的第一個請求才會等到登入憑證
export const auth: Auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  popupRedirectResolver: hasPopupResolver ? browserPopupRedirectResolver : undefined,
});

export const db: Firestore = getFirestore(app);

/**
 * family-web 的 Firebase 二次實例。
 *
 * 這個資料庫只接收指定家庭帳號的打工月曆同步副本；主資料仍留在
 * schedule-app 的 /users/{uid}/salaryRecords 個人路徑。
 */
export const familyDb: Firestore | null = isFamilyFirebaseConfigured
  ? getFirestore(getOrCreateApp(familyFirebaseConfig, 'familyApp'))
  : null;

/** 開啟 Google 登入彈窗 */
export async function openGoogleSignIn(): Promise<void> {
  const provider = new GoogleAuthProvider();
  // 每次都顯示帳號選擇畫面
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider, browserPopupRedirectResolver);
}
