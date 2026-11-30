import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as ingredientHelpers from './ingredients.js';
import * as recipeHelpers from './recipes.js';
import { createCheflyServer } from './server.js';
import { createOpenAIClient, objectSchema } from './openai.js';
import { createOllamaClient, getOllamaStatus } from './ollama.js';

const completed = value => Response.json({
  status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }]
});

async function serve(t, options = {}) {
  const server = createCheflyServer({ provider: 'openai', apiKey: 'test-key-private', model: 'test-model', usdaApiKey: '', ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    get: route => fetch(url + route),
    post: (route, body) => fetch(url + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
  };
}

test('status identifies OpenAI without revealing credentials; private files are blocked', async t => {
  const app = await serve(t);
  const status = await (await app.get('/api/status')).json();
  assert.equal(status.provider, 'OpenAI');
  assert.equal(status.model, 'test-model');
  assert.equal(status.keyConfigured, true);
  assert.equal('keyHint' in status, false);
  assert.equal(JSON.stringify(status).includes('test-key-private'), false);
  for (const route of ['/.env', '/server.js', '/openai.js', '/backend.test.js', '/package.json', '/%2eenv']) {
    assert.equal((await app.get(route)).status, 404, route);
  }
  for (const route of ['/', '/app.js', '/style.css', '/logo.svg', '/pasta.jpg']) {
    assert.equal((await app.get(route)).status, 200, route);
  }
});

test('ingredient validation sends unfamiliar foods to OpenAI and preserves local checks', async t => {
  const app = await serve(t, { fetchImpl: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer test-key-private');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'test-model');
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.deepEqual(JSON.parse(body.input), { item_0: 'yuzu kosho' });
    return completed({
      item_0: { isFood: true, confidence: 0.99, reason: 'Japanese citrus condiment' }
    });
  } });
  const response = await app.post('/api/validate-food', { items: ['egg', 'yuzu kosho', 'laptop'] });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.equal(results.egg.isFood, true);
  assert.equal(results['yuzu kosho'].isFood, true);
  assert.equal(results.laptop.isFood, false);
});

test('recommendations rank the OpenAI top pick and expose the new AI metadata', async t => {
  const app = await serve(t, { fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    const input = JSON.parse(body.input);
    assert.equal(input.servings, 4);
    const choice = input.candidates.at(-1).id;
    return completed({
      topPickId: choice, summary: 'Choose a quick egg dish.',
      evaluations: input.candidates.map(recipe => ({
        id: recipe.id, suitability: recipe.id === choice ? 95 : 50,
        timeFeasibility: 85, flavorScore: 1.5, technique: 'Gentle skillet cooking', note: 'Cook eggs until set.'
      }))
    });
  } });
  const data = await (await app.post('/api/recommend', { pantry: ['egg', 'tomato'], minutes: 30, servings: 4 })).json();
  assert.equal(data.source, 'openai');
  assert.equal(data.model, 'test-model');
  assert.equal(data.meals[0].ai.isTopPick, true);
  assert.equal(data.meals[0].name, data.topPickName);
  assert.equal(data.meals.filter(meal => meal.ai?.isTopPick).length, 1);
  assert.ok(data.meals.every(meal => meal.time <= 30));
  assert.ok(data.meals.every(meal => !('jev' in meal)));
});

const customRecipe = {
  macros: { calories: 192, protein: 19, carbs: 11, fat: 9 },
  feasible: true, name: 'Warm tofu and carrot skillet', time: 15,
  ingredients: ['tofu', 'carrot'], amounts: ['150 g tofu', '1 carrot'],
  description: 'A simple vegetable and tofu skillet.',
  steps: ['Slice the tofu and carrot.', 'Cook the carrot until tender, then heat the tofu through.'],
  technique: 'Skillet sauté', note: 'Slice carrots thinly.', timeFeasibility: 90, flavorScore: 1.5
};
const { ingredients: fixtureIngredients, amounts: fixtureAmounts, ...customFields } = customRecipe;
const customAnswer = { ...customFields, components: fixtureIngredients.map((ingredient, index) => ({
  ingredient, amount: fixtureAmounts[index].slice(0, -(ingredient.length + 1))
})) };

test('custom recipes have real generated instructions and one-serving amounts for UI scaling', async t => {
  const app = await serve(t, { fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.text.format.name, 'custom_recipe');
    const input = JSON.parse(body.input);
    assert.equal(input.desiredServings, 4);
    assert.equal(input.amountsForServings, 1);
    return completed(customAnswer);
  } });
  for (const route of ['/api/custom-recipe', '/api/recommend']) {
    const response = await app.post(route, { pantry: ['tofu', 'carrot'], minutes: 20, servings: 4 });
    assert.equal(response.status, 200);
    const data = await response.json();
    const recipe = data.recipe || data.customRecipe;
    assert.deepEqual(recipe.macros, customRecipe.macros);
    assert.deepEqual(recipe.steps, customRecipe.steps);
    assert.deepEqual(recipe.amounts, ['150 g tofu', '1 carrot']);
    assert.equal(recipe.baseServings, 1);
    assert.equal(recipe.isCustomAi, true);
    assert.deepEqual(recipe.missing, []);
    assert.equal(recipe.matched, 2);
  }
});

test('missing keys retain local meals and report AI setup honestly', async t => {
  const app = await serve(t, { apiKey: '', fetchImpl: () => assert.fail('No upstream request without a key') });
  assert.equal((await (await app.get('/api/status')).json()).keyConfigured, false);
  const data = await (await app.post('/api/recommend', { pantry: ['egg'] })).json();
  assert.equal(data.source, 'fallback');
  assert.match(data.warning, /OPENAI_API_KEY/);
  assert.ok(data.meals.length > 0);
  assert.ok(data.meals.every(meal => !meal.ai));
  assert.equal((await app.post('/api/custom-recipe', { pantry: ['egg'] })).status, 503);
});

test('bad input is rejected before any upstream request', async t => {
  const app = await serve(t, { fetchImpl: () => assert.fail('Invalid input must remain local') });
  for (const body of [null, [], { pantry: [null] }, { pantry: 'egg' }, { servings: 0 }, { minutes: -5 }]) {
    assert.equal((await app.post('/api/recommend', body)).status, 400);
  }
});

test('OpenAI errors and partial/refused data cannot masquerade as successful recipes', async t => {
  for (const response of [
    new Response('sensitive upstream error', { status: 401 }),
    new Response('sensitive upstream error', { status: 429 }),
    Response.json({ status: 'incomplete', output: [] }),
    Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] }),
    Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{broken' }] }] })
  ]) {
    const request = createOpenAIClient({ apiKey: 'test-key-private', model: 'test-model', fetchImpl: async () => response });
    await assert.rejects(request({ name: 'test', instructions: '', input: {}, schema: objectSchema({}) }), err => {
      assert.doesNotMatch(err.message, /sensitive|test-key-private/);
      return true;
    });
  }
  const app = await serve(t, { fetchImpl: async () => completed({ ...customAnswer, components: [] }) });
  const response = await app.post('/api/custom-recipe', { pantry: ['tofu'], minutes: 20 });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).success, false);
});

function browserContext(keyConfigured, storage) {
  const savedValues = new Map();
  storage ??= { getItem: key => savedValues.get(key) || null, setItem: (key, value) => savedValues.set(key, value) };
  const elements = new Map();
  const element = selector => {
    if (!elements.has(selector)) elements.set(selector, {
      value: selector === '#time' ? '30' : '', style: {}, dataset: {}, hidden: false,
      textContent: '', innerHTML: '', listeners: {}, addEventListener(name, handler) { this.listeners[name] = handler; }, setAttribute() {},
      showModal() {}, close() {}, focus() {}, classList: { toggle() {} }
    });
    return elements.get(selector);
  };
  const context = vm.createContext({
    document: { documentElement: { hasAttribute: () => false }, querySelector: element, querySelectorAll: () => [] },
    console, AbortSignal, crypto, localStorage: storage,
    ...ingredientHelpers, normalize: ingredientHelpers.normalizeIngredient,
    ...recipeHelpers,
    fetch: async () => Response.json({ aiReady: keyConfigured, provider: 'OpenAI', model: 'test-model' })
  });
  vm.runInContext(readFileSync(new URL('./app.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, ''), context);
  return { context, element, storage };
}

test('browser status follows key configuration and custom amounts scale exactly once', async () => {
  for (const configured of [false, true]) {
    const { context, element } = browserContext(configured);
    await vm.runInContext('checkBackend()', context);
    assert.equal(element('#custom-ai-btn').style.display, configured ? 'flex' : 'none');
    assert.match(element('#backend-status-text').textContent, configured ? /OpenAI Ready/ : /Local Mode/);
  }
  const { context, element } = browserContext(true);
  context.recipeFixture = { ...customRecipe, baseServings: 1, missing: [], matched: 2, ai: { note: '<unsafe>', technique: 'Sauté', timeFeasibility: 0 } };
  vm.runInContext('currentServings = 4; draw([recipeFixture]); openRecipeDialog(recipeFixture)', context);
  assert.match(element('#cards').innerHTML, /Warm tofu and carrot skillet/);
  assert.match(element('#recipe-content').innerHTML, /600 g tofu/);
  assert.match(element('#recipe-content').innerHTML, /4 carrot/);
  assert.match(element('#recipe-content').innerHTML, /&lt;unsafe&gt;/);
  assert.match(element('#recipe-content').innerHTML, /0%/);
});

const personalRecipe = {
  name: 'Lemon rice from home', time: 20, baseServings: 2,
  ingredients: ['rice', 'lemon'], amounts: ['200 g rice', '1 lemon'],
  description: 'A family favorite.', steps: ['Cook the rice.', 'Fold in lemon juice.']
};

test('personal recipes save, survive reload, match the pantry, edit, scale, and delete', async () => {
  const { context, element, storage } = browserContext(false);
  context.draft = personalRecipe;
  const saved = await vm.runInContext('saveUserRecipe(draft)', context);
  assert.match(saved.id, /^user-/);
  vm.runInContext("pantry = ['rice', 'lemon']; searched = true; showCollection('mine')", context);
  assert.match(element('#cards').innerHTML, /YOUR RECIPE/);
  assert.match(element('#cards').innerHTML, /Lemon rice from home/);
  assert.equal(vm.runInContext('getMatches().some(recipe => recipe.id === userRecipes[0].id)', context), true);
  vm.runInContext('currentServings = 4; openRecipeDialog(userRecipes[0])', context);
  assert.match(element('#recipe-content').innerHTML, /400 g rice/);
  assert.match(element('#recipe-content').innerHTML, /2 lemon/);
  vm.runInContext('openRecipeEditor(userRecipes[0])', context);
  assert.match(element('#recipe-ingredient-rows').innerHTML, /value="200 g"/);
  const restored = browserContext(false, storage);
  assert.equal(vm.runInContext('userRecipes.length', restored.context), 1);
  context.draft = { ...personalRecipe, name: 'Updated lemon rice' };
  await vm.runInContext('saveUserRecipe(draft, userRecipes[0].id)', context);
  assert.equal(recipeHelpers.loadRecipes(storage)[0].name, 'Updated lemon rice');
  vm.runInContext('deleteUserRecipe(userRecipes[0].id)', context);
  assert.equal(recipeHelpers.loadRecipes(storage).length, 0);
  assert.match(element('#cards').innerHTML, /Your recipe book starts here/);
});

test('smart ingredient search supports quantities, typos, compounds, off-list foods and non-food filtering', async () => {
  assert.equal(ingredientHelpers.normalizeIngredient('200g tomatoes'), 'tomato');
  assert.ok(ingredientHelpers.suggestIngredients('tomat').includes('tomato'));
  assert.ok(ingredientHelpers.suggestIngredients('chikcen').includes('chicken'));
  for (const name of ['harissa', 'saffron rice', 'roasted carrot', 'glass noodles', 'rice paper', 'chicken broth', 'vegetable broth', 'beef broth']) {
    assert.equal(ingredientHelpers.classifyIngredient(name).status, 'accepted', name);
  }
  for (const name of ['laptop', 'bleach', 'plastic rice', '<script>', '12345']) {
    assert.equal(ingredientHelpers.classifyIngredient(name).status, 'rejected', name);
  }
  assert.equal(ingredientHelpers.classifyIngredient('豆腐').status, 'unknown');
  assert.equal(ingredientHelpers.classifyIngredient('constructor').status, 'unknown');
  assert.equal(ingredientHelpers.classifyIngredient('__proto__').status, 'rejected');
  const { context, element } = browserContext(false);
  assert.equal(await vm.runInContext("addIngredients('harissa and 200g tomatoes')", context), true);
  assert.equal(vm.runInContext("pantry.includes('harissa') && pantry.includes('tomato')", context), true);
  assert.equal(await vm.runInContext("addIngredients('laptop')", context), false);
  assert.match(element('#food-error').textContent, /not an edible/);
  assert.equal(await vm.runInContext("addIngredients('yuzu kosho')", context), false);
  assert.match(element('#food-error').textContent, /AI food check/);
  context.fetch = async () => Response.json({ success: true, results: { 'yuzu kosho': { isFood: true } } });
  vm.runInContext('backendActive = true', context);
  assert.equal(await vm.runInContext("addIngredients('yuzu kosho')", context), true);
  assert.equal(vm.runInContext("pantry.includes('yuzu kosho')", context), true);
});

test('invalid recipe ingredients and storage errors leave the collection unchanged', async () => {
  const { context, storage } = browserContext(false);
  context.draft = { ...personalRecipe, ingredients: ['bleach', 'lemon'] };
  await assert.rejects(vm.runInContext('saveUserRecipe(draft)', context), /not an edible/);
  context.draft = personalRecipe;
  storage.setItem = () => { throw new Error('Storage quota exceeded'); };
  await assert.rejects(vm.runInContext('saveUserRecipe(draft)', context), /could not be saved/);
  assert.equal(vm.runInContext('userRecipes.length', context), 0);
  assert.equal(storage.getItem(recipeHelpers.RECIPE_STORAGE_KEY), null);
});

test('backend includes validated personal recipes in local matching and OpenAI ranking', async t => {
  const recipe = { ...personalRecipe, id: 'user-example' };
  const offline = await serve(t, { apiKey: '' });
  const data = await (await offline.post('/api/recommend', { pantry: ['rice', 'lemon'], minutes: 30, userRecipes: [recipe] })).json();
  assert.ok(data.meals.some(meal => meal.id === 'user-example' && meal.isUserRecipe));
  assert.equal(data.meals.find(meal => meal.id === 'user-example').baseServings, 2);
  assert.equal((await offline.post('/api/recommend', { userRecipes: [{ ...recipe, ingredients: ['bleach', 'lemon'] }] })).status, 400);
  const online = await serve(t, { fetchImpl: async (_url, options) => {
    const input = JSON.parse(JSON.parse(options.body).input);
    assert.ok(input.candidates.some(item => item.id === 'user-example'));
    return completed({ topPickId: 'user-example', summary: 'Try your own recipe.', evaluations: input.candidates.map(item => ({
      id: item.id, suitability: 90, timeFeasibility: 90, flavorScore: 1.5, technique: 'Simmer', note: 'Keep the lid on.'
    })) });
  } });
  const ranked = await (await online.post('/api/recommend', { pantry: ['rice', 'lemon'], userRecipes: [recipe] })).json();
  assert.equal(ranked.source, 'openai');
  assert.equal(ranked.meals[0].id, 'user-example');
});

const localCompleted = value => Response.json({ done: true, done_reason: 'stop', message: { content: JSON.stringify(value) } });

test('local Qwen uses the Ollama chat API for all cooking tasks without cloud credentials', async t => {
  const calls = [];
  const app = await serve(t, { provider: 'ollama', apiKey: '', model: 'local-qwen', baseUrl: 'http://127.0.0.1:11434',
    fetchImpl: async (url, options) => {
      calls.push(url);
      assert.ok(url.startsWith('http://127.0.0.1:11434/api/'));
      if (url.endsWith('/tags')) return Response.json({ models: [{ name: 'local-qwen:latest' }] });
      assert.equal(options.headers.Authorization, undefined);
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'local-qwen');
      assert.equal(body.stream, false);
      assert.equal(body.think, false);
      assert.equal(body.format.type, 'object');
      const input = JSON.parse(body.messages[1].content).data;
      if (input.item_0) return localCompleted({ item_0: { isFood: true, confidence: 0.95, reason: 'A culinary condiment.' } });
      if (input.candidates) return localCompleted({
        topPickId: input.candidates[0].id, summary: 'A practical meal.', evaluations: input.candidates.map(item => ({
          id: item.id, suitability: 90, timeFeasibility: 90, flavorScore: 1.5, technique: 'Simmer', note: 'Cook gently.'
        }))
      });
      return localCompleted(customAnswer);
    }
  });
  const status = await (await app.get('/api/status')).json();
  assert.equal(status.providerId, 'ollama');
  assert.equal(status.aiReady, true);
  assert.equal(status.local, true);
  assert.equal(status.keyConfigured, false);
  const food = await (await app.post('/api/validate-food', { items: ['yuzu kosho'] })).json();
  assert.equal(food.results['yuzu kosho'].isFood, true);
  const meals = await (await app.post('/api/recommend', { pantry: ['egg'], minutes: 20 })).json();
  assert.equal(meals.source, 'ollama');
  assert.equal(meals.meals[0].ai.isTopPick, true);
  const custom = await (await app.post('/api/custom-recipe', { pantry: ['tofu', 'carrot'], minutes: 20 })).json();
  assert.equal(custom.success, true);
  assert.equal(custom.recipe.name, customRecipe.name);
  assert.equal(calls.filter(url => url.endsWith('/chat')).length, 3);
});

test('local AI status distinguishes an installed model, missing model and stopped Ollama', async () => {
  const options = { model: 'qwen-local', baseUrl: 'http://127.0.0.1:11434' };
  const missing = await getOllamaStatus({ ...options, fetchImpl: async () => Response.json({ models: [] }) });
  assert.equal(missing.aiReady, false);
  assert.equal(missing.connected, true);
  assert.match(missing.message, /not installed/);
  const stopped = await getOllamaStatus({ ...options, fetchImpl: async () => { throw new Error('Connection refused'); } });
  assert.equal(stopped.aiReady, false);
  assert.equal(stopped.connected, false);
  const { context, element } = browserContext(false);
  context.fetch = async () => Response.json({ aiReady: true, keyConfigured: false, provider: 'Qwen (Ollama)', model: 'qwen-local' });
  await vm.runInContext('checkBackend()', context);
  assert.match(element('#backend-status-text').textContent, /Qwen \(Ollama\) Ready/);
  assert.equal(element('#custom-ai-btn').style.display, 'flex');
});

test('local model rejects truncated, malformed or out-of-contract results and has useful connection errors', async () => {
  const schema = objectSchema({ isFood: { type: 'boolean' }, confidence: { type: 'number', minimum: 0, maximum: 1 } });
  for (const response of [
    Response.json({ done: false, message: { content: '{}' } }),
    Response.json({ done: true, done_reason: 'length', message: { content: '{}' } }),
    Response.json({ done: true, message: { content: 'not JSON' } }),
    localCompleted({ isFood: 'yes', confidence: 0.8 }),
    localCompleted({ isFood: true, confidence: 99 }),
    localCompleted({ isFood: true }),
    new Response('private diagnostic details', { status: 404 })
  ]) {
    const request = createOllamaClient({ model: 'local-qwen', fetchImpl: async () => response });
    await assert.rejects(request({ name: 'food_validation', instructions: '', input: {}, schema }), error => {
      assert.doesNotMatch(error.message, /private diagnostic/); return true;
    });
  }
  const request = createOllamaClient({ model: 'local-qwen', fetchImpl: async () => { throw new Error('Connection refused'); } });
  await assert.rejects(request({ name: 'food_validation', instructions: '', input: {}, schema }), /Start Ollama/);
});

test('nutrition covers every catalog meal and personal estimates use original servings', () => {
  for (const recipe of recipeHelpers.recipes) {
    assert.deepEqual(recipeHelpers.validateMacros(recipe.macros), recipe.macros);
  }
  const draft = { ...personalRecipe, ingredients: ['egg'], amounts: ['4 eggs'], baseServings: 2 };
  assert.equal(recipeHelpers.estimatePersonalMacros(draft).calories, 143);
  assert.equal(recipeHelpers.estimatePersonalMacros({ ...draft, amounts: ['2 cups egg'] }), null);
  assert.deepEqual(recipeHelpers.validateRecipe({ ...draft, macros: customRecipe.macros }).macros, customRecipe.macros);
  assert.throws(() => recipeHelpers.validateRecipe({ ...draft, macros: { protein: 3 } }));
  const { context, element } = browserContext(false);
  vm.runInContext('currentServings = 4; openRecipeDialog(recipes[16])', context);
  assert.match(element('#recipe-content').innerHTML, /Estimated per serving.*184 kcal/);
});
