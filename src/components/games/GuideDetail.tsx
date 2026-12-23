'use client';

import dynamic from 'next/dynamic';
import type { GameGuide } from '@/data/gameGuides';
import Modal, { ModalContent } from '@/components/shared/Modal';
import Button from '@/components/shared/Button';
import { ExternalLinkIcon, PencilIcon, StarIcon, TrashIcon } from '@/components/shared/Icons';
import { resolveResonance } from '@/utils/resonance';
import GuideCover from './GuideCover';
import ResonanceCodes from './ResonanceCodes';
import styles from './GuideDetail.module.css';

// Markdown 解析器只有打開筆記時才用得到，拆出去避免拖慢整頁
const MarkdownContent = dynamic(() => import('./MarkdownContent'), { loading: () => <p>正在排版筆記…</p> });

interface GuideDetailProps {
  guide: GameGuide;
  guides: GameGuide[];
  canEdit: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function GuideDetail({ guide, guides, canEdit, onClose, onEdit, onDelete }: GuideDetailProps) {
  const resonance = resolveResonance(guide, guides);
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

                <ResonanceCodes {...resonance} expanded />
                {resonance.codes.length === 0 && guide.sourceId && (
                  <p className={styles.note}>這篇的共鳴畫在圖片裡，沒有可以複製的碼，請到原文查看。</p>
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
