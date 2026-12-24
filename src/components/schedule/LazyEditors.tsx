'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { runWhenIdle } from '@/utils/idle';

interface LazyEditor<Props> {
  Component: ComponentType<Props>;
  preload: () => Promise<void>;
}

/**
 * 把編輯彈窗改成延後載入
 *
 * 不用 next/dynamic：它靠 Suspense，就算程式碼已經預載好，第一次打開仍會被 React 延遲約 0.3 秒。
 * 這裡載好之後就直接同步渲染，點下去彈窗立刻開始播動畫。
 */
function lazyEditor<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
): LazyEditor<Props> {
  let Loaded: ComponentType<Props> | null = null;
  const preload = async (): Promise<void> => {
    Loaded ??= (await load()).default;
  };

  function Editor(props: Props) {
    const [isReady, setIsReady] = useState(Loaded !== null);

    useEffect(() => {
      if (isReady) return;
      let isCancelled = false;
      preload()
        .then(() => { if (!isCancelled) setIsReady(true); })
        .catch((error: unknown) => console.error('編輯器載入失敗，請檢查網路後再打開一次:', error));
      return () => { isCancelled = true; };
    }, [isReady]);

    return isReady && Loaded ? <Loaded {...props} /> : null;
  }

  return { Component: Editor, preload };
}

// 彈窗連同日期、時間選擇器的程式碼不少，但打開頁面時還看不到，所以不放進首屏
const workShift = lazyEditor(() => import('./work/WorkShiftEditor'));
const todo = lazyEditor(() => import('@/components/home/TodoEditor'));
const course = lazyEditor(() => import('./school/CourseEditor'));
const courseNote = lazyEditor(() => import('./school/CourseNoteEditor'));

export const WorkShiftEditor = workShift.Component;
export const TodoEditor = todo.Component;
export const CourseEditor = course.Component;
export const CourseNoteEditor = courseNote.Component;

/** 畫面穩定後先在背景載好，第一次點開才不會有等待感 */
export function usePreloadEditors(): void {
  useEffect(() => runWhenIdle(() => {
    [workShift, todo, course, courseNote].forEach(({ preload }) => {
      preload().catch(() => { /* 預載失敗沒關係，點開時會再載一次 */ });
    });
  }), []);
}
