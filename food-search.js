const form = document.querySelector('#food-search-form');
const status = document.querySelector('#food-search-status');
const results = document.querySelector('#food-search-results');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = 'Searching USDA foods…';
  results.replaceChildren();
  try {
    const response = await fetch('/api/foods/search?q=' + encodeURIComponent(document.querySelector('#food-search-query').value.trim()), { signal: AbortSignal.timeout(12000) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Food search is unavailable.');
    status.textContent = (data.foods.length ? `${data.foods.length} results. Choose the description that matches your food and preparation.` : 'No matching records. Try another name; a missing record does not mean a food is invalid.') +
      (data.demo ? ' Demo access: 30 searches/hour, 50/day; repeated searches are cached.' : '');
    for (const food of data.foods) {
      const card = document.createElement('article');
      const link = document.createElement('a');
      link.href = food.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = food.name;
      const nutrition = document.createElement('p');
      const value = (key, unit) => food.per100g[key] === null ? 'not reported' : `${Math.round(food.per100g[key] * 10) / 10} ${unit}`;
      nutrition.textContent = `Per 100 g: Energy ${value('calories', 'kcal')} · Protein ${value('protein', 'g')} · Carbs ${value('carbs', 'g')} · Fat ${value('fat', 'g')}`;
      card.append(link, nutrition);
      results.append(card);
    }
  } catch (error) {
    status.textContent = error.name === 'TimeoutError' ? 'Food search timed out. Please try again.' : error.message;
  } finally { button.disabled = false; }
});
