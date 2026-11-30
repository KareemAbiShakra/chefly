import { knownFoods, normalizeIngredient as normalize, classifyIngredient, suggestIngredients } from './ingredients.js';
import { recipes, macroKeys, estimatePersonalMacros, loadRecipes, storeRecipes, validateRecipe } from './recipes.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pantry = [], searched = false, hasChanges = false;
const browserOnly = document.documentElement.hasAttribute('data-browser-only');
let backendActive = false;
let aiRequestTimeoutMs = 185000;
let currentDisplayedItems = [];
let currentServings = 1;
let currentSearchQuery = '';
let currentDialogRecipe = null;
let currentDialogServings = 1;
let collection = 'suggested';
let editingRecipeId = null;
let ingredientRowCount = 0;
let userRecipes = [];
let recipeStorageError = false;
try {
  userRecipes = loadRecipes(localStorage);
} catch {
  recipeStorageError = true;
  $('#recipe-notice').textContent = 'Your saved recipes could not be loaded. Browser storage may be unavailable or damaged; existing data has been kept.';
  $('#recipe-notice').hidden = false;
}

const customRecipesMap = new Map();

const foods = new Set(knownFoods);
userRecipes.flatMap(recipe => recipe.ingredients).forEach(ingredient => foods.add(ingredient));

function updateFoodOptionsDatalist() {
  const foodOptions = [...foods].sort();
  $('#food-options').innerHTML = foodOptions.map(f => `<option value="${esc(f)}"></option>`).join('');
}
updateFoodOptionsDatalist();

function showIngredientSuggestions(value) {
  const input = value.split(/[,;\n]|\s+(?:and|&)\s+/i).at(-1).trim();
  const container = $('#ingredient-suggestions');
  const suggestions = suggestIngredients(input, foods);
  container.hidden = !input;
  if (!input) return;
  const result = classifyIngredient(input, foods);
  container.innerHTML = `<span class="food-help">${result.status === 'rejected' ? esc(result.reason) : result.status === 'unknown' ? 'Try a suggestion, or add this name for a food check.' : 'Ingredient suggestions'}</span>
    <div>${suggestions.map(name => `<button type="button" data-suggest="${esc(name)}">${esc(name)}</button>`).join('')}</div>`;
}

async function verifyIngredientNames(names) {
  const values = [...new Set(names)];
  const unknown = [];
  for (const name of values) {
    const result = classifyIngredient(name, foods);
    if (result.status === 'rejected') throw new Error(`“${name}”: ${result.reason}`);
    if (result.status === 'unknown') unknown.push(name);
  }
  if (unknown.length) {
    if (browserOnly) throw new Error('Choose a recognized ingredient from the suggestions.');
    const response = await fetch('/api/validate-food', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(aiRequestTimeoutMs), body: JSON.stringify({ items: unknown })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'The AI food check is unavailable. Please try again.');
    const rejected = unknown.filter(name => !data.results?.[name]?.isFood);
    if (rejected.length) throw new Error(`“${rejected.join(', ')}” could not be verified as food. Use a specific edible ingredient name.`);
  }
  values.forEach(name => foods.add(name));
  updateFoodOptionsDatalist();
  return values;
}

function withPantry(recipe) {
  const missing = recipe.ingredients.filter(name => !pantry.includes(name));
  return { ...recipe, missing, matched: recipe.ingredients.length - missing.length };
}

function showCollection(value = collection) {
  collection = value;
  $('#show-suggestions').classList.toggle('active', value === 'suggested');
  $('#show-suggestions').setAttribute('aria-pressed', String(value === 'suggested'));
  $('#show-my-recipes').classList.toggle('active', value === 'mine');
  $('#show-my-recipes').setAttribute('aria-pressed', String(value === 'mine'));
  $('#my-recipes-count').textContent = userRecipes.length;
  $('#ai-insight-banner').hidden = true;
  const items = value === 'mine' ? userRecipes.map(withPantry) : searched ? getMatches() : [...recipes, ...userRecipes].map(withPantry);
  $('#results-title').textContent = value === 'mine' ? 'Recipes from your kitchen' : searched ? 'Made for your kitchen' : 'A little kitchen inspiration';
  $('#result-info').textContent = value === 'mine' ? 'Your collection, saved in this browser. Search, cook, or add a new favorite.' : searched ? 'Recipes matching your pantry and cooking time.' : 'Explore recipes or add your ingredients to find a meal.';
  $('#result-count').textContent = items.length + ' recipe' + (items.length === 1 ? '' : 's');
  draw(items);
}

function recipeIngredientRow(name = '', amount = '') {
  const rowId = ++ingredientRowCount;
  return `<div class="ingredient-row">
    <div><label class="sr-only" for="row-food-${rowId}">Ingredient name</label><input id="row-food-${rowId}" class="recipe-ingredient-name" list="food-options" required maxlength="100" placeholder="Ingredient, e.g. rice" value="${esc(name)}"></div>
    <div><label class="sr-only" for="row-amount-${rowId}">Amount for original servings</label><input id="row-amount-${rowId}" class="recipe-ingredient-amount" required maxlength="80" placeholder="Amount, e.g. 200 g" value="${esc(amount)}"></div>
    <button type="button" class="remove-ingredient" aria-label="Remove ingredient">&times;</button>
  </div>`;
}

function openRecipeEditor(recipe = null) {
  editingRecipeId = recipe?.id || null;
  $('#editor-title').textContent = recipe ? 'Edit your recipe' : 'Add your recipe';
  $('#recipe-name').value = recipe?.name || '';
  $('#recipe-time').value = recipe?.time || 30;
  for (const key of macroKeys) $('#recipe-' + key).value = recipe?.macros?.[key] ?? '';
  $('#recipe-servings').value = recipe?.baseServings || 2;
  $('#recipe-description').value = recipe?.description || '';
  $('#recipe-steps').value = recipe?.steps.join('\n') || '';
  $('#recipe-form-error').hidden = true;
  $('#recipe-ingredient-rows').innerHTML = recipe
    ? recipe.ingredients.map((name, index) => {
      const amount = recipe.amounts[index];
      return recipeIngredientRow(name, amount.endsWith(' ' + name) ? amount.slice(0, -(name.length + 1)) : amount);
    }).join('')
    : recipeIngredientRow();
  $('#recipe-editor').showModal();
  $('#recipe-name').focus();
}

async function saveUserRecipe(draft, id = editingRecipeId) {
  if (recipeStorageError) throw new Error('Browser recipe storage is unavailable. Existing saved data has been kept.');
  const recipe = { ...validateRecipe(draft), id: id || 'user-' + crypto.randomUUID() };
  if (id && !userRecipes.some(item => item.id === id)) throw new Error('This recipe no longer exists.');
  if (!id && userRecipes.length >= 100) throw new Error('You can save up to 100 recipes.');
  await verifyIngredientNames(recipe.ingredients);
  const next = id ? userRecipes.map(item => item.id === id ? recipe : item) : [...userRecipes, recipe];
  try { storeRecipes(localStorage, next); } catch { throw new Error('The recipe could not be saved. Browser storage may be full or disabled.'); }
  userRecipes = next;
  return recipe;
}

function deleteUserRecipe(id) {
  const next = userRecipes.filter(recipe => recipe.id !== id);
  try { storeRecipes(localStorage, next); } catch {
    $('#recipe-notice').textContent = 'Could not delete this recipe from browser storage. Please try again.';
    $('#recipe-notice').hidden = false;
    return;
  }
  userRecipes = next;
  $('#recipe-dialog').close();
  showCollection('mine');
}

function foodError(message = '') {
  const el = $('#food-error');
  el.textContent = message;
  el.hidden = !message;
  $('#ingredient').setAttribute('aria-invalid', String(!!message));
}

// Format fractional amounts cleanly
function formatFraction(val) {
  if (Math.abs(val - Math.round(val)) < 0.05) return String(Math.round(val));
  const whole = Math.floor(val);
  const frac = val - whole;
  let fracStr = '';
  if (Math.abs(frac - 0.5) < 0.06) fracStr = '½';
  else if (Math.abs(frac - 0.25) < 0.06) fracStr = '¼';
  else if (Math.abs(frac - 0.75) < 0.06) fracStr = '¾';
  else if (Math.abs(frac - 0.33) < 0.06) fracStr = '⅓';
  else if (Math.abs(frac - 0.67) < 0.06) fracStr = '⅔';
  if (fracStr) return whole > 0 ? whole + ' ' + fracStr : fracStr;
  return Number(val.toFixed(1)).toString();
}

// Scale ingredient amounts by portions factor
function scaleAmount(str, factor) {
  if (factor === 1) return str;
  const fractionMap = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 0.333, '⅔': 0.667 };
  let res = str.replace(/(\d+)?\s*([½¼¾⅓⅔])|(\d+)\/(\d+)|(\d+(?:\.\d+)?)/g, (match, whole, fracChar, num, den, plainNum) => {
    let numVal = 0;
    if (fracChar) {
      numVal = (whole ? Number(whole) : 0) + (fractionMap[fracChar] || 0.5);
    } else if (num && den) {
      numVal = Number(num) / Number(den);
    } else if (plainNum) {
      numVal = Number(plainNum);
    }
    const scaled = numVal * factor;
    return formatFraction(scaled);
  });
  if (factor > 1) {
    res = res.replace(/\bclove\b/gi, 'cloves')
      .replace(/\bslice\b/gi, 'slices')
      .replace(/\bhandful\b/gi, 'handfuls');
  }
  return res;
}

const quick = ['Egg', 'Pasta', 'Tomato', 'Chicken', 'Rice', 'Cheese', 'Spinach', 'Chickpea', 'Kimchi', 'Mushroom', 'Garlic', 'Tofu'];

function renderPantry() {
  $('#chips').innerHTML = pantry.map(x => `<button class="chip" data-remove="${esc(x)}" aria-label="Remove ${esc(x)}">${esc(x)}<span aria-hidden="true">&times;</span></button>`).join('');
  $('#quick').innerHTML = quick.filter(x => !pantry.includes(normalize(x))).slice(0, 8).map(x => `<button data-add="${esc(x)}">+ ${esc(x)}</button>`).join('');
  if (searched) {
    hasChanges = true;
    $('#result-info').textContent = 'Ingredients, time or portions changed. Select “Find my meals” to update.';
  }
}

async function addIngredients(value) {
  const values = [...new Set(value.split(/[,;\n]|\s+(?:and|&)\s+/i).map(normalize).filter(Boolean))];
  if (!values.length) { foodError('Enter a food name or choose a suggestion.'); return false; }
  if (new Set([...pantry, ...values]).size > 50) { foodError('You can add up to 50 different food items.'); return false; }
  $('#food-understood').textContent = 'Checking ingredients?';
  try {
    const verified = await verifyIngredientNames(values);
    pantry = [...new Set([...pantry, ...verified])];
    foodError();
    renderPantry();
    $('#food-understood').textContent = 'Added to pantry: ' + verified.join(', ') + '.';
    $('#ingredient-suggestions').hidden = true;
    return true;
  } catch (err) {
    foodError(err.message);
    $('#food-understood').textContent = '';
    return false;
  }
}

function getMatches() {
  return [...recipes, ...userRecipes].map(r => ({
    ...r,
    missing: r.ingredients.filter(i => !pantry.includes(i)),
    matched: r.ingredients.filter(i => pantry.includes(i)).length
  }))
    .filter(r => r.time <= Number($('#time').value) && r.matched > 0)
    .sort((a, b) => a.missing.length - b.missing.length || b.matched - a.matched || a.time - b.time);
}

function filterBySearch(items, query) {
  if (!query) return items;
  const q = query.trim().toLowerCase();
  return items.filter(r => {
    return r.name.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.ingredients.some(i => i.toLowerCase().includes(q)) ||
      (r.ai?.technique && r.ai.technique.toLowerCase().includes(q));
  });
}

function nutritionSummary(recipe) {
  const macros = recipe.macros ?? (recipe.isUserRecipe ? estimatePersonalMacros(recipe) : null);
  if (!macros) return '<p class="food-help">Nutrition unavailable. Edit this recipe to add per-serving values.</p>';
  const display = key => Number(macros[key].toFixed(key === 'calories' ? 0 : 1));
  return `<p class="recipe-nutrition"><strong>Estimated per serving</strong><br>${display('calories')} kcal &middot; ${display('protein')} g protein &middot; ${display('carbs')} g carbs &middot; ${display('fat')} g fat</p>`;
}

function draw(items, inspiration = !searched || collection === 'mine') {
  currentDisplayedItems = items;
  const filtered = filterBySearch(items, currentSearchQuery);

  const clearBtn = $('#recipe-search-clear');
  const feedback = $('#search-feedback');

  if (currentSearchQuery) {
    clearBtn.hidden = false;
    feedback.hidden = false;
    feedback.textContent = `Showing ${filtered.length} of ${items.length} meals matching “${currentSearchQuery}”`;
  } else {
    clearBtn.hidden = true;
    feedback.hidden = true;
  }

  if (!filtered.length) {
    if (currentSearchQuery) {
      $('#cards').innerHTML = `
        <div class="empty">
          <h3>No meals match “${esc(currentSearchQuery)}”</h3>
          <p>Try searching for a different ingredient (e.g. pasta, garlic, tomato) or clear the search filter.</p>
        </div>`;
    } else {
      $('#cards').innerHTML = `
        <div class="empty">
          <h3>${collection === 'mine' ? 'Your recipe book starts here.' : 'No direct recipe matches just yet.'}</h3>
          <p>${collection === 'mine' ? 'Choose “Add recipe” to save your first favorite.' : 'Try adding more pantry staples or increasing your available time.'}</p>
          ${backendActive && pantry.length ? `
            <div class="empty-ai-action">
              <button class="empty-ai-btn" id="empty-custom-ai">✦ Formulate Custom Recipe with Chefly AI</button>
            </div>
          ` : ''}
        </div>`;
    }
    return;
  }

  $('#cards').innerHTML = filtered.map((r, i) => {
    const isTop = Boolean(r.ai?.isTopPick);
    const hasPhoto = i === 0 && r.photo && !currentSearchQuery;
    return `
      <article class="meal ${i === 0 && !currentSearchQuery ? 'featured' : ''} ${isTop ? 'ai-top-choice' : ''}">
        ${hasPhoto ? '<img class="meal-image" src="pasta.jpg" alt="Tomato and beef pasta in a dark bowl">' : ''}
        <div class="meal-body" ${i === 0 && !r.photo && !currentSearchQuery ? 'style="grid-column:1/-1"' : ''}>
          <div class="tag-row">
            ${r.isUserRecipe ? '<span class="personal-recipe-tag">YOUR RECIPE</span>' : ''}
            ${isTop ? '<span class="ai-badge-pill">✦ CHEFLY AI TOP PICK</span>' : ''}
            <span class="tag">
              ${inspiration ? 'RECIPE INSPIRATION' : r.missing.length === 0 ? '✓ You have all main ingredients' : `${r.matched} of ${r.ingredients.length} ingredients on hand`}
            </span>
          </div>
          <h3>${esc(r.name)}</h3>
          <div class="meal-meta">
            <span>◷ ${r.time} min</span>
            <span>👥 ${currentServings} serving${currentServings > 1 ? 's' : ''}</span>
            ${r.ai?.timeFeasibility ? `<span>&middot; ◷ ${r.ai.timeFeasibility}% time feasibility</span>` : ''}
          </div>
          <p>${esc(r.description)}</p>
          ${nutritionSummary(r)}
          ${r.ai?.note ? `
            <div class="ai-card-insight">
              <b>Chefly AI Cooking Advice:</b> ${esc(r.ai.note)}
              ${r.ai.technique ? `&middot; <em>Technique: ${esc(r.ai.technique)}</em>` : ''}
            </div>` : ''}
          ${!inspiration && r.missing?.length ? `<p class="missing">You'll also need: ${r.missing.map(esc).join(', ')}.</p>` : ''}
          <button class="recipe-button" data-recipe="${esc(r.id)}">View recipe</button>
        </div>
      </article>`;
  }).join('');
}

async function findMeals() {
  const pending = $('#ingredient').value;
  if (pending.trim()) {
    const success = await addIngredients(pending);
    if (!success) {
      $('#ingredient').focus();
      return [];
    }
    $('#ingredient').value = '';
  }

  searched = true;
  hasChanges = false;
  collection = 'suggested';
  $('#show-suggestions').classList.toggle('active', true);
  $('#show-suggestions').setAttribute('aria-pressed', 'true');
  $('#show-my-recipes').classList.toggle('active', false);
  $('#show-my-recipes').setAttribute('aria-pressed', 'false');

  if (!pantry.length) {
    $('#results-title').textContent = 'What’s in your kitchen?';
    $('#result-count').textContent = '0 meals';
    $('#result-info').textContent = 'Add at least one ingredient to find meals.';
    $('#ai-insight-banner').hidden = true;
    draw([]);
    return [];
  }

  $('#results-title').textContent = 'Made for your kitchen';
  $('#result-info').textContent = `Recipes within ${$('#time').value} minutes for ${currentServings} serving(s).`;
  $('#ai-insight-banner').hidden = true;

  let items = [];

  if (backendActive) {
    $('#thinking-title').textContent = 'Chefly AI is thinking...';
    $('#thinking-desc').textContent = `Evaluating pantry synergy, ${currentServings} serving portion feasibility & flavor harmony`;
    $('#ai-thinking-indicator').hidden = false;
    $('#ai-insight-banner').hidden = true;
    $('#cards').style.opacity = '0.4';

    try {
      const resp = await fetch('/api/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pantry,
          minutes: Number($('#time').value),
          servings: currentServings,
          userRecipes
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) throw new Error(data.error || 'Meal recommendations are unavailable.');
      items = data.meals || [];
      if (data.source === 'fallback') {
        $('#result-info').textContent = `Using local recipe matching. ${data.warning || 'Chefly AI is unavailable.'}`;
      }

      if (data.customRecipe) {
        customRecipesMap.set(data.customRecipe.id, data.customRecipe);
      }

      if (data.source && ['ollama', 'openai'].some(provider => data.source.startsWith(provider))) {
        $('#ai-insight-banner').hidden = false;
        $('#ai-model-tag').textContent = data.model || 'Chefly AI';
        $('#ai-summary-text').textContent = data.summary || 'Chefly AI evaluated recipes based on pantry synergy and cooking time.';

        const metrics = [];
        if (data.topPickName) {
          metrics.push(`<span class="ai-metric-pill top">✦ Top Pick: ${esc(data.topPickName)}</span>`);
        }
        if (data.timeFeasibility) {
          metrics.push(`<span class="ai-metric-pill feasibility">◷ ${data.timeFeasibility}% Feasibility (${currentServings} serv)</span>`);
        }
        if (data.technique) {
          metrics.push(`<span class="ai-metric-pill">🔪 ${esc(data.technique)}</span>`);
        }
        $('#ai-metrics').innerHTML = metrics.join('');
      }
    } catch (err) {
      console.warn('Backend call failed, using local match:', err);
      $('#result-info').textContent = 'Chefly AI is unavailable. Showing local recipe matches.';
      items = getMatches();
    } finally {
      $('#ai-thinking-indicator').hidden = true;
      $('#cards').style.opacity = '1';
    }
  } else {
    items = getMatches();
  }

  $('#result-count').textContent = items.length + ' meal' + (items.length === 1 ? '' : 's');
  draw(items);
  return items.map(r => ({ name: r.name, minutes: r.time, missing: r.missing }));
}

async function craftCustomRecipe() {
  if (!pantry.length) {
    foodError('Please add at least one ingredient first.');
    $('#ingredient').focus();
    return;
  }

  $('#thinking-title').textContent = 'Crafting Custom Recipe with Chefly AI...';
  $('#thinking-desc').textContent = `Engineering a bespoke dish format & flavor profile for ${currentServings} serving(s)...`;
  $('#ai-thinking-indicator').hidden = false;
  $('#ai-insight-banner').hidden = true;
  $('#cards').style.opacity = '0.4';

  try {
    const resp = await fetch('/api/custom-recipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pantry,
        minutes: Number($('#time').value),
        servings: currentServings
      })
    });
    const data = await resp.json();
    if (!resp.ok || !data.success || !data.recipe) throw new Error(data.error || 'A custom recipe could not be created.');
    if (data.recipe) {
      customRecipesMap.set(data.recipe.id, data.recipe);
      const matches = getMatches().filter(m => m.id !== data.recipe.id);
      const newItems = [data.recipe, ...matches];
      draw(newItems);
      $('#result-count').textContent = newItems.length + ' meals';
      $('#results-title').textContent = 'Custom AI Dish Ready';
      $('#result-info').textContent = 'Chefly AI formulated a custom recipe from your exact ingredients.';
      openRecipeDialog(data.recipe);
    }
  } catch (err) {
    console.error('Custom recipe creation failed:', err);
    $('#result-info').textContent = err.message || 'Custom recipe creation is unavailable. Please try again.';
  } finally {
    $('#ai-thinking-indicator').hidden = true;
    $('#cards').style.opacity = '1';
  }
}

function openRecipeDialog(r) {
  if (!r) return;
  currentDialogRecipe = r;
  currentDialogServings = currentServings;
  renderDialogContent();
  $('#recipe-dialog').showModal();
}

function renderDialogContent() {
  const r = currentDialogRecipe;
  if (!r) return;

  const scaledAmounts = r.amounts.map(a => scaleAmount(a, currentDialogServings / (r.baseServings || 1)));

  $('#recipe-content').innerHTML = `
    <div class="eyebrow">${r.isUserRecipe ? 'FROM YOUR RECIPE BOOK' : r.isCustomAi ? 'CHEFLY AI BESPOKE CREATION' : "LET'S COOK"}</div>
    <h2>${esc(r.name)}</h2>
    <p class="muted">About ${r.time} minutes cooking time</p>

    ${nutritionSummary(r)}

    <!-- Dynamic Dialog Servings Bar -->
    <div class="dialog-servings-bar">
      <span class="dialog-servings-label">Portions / Servings:</span>
      <div class="dialog-stepper">
        <button type="button" id="dialog-servings-dec" aria-label="Decrease portions">&minus;</button>
        <span id="dialog-servings-text"><b>${currentDialogServings}</b> ${currentDialogServings === 1 ? 'serving' : 'servings'}</span>
        <button type="button" id="dialog-servings-inc" aria-label="Increase portions">+</button>
      </div>
    </div>

    ${r.ai ? `
      <div class="dialog-ai-box">
        <b>CHEFLY AI COOKING ADVICE &amp; TECHNIQUE</b>
        <p>${esc(r.ai.note || '')}</p>
        <p><strong>Recommended Technique:</strong> ${esc(r.ai.technique || 'One-pan sauté')}<br>
        <strong>Estimated Time Feasibility:</strong> ${r.ai.timeFeasibility ?? 0}% for a ${r.time} minute recipe</p>
      </div>` : ''}

    <h3>Ingredients (for ${currentDialogServings} ${currentDialogServings === 1 ? 'serving' : 'servings'})</h3>
    <ul>
      ${scaledAmounts.map((a, i) => `<li><strong>${esc(a)}</strong> ${searched && !pantry.includes(r.ingredients[i]) ? '<span class="missing">· not in your list</span>' : ''}</li>`).join('')}
      <li>Oil, salt and pepper, as needed</li>
    </ul>

    <h3>Method</h3>
    <ol>
      ${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}
    </ol>
    ${r.isUserRecipe ? `<p class="food-help">Method written for ${r.baseServings} original serving(s). Ingredient quantities above adjust to your selection.</p><div class="personal-recipe-actions"><button type="button" id="edit-own-recipe" class="add-recipe-btn">Edit recipe</button><button type="button" id="delete-own-recipe" class="text-button danger">Delete recipe</button></div>` : ''}
  `;

  if (r.isUserRecipe) {
    $('#edit-own-recipe').onclick = () => {
      $('#recipe-dialog').close();
      openRecipeEditor(userRecipes.find(recipe => recipe.id === r.id));
    };
    $('#delete-own-recipe').onclick = () => {
      if (confirm(`Delete “${r.name}” from your recipe book?`)) deleteUserRecipe(r.id);
    };
  }

  // Attach dialog servings stepper listeners
  $('#dialog-servings-dec').onclick = (e) => {
    e.preventDefault();
    if (currentDialogServings > 1) {
      currentDialogServings--;
      renderDialogContent();
    }
  };
  $('#dialog-servings-inc').onclick = (e) => {
    e.preventDefault();
    if (currentDialogServings < 12) {
      currentDialogServings++;
      renderDialogContent();
    }
  };
}

// Servings Control in Sidebar
function setServings(count) {
  currentServings = Math.max(1, Math.min(12, Number(count) || 1));

  const display = $('#servings-display');
  if (display) {
    display.innerHTML = `<b id="servings-number">${currentServings}</b> ${currentServings === 1 ? 'serving' : 'servings'}`;
  }

  // Update pills active state
  document.querySelectorAll('.servings-pill').forEach(pill => {
    pill.classList.toggle('active', Number(pill.dataset.servings) === currentServings);
  });

  if (searched) {
    hasChanges = true;
    $('#result-info').textContent = 'Portions changed. Select “Find my meals” to recalculate.';
  }

  // Re-draw current cards to update servings meta tags
  if (currentDisplayedItems.length) {
    draw(currentDisplayedItems);
  }
}

const decBtn = $('#servings-dec');
if (decBtn) {
  decBtn.addEventListener('click', e => {
    e.preventDefault();
    setServings(currentServings - 1);
  });
}

const incBtn = $('#servings-inc');
if (incBtn) {
  incBtn.addEventListener('click', e => {
    e.preventDefault();
    setServings(currentServings + 1);
  });
}

document.querySelectorAll('.servings-pill').forEach(pill => {
  pill.addEventListener('click', e => {
    e.preventDefault();
    setServings(Number(pill.dataset.servings));
  });
});

// Recipe Search Filter
$('#recipe-search').addEventListener('input', e => {
  currentSearchQuery = e.target.value;
  draw(currentDisplayedItems);
});

$('#recipe-search-clear').addEventListener('click', () => {
  $('#recipe-search').value = '';
  currentSearchQuery = '';
  draw(currentDisplayedItems);
  $('#recipe-search').focus();
});

$('#show-suggestions').addEventListener('click', () => showCollection('suggested'));
$('#show-my-recipes').addEventListener('click', () => showCollection('mine'));
$('#add-recipe').addEventListener('click', () => openRecipeEditor());
$('#close-editor').addEventListener('click', () => $('#recipe-editor').close());
$('#cancel-recipe').addEventListener('click', () => $('#recipe-editor').close());
$('#add-recipe-ingredient').addEventListener('click', () => {
  const rows = document.querySelectorAll('#recipe-ingredient-rows .ingredient-row');
  if (rows.length >= 50) return;
  $('#recipe-ingredient-rows').insertAdjacentHTML('beforeend', recipeIngredientRow());
});
$('#recipe-ingredient-rows').addEventListener('click', event => {
  if (!event.target.closest('.remove-ingredient')) return;
  event.target.closest('.ingredient-row').remove();
});
$('#recipe-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#save-recipe');
  button.disabled = true;
  button.textContent = 'Checking & saving…';
  $('#recipe-form-error').hidden = true;
  try {
    const rows = [...document.querySelectorAll('#recipe-ingredient-rows .ingredient-row')].map(row => ({
      name: row.querySelector('.recipe-ingredient-name').value.trim(),
      amount: row.querySelector('.recipe-ingredient-amount').value.trim()
    }));
    const fields = macroKeys.map(key => $('#recipe-' + key).value.trim());
    const macros = fields.every(field => !field) ? undefined :
      Object.fromEntries(macroKeys.map((key, index) => [key, fields[index] ? Number(fields[index]) : null]));
    await saveUserRecipe({
      macros,
      name: $('#recipe-name').value, time: $('#recipe-time').value, baseServings: $('#recipe-servings').value,
      description: $('#recipe-description').value,
      ingredients: rows.map(row => row.name),
      amounts: rows.map(row => row.amount + ' ' + normalize(row.name)),
      steps: $('#recipe-steps').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    });
    $('#recipe-editor').close();
    $('#recipe-search').value = '';
    currentSearchQuery = '';
    showCollection('mine');
    $('#recipe-notice').textContent = 'Recipe saved in this browser.';
    $('#recipe-notice').hidden = false;
  } catch (err) {
    $('#recipe-form-error').textContent = err.message;
    $('#recipe-form-error').hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = 'Save recipe';
  }
});

$('#ingredient-suggestions').addEventListener('click', event => {
  const button = event.target.closest('[data-suggest]');
  if (!button) return;
  const value = $('#ingredient').value;
  const last = value.split(/[,;\n]|\s+(?:and|&)\s+/i).at(-1);
  $('#ingredient').value = value.slice(0, value.length - last.length) + button.dataset.suggest;
  foodError();
  showIngredientSuggestions($('#ingredient').value);
  $('#ingredient').focus();
});

// Event Listeners
$('#ingredient-form').addEventListener('submit', async e => {
  e.preventDefault();
  const inputEl = $('#ingredient');
  const val = inputEl.value;
  if (!val.trim()) return;

  const btn = $('#add-ingredient-btn');
  btn.disabled = true;
  const success = await addIngredients(val);
  btn.disabled = false;

  if (success) {
    inputEl.value = '';
  }
  inputEl.focus();
});

$('#chips').addEventListener('click', e => {
  const b = e.target.closest('[data-remove]');
  if (b) {
    pantry = pantry.filter(x => x !== b.dataset.remove);
    renderPantry();
  }
});

$('#quick').addEventListener('click', async e => {
  const b = e.target.closest('[data-add]');
  if (b) {
    await addIngredients(b.dataset.add);
  }
});

$('#time').addEventListener('input', () => {
  $('#minutes').textContent = $('#time').value;
  if (searched) {
    hasChanges = true;
    $('#result-info').textContent = 'Cooking time changed. Select “Find my meals” to update.';
  }
});

$('#find').addEventListener('click', findMeals);

const customAiBtn = $('#custom-ai-btn');
if (customAiBtn) {
  customAiBtn.addEventListener('click', craftCustomRecipe);
}

$('#cards').addEventListener('click', e => {
  if (e.target.id === 'empty-custom-ai') {
    craftCustomRecipe();
    return;
  }
  const b = e.target.closest('[data-recipe]');
  if (!b) return;
  const id = b.dataset.recipe;
  const recipeObj = userRecipes.find(recipe => recipe.id === id) || customRecipesMap.get(Number(id)) || currentDisplayedItems.find(x => String(x.id) === id) || recipes.find(x => String(x.id) === id);
  openRecipeDialog(recipeObj);
});

$('.close').onclick = () => $('#recipe-dialog').close();

$('#recipe-dialog').addEventListener('click', e => {
  if (e.target === $('#recipe-dialog')) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      e.target.close();
    }
  }
});

$('#ingredient').addEventListener('input', () => { foodError(); showIngredientSuggestions($('#ingredient').value); });

// Initialize backend detection
async function checkBackend() {
  const badge = $('#backend-status');
  const text = $('#backend-status-text');
  try {
    const res = await fetch('/api/status', { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const data = await res.json();
      backendActive = Boolean(data.aiReady);
      aiRequestTimeoutMs = Math.max(65000, Math.min(605000, Number(data.requestTimeoutMs) + 5000 || 185000));
      if (badge && text) {
        badge.className = `backend-badge ${backendActive ? 'active' : 'fallback'}`;
        text.textContent = backendActive ? `${data.provider || 'Chefly AI'} Ready` : 'Local Mode · AI unavailable';
        badge.title = data.message || (backendActive ? `${data.model} is ready` : 'Start Ollama, then refresh Chefly.');
      }
      if ($('#custom-ai-btn')) {
        $('#custom-ai-btn').style.display = backendActive ? 'flex' : 'none';
      }
      return;
    }
  } catch {
    // Backend unreachable, fallback mode
  }
  backendActive = false;
  if ($('#custom-ai-btn')) $('#custom-ai-btn').style.display = 'none';
  if (badge && text) {
    badge.className = 'backend-badge fallback';
    text.textContent = 'Local Mode';
    badge.title = 'Running in offline matching mode';
  }
}

// Initial draw & check
renderPantry();
showCollection('suggested');
if (browserOnly) {
  $('#backend-status-text').textContent = 'Recipe catalog';
  $('#backend-status').title = 'Matches pantry ingredients on this device';
  $('#custom-ai-btn').style.display = 'none';
} else {
  checkBackend();
}

// Browser agent tool registration
if (document.modelContext?.registerTool) {
  try {
    Promise.resolve(document.modelContext.registerTool({
      name: 'find_meals',
      description: 'Set pantry ingredients, minutes, and portions, then display matching recipes with Chefly AI cooking advice.',
      inputSchema: {
        type: 'object',
        properties: {
          ingredients: { type: 'array', items: { type: 'string' } },
          minutes: { type: 'integer', minimum: 10, maximum: 60, multipleOf: 5 },
          servings: { type: 'integer', minimum: 1, maximum: 12 }
        },
        required: ['ingredients', 'minutes'],
        additionalProperties: false
      },
      annotations: { readOnlyHint: false },
      async execute(input) {
        if (!input || !Array.isArray(input.ingredients) || !input.ingredients.length || input.ingredients.length > 50 || input.ingredients.some(item => typeof item !== 'string')) {
          throw new Error('Provide 1–50 ingredient names and time from 10 to 60 minutes.');
        }
        const values = input.ingredients.map(normalize);
        await verifyIngredientNames(values);
        pantry = [...new Set(values)];
        foodError();
        $('#ingredient').value = '';
        $('#time').value = input.minutes;
        $('#minutes').textContent = input.minutes;
        if (input.servings) setServings(input.servings);
        renderPantry();
        return findMeals().then(meals => ({ meals }));
      }
    })).catch(() => { });
  } catch { }
}
