import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';
import proxy from '../netlify/functions/claude.mjs';

const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const clientSource = source.slice(source.indexOf('const CACHE_MIN_CHARS'), source.indexOf('// ── DRILL MODE'));

function client(fetch) {
  const context = createContext({ fetch, TextDecoder, setTimeout });
  runInContext(`${clientSource}\nglobalThis.client = { claude, readClaudeStream };`, context);
  return context.client;
}

function stream(events, split = 17) {
  const bytes = new TextEncoder().encode(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''));
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += split) controller.enqueue(bytes.slice(i, i + split));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}

function events(text, reason = 'end_turn') {
  return [
    { type: 'content_block_delta', delta: { type: 'text_delta', text } },
    { type: 'message_delta', delta: { stop_reason: reason } },
    { type: 'message_stop' },
  ];
}

test('stream reader handles split UTF-8 and a complete response', async () => {
  const { readClaudeStream } = client();
  assert.equal(await readClaudeStream(stream(events('日本語'), 1)), '日本語');
});

test('stream reader reports interrupted and malformed streams', async () => {
  const { readClaudeStream } = client();
  await assert.rejects(readClaudeStream(stream(events('partial').slice(0, 1))), /interrupted/);
  await assert.rejects(readClaudeStream(stream([{ type: 'message_stop' }])), /interrupted/);
  await assert.rejects(readClaudeStream(new Response('data: {bad}\n\n')), /Invalid data/);
});

test('structured requests retry a token-limited response once with a larger budget', async () => {
  const requests = [];
  const { claude } = client(async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return stream(requests.length === 1 ? events('partial', 'max_tokens') : events('{"prompts":[]}'));
  });
  const schema = { type: 'object', properties: {}, additionalProperties: false };
  assert.equal(await claude([{ role: 'user', content: 'test' }], '', 4096, null, { jsonSchema: schema }), '{"prompts":[]}');
  assert.deepEqual(requests.map(r => r.max_tokens), [4096, 8192]);
  assert.deepEqual(requests[0].output_config, { format: { type: 'json_schema', schema } });
});

test('token-limited responses do not silently return partial text', async () => {
  const { claude } = client(async () => stream(events('partial', 'max_tokens')));
  await assert.rejects(claude([{ role: 'user', content: 'test' }]), /response length limit/);
  await assert.rejects(claude([{ role: 'user', content: 'test' }], '', 4096, null, {
    jsonSchema: { type: 'object', properties: {}, additionalProperties: false },
  }), /response length limit/);
});

test('drill and compose generation request schemas and render complete batches', async () => {
  const snippets = [
    clientSource,
    source.slice(source.indexOf('const DRILL_SCHEMA'), source.indexOf('function renderDrills')),
    source.slice(source.indexOf('async function genDrills'), source.indexOf('function newSetBtnHTML')),
    source.slice(source.indexOf('const COMPOSE_SCHEMA'), source.indexOf('// Preserve in-progress text')),
  ].join('\n');
  const requests = [];
  const zone = { innerHTML: '' };
  let batchSize = 5;
  const context = createContext({
    TextDecoder, setTimeout,
    document: { getElementById: id => id === 'drillZone' || id === 'composeZone' ? zone : null },
    S: { drills: [], compose: {} },
    pickWords: () => [{ jp: '猫', rd: 'ねこ', en: 'cat', tier: 'y' }],
    paintDrills: () => {}, paintCompose: () => {},
    markSplashReady: () => {}, escHtml: text => text,
    fetch: async (_url, options) => {
      const request = JSON.parse(options.body);
      requests.push(request);
      const properties = request.output_config.format.schema.properties;
      const result = properties.drills
        ? { drills: Array.from({ length: batchSize }, (_, i) => ({
          sentence: `猫${i}`, annotated_sentence: `[[猫${i}|ねこ|cat]]`,
          target: `猫${i}`, reading: 'ねこ', meaning: `cat${i}`,
          translation: 'cat', hint: '', tier: 'y',
        })) }
        : { theme: 'Cats', theme_jp: '猫', prompts: Array.from({ length: batchSize }, () => ({
          idea: 'Describe a cat', constraint: '', hints: [{ jp: '猫', reading: 'ねこ', en: 'cat' }],
        })) };
      return stream(events(JSON.stringify(result)));
    },
  });
  runInContext(`${snippets}\nglobalThis.generate = { genDrills, genComposeBatch };`, context);
  await context.generate.genDrills();
  await context.generate.genComposeBatch();
  assert.equal(context.S.drills.length, 5);
  assert.equal(context.S.compose.prompts.length, 5);
  assert.equal(requests.length, 2);
  assert.ok(requests[0].output_config.format.schema.properties.drills);
  assert.ok(requests[1].output_config.format.schema.properties.prompts);
  batchSize = 4;
  await context.generate.genDrills();
  assert.match(zone.innerHTML, /did not return five drills/);
  await context.generate.genComposeBatch();
  assert.match(zone.innerHTML, /did not return five prompts/);
});

test('proxy forwards structured output configuration to Anthropic', async () => {
  const originalFetch = globalThis.fetch;
  let upstream;
  globalThis.fetch = async (_url, options) => {
    upstream = JSON.parse(options.body);
    return new Response('stream', { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const output_config = { format: { type: 'json_schema', schema: { type: 'object', properties: {}, additionalProperties: false } } };
    const response = await proxy(new Request('https://example.test', {
      method: 'POST',
      body: JSON.stringify({ messages: [], output_config }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(upstream.output_config, output_config);
    assert.equal(upstream.stream, true);
    assert.equal('thinking' in upstream, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('proxy forwards a thinking setting to Anthropic', async () => {
  const originalFetch = globalThis.fetch;
  let upstream;
  globalThis.fetch = async (_url, options) => {
    upstream = JSON.parse(options.body);
    return new Response('stream', { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const thinking = { type: 'between_tools' };
    await proxy(new Request('https://example.test', { method: 'POST', body: JSON.stringify({ messages: [], thinking }) }));
    assert.deepEqual(upstream.thinking, thinking);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
