import test from 'node:test';
import assert from 'node:assert/strict';
import { reorderChaptersByIds } from './study';
import type { StudyChapter } from '../types';

function makeChapter(id: string, order: number, subTitle?: string): StudyChapter {
  return {
    id,
    subjectId: 'subj-1',
    title: `Chapter ${id}`,
    order,
    completed: false,
    completedAt: null,
    estimatedMinutes: 30,
    importance: 3,
    notes: '',
    startDate: '',
    dueDate: '',
    scheduledDates: [],
    subchaptersEnabled: Boolean(subTitle),
    subchapters: subTitle
      ? [
          {
            id: `${id}-sub-1`,
            title: subTitle,
            order: 0,
            completed: false,
            completedAt: null,
            createdAt: '2027-01-01T00:00:00.000Z',
            updatedAt: '2027-01-01T00:00:00.000Z',
          },
        ]
      : [],
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  };
}

test('reorderChaptersByIds reorders full list and preserves subchapters', () => {
  const input = [
    makeChapter('a', 0, 'Intro'),
    makeChapter('b', 1, 'Core'),
    makeChapter('c', 2),
  ];
  const changed = reorderChaptersByIds(input, ['c', 'a', 'b'], '2027-01-02T00:00:00.000Z');
  assert.equal(changed.length, 3);
  const byId = new Map(changed.map((ch) => [ch.id, ch]));
  assert.equal(byId.get('c')?.order, 0);
  assert.equal(byId.get('a')?.order, 1);
  assert.equal(byId.get('b')?.order, 2);
  assert.equal(byId.get('a')?.subchapters?.[0]?.title, 'Intro');
  assert.equal(byId.get('b')?.subchapters?.[0]?.title, 'Core');
  // Original input must remain immutable
  assert.equal(input[0].order, 0);
});

test('reorderChaptersByIds preserves unrendered tail chapters when slice is reordered', () => {
  const input = [
    makeChapter('a', 0),
    makeChapter('b', 1),
    makeChapter('c', 2),
    makeChapter('d', 3),
  ];
  const changed = reorderChaptersByIds(input, ['b', 'a'], '2027-01-02T00:00:00.000Z');
  assert.deepEqual(
    changed.map((ch) => ({ id: ch.id, order: ch.order })),
    [
      { id: 'b', order: 0 },
      { id: 'a', order: 1 },
    ]
  );
});

test('reorderChaptersByIds returns empty array when order is unchanged', () => {
  const input = [makeChapter('a', 0), makeChapter('b', 1)];
  assert.deepEqual(reorderChaptersByIds(input, ['a', 'b']), []);
});
