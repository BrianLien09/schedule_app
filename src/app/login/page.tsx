'use client';

/**
 * 登入頁面
 * 
 * 提供 Google 登入功能，未登入使用者會被導向此頁面。
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { LoadingSpinner } from '@/components/shared/Loading';
import { brandFont } from '@/lib/brandFont';
import { RefreshIcon, ShieldIcon, UsersIcon } from '@/components/shared/Icons';
import styles from './login.module.css';

export default function LoginPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  // 如果已經登入，導向首頁
  useEffect(() => {
    if (!loading && user) {
      router.push('/');
    }
  }, [user, loading, router]);

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      // 登入成功後會自動導向首頁（由上面的 useEffect 處理）
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code: string }).code === 'auth/unauthorized-domain'
      ) {
        toast.error(`網域 (${window.location.hostname}) 未在 Firebase 授權，請至 Firebase Console 新增此網域`);
      } else {
        toast.error('登入失敗，請稍後再試');
      }
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.card}>
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={`${brandFont.className} ${styles.title}`}>DayMate</h1>
          <p className={styles.subtitle}>個人日程、打工班表與薪資管理助手</p>
        </div>

        <div className={styles.content}>
          <p className={styles.description}>
            登入後即可將資料同步至雲端，<br />
            在任何裝置上都能存取你的課表與打工記錄。
          </p>

          <button 
            onClick={handleGoogleSignIn}
            className={styles.googleButton}
          >
            <svg className={styles.googleIcon} viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            使用 Google 帳號登入
          </button>

          <div className={styles.features}>
            <div className={styles.feature}>
              <span className={styles.featureIcon}><RefreshIcon size={24} /></span>
              <span>雲端同步</span>
            </div>
            <div className={styles.feature}>
              <span className={styles.featureIcon}><ShieldIcon size={24} /></span>
              <span>資料加密</span>
            </div>
            <div className={styles.feature}>
              <span className={styles.featureIcon}><UsersIcon size={24} /></span>
              <span>跨裝置存取</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
