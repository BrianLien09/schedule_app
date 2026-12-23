'use client';

import dynamic from 'next/dynamic';
import type { GameGuide } from '@/data/gameGuides';
import { useToast } from '@/context/ToastContext';
import Modal, { ModalContent } from '@/components/shared/Modal';
import Button from '@/components/shared/Button';
import { CopyIcon, ExternalLinkIcon, PencilIcon, StarIcon, TrashIcon } from '@/components/shared/Icons';
import GuideCover from './GuideCover';
import styles from './GuideDetail.module.css';

// Markdown 解析器只有打開筆記時才用得到，拆出去避免拖慢整頁
const MarkdownContent = dynamic(() => import('./MarkdownContent'), { loading: () => <p>正在排版筆記…</p> });

interface GuideDetailProps {
  guide: GameGuide;
  canEdit: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function GuideDetail({ guide, canEdit, onClose, onEdit, onDelete }: GuideDetailProps) {
  const { toast } = useToast();

  const copyResonance = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(guide.resonanceCode ?? '');
      toast.success('已複製共鳴碼');
    } catch {
      toast.error('複製失敗，請長按共鳴碼自行複製');
    }
  };

  const facts: [string, string | undefined][] = [
    ['靈感', guide.afflatus?.join('、')],
    ['星級', guide.rarity ? `${guide.rarity} 星` : undefined],
    ['創傷', guide.trauma],
    ['定位', guide.roles?.join('、')],
    ['版本', guide.version],
  ];
  const visibleFacts = facts.filter((fact): fact is [string, string] => Boolean(fact[1]));

  return (
    <Modal isOpen onClose={onClose} title={guide.title} maxWidth={guide.content ? '860px' : '760px'}>
      <ModalContent
        render={() => (
          <div className={styles.scroll}>
            <div className={`${styles.layout} ${guide.content ? styles.layoutNote : ''}`}>
              {!guide.content && <div className={styles.cover}><GuideCover guide={guide} eager /></div>}

              <div className={styles.info}>
                {guide.characterName && (
                  <div>
                    <p className={styles.name}>{guide.characterName}</p>
                    {guide.characterNameEn && <p className={styles.nameEn}>{guide.characterNameEn}</p>}
                  </div>
                )}
                {guide.subtitle && <p className={styles.subtitle}>{guide.subtitle}</p>}

                {visibleFacts.length > 0 && (
                  <dl className={styles.facts}>
                    {visibleFacts.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                {!guide.sourceId && (
                  <p className={styles.stars} role="img" aria-label={`重要性 ${guide.priority} 顆星`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon key={star} size={18} className={star <= guide.priority ? styles.starOn : styles.starOff} />
                    ))}
                  </p>
                )}
                {guide.tags.length > 0 && <p className={styles.tags}>{guide.tags.join('、')}</p>}

                {guide.resonanceCode ? (
                  <div className={styles.resonance}>
                    <span>共鳴碼</span>
                    <code>{guide.resonanceCode}</code>
                    <Button variant="secondary" onClick={() => void copyResonance()}>
                      <CopyIcon size={18} /> 複製共鳴碼
                    </Button>
                  </div>
                ) : guide.sourceId && (
                  <p className={styles.note}>合集頁上的共鳴碼不完整，請到原文複製。</p>
                )}

                {guide.url && (
                  <a className={styles.primaryLink} href={guide.url} target="_blank" rel="noopener noreferrer">
                    開啟原文 <ExternalLinkIcon size={18} />
                  </a>
                )}
              </div>
            </div>

            {guide.content && <MarkdownContent content={guide.content} />}

            {canEdit && (
              <div className={styles.actions}>
                <Button variant="ghost" onClick={onDelete}><TrashIcon size={18} /> 刪除</Button>
                <Button variant="secondary" onClick={onEdit}><PencilIcon size={18} /> 編輯</Button>
              </div>
            )}
          </div>
        )}
      />
    </Modal>
  );
}
