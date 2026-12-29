const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, commit } = require('../safe-import.js');
function storage(initial = {}, failAt = null) {
  const values = new Map(Object.entries(initial));
  let writes = 0;
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem(key, value) {
      writes++;
      if (writes === failAt) throw new Error('Storage quota reached');
      values.set(key, String(value));
    },
    removeItem: key => values.delete(key),
    values,
  };
}
const normalize = (task, i) => {
  if (!task || !task.title || typeof task.done !== 'boolean') throw Error('Invalid task');
  return { ...task, id: String(task.id || 'restored-' + i) };
};
const before = [{ id: 'old', title: 'Существующая задача', done: false, notes: 'Не потерять' }];
const after = [{ id: 'new', title: 'Импортированная', done: false }];
test('accepts version 1 backup and legacy raw arrays, retaining task data', () => {
  const old = [{ id: 'x', title: 'Задача', done: false, notes: 'Заметка', subtasks: [{ title: 'Шаг', done: true }] }];
  assert.deepEqual(parse(JSON.stringify({ formatVersion: 1, tasks: old }), normalize), old);
  assert.deepEqual(parse(JSON.stringify(old), normalize), old);
});
test('invalid JSON, invalid tasks and duplicate IDs cannot be imported', () => {
  assert.throws(() => parse('{', normalize), SyntaxError);
  assert.throws(() => parse('{"tasks":{}}', normalize), /нет списка/);
  assert.throws(() => parse(JSON.stringify([{ id: 'x', title: '', done: false }]), normalize), /Invalid task/);
  assert.throws(() => parse(JSON.stringify([{ id: 'x', title: 'A', done: false }, { id: 'x', title: 'B', done: true }]), normalize), /повторяются/);
});
test('successful import preserves an exact backup and updates deletion markers', () => {
  const raw = '[ { "id": "old", "title": "Существующая задача", "done": false, "notes": "Не потерять" } ]';
  const s = storage({ tasks: raw, deleted: '{"stale":true}' });
  const result = commit({ storage: s, storageKey: 'tasks', previousTasks: before, nextTasks: after, extraWrites: [{key:'deleted',value:'{"old":true}'}], now: () => 100 });
  assert.equal(s.getItem(result.backupKey), raw);
  assert.equal(s.getItem('tasks'), JSON.stringify(after));
  assert.equal(s.getItem('deleted'), '{"old":true}');
});
test('quota error when saving backup leaves original data untouched', () => {
  const s = storage({ tasks: JSON.stringify(before) }, 1);
  assert.throws(() => commit({storage:s,storageKey:'tasks',previousTasks:before,nextTasks:after}), /quota/i);
  assert.equal(s.getItem('tasks'), JSON.stringify(before));
});
test('task write failure restores previous list', () => {
  const s = storage({ tasks: JSON.stringify(before) }, 2);
  assert.throws(() => commit({storage:s,storageKey:'tasks',previousTasks:before,nextTasks:after}), /Прежние данные восстановлены/);
  assert.equal(s.getItem('tasks'), JSON.stringify(before));
});
test('failure writing sync tombstones rolls back both records', () => {
  const s = storage({ tasks: JSON.stringify(before), deleted: '{"original":true}' }, 3);
  assert.throws(() => commit({storage:s,storageKey:'tasks',previousTasks:before,nextTasks:after,extraWrites:[{key:'deleted',value:'{"old":true}'}]}), /Прежние данные восстановлены/);
  assert.equal(s.getItem('tasks'), JSON.stringify(before));
  assert.equal(s.getItem('deleted'), '{"original":true}');
});
test('absent sync tombstones key stays absent after rollback', () => {
  const s = storage({ tasks: JSON.stringify(before) }, 3);
  assert.throws(() => commit({storage:s,storageKey:'tasks',previousTasks:before,nextTasks:after,extraWrites:[{key:'deleted',value:'{}'}]}), /Прежние данные восстановлены/);
  assert.equal(s.getItem('deleted'), null);
});
test('read-back verification failure triggers rollback', () => {
  const s = storage({tasks: JSON.stringify(before)});
  const get = s.getItem.bind(s);
  let corruptOnce = true;
  s.getItem = key => {
    const value = get(key);
    if (key === 'tasks' && value === JSON.stringify(after) && corruptOnce) {corruptOnce = false;return 'corrupt';}
    return value;
  };
  assert.throws(() => commit({storage:s,storageKey:'tasks',previousTasks:before,nextTasks:after}), /Прежние данные восстановлены/);
  assert.equal(s.getItem('tasks'), JSON.stringify(before));
});
