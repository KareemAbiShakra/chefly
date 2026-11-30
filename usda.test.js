import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createUSDAClient } from './usda.js';
import { createCheflyServer } from './server.js';

const record = { fdcId: 123, description: 'Salicornia', dataType: 'Foundation', foodNutrients: [
  { nutrientId: 1003, unitName: 'G', value: 2.5 },
  { nutrientId: 1008, unitName: 'KCAL', value: 30 },
  { nutrientId: 1004, unitName: 'G', value: 0 }
] };

test('USDA maps per-100g nutrients, preserves missing vs zero, caches and validates queries', async () => {
  let calls = 0;
  const client = createUSDAClient({ apiKey: 'private', fetchImpl: async (url, options) => {
    calls++;
    assert.equal(new URL(url).searchParams.get('api_key'), 'private');
    assert.equal(JSON.parse(options.body).pageSize, 10);
    return Response.json({ foods: [record] });
  } });
  const foods = await client.search('salicornia');
  assert.deepEqual(foods[0].per100g, { calories: 30, protein: 2.5, carbs: null, fat: 0 });
  assert.deepEqual(await client.search(' Salicornia '), foods);
  assert.equal(calls, 1);
  await assert.rejects(client.search(''), { statusCode: 400 });
});

test('USDA failures hide credentials and quota errors apply a cooldown', async () => {
  const blocked = createUSDAClient({ fetchImpl: async () => { throw new TypeError('fetch failed', { cause: { code: 'EACCES' } }); } });
  await assert.rejects(blocked.search('rice'), /restricted network permissions/);
  const client = createUSDAClient({ fetchImpl: async () => { throw new Error('secret-key-in-url'); } });
  await assert.rejects(client.search('rice'), error => !error.message.includes('secret-key'));
  let calls = 0;
  const limited = createUSDAClient({ fetchImpl: async () => { calls++; return new Response('', { status: 429 }); } });
  await assert.rejects(limited.search('rice'), /limit reached/);
  await assert.rejects(limited.search('beans'), /limit reached/);
  assert.equal(calls, 1);
});

test('HTTP food search and validation use exact USDA matches; no-match and outages fall back to AI', async t => {
  let aiCalls = 0;
  const server = createCheflyServer({ provider: 'openai', apiKey: 'ai-test', usdaApiKey: 'usda-private',
    usdaFetchImpl: async (url, options) => {
      const query = JSON.parse(options.body).query;
      if (query === 'outage food') throw new Error('offline');
      return Response.json({ foods: query === 'no match food' ? [] : [record] });
    },
    fetchImpl: async () => { aiCalls++; return Response.json({ status: 'completed', output: [
      { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ item_0: { isFood: true, confidence: 0.9, reason: 'Test fallback' } }) }] }
    ] }); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const search = await (await fetch(base + '/api/foods/search?q=salicornia')).json();
  assert.equal(search.foods[0].per100g.calories, 30);
  assert.equal(JSON.stringify(search).includes('usda-private'), false);
  assert.equal((await fetch(base + '/api/foods/search?q=x')).status, 400);
  assert.equal((await fetch(base + '/usda.js')).status, 404);
  for (const item of ['salicornia', 'salicornia snack', 'no match food', 'outage food', 'laptop']) {
    const data = await (await fetch(base + '/api/validate-food', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [item] }) })).json();
    assert.equal(data.results[item].isFood, item !== 'laptop');
    if (item === 'salicornia') assert.equal(data.results[item].source, 'usda');
  }
  assert.equal(aiCalls, 3);
});
