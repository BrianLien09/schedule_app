'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { GameCodeInput } from '@/data/gameCodes';
import { createDefaultGuide, type GuideInput } from '@/data/gameGuides';
import type { GameProfile } from '@/data/gameProfiles';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { tabContent } from '@/lib/motion';
import { markdownTitle, type PasteResult } from '@/utils/smartPaste';
import CodeForm from './CodeForm';
import GuideForm from './GuideForm';
import styles from './Dialogs.module.css';

/** 能在這個視窗確認的類型；TapTap 合集有自己的匯入視窗 */
export type CaptureResult = Extract<PasteResult, { kind: 'codes' | 'link' | 'resonance' | 'markdown' }>;
type CaptureKind = CaptureResult['kind'];

const KIND_OPTIONS: { value: CaptureKind; label: string }[] = [
  { value: 'codes', label: '兌換碼' },
  { value: 'link', label: '網址' },
  { value: 'markdown', label: '筆記' },
  { value: 'resonance', label: '共鳴碼' },
];

interface CaptureDialogProps {
  gameId: string;
  gameName: string;
  result: CaptureResult;
  /** 使用者貼上的原文，手動改類型時重新帶入 */
  raw: string;
  profile: GameProfile;
  onSaveCodes: (codes: GameCodeInput[]) => Promise<void>;
  onSaveGuide: (guide: GuideInput) => Promise<void>;
  onClose: () => void;
}

/** 判斷錯了要改類型時，把原文塞進新類型最合理的欄位，不用重貼 */
function guideDraft(kind: Exclude<CaptureKind, 'codes'>, gameId: string, result: CaptureResult, raw: string): GuideInput {
  const base = createDefaultGuide(gameId);
  const text = raw.trim();
  if (kind === 'link') {
    return result.kind === 'link'
      ? { ...base, title: result.title, url: result.url }
      : { ...base, url: /https?:\/\/\S+/.exec(text)?.[0] ?? '' };
  }
  if (kind === 'resonance') return { ...base, resonanceCode: text };
  return result.kind === 'markdown'
    ? { ...base, title: result.title, content: result.content }
    : { ...base, title: markdownTitle(text), content: text };
}

export default function CaptureDialog({ gameId, gameName, result, raw, profile, onSaveCodes, onSaveGuide, onClose }: CaptureDialogProps) {
  const [kind, setKind] = useState<CaptureKind>(result.kind);
  const initialCodes = result.kind === 'codes'
    ? result.codes
    : raw.split(/\r?\n/).filter((line) => line.trim()).slice(0, 20).map((line) => ({ code: line.trim(), expiresOn: '' }));

  return (
    <Modal isOpen onClose={onClose} title={`新增到${gameName}`} maxWidth="640px">
      <ModalContent
        render={(requestClose) => (
          <div className={styles.scroll}>
            <div className={styles.stack}>
              <EditorSegmented value={kind} options={KIND_OPTIONS} onChange={setKind} ariaLabel="內容類型" animated />
              <AnimatePresence mode="wait" initial={false}>
                <m.div key={kind} variants={tabContent} initial="hidden" animate="show" exit="exit">
                  {kind === 'codes' ? (
                    <CodeForm gameId={gameId} initialCodes={initialCodes} onSave={onSaveCodes} onCancel={requestClose} />
                  ) : (
                    <GuideForm
                      mode={kind}
                      initial={guideDraft(kind, gameId, result, raw)}
                      profile={profile}
                      onSave={onSaveGuide}
                      onCancel={requestClose}
                    />
                  )}
                </m.div>
              </AnimatePresence>
            </div>
          </div>
        )}
      />
    </Modal>
  );
}
