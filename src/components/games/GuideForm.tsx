'use client';

import { useState, type FormEvent } from 'react';
import { AFFLATUS_LIST, validateGuide, type Afflatus, type GuideCategory, type GuideInput } from '@/data/gameGuides';
import type { GameProfile } from '@/data/gameProfiles';
import { EditorField, EditorRow } from '@/components/shared/EditorForm';
import { StarIcon } from '@/components/shared/Icons';
import form from '@/components/shared/EditorForm.module.css';
import styles from './Dialogs.module.css';

interface GuideFormProps {
  initial: GuideInput;
  /** 決定哪些欄位要一開始就顯示；編輯時全部顯示 */
  mode: 'link' | 'markdown' | 'resonance' | 'edit';
  profile: GameProfile;
  onSave: (guide: GuideInput) => Promise<void>;
  onCancel: () => void;
}

export default function GuideForm({ initial, mode, profile, onSave, onCancel }: GuideFormProps) {
  const [guide, setGuide] = useState<GuideInput>(initial);
  // 標籤打字中可能停在「速刷、」，先存原始文字，送出時才切開
  const [tagText, setTagText] = useState(initial.tags.join('、'));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (updates: Partial<GuideInput>): void => setGuide((current) => ({ ...current, ...updates }));

  const toggleAfflatus = (item: Afflatus): void => {
    const selected = guide.afflatus ?? [];
    update({ afflatus: selected.includes(item) ? selected.filter((value) => value !== item) : [...selected, item] });
  };

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const next: GuideInput = {
      ...guide,
      title: guide.title.trim(),
      url: guide.url.trim(),
      resonanceCode: guide.resonanceCode?.trim() ?? '',
      tags: [...new Set(tagText.split(/[、,，]/).map((tag) => tag.trim()).filter(Boolean))],
    };
    const problem = validateGuide(next);
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave(next);
    } catch {
      setError('儲存失敗，請確認網路後再試一次');
      setSaving(false);
    }
  };

  const isEditing = mode === 'edit';
  // 沒有共鳴碼的遊戲不用多一格；已經填過的還是要能改
  const showResonance = mode === 'resonance' || (isEditing && (profile.hasResonance || Boolean(initial.resonanceCode)));
  // 手動新增的攻略可能用了這個遊戲沒列的分類，補進選項才不會一存就被改掉
  const categories = [...new Set([...profile.categories, initial.category])];

  return (
    <form className={form.form} onSubmit={(event) => void handleSubmit(event)}>
      <EditorField label="標題" htmlFor="guide-title" required>
        <input id="guide-title" className={form.control} value={guide.title} onChange={(event) => update({ title: event.target.value })} placeholder="例如：梁月配隊筆記" />
      </EditorField>

      {(mode === 'link' || isEditing) && (
        <EditorField label="網址" htmlFor="guide-url">
          <input id="guide-url" type="url" inputMode="url" className={form.control} value={guide.url} onChange={(event) => update({ url: event.target.value })} placeholder="https://" />
        </EditorField>
      )}

      {(mode === 'markdown' || (isEditing && guide.content !== undefined)) && (
        <EditorField label="筆記內容" htmlFor="guide-content" hint="支援 Markdown：標題、清單、表格、連結">
          <textarea id="guide-content" className={`${form.control} ${styles.textarea} ${styles.mono}`} value={guide.content ?? ''} onChange={(event) => update({ content: event.target.value })} />
        </EditorField>
      )}

      {showResonance && (
        <EditorField label="共鳴碼" htmlFor="guide-resonance">
          <input id="guide-resonance" className={`${form.control} ${styles.mono}`} value={guide.resonanceCode ?? ''} onChange={(event) => update({ resonanceCode: event.target.value })} />
        </EditorField>
      )}

      <EditorRow>
        <EditorField label="分類" htmlFor="guide-category">
          <select id="guide-category" className={`${form.control} ${form.select}`} value={guide.category} onChange={(event) => update({ category: event.target.value as GuideCategory })}>
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </EditorField>
        <EditorField label="版本" htmlFor="guide-version">
          <input id="guide-version" className={form.control} value={guide.version ?? ''} onChange={(event) => update({ version: event.target.value.trim() })} placeholder="例如 4.2" />
        </EditorField>
      </EditorRow>

      {profile.hasResonance && (
        <EditorField label="靈感屬性">
          <div className={styles.chips} role="group" aria-label="靈感屬性">
            {AFFLATUS_LIST.map((item) => {
              const selected = guide.afflatus?.includes(item) ?? false;
              return (
                <button key={item} type="button" aria-pressed={selected} className={`${styles.chip} ${selected ? styles.chipOn : ''}`} onClick={() => toggleAfflatus(item)}>
                  {item}
                </button>
              );
            })}
          </div>
        </EditorField>
      )}

      <EditorField label="標籤" htmlFor="guide-tags" hint="用頓號或逗號分開">
        <input id="guide-tags" className={form.control} value={tagText} onChange={(event) => setTagText(event.target.value)} placeholder="例如：新手必看、配隊推薦" />
      </EditorField>

      <EditorField label="重要性">
        <div className={styles.stars} role="group" aria-label="重要性">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              aria-label={`${star} 顆星`}
              aria-pressed={guide.priority === star}
              className={`${styles.star} ${star <= guide.priority ? styles.starOn : ''}`}
              onClick={() => update({ priority: star })}
            >
              <StarIcon size={22} />
            </button>
          ))}
        </div>
      </EditorField>

      {error && <p className={form.error} role="alert">{error}</p>}
      <div className={form.actions}>
        <button type="button" className={`${form.btn} ${form.btnCancel}`} disabled={saving} onClick={onCancel}>取消</button>
        <button type="submit" className={`${form.btn} ${form.btnSave}`} disabled={saving}>{saving ? '儲存中…' : '儲存'}</button>
      </div>
    </form>
  );
}
