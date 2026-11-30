// FoodData Central search nutrients are reported per 100 g, not per serving.
export function createUSDAClient({ apiKey = 'DEMO_KEY', fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const cache = new Map();
  let retryAt = 0;
  async function search(query) {
    if (typeof query !== 'string' || query.trim().length < 2 || query.trim().length > 80) {
      throw Object.assign(new Error('Enter a food name between 2 and 80 characters.'), { statusCode: 400 });
    }
    const name = query.trim().toLowerCase();
    const cached = cache.get(name);
    if (cached && cached.expires > Date.now()) return cached.foods;
    if (!apiKey) throw new Error('USDA food search is disabled.');
    if (Date.now() < retryAt) throw new Error('USDA search limit reached. Please try again later.');
    try {
      const response = await fetchImpl('https://api.nal.usda.gov/fdc/v1/foods/search?api_key=' + encodeURIComponent(apiKey), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ query: name, pageSize: 10, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'] })
      });
      if (response.status === 429) {
        retryAt = Date.now() + 60 * 60 * 1000;
        throw new Error('USDA search limit reached. Please try again later.');
      }
      if (!response.ok) throw new Error('USDA food search is temporarily unavailable.');
      const data = await response.json();
      if (!Array.isArray(data.foods)) throw new Error('Invalid USDA response.');
      const foods = data.foods.filter(f => Number.isInteger(f.fdcId) && typeof f.description === 'string').map(f => {
        const nutrient = (ids, unit) => {
          const n = (f.foodNutrients || []).find(n => ids.includes(n.nutrientId) && n.unitName?.toLowerCase() === unit);
          return Number.isFinite(n?.value) && n.value >= 0 ? n.value : null;
        };
        return { id: f.fdcId, name: f.description, dataType: f.dataType,
          url: `https://fdc.nal.usda.gov/food-details/${f.fdcId}/nutrients`,
          per100g: { calories: nutrient([1008, 2048, 2047], 'kcal'), protein: nutrient([1003], 'g'),
            carbs: nutrient([1005], 'g'), fat: nutrient([1004], 'g') } };
      });
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(name, { foods, expires: Date.now() + 24 * 60 * 60 * 1000 });
      return foods;
    } catch (error) {
      // Never forward fetch errors that might include the credential-bearing URL.
      if (['EACCES', 'EPERM'].includes(error.cause?.code ?? error.code)) {
        throw new Error('Chefly cannot access the internet because this server process has restricted network permissions. Restart Chefly from your own terminal or Start Chefly.cmd, then retry.');
      }
      if (Date.now() < retryAt) throw new Error('USDA search limit reached. Please try again later.');
      throw new Error('USDA food search is temporarily unavailable. Please try again later.');
    }
  }
  return { search, enabled: Boolean(apiKey), demo: apiKey === 'DEMO_KEY' };
}
