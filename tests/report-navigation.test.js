const test = require('node:test');
const assert = require('node:assert/strict');
const { createReportReturn } = require('../report-navigation.js');

test('report return remembers each real origin and preserves it during repeated entry', () => {
  for (const view of ['more', 'attendance', 'requests', 'employees', 'comida']) {
    const navigation = createReportReturn();
    const invoker = { id: view };
    navigation.enter(view, invoker);
    navigation.enter('reports', { id: 'report-review' });
    assert.deepEqual(navigation.leave(), { view, invoker });
    assert.deepEqual(navigation.leave(), { view: 'attendance', invoker: null });
    navigation.enter('requests', invoker);
    assert.equal(navigation.leave().view, 'requests');
  }
});

test('report return rejects an unknown origin and discards it after direct navigation away', () => {
  const navigation = createReportReturn();
  navigation.enter('unknown', { id: 'hidden' });
  assert.deepEqual(navigation.leave(), { view: 'attendance', invoker: null });
  navigation.enter('more', { id: 'settings-reports' });
  navigation.reset();
  assert.deepEqual(navigation.leave(), { view: 'attendance', invoker: null });
});


test('report return module is registered once in the shell and precache', () => {
  const { readFileSync } = require('node:fs');
  const html = readFileSync(require.resolve('../index.html'), 'utf8');
  const sw = readFileSync(require.resolve('../sw.js'), 'utf8');
  assert.equal(html.split('<script src="./report-navigation.js"></script>').length - 1, 1);
  assert.equal(sw.split("'./report-navigation.js'").length - 1, 1);
});
