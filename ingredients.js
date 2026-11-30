// Comprehensive catalog of recognized food ingredients for fast verification
export const knownFoods = new Set(
  `apple|banana|orange|pear|peach|plum|apricot|cherry|strawberry|blueberry|raspberry|blackberry|grape|mango|pineapple|watermelon|melon|cantaloupe|honeydew|kiwi|lime|lemon|grapefruit|date|fig|raisin|coconut|pomegranate|avocado|cranberry|papaya|guava|passion fruit|dragon fruit|lychee|persimmon|tangerine|clementine|kumquat|carrot|bell pepper|chili|jalapeno|habanero|serrano|poblano|lettuce|romaine|cabbage|red cabbage|savoy cabbage|napa cabbage|cauliflower|zucchini|eggplant|cucumber|sweet potato|potato|pumpkin|butternut squash|acorn squash|pea|green bean|snow pea|snap pea|corn|celery|leek|spring onion|scallion|shallot|onion|red onion|white onion|yellow onion|garlic|black garlic|beetroot|radish|daikon|turnip|parsnip|rutabaga|asparagus|kale|rocket|arugula|spinach|baby spinach|ginger|lemongrass|bok choy|watercress|fennel|artichoke|okra|brussels sprouts|mushroom|mushrooms|shiitake|portobello|cremini|button mushroom|oyster mushroom|enoki|parsley|basil|coriander|cilantro|mint|spearmint|dill|thyme|rosemary|oregano|sage|tarragon|chive|chives|bay leaf|turkey|duck|lamb|pork|pork chop|pork loin|steak|beef|ground beef|minced beef|beef mince|bacon|ham|prosciutto|pancetta|salami|sausage|chorizo|hot dog|chicken|chicken breast|chicken thigh|chicken wing|chicken drumstick|salmon|cod|sardine|sardines|mackerel|trout|tuna|canned tuna|halibut|tilapia|sea bass|anchovy|anchovies|shrimp|prawn|prawns|squid|calamari|mussel|mussels|clam|clams|oyster|oysters|crab|lobster|octopus|scallop|scallops|tofu|firm tofu|silken tofu|tempeh|seitan|black bean|black beans|kidney bean|kidney beans|white bean|cannellini bean|pinto bean|chickpea|chickpeas|canned chickpeas|lentil|lentils|canned lentils|red lentil|green lentil|brown lentil|edamame|quinoa|bulgur|couscous|instant couscous|barley|farro|oat|oats|rolled oats|flour|all-purpose flour|cornstarch|tortilla|tortillas|pita|baguette|breadcrumbs|bread|toast|naan|brioche|croissant|pasta|spaghetti|penne|fusilli|rigatoni|fettuccine|linguine|macaroni|lasagna|noodle|noodles|ramen|udon|soba|rice noodle|rice noodles|rice flour|cornmeal|rice|cooked rice|brown rice|jasmine rice|basmati rice|risotto rice|arborio rice|egg|eggs|egg yolk|egg white|quail egg|milk|whole milk|skim milk|yogurt|greek yogurt|cream|heavy cream|sour cream|creme fraiche|butter|unsalted butter|salted butter|ghee|mozzarella|feta|parmesan|cheddar|cream cheese|ricotta|mascarpone|brie|gouda|swiss cheese|goat cheese|blue cheese|halloumi|paneer|provolone|gruyere|coconut milk|coconut cream|almond milk|oat milk|soy milk|almond|almonds|walnut|walnuts|cashew|cashews|peanut|peanuts|peanut butter|almond butter|pistachio|pistachios|hazelnut|hazelnuts|pecan|pecans|pine nut|pine nuts|macadamia|sesame seed|sesame seeds|sunflower seed|sunflower seeds|chia seed|chia seeds|flaxseed|pumpkin seed|pumpkin seeds|hemp seed|tahini|olive oil|extra virgin olive oil|vegetable oil|canola oil|sunflower oil|sesame oil|toasted sesame oil|coconut oil|avocado oil|vinegar|balsamic vinegar|apple cider vinegar|rice vinegar|red wine vinegar|white wine vinegar|mustard|dijon mustard|wholegrain mustard|mayonnaise|mayo|ketchup|tomato paste|tomato sauce|marinara|pesto|hot sauce|sriracha|tabasco|chili oil|chili crisp|gochujang|miso|miso paste|kimchi|sauerkraut|pickle|pickles|relish|capers|olives|black olives|green olives|kalamata olives|soy sauce|dark soy sauce|light soy sauce|tamari|fish sauce|oyster sauce|hoisin|worcestershire sauce|honey|sugar|brown sugar|powdered sugar|maple syrup|agave|molasses|cocoa|cocoa powder|chocolate|dark chocolate|milk chocolate|white chocolate|vanilla|vanilla extract|salt|sea salt|kosher salt|black pepper|white pepper|paprika|smoked paprika|cumin|ground cumin|turmeric|cinnamon|ground cinnamon|curry powder|garam masala|nutmeg|cardamom|clove|cloves|coriander seed|fennel seed|caraway|star anise|cayenne|cayenne pepper|chili powder|chili flakes|red pepper flakes|baking powder|baking soda|yeast|stock|chicken stock|beef stock|vegetable stock|bone broth|water`.split('|')
);

// Extended aliases and common descriptions
const aliases = {
  eggs: 'egg', tomatoes: 'tomato', tomatos: 'tomato', 'canned tomatoes': 'tomato', 'cherry tomatoes': 'tomato',
  onions: 'onion', redonions: 'red onion', potatoes: 'potato', mushrooms: 'mushroom', chickpeas: 'chickpea',
  'canned chickpeas': 'chickpea', lentils: 'lentil', 'canned lentils': 'lentil', spaghetti: 'pasta',
  penne: 'pasta', pappardelle: 'pasta', fusilli: 'pasta', rigatoni: 'pasta', fettuccine: 'pasta',
  'chicken breast': 'chicken', 'chicken breasts': 'chicken', 'chicken thigh': 'chicken', 'chicken thighs': 'chicken',
  beef: 'ground beef', 'minced beef': 'ground beef', 'beef mince': 'ground beef', 'leftover rice': 'cooked rice',
  'canned tuna': 'tuna', 'garlic cloves': 'garlic', noodle: 'noodles', 'green onions': 'spring onion',
  scallions: 'spring onion', scallion: 'spring onion', cilantro: 'coriander', capsicum: 'bell pepper',
  prawns: 'prawn', shrimps: 'shrimp', yoghurt: 'yogurt', 'soy-sauce': 'soy sauce', 'olive-oil': 'olive oil'
};

export function normalizeIngredient(s) {
  let v = s.trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').replace(/[.!]+$/, '');
  v = v.replace(/^(?:i have|i've got|i have got|i have some|there is|there are)\s+/, '');
  v = v.replace(/^(?:(?:some|a little|a few|an?|one|two|three|four|five)\s+|\d+(?:[./]\d+)?\s*(?:(?:kg|g|grams?|kilograms?|ml|l|litres?|liters?|oz|ounces?|lbs?|pounds?|cups?|tablespoons?|teaspoons?|tbsp|tsp|cans?|tins?|bags?|packets?|pieces?|slices?|cloves?|handfuls?)\b)?\s*(?:of\s+)?)+/, '');
  v = v.replace(/^(?:cans?|tins?|bags?|packets?|pieces?|slices?|cloves?|handfuls?|cups?)\s+(?:of\s+)?/, '');
  if (Object.hasOwn(aliases, v)) return aliases[v];
  v = v.replace(/^(?:(?:fresh|frozen|chopped|diced|sliced|grated|shredded|peeled|washed|ripe|raw|organic|large|small|medium)\s+)+/, '').replace(/\s+(?:in my fridge|in the fridge|in my pantry)$/, '');
  return Object.hasOwn(aliases, v) ? aliases[v] : v;
}

// Additional pantry foods; suggestions are examples rather than an allowlist.
for (const food of 'tomato|cheese|broccoli|oil|saffron|sumac|zaatar|za\u2019atar|harissa|ras el hanout|fenugreek|asafoetida|szechuan pepper|sichuan pepper|wasabi|nori|kombu|wakame|bonito flakes|dashi|mirin|sake|rice paper|tapioca|cassava|plantain|yam|taro|breadfruit|jackfruit|durian|rambutan|longan|starfruit|yuzu|calamansi|tamarind|galangal|makrut lime leaf|curry leaf|pandan|gula melaka|belacan|sambal|rendang paste|curry paste|laksa paste|doubanjiang|doenjang|ssamjang|tteok|rice cake|gochugaru|gochujang|palm sugar|jaggery|polenta|semolina|buckwheat|millet|sorghum|amaranth|teff|freekeh|orzo|gnocchi|vermicelli|glass noodles|sago|burrata|pecorino|manchego|kefir|labneh|skyr|quark|cr\u00e8me fra\u00eeche|cream of tartar|agar agar|gelatin|aquafaba|nutritional yeast|sun dried tomato|roasted pepper|sourdough|sauerkraut|black garlic|truffle|porcini|chanterelle|morel|goji berry|a\u00e7ai|matcha|coffee|tea|jam|marmalade|jelly|muesli|granola|cereal|wine|red wine|white wine|beer|cider|lemon zest|orange zest|curry leaves|dried apricot|dried cranberry|cacao nibs|rose water|orange blossom water|pomegranate molasses'.split('|')) knownFoods.add(food);

// Recognize stock/broth combinations locally (e.g. chicken broth or vegetable broth).
for (const food of ['broth', 'chicken broth', 'beef broth', 'vegetable broth', 'fish broth', 'seafood broth', 'mushroom broth']) knownFoods.add(food);

Object.assign(aliases, {
  'meat': 'ground beef', 'minced meat': 'ground beef', 'mince': 'ground beef', 'aubergine': 'eggplant',
  'courgette': 'zucchini', 'garbanzo beans': 'chickpea', 'scallion': 'spring onion', 'cilantro': 'coriander',
  'capsicum': 'bell pepper', 'prawns': 'prawn', 'shrimps': 'shrimp', 'yoghurt': 'yogurt'
});

for (const f of knownFoods) {
  if (!f.endsWith('s')) {
    aliases[f + 's'] ??= f;
    if (f.endsWith('y')) aliases[f.slice(0, -1) + 'ies'] ??= f;
  }
}

const nonFood = /\b(?:laptops?|phones?|plastic|shoes?|tires?|tyres?|soap|detergent|bleach|cleaner|shampoo|gasoline|petrol|paint|glue|batter(?:y|ies)|glass|metal|paper|pesticide|poison|cyanide|arsenic|antifreeze|medicine|pills?|rat poison)\b/i;
// These words occur in genuine culinary ingredients.
const culinaryExceptions = new Set(['glass noodles', 'rice paper']);
const descriptors = new Set('smoked dried roasted toasted ground powdered canned pickled fermented cooked whole extra virgin unsalted salted spicy sweet sour hot cold red white black green yellow baby organic fresh frozen chopped diced sliced grated shredded peeled washed ripe raw large small medium'.split(' '));

export function classifyIngredient(value, foods = knownFoods) {
  const name = normalizeIngredient(String(value));
  if (name.length < 2 || name.length > 80 || !/\p{L}/u.test(name) || !/^[\p{L}\p{M}\p{N}\s'’().&/-]+$/u.test(name)) {
    return { status: 'rejected', name, reason: 'Enter a short food name, without links or special symbols.' };
  }
  if (nonFood.test(name) && !culinaryExceptions.has(name)) {
    return { status: 'rejected', name, reason: 'This is not an edible cooking ingredient.' };
  }
  if (foods.has(name) || foods.has(name.replace(/s$/, ''))) {
    return { status: 'accepted', name, reason: 'Recognized culinary ingredient.' };
  }
  // Accept descriptive combinations only when every part is recognized.
  const words = name.split(/\s+/).filter(word => !descriptors.has(word));
  if (words.length && words.every(word => foods.has(word) || foods.has(word.replace(/s$/, '')))) {
    return { status: 'accepted', name, reason: 'Recognized combination of culinary ingredients.' };
  }
  return { status: 'unknown', name, reason: 'New ingredient; needs a food check.' };
}

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next[j + 1] = Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(a[i] !== b[j]));
    row = next;
  }
  return row[b.length];
}

export function suggestIngredients(value, foods = knownFoods, limit = 8) {
  const query = normalizeIngredient(value);
  if (!query || query.length > 80) return [];
  return [...foods].map(name => {
    const prefix = name.startsWith(query);
    const contains = name.includes(query);
    const distance = query.length >= 3 && Math.abs(query.length - name.length) <= 2 ? editDistance(query, name) : 100;
    return { name, score: prefix ? 0 : contains ? 1 : distance <= (query.length > 5 ? 2 : 1) ? 2 + distance : 100 };
  }).filter(item => item.score < 100).sort((a, b) => a.score - b.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit).map(item => item.name);
}

