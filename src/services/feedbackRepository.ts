import { ANSWER_KEYS, toFeedback, type Feedback, type FeedbackDraft } from '@/data/feedback';
import { addSharedDocument, subscribeToSharedCollection } from '@/services/firestoreService';
import { SHARED_COLLECTIONS } from '@/services/firestoreCollections';

interface FeedbackDocument extends Record<string, unknown> {
  id: string;
}

interface Reporter {
  name: string;
  email: string;
}

/** 監聽所有回報，新到舊 */
export function subscribeToFeedback(
  callback: (items: Feedback[]) => void,
  onError: (error: Error) => void,
): () => void {
  return subscribeToSharedCollection<FeedbackDocument>(
    SHARED_COLLECTIONS.feedback,
    (documents) => callback(documents.map((document) => toFeedback(document.id, document))),
    onError,
    { type: 'orderBy', field: 'createdAt', direction: 'desc' },
  );
}

/**
 * 送出回報
 *
 * 版本、裝置與畫面大小是修問題最常需要、但一般人不知道怎麼查的資訊，所以自動附上。
 */
export function submitFeedback(draft: FeedbackDraft, reporter: Reporter): Promise<string> {
  const answers = Object.fromEntries(ANSWER_KEYS.map((key) => [key, draft[key].trim()]));
  return addSharedDocument(SHARED_COLLECTIONS.feedback, {
    ...draft,
    ...answers,
    reporter: reporter.name,
    reporterEmail: reporter.email,
    appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? '',
    device: `${window.innerWidth}x${window.innerHeight}｜${navigator.userAgent}`,
    status: 'open',
    resolution: '',
  });
}
