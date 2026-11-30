import { knownFoods as KNOWN_FOODS, normalizeIngredient, classifyIngredient } from './ingredients.js';
import { recipes as catalogRecipes, macroKeys, validateMacros, validateRecipe } from './recipes.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenAIClient, objectSchema } from './openai.js';
import { createOllamaClient, getOllamaStatus } from './ollama.js';
import { createUSDAClient } from './usda.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');

// Load environment variables from .env
try {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  } else if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf-8');
    for (const line of envContent.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const k = trimmed.slice(0, eqIdx).trim();
        const v = trimmed.slice(eqIdx + 1).trim();
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
} catch (e) {
  console.warn('Could not load .env file:', e.message);
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || '').trim();
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna';
const AI_PROVIDER = process.env.AI_PROVIDER || 'ollama';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3.5-4b-q4km:latest';
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const AI_TIMEOUT_MS = Math.max(1000, Math.min(600000, Number(process.env.AI_TIMEOUT_MS) || 180000));


const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error('Request payload too large'));
      }
    });
    req.on('end', () => {
      try {
        const data = body ? JSON.parse(body) : {};
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid JSON');
        resolve(data);
      } catch (err) {
        reject(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(JSON.stringify(data));
}

export function createCheflyServer({ provider = AI_PROVIDER, apiKey = OPENAI_API_KEY,
  model = provider === 'ollama' ? OLLAMA_MODEL : OPENAI_MODEL,
  baseUrl = OLLAMA_BASE_URL, fetchImpl = fetch,
  usdaApiKey = process.env.USDA_API_KEY ?? 'DEMO_KEY', usdaFetchImpl = fetch } = {}) {
  const usda = createUSDAClient({ apiKey: usdaApiKey, fetchImpl: usdaFetchImpl });
  if (!['ollama', 'openai'].includes(provider)) throw new Error('AI_PROVIDER must be ollama or openai.');
  const providerLabel = provider === 'ollama' ? 'Qwen (Ollama)' : 'OpenAI';
  const requestAI = provider === 'ollama'
    ? createOllamaClient({ model, baseUrl, fetchImpl, timeoutMs: AI_TIMEOUT_MS })
    : createOpenAIClient({ apiKey, model, fetchImpl });
  const string = { type: 'string' };
  const percentage = { type: 'integer', minimum: 0, maximum: 100 };
  const flavorScore = { type: 'number', minimum: 0, maximum: 2 };

  async function validateFoodItems(items = []) {
    const results = Object.create(null);
    const unknown = [];
    for (const item of items) {
      const local = classifyIngredient(item);
      if (local.status !== 'unknown') {
        results[item] = { isFood: local.status === 'accepted', confidence: 1, reason: local.reason };
      } else {
        let match;
        if (usda.enabled) {
          try {
            const foods = await usda.search(item);
            // A broad search hit is not enough to classify an ingredient as food.
            match = foods.find(food => food.name.toLowerCase().trim() === item.toLowerCase().trim());
          } catch { /* Keep the existing AI check on outages or quota exhaustion. */ }
        }
        if (match) results[item] = { isFood: true, confidence: 1, reason: 'Matched USDA food record.', source: 'usda', foodId: match.id };
        else unknown.push(item);
      }
    }
    if (unknown.length) {
      const properties = Object.fromEntries(unknown.map((_, i) => ['item_' + i, objectSchema({
        isFood: { type: 'boolean' }, confidence: { type: 'number', minimum: 0, maximum: 1 }, reason: string
      })]));
      const answer = await requestAI({
        name: 'food_validation',
        instructions: 'Classify each item as an ordinary edible culinary ingredient or beverage. Reject non-food, poisonous, or unsafe substances. Use the corresponding item_N key and give a brief reason.',
        input: Object.fromEntries(unknown.map((item, i) => ['item_' + i, item])),
        schema: objectSchema(properties)
      });
      unknown.forEach((item, i) => {
        const result = answer['item_' + i];
        if (!result || typeof result.isFood !== 'boolean' || !Number.isFinite(result.confidence)) {
          throw new Error(`${providerLabel} returned incomplete ingredient checks. Please try again.`);
        }
        results[item] = { ...result, isFood: result.isFood && result.confidence >= 0.65 };
      });
    }
    return results;
  }

  async function handleRecommend(pantry = [], minutes = 30, servings = 1, userRecipes = []) {
    const normalizedPantry = pantry.map(normalizeIngredient).filter(Boolean);
    const candidates = [...catalogRecipes, ...userRecipes].map(recipe => {
      const missing = recipe.ingredients.filter(item => !normalizedPantry.includes(item));
      return { ...recipe, missing, matched: recipe.ingredients.length - missing.length };
    }).filter(recipe => recipe.time <= minutes && recipe.matched > 0)
      .sort((a, b) => a.missing.length - b.missing.length || b.matched - a.matched || a.time - b.time);

    if (!normalizedPantry.length) return { success: true, source: 'local', meals: [] };
    if (!candidates.length) {
      try {
        const customRecipe = await generateCustomRecipe(normalizedPantry, minutes, servings);
        return {
          success: true, source: provider + '-custom', model,
          summary: `${providerLabel} created a recipe for your ingredients.`,
          customRecipe, meals: [customRecipe]
        };
      } catch (err) {
        return { success: true, source: 'fallback', warning: err.message, meals: [] };
      }
    }

    try {
      const topCandidates = candidates.slice(0, 6);
      const answer = await requestAI({
        name: 'meal_recommendations',
        instructions: 'Choose the most practical meal from the supplied candidates. Prefer fewer missing ingredients, good flavor, and achievable cooking time for the requested servings. Return one evaluation per candidate. Scores are estimates, not measured probabilities. Give concise cooking advice, not hidden reasoning.',
        input: { pantry: normalizedPantry, minutes, servings, candidates: topCandidates.map(recipe => ({
          id: String(recipe.id), name: recipe.name, time: recipe.time,
          ingredients: recipe.ingredients, missing: recipe.missing, description: recipe.description, baseServings: recipe.baseServings || 1
        })) },
        schema: objectSchema({
          topPickId: { type: 'string', enum: topCandidates.map(recipe => String(recipe.id)) },
          summary: string,
          evaluations: { type: 'array', items: objectSchema({
            id: { type: 'string', enum: topCandidates.map(recipe => String(recipe.id)) },
            suitability: percentage, timeFeasibility: percentage, flavorScore,
            technique: string, note: string
          }) }
        })
      });
      const evaluations = new Map(answer.evaluations.map(item => [String(item.id), item]));
      if (!topCandidates.some(recipe => String(recipe.id) === answer.topPickId) ||
          !topCandidates.every(recipe => evaluations.has(String(recipe.id)))) {
        throw new Error(`${providerLabel} returned incomplete meal recommendations. Please try again.`);
      }
      const meals = candidates.map(recipe => {
        const evaluation = evaluations.get(String(recipe.id));
        return evaluation ? { ...recipe, ai: { ...evaluation, isTopPick: String(recipe.id) === answer.topPickId } } : recipe;
      });
      meals.sort((a, b) => Number(Boolean(b.ai?.isTopPick)) - Number(Boolean(a.ai?.isTopPick)) ||
        (b.ai?.suitability ?? 0) - (a.ai?.suitability ?? 0) || a.missing.length - b.missing.length);
      const top = meals.find(recipe => recipe.ai?.isTopPick);
      return {
        success: true, source: provider, model, summary: answer.summary,
        topPickName: top.name, technique: top.ai.technique,
        timeFeasibility: top.ai.timeFeasibility, flavorScore: top.ai.flavorScore, meals
      };
    } catch (err) {
      console.warn(`${providerLabel} recommendations unavailable:`, err.message);
      return { success: true, source: 'fallback', warning: err.message, meals: candidates };
    }
  }

  async function generateCustomRecipe(pantry, minutes = 20, servings = 1) {
    if (!pantry.length) throw new Error('Add at least one ingredient first.');
    const answer = await requestAI({
      name: 'custom_recipe',
      instructions: 'Create ONE practical recipe using the pantry plus oil, salt, pepper and water only. Use safe ingredient-specific cooking steps. Respect total time including preparation for desiredServings. Each component must pair ONE ingredient name with its amount for ONE serving; amount contains quantity and unit only. Estimate macros for ONE serving including cooking oil, with calories in kcal and protein, carbs and fat in grams. The UI scales amounts. Steps must avoid fixed quantities. Give at most 12 components and 3–8 short, distinct steps. Keep description, technique, and note to one sentence each. If no safe feasible dish is possible, set feasible false and explain in note; fill remaining fields with empty strings/arrays or valid numbers. Scores are estimates.',
      input: { pantry, minutes, desiredServings: servings, amountsForServings: 1 },
      schema: objectSchema({
        macros: objectSchema(Object.fromEntries(macroKeys.map(key => [key, { type: 'number', minimum: 0 }]))),
        feasible: { type: 'boolean' }, name: { type: 'string', maxLength: 100 },
        time: { type: 'integer', minimum: 1, maximum: minutes },
        components: { type: 'array', maxItems: 12, items: objectSchema({
          ingredient: { type: 'string', maxLength: 80 }, amount: { type: 'string', maxLength: 100 }
        }) },
        description: { type: 'string', maxLength: 220 },
        steps: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 220 } },
        technique: { type: 'string', maxLength: 120 }, note: { type: 'string', maxLength: 200 }, timeFeasibility: percentage, flavorScore
      })
    });
    if (!answer.feasible) throw new Error(answer.note || 'No practical recipe fits these ingredients and time.');
    if (!answer.name || !answer.components?.length || answer.components.some(item => !item.ingredient?.trim() || !item.amount?.trim()) ||
        !answer.steps?.length || !Number.isInteger(answer.time) || answer.time < 1 || answer.time > minutes) {
      throw new Error(`${providerLabel} returned an incomplete recipe. Please try again.`);
    }
    const ingredients = answer.components.map(item => item.ingredient.trim());
    const amounts = answer.components.map(item => `${item.amount.trim()} ${item.ingredient.trim()}`);
    const available = new Set([...pantry.map(item => item.toLowerCase()), 'oil', 'salt', 'pepper', 'water']);
    const missing = ingredients.filter(item => !available.has(item.toLowerCase()));
    return {
      id: 999, name: answer.name, time: answer.time, ingredients,
      amounts, macros: validateMacros(answer.macros), description: answer.description, steps: answer.steps,
      missing, matched: ingredients.length - missing.length,
      baseServings: 1, isCustomAi: true,
      ai: { isTopPick: true, timeFeasibility: answer.timeFeasibility,
        flavorScore: answer.flavorScore, technique: answer.technique, note: answer.note }
    };
  }

  function ingredientList(value, name) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 50 || value.some(item => typeof item !== 'string' || !item.trim() || item.length > 100)) {
      const error = new Error(name + ' must contain up to 50 ingredient names, each 1–100 characters long.');
      error.statusCode = 400;
      throw error;
    }
    return [...new Set(value.map(item => item.trim()))];
  }

  function boundedNumber(value, fallback, min, max, name) {
    const number = value === undefined ? fallback : Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      const error = new Error(name + ' must be a whole number between ' + min + ' and ' + max + '.');
      error.statusCode = 400;
      throw error;
    }
    return number;
  }

  // HTTP Server
  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || HOST}`);
    const pathname = parsedUrl.pathname;

    // Handle CORS Preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
      });
      return res.end();
    }

    // API Route: Health Status
    if (req.method === 'GET' && pathname === '/api/status') {
      const aiStatus = provider === 'ollama'
        ? await getOllamaStatus({ model, baseUrl, fetchImpl })
        : { aiReady: Boolean(apiKey), connected: null, message: apiKey ? 'OpenAI API key configured.' : 'OpenAI API key is not configured.' };
      return sendJson(res, 200, {
        status: 'ok',
        service: 'Chefly AI Backend',
        provider: providerLabel,
        providerId: provider,
        model,
        ...aiStatus,
        local: provider === 'ollama',
        requestTimeoutMs: AI_TIMEOUT_MS,
        keyConfigured: Boolean(apiKey),
        knownFoodsCount: KNOWN_FOODS.size,
        foodDatabase: { provider: 'USDA FoodData Central', enabled: usda.enabled, demo: usda.demo },
        timestamp: new Date().toISOString()
      });
    }

    if (req.method === 'GET' && pathname === '/api/foods/search') {
      try {
        const foods = await usda.search(parsedUrl.searchParams.get('q'));
        return sendJson(res, 200, { success: true, source: 'USDA FoodData Central', demo: usda.demo, foods });
      } catch (error) {
        return sendJson(res, error.statusCode || 503, { success: false, error: error.message });
      }
    }

    // API Route: Smart Food Verification
    if (req.method === 'POST' && pathname === '/api/validate-food') {
      try {
        const data = await parseJsonBody(req);
        const items = ingredientList(data.items, 'items');
        const results = await validateFoodItems(items);
        return sendJson(res, 200, {
          success: true,
          results
        });
      } catch (err) {
        console.error('Error in /api/validate-food:', err);
        return sendJson(res, err.statusCode || 503, {
          success: false,
          error: err.message || 'Internal server error'
        });
      }
    }

    // API Route: Meal Recommendations
    if (req.method === 'POST' && pathname === '/api/recommend') {
      try {
        const data = await parseJsonBody(req);
        const pantry = ingredientList(data.pantry, 'pantry');
        const minutes = boundedNumber(data.minutes, 30, 1, 120, 'minutes');
        const servings = boundedNumber(data.servings, 1, 1, 12, 'servings');

        const supplied = data.userRecipes ?? [];
        let userRecipes;
        try {
          if (!Array.isArray(supplied) || supplied.length > 100) throw new Error('Send up to 100 saved recipes.');
          const ids = new Set();
          userRecipes = supplied.map(recipe => {
            if (!recipe || typeof recipe.id !== 'string' || !/^user-[a-z0-9-]+$/.test(recipe.id) || ids.has(recipe.id)) throw new Error('Invalid saved recipe ID.');
            ids.add(recipe.id);
            return { ...validateRecipe(recipe), id: recipe.id };
          });
        } catch (err) {
          err.statusCode = 400;
          throw err;
        }
        const result = await handleRecommend(pantry, minutes, servings, userRecipes);
        return sendJson(res, 200, result);
      } catch (err) {
        console.error('Error in /api/recommend:', err);
        return sendJson(res, err.statusCode || 503, {
          success: false,
          error: err.message || 'Internal server error'
        });
      }
    }

    // API Route: Custom Recipe Formulation
    if (req.method === 'POST' && pathname === '/api/custom-recipe') {
      try {
        const data = await parseJsonBody(req);
        const pantry = ingredientList(data.pantry, 'pantry');
        const minutes = boundedNumber(data.minutes, 20, 1, 120, 'minutes');
        const servings = boundedNumber(data.servings, 1, 1, 12, 'servings');

        const recipe = await generateCustomRecipe(pantry, minutes, servings);
        return sendJson(res, 200, {
          success: true,
          recipe
        });
      } catch (err) {
        console.error('Error in /api/custom-recipe:', err);
        return sendJson(res, err.statusCode || 503, {
          success: false,
          error: err.message || 'Internal server error'
        });
      }
    }

    // Static File Serving
    if (req.method === 'GET') {
      const publicFiles = new Set(['/index.html', '/app.js', '/food-search.js', '/ingredients.js', '/recipes.js', '/style.css', '/logo.svg', '/pasta.jpg']);
      const filePath = pathname === '/' ? '/index.html' : pathname;
      if (!publicFiles.has(filePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('Not Found');
      }
      const absolutePath = path.join(__dirname, filePath);

      fs.stat(absolutePath, (err, stats) => {
        if (err || !stats.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Not Found');
        }

        const ext = path.extname(absolutePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';

        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache',
          'Access-Control-Allow-Origin': '*'
        });
        fs.createReadStream(absolutePath).pipe(res);
      });
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createCheflyServer();
  server.listen(PORT, HOST, () => {
    console.log(`Chefly running on http://${HOST}:${PORT}`);
    console.log(`AI provider: ${AI_PROVIDER} | Model: ${AI_PROVIDER === 'ollama' ? OLLAMA_MODEL : OPENAI_MODEL}`);
    console.log(AI_PROVIDER === 'ollama' ? `Local API: ${OLLAMA_BASE_URL} (no API key required)` : OPENAI_API_KEY ? 'OpenAI API key configured.' : 'Add OPENAI_API_KEY to .env to enable OpenAI.');
  });
}
