import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFeedbackDraft,
  getFeedbackSummary,
  getImpactLabel,
  hasFeedbackContent,
  toFeedback,
} from '../src/data/feedback';

test('全空或只有空白不能送出，任一題有寫就可以', () => {
  const draft = createFeedbackDraft('bug', '記帳');
  assert.equal(hasFeedbackContent(draft), false);
  assert.equal(hasFeedbackContent({ ...draft, title: '  \n' }), false);
  assert.equal(hasFeedbackContent({ ...draft, expected: '會變綠色' }), true);
});

test('沒寫標題時用第一個有內容的回答代替', () => {
  const draft = createFeedbackDraft('ux');
  assert.equal(getFeedbackSummary({ ...draft, result: '字太小' }), '字太小');
  assert.equal(getFeedbackSummary(draft), '（未填內容）');
});

test('異常資料會換成安全的預設值', () => {
  const feedback = toFeedback('abc', { kind: 'unknown', status: 1, title: null, frequency: 'always' });
  assert.equal(feedback.id, 'abc');
  assert.equal(feedback.kind, 'bug');
  assert.equal(feedback.status, 'open');
  assert.equal(feedback.title, '');
  assert.equal(feedback.frequency, 'always');
});

test('功能建議的程度用需要程度來描述', () => {
  assert.equal(getImpactLabel('idea', 'blocking'), '非常需要');
  assert.equal(getImpactLabel('bug', 'blocking'), '完全沒辦法用');
});
