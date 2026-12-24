'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, m } from 'motion/react';
import Button from '@/components/shared/Button';
import { EditorField } from '@/components/shared/EditorForm';
import formStyles from '@/components/shared/EditorForm.module.css';
import { BugIcon, CheckIcon, LightbulbIcon, SendIcon, WandIcon } from '@/components/shared/Icons';
import { useToast } from '@/context/ToastContext';
import {
  ANSWER_KEYS,
  ANSWER_MAX_LENGTH,
  FEEDBACK_FREQUENCIES,
  FEEDBACK_IMPACTS,
  FEEDBACK_KINDS,
  FEEDBACK_PAGES,
  FEEDBACK_QUESTIONS,
  FREQUENCY_LABEL,
  KIND_LABEL,
  createFeedbackDraft,
  getImpactLabel,
  hasFeedbackContent,
  type FeedbackDraft,
  type FeedbackKind,
} from '@/data/feedback';
import { EASE_OUT, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import { submitFeedback } from '@/services/feedbackRepository';
import ChoiceChips from './ChoiceChips';
import styles from './Feedback.module.css';

interface KindCard {
  description: string;
  example: string;
  Icon: ComponentType<{ size?: number }>;
}

const KIND_CARDS: Record<FeedbackKind, KindCard> = {
  bug: { description: '畫面出錯、按了沒反應、資料不正確', example: '例：儲存班表後看不到', Icon: BugIcon },
  ux: { description: '找不到功能、步驟太多、看不清楚', example: '例：記帳改日期要點很多下', Icon: WandIcon },
  idea: { description: '希望網站多做什麼，讓生活更方便', example: '例：固定支出自動記帳', Icon: LightbulbIcon },
};

const STEPS = ['選擇類型', '描述內容', '確認送出'] as const;

interface FeedbackFormProps {
  reporter: { name: string; email: string };
  onSent: () => void;
}

/** 三步驟回報表單：選類型 → 填內容 → 確認送出 */
export default function FeedbackForm({ reporter, onSent }: FeedbackFormProps) {
  // ========== 狀態 ==========
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<FeedbackDraft>(() => createFeedbackDraft('bug'));
  const [isSending, setIsSending] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const hasMovedRef = useRef(false);
  const questions = FEEDBACK_QUESTIONS[draft.kind];
  const canSend = hasFeedbackContent(draft);
  const impactQuestion = draft.kind === 'idea' ? '你有多需要這個功能？' : '對使用的影響有多大？';

  // 第二步很長，換步驟時要回到表單開頭，不然會停在下一步的中間
  useEffect(() => {
    if (!hasMovedRef.current) return;
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [step]);

  // ========== 事件 ==========
  const goTo = (next: number): void => {
    hasMovedRef.current = true;
    setStep(next);
  };

  const update = (changes: Partial<FeedbackDraft>): void => {
    setDraft((current) => ({ ...current, ...changes }));
  };

  const chooseKind = (kind: FeedbackKind): void => {
    // 不同類型的題目意思不一樣，換類型才清空；選回同一種就保留已填的內容
    setDraft((current) => (current.kind === kind ? current : createFeedbackDraft(kind, current.page)));
    goTo(1);
  };

  const send = async (): Promise<void> => {
    // 離線時 Firestore 會一直等到恢復連線，按鈕會轉個不停，所以先擋下來
    if (!navigator.onLine) {
      toast.error('目前沒有網路，連線後再送出');
      return;
    }
    setIsSending(true);
    try {
      await submitFeedback(draft, reporter);
      onSent();
    } catch (error) {
      console.error('回報送出失敗:', error);
      toast.error('送出失敗，內容還在，請稍後再試');
    } finally {
      setIsSending(false);
    }
  };

  // ========== 確認頁要列出的內容：沒填的就不列，免得讓人以為一定要填 ==========
  const summary = [
    { label: '類型', value: KIND_LABEL[draft.kind] },
    { label: '頁面', value: draft.page },
    ...ANSWER_KEYS.map((key) => ({ label: questions[key].label, value: draft[key].trim() })),
    { label: '發生頻率', value: draft.frequency && FREQUENCY_LABEL[draft.frequency] },
    { label: impactQuestion, value: getImpactLabel(draft.kind, draft.impact) },
  ].filter(({ value }) => value !== '');

  // ========== 畫面 ==========
  return (
    <div ref={formRef} className={styles.form}>
      <ol className={styles.steps} aria-label="填寫步驟">
        {STEPS.map((label, index) => (
          <li key={label} className={styles.step} aria-current={index === step ? 'step' : undefined}>
            <span className={`${styles.stepDot} ${index < step ? styles.stepDone : ''} ${index === step ? styles.stepCurrent : ''}`}>
              {index < step ? <CheckIcon size={16} /> : index + 1}
            </span>
            <span className={styles.stepLabel}>{label}</span>
            {index < STEPS.length - 1 && (
              <span className={styles.stepLine} aria-hidden="true">
                <m.span
                  className={styles.stepLineFill}
                  initial={false}
                  animate={{ scaleX: index < step ? 1 : 0 }}
                  transition={SPRING_SOFT}
                />
              </span>
            )}
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={`step-${step}`}
          className={styles.stepBody}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
          transition={EASE_OUT}
        >
          {/* ---------- 第一步：類型 ---------- */}
          {step === 0 && (
            <>
              <h2 className={styles.stepTitle}>想回報哪一類？</h2>
              <div className={styles.kinds}>
                {FEEDBACK_KINDS.map((kind) => {
                  const { description, example, Icon } = KIND_CARDS[kind];
                  return (
                    <m.button
                      key={kind}
                      type="button"
                      className={styles.kind}
                      whileHover={{ y: -3 }}
                      whileTap={{ scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => chooseKind(kind)}
                    >
                      <span className={styles.kindIcon} data-kind={kind}><Icon size={22} /></span>
                      <span className={styles.kindText}>
                        <strong>{KIND_LABEL[kind]}</strong>
                        <span>{description}</span>
                        <small>{example}</small>
                      </span>
                    </m.button>
                  );
                })}
              </div>
            </>
          )}

          {/* ---------- 第二步：內容 ---------- */}
          {step === 1 && (
            <>
              <p className={styles.tip}>
                每一題都是選填，小問題寫一句話就夠。灰色字是範例，可以照著格式寫。
              </p>

              <EditorField label="發生在哪一頁？">
                <ChoiceChips
                  label="發生在哪一頁"
                  options={FEEDBACK_PAGES}
                  value={draft.page}
                  onChange={(page) => update({ page })}
                  clearable
                />
              </EditorField>

              {ANSWER_KEYS.map((key) => {
                const { label, hint, example } = questions[key];
                const fieldProps = {
                  id: `feedback-${key}`,
                  className: formStyles.control,
                  value: draft[key],
                  maxLength: ANSWER_MAX_LENGTH[key],
                  placeholder: `例：${example}`,
                };
                return (
                  <EditorField key={key} label={label} htmlFor={fieldProps.id} hint={hint}>
                    {key === 'title' ? (
                      <input {...fieldProps} type="text" onChange={(event) => update({ title: event.target.value })} />
                    ) : (
                      <textarea
                        {...fieldProps}
                        className={`${formStyles.control} ${styles.textarea}`}
                        rows={key === 'doing' ? 4 : 3}
                        onChange={(event) => update({ [key]: event.target.value })}
                      />
                    )}
                  </EditorField>
                );
              })}

              {draft.kind === 'bug' && (
                <EditorField label="多常發生？">
                  <ChoiceChips
                    label="多常發生"
                    options={FEEDBACK_FREQUENCIES}
                    value={draft.frequency}
                    onChange={(frequency) => update({ frequency })}
                    getLabel={(option) => FREQUENCY_LABEL[option]}
                    clearable
                  />
                </EditorField>
              )}

              <EditorField label={impactQuestion}>
                <ChoiceChips
                  label={impactQuestion}
                  options={FEEDBACK_IMPACTS}
                  value={draft.impact}
                  onChange={(impact) => { if (impact) update({ impact }); }}
                  getLabel={(option) => getImpactLabel(draft.kind, option)}
                />
              </EditorField>

              <div className={styles.actions}>
                <Button variant="secondary" onClick={() => goTo(0)}>上一步</Button>
                <Button onClick={() => goTo(2)}>下一步：確認內容</Button>
              </div>
            </>
          )}

          {/* ---------- 第三步：確認 ---------- */}
          {step === 2 && (
            <>
              <h2 className={styles.stepTitle}>請確認內容，沒問題就送出</h2>
              <dl className={styles.summary}>
                {summary.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className={styles.note}>
                {canSend
                  ? `會自動附上你的名稱（${reporter.name}）、Email、網站版本與裝置資訊，其他家庭成員也看得到回報內容。`
                  : '至少寫一句話，才知道要處理什麼。'}
              </p>
              <div className={styles.actions}>
                <Button variant="secondary" disabled={isSending} onClick={() => goTo(1)}>回去修改</Button>
                <Button loading={isSending} disabled={!canSend} onClick={() => void send()}>
                  {!isSending && <SendIcon size={18} />}
                  {isSending ? '送出中' : '送出回報'}
                </Button>
              </div>
            </>
          )}
        </m.div>
      </AnimatePresence>
    </div>
  );
}
