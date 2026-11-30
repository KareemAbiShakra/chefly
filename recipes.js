import { normalizeIngredient, classifyIngredient } from './ingredients.js';

// Approximate nutrition for one serving, including the cooking oil in the method.
export const recipes = [
  { id: 0, macros: { calories: 620, protein: 36, carbs: 82, fat: 17 }, name: 'Weeknight tomato & beef pasta', time: 30, ingredients: ['pasta', 'tomato', 'ground beef', 'garlic'], amounts: ['100 g pasta', '150 g chopped tomato', '100 g ground beef', '1 garlic clove'], description: 'A rich tomato sauce, golden pasta, and a dinner worth sitting down for.', steps: ['Bring salted water to a boil and cook the pasta according to its packet. Reserve a little cooking water.', 'Heat a teaspoon of oil in a pan. Add ground beef and cook, breaking it up, until fully cooked through.', 'Stir in chopped garlic for 30 seconds, then add tomato. Simmer for 10 minutes; season with salt and pepper.', 'Drain the pasta and toss with the sauce. Loosen with a splash of reserved cooking water.'], photo: true },
  { id: 1, macros: { calories: 535, protein: 15, carbs: 85, fat: 16 }, name: 'Tomato & garlic pasta', time: 20, ingredients: ['pasta', 'tomato', 'garlic'], amounts: ['100 g pasta', '200 g chopped tomato', '2 garlic cloves'], description: 'A bright, simple sauce made with a handful of kitchen staples.', steps: ['Boil salted water and cook pasta according to its packet.', 'Warm a tablespoon of oil in a pan. Gently cook sliced garlic for 30 seconds.', 'Add chopped tomato and simmer for 10 minutes. Season, then toss with drained pasta.'] },
  { id: 2, macros: { calories: 312, protein: 21, carbs: 3, fat: 24 }, name: 'Spinach & cheese omelette', time: 10, ingredients: ['egg', 'spinach', 'cheese'], amounts: ['2 eggs', '1 handful spinach', '30 g grated cheese'], description: 'Soft eggs, melted cheese, and greens in one easy pan.', steps: ['Beat eggs with a pinch of salt and pepper.', 'Heat a teaspoon of oil in a nonstick pan and wilt spinach for 1 minute.', 'Pour in the eggs and cook gently until nearly set. Add cheese, fold, and cook until the egg is set.'] },
  { id: 3, macros: { calories: 388, protein: 18, carbs: 44, fat: 15 }, name: 'Egg fried rice', time: 15, ingredients: ['cooked rice', 'egg', 'soy sauce'], amounts: ['150 g cooked rice, properly refrigerated', '2 eggs', '1 tablespoon soy sauce'], description: 'A quick, satisfying way to give leftover rice a new life.', steps: ['Heat a teaspoon of oil in a large pan. Scramble the eggs until set and transfer to a plate.', 'Add cooked rice and stir-fry until steaming hot throughout.', 'Return the eggs, stir in soy sauce, and serve immediately.'] },
  { id: 4, macros: { calories: 532, protein: 18, carbs: 82, fat: 16 }, name: 'Garlic mushroom pasta', time: 20, ingredients: ['pasta', 'mushroom', 'garlic'], amounts: ['100 g pasta', '150 g mushrooms', '2 garlic cloves'], description: 'Golden mushrooms and garlic, finished with glossy pasta water.', steps: ['Cook pasta in salted boiling water, reserving a mug of cooking water.', 'Slice mushrooms and fry in a tablespoon of oil for 7–8 minutes until golden.', 'Add chopped garlic for 30 seconds. Toss in drained pasta and enough cooking water to coat. Season to taste.'] },
  { id: 5, macros: { calories: 455, protein: 18, carbs: 60, fat: 19 }, name: 'Chickpea & tomato skillet', time: 15, ingredients: ['chickpea', 'tomato', 'onion'], amounts: ['200 g canned chickpeas, drained', '200 g chopped tomato', '½ onion'], description: 'A warm, hearty pantry meal with very little washing up.', steps: ['Dice onion and cook in a tablespoon of oil for 5 minutes.', 'Add chopped tomato and drained chickpeas. Simmer for 8 minutes.', 'Season with salt and pepper and serve in a bowl.'] },
  { id: 6, macros: { calories: 400, protein: 18, carbs: 29, fat: 23 }, name: 'Crispy cheese toastie', time: 10, ingredients: ['bread', 'cheese'], amounts: ['2 slices bread', '50 g cheese'], description: 'Crunchy on the outside. Melty in the middle.', steps: ['Place cheese between two bread slices. Lightly brush the outside with oil.', 'Cook in a skillet over medium-low heat for 3–4 minutes each side, pressing gently, until golden and melted.'] },
  { id: 7, macros: { calories: 633, protein: 40, carbs: 81, fat: 17 }, name: 'Tuna & tomato pasta', time: 20, ingredients: ['pasta', 'tuna', 'tomato'], amounts: ['100 g pasta', '100 g canned tuna, drained', '150 g chopped tomato'], description: 'A filling pantry pasta with a simple tomato sauce.', steps: ['Cook pasta according to its packet.', 'Simmer tomato in a tablespoon of oil for 10 minutes. Season.', 'Fold drained tuna into the sauce and heat through. Toss with drained pasta.'] },
  { id: 8, macros: { calories: 610, protein: 44, carbs: 60, fat: 20 }, name: 'Lemon chicken couscous', time: 25, ingredients: ['chicken', 'couscous', 'lemon'], amounts: ['150 g boneless chicken', '75 g instant couscous', '½ lemon'], description: 'Fluffy couscous with golden chicken and a fresh lemon finish.', steps: ['Cut chicken into small, even pieces and season.', 'Fry in a tablespoon of oil for 10–12 minutes, turning, until fully cooked through.', 'Meanwhile prepare instant couscous with boiling water according to its packet.', 'Fluff couscous and top with chicken, lemon juice and a little oil.'] },
  { id: 9, macros: { calories: 206, protein: 14, carbs: 6, fat: 14 }, name: 'Tomato scrambled eggs', time: 10, ingredients: ['egg', 'tomato'], amounts: ['2 eggs', '1 medium tomato'], description: 'Juicy tomatoes folded into soft, comforting scrambled eggs.', steps: ['Dice tomato and cook in a teaspoon of oil for 3–4 minutes.', 'Beat the eggs with salt and pepper. Pour into the pan and stir gently until set.'] },
  { id: 10, macros: { calories: 320, protein: 8, carbs: 38, fat: 17 }, name: 'Avocado toast', time: 10, ingredients: ['avocado', 'bread', 'lemon'], amounts: ['1 small avocado', '2 slices bread', '¼ lemon'], description: 'Creamy avocado and lemon on crisp toast.', steps: ['Toast the bread.', 'Mash avocado with lemon juice, salt and pepper.', 'Spread over toast and serve immediately.'] },
  { id: 11, macros: { calories: 439, protein: 17, carbs: 41, fat: 24 }, name: 'Potato & egg skillet', time: 25, ingredients: ['potato', 'egg', 'onion'], amounts: ['200 g potatoes', '2 eggs', '½ onion'], description: 'Golden potatoes and eggs for breakfast, lunch, or a late dinner.', steps: ['Dice potatoes into small cubes and simmer in water for 8 minutes. Drain.', 'Fry diced onion in a tablespoon of oil for 3 minutes. Add potatoes and cook until golden.', 'Make two spaces, crack in the eggs, cover, and cook until the whites are set.'] },
  { id: 12, macros: { calories: 516, protein: 20, carbs: 78, fat: 14 }, name: 'Creamy peanut noodles', time: 15, ingredients: ['noodles', 'peanut butter', 'soy sauce'], amounts: ['100 g noodles', '1½ tablespoons peanut butter', '1 tablespoon soy sauce'], description: 'A silky, savoury sauce with just three main ingredients.', steps: ['Cook noodles according to the packet, reserving a little cooking water.', 'Mix peanut butter and soy sauce with enough hot noodle water to make a smooth sauce.', 'Drain noodles and toss with the sauce.'] },
  { id: 13, macros: { calories: 447, protein: 17, carbs: 59, fat: 19 }, name: 'Tomato & cucumber chickpea salad', time: 10, ingredients: ['chickpea', 'tomato', 'cucumber', 'lemon'], amounts: ['200 g canned chickpeas, drained', '1 tomato', '½ cucumber', '½ lemon'], description: 'Fresh, crunchy, and no stove required.', steps: ['Rinse and drain the chickpeas. Dice tomato and cucumber.', 'Toss together with lemon juice, a tablespoon of oil, salt and pepper.'] },
  { id: 14, macros: { calories: 630, protein: 45, carbs: 71, fat: 19 }, name: 'Broccoli & chicken rice bowl', time: 35, ingredients: ['chicken', 'rice', 'broccoli', 'soy sauce'], amounts: ['150 g chicken', '75 g dry rice', '150 g broccoli', '1 tablespoon soy sauce'], description: 'A simple bowl of rice, tender chicken, and green broccoli.', steps: ['Cook rice according to its packet.', 'Cut chicken into small even pieces. Fry in a tablespoon of oil until fully cooked through.', 'Steam broccoli for 5–7 minutes. Toss with chicken and soy sauce, then serve over rice.'] },
  { id: 15, macros: { calories: 541, protein: 22, carbs: 92, fat: 10 }, name: 'Spinach chickpea couscous', time: 15, ingredients: ['couscous', 'spinach', 'chickpea'], amounts: ['75 g instant couscous', '1 large handful spinach', '150 g canned chickpeas, drained'], description: 'A fast, hearty bowl with greens and pantry chickpeas.', steps: ['Prepare instant couscous with boiling water according to the packet.', 'Heat drained chickpeas in a pan with a teaspoon of oil and a splash of water.', 'Add spinach and stir until wilted. Fold through the couscous and season.'] },
  { id: 16, macros: { calories: 184, protein: 13, carbs: 1, fat: 14 }, name: 'Simple egg omelette', time: 10, ingredients: ['egg'], amounts: ['2 eggs'], description: 'A quick, fluffy omelette for those almost-empty-fridge days.', steps: ['Beat eggs with a pinch of salt and pepper.', 'Warm a teaspoon of oil in a small nonstick pan.', 'Pour in eggs and cook gently until set, then fold and serve.'] },
  { id: 17, macros: { calories: 407, protein: 20, carbs: 53, fat: 15 }, name: 'Lentil & tomato pot', time: 20, ingredients: ['lentil', 'tomato', 'onion'], amounts: ['200 g canned lentils, drained', '200 g chopped tomato', '½ onion'], description: 'A warming one-pan meal made from pantry basics.', steps: ['Dice onion and cook in a tablespoon of oil for 5 minutes.', 'Add drained canned lentils and chopped tomato. Simmer for 12 minutes, adding a splash of water if needed.', 'Season with salt and pepper and serve hot.'] }
];

export const RECIPE_STORAGE_KEY = 'chefly.myRecipes.v1';

function text(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} is required (up to ${max} characters).`);
  return value.trim();
}

export const macroKeys = ['calories', 'protein', 'carbs', 'fat'];

export function validateMacros(macros) {
  if (!macros || !macroKeys.every(key => Number.isFinite(macros[key]) && macros[key] >= 0)) {
    throw new Error('Enter a nonnegative number for each of the four nutrition values.');
  }
  return Object.fromEntries(macroKeys.map(key => [key, macros[key]]));
}

export function validateRecipe(value) {
  if (!value || typeof value !== 'object') throw new Error('Enter a recipe.');
  const name = text(value.name, 'Recipe name', 100);
  const time = Number(value.time);
  const baseServings = Number(value.baseServings);
  if (!Number.isInteger(time) || time < 1 || time > 240) throw new Error('Cooking time must be between 1 and 240 minutes.');
  if (!Number.isInteger(baseServings) || baseServings < 1 || baseServings > 12) throw new Error('Original servings must be between 1 and 12.');
  if (!Array.isArray(value.ingredients) || !value.ingredients.length || value.ingredients.length > 50 ||
      !Array.isArray(value.amounts) || value.amounts.length !== value.ingredients.length) throw new Error('Add 1–50 ingredients and an amount for each.');
  const ingredients = value.ingredients.map(item => {
    const ingredient = normalizeIngredient(text(item, 'Ingredient', 100));
    const result = classifyIngredient(ingredient);
    if (result.status === 'rejected') throw new Error(`${item}: ${result.reason}`);
    return ingredient;
  });
  const amounts = value.amounts.map(item => text(item, 'Ingredient amount', 140));
  if (!Array.isArray(value.steps) || !value.steps.length || value.steps.length > 40) throw new Error('Add 1–40 cooking steps.');
  const steps = value.steps.map(item => text(item, 'Cooking step', 1500));
  const description = typeof value.description === 'string' ? value.description.trim().slice(0, 500) : '';
  return { ...(value.macros == null ? {} : { macros: validateMacros(value.macros) }), name, time, baseServings, ingredients, amounts, steps, description: description || 'A recipe from your kitchen.', isUserRecipe: true };
}

export function loadRecipes(storage) {
  const raw = storage.getItem(RECIPE_STORAGE_KEY);
  if (!raw) return [];
  const values = JSON.parse(raw);
  if (!Array.isArray(values) || values.length > 100) throw new Error('Saved recipe data is invalid.');
  const result = values.map(value => {
    if (typeof value.id !== 'string' || !/^user-[a-z0-9-]+$/.test(value.id)) throw new Error('Saved recipe ID is invalid.');
    return { ...validateRecipe(value), id: value.id };
  });
  if (new Set(result.map(item => item.id)).size !== result.length) throw new Error('Saved recipe IDs must be unique.');
  return result;
}

export function storeRecipes(storage, values) {
  if (values.length > 100) throw new Error('You can save up to 100 recipes.');
  // Validate before writing. A storage failure leaves the existing collection intact.
  const normalized = values.map(value => ({ ...validateRecipe(value), id: value.id }));
  storage.setItem(RECIPE_STORAGE_KEY, JSON.stringify(normalized));
}
// Approximate kcal, protein, carbohydrate and fat per 100 g of edible food.
// The final value, when present, is grams per typical whole item.
const foodNutrition = new Map(Object.entries({
  rice: [365, 7, 80, 0.7], 'cooked rice': [130, 2.7, 28, 0.3],
  pasta: [371, 13, 75, 1.5], couscous: [376, 13, 77, 0.6],
  egg: [143, 12.6, 0.7, 9.5, 50], lemon: [29, 1.1, 9.3, 0.3, 58],
  tomato: [18, 0.9, 3.9, 0.2, 123], onion: [40, 1.1, 9.3, 0.1, 110],
  potato: [77, 2, 17, 0.1], garlic: [149, 6.4, 33, 0.5, 3],
  tofu: [76, 8, 1.9, 4.8], chicken: [120, 22.5, 0, 2.6],
  'ground beef': [176, 20, 0, 10], cheese: [403, 25, 1.3, 33],
  spinach: [23, 2.9, 3.6, 0.4], broccoli: [34, 2.8, 6.6, 0.4],
  mushroom: [22, 3.1, 3.3, 0.3], carrot: [41, 0.9, 9.6, 0.2, 61],
  avocado: [160, 2, 8.5, 14.7], bread: [265, 9, 49, 3.2],
  butter: [717, 0.9, 0.1, 81], 'olive oil': [884, 0, 0, 100],
  oil: [884, 0, 0, 100], water: [0, 0, 0, 0], salt: [0, 0, 0, 0]
}));

export function estimatePersonalMacros(recipe) {
  const totals = [0, 0, 0, 0];
  for (const [index, name] of recipe.ingredients.entries()) {
    const food = foodNutrition.get(name);
    if (!food) return null;
    const amount = recipe.amounts[index].trim().toLowerCase();
    const match = /^(\d+\/\d+|\d+(?:\.\d+)?)\s*(?:(kg|grams?|g|ounces?|oz|pounds?|lbs?)\b)?\s*(.*)$/.exec(amount);
    if (!match) return null;
    const [, number, unit, remainder] = match;
    if (remainder && remainder !== name && remainder !== name + 's') return null;
    const [whole, divisor = 1] = number.split('/').map(Number);
    const gramsPerUnit = unit ? ({ kg: 1000, oz: 28.35, ounce: 28.35, ounces: 28.35,
      lb: 453.6, lbs: 453.6, pound: 453.6, pounds: 453.6 }[unit] ?? 1) : food[4];
    const grams = whole / divisor * gramsPerUnit;
    if (!Number.isFinite(grams)) return null;
    for (let i = 0; i < totals.length; i++) totals[i] += food[i] * grams / 100;
  }
  return Object.fromEntries(macroKeys.map((key, i) => [key, totals[i] / recipe.baseServings]));
}
