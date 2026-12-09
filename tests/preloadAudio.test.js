import test from 'node:test';
import assert from 'node:assert/strict';
import { preloadAudio } from '../src/composables/preloadAudio.js';

class TestAudio extends EventTarget {
  load() {}
  removeAttribute(name) { delete this[name]; }
}

function setup(sources, timeout) {
  const elements = [];
  const queue = preloadAudio(sources, () => {
    const element = new TestAudio();
    elements.push(element);
    return element;
  }, timeout);
  return { queue, elements };
}

test('background audio preloads sequentially, skips manually requested songs, and hands off the prepared element', () => {
  const { queue, elements } = setup(['/first', '/second', '/third', '/first']);
  try {
    assert.deepEqual(elements.map(element => element.src), ['/first']);
    assert.equal(elements[0].preload, 'metadata');
    assert.equal(queue.take('/second'), undefined);
    elements[0].dispatchEvent(new Event('suspend'));
    assert.deepEqual(elements.map(element => element.src), ['/first', '/third']);
    assert.equal(queue.take('/first'), elements[0]);
    assert.equal(queue.take('/first'), undefined);
    elements[1].dispatchEvent(new Event('error'));
    assert.equal(queue.take('/third'), undefined);
    assert.equal(elements[1].src, undefined);
  } finally {
    queue.dispose();
  }
  assert.equal(elements[0].src, '/first', 'cleanup does not unload an element already handed to the player');
});

test('a stalled preload times out rather than blocking the queue', async () => {
  const { queue, elements } = setup(['/stalled', '/next', '/unused'], 5);
  try {
    await new Promise(resolve => setTimeout(resolve, 6));
    assert.equal(elements[0].src, undefined);
    assert.equal(elements[1].src, '/next');
  } finally {
    queue.dispose();
  }
  assert.equal(elements[1].src, undefined);
  assert.equal(elements.length, 2);
});

test('starting the currently preloading track hands it off without holding up the queue', () => {
  const { queue, elements } = setup(['/first', '/second']);
  try {
    assert.equal(queue.take('/first'), elements[0]);
    assert.deepEqual(elements.map(element => element.src), ['/first', '/second']);
    elements[0].dispatchEvent(new Event('error'));
    assert.equal(elements[0].src, '/first');
  } finally {
    queue.dispose();
  }
});

test('taking a track with pause halts background preloading and requeues interrupted tracks until resume', () => {
  const { queue, elements } = setup(['/first', '/second', '/third']);
  try {
    assert.equal(elements.length, 1);
    assert.equal(queue.take('/third', { pause: true }), undefined);
    assert.equal(elements[0].src, undefined, 'interrupted background track is unloaded immediately');
    assert.equal(elements.length, 1, 'paused queue does not start another track');

    queue.resume();
    assert.deepEqual(elements.map(element => element.src), [undefined, '/first']);
    assert.equal(queue.take('/first', { pause: true }), elements[1]);
    assert.equal(elements.length, 2, 'handing off active track with pause does not start /second yet');

    queue.resume();
    assert.deepEqual(elements.map(element => element.src), [undefined, '/first', '/second']);
  } finally {
    queue.dispose();
  }
});

test('a slow preload that already loaded metadata is kept when the timeout expires', async () => {
  const { queue, elements } = setup(['/slow-with-meta', '/next'], 5);
  try {
    elements[0].dispatchEvent(new Event('loadedmetadata'));
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements[0].src, '/slow-with-meta');
    assert.equal(queue.take('/slow-with-meta'), elements[0]);
    assert.equal(elements[1].src, '/next');
  } finally {
    queue.dispose();
  }
});
