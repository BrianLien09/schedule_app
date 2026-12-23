'use client';

import { useState, type FormEvent } from 'react';
import { GAME_ACCENTS, type GameInput } from '@/data/games';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField } from '@/components/shared/EditorForm';
import { CheckIcon } from '@/components/shared/Icons';
import form from '@/components/shared/EditorForm.module.css';
import styles from './Dialogs.module.css';

interface GameFormProps {
  existingNames: string[];
  onSave: (game: GameInput) => Promise<void>;
  onClose: () => void;
}

export default function GameForm({ existingNames, onSave, onClose }: GameFormProps) {
  const [name, setName] = useState('');
  const [accent, setAccent] = useState(GAME_ACCENTS[existingNames.length % GAME_ACCENTS.length]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('請填寫遊戲名稱');
      return;
    }
    if (existingNames.includes(trimmed)) {
      setError('這個遊戲已經在清單裡了');
      return;
    }

    setSaving(true);
    try {
      await onSave({ name: trimmed, accent, order: Date.now() });
    } catch {
      setError('儲存失敗，請確認網路後再試一次');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="新增遊戲" maxWidth="460px">
      <ModalContent
        render={(requestClose) => (
          <form className={`${form.form} ${styles.scroll}`} onSubmit={(event) => void handleSubmit(event)}>
            <EditorField label="遊戲名稱" htmlFor="game-name" required>
              <input id="game-name" className={form.control} value={name} maxLength={30} onChange={(event) => setName(event.target.value)} />
            </EditorField>
            <EditorField label="代表色">
              <div className={styles.chips} role="group" aria-label="代表色">
                {GAME_ACCENTS.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`第 ${index + 1} 種顏色`}
                    aria-pressed={accent === color}
                    className={`${styles.swatch} ${accent === color ? styles.swatchOn : ''}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setAccent(color)}
                  >
                    {accent === color && <CheckIcon size={20} />}
                  </button>
                ))}
              </div>
            </EditorField>
            {error && <p className={form.error} role="alert">{error}</p>}
            <div className={form.actions}>
              <button type="button" className={`${form.btn} ${form.btnCancel}`} disabled={saving} onClick={requestClose}>取消</button>
              <button type="submit" className={`${form.btn} ${form.btnSave}`} disabled={saving}>{saving ? '儲存中…' : '新增'}</button>
            </div>
          </form>
        )}
      />
    </Modal>
  );
}
