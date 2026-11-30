const { readFile, writeFile, mkdir, copyFile } = await import('node:fs/promises');
const dir = process.argv[2] || 'dist';
await mkdir(dir, { recursive: true });
for (const file of ['ingredients.js', 'recipes.js', 'logo.svg', 'pasta.jpg', 'style.css', 'app.js']) {
  await copyFile(file, dir + '/' + file);
}
const html = (await readFile('index.html', 'utf8'))
  .replace('AI-recommended meal', 'meal')
  .replace('Checking Chefly AI...', 'Recipe catalog')
  .replace('Scaled portions, smart recipe search, and Chefly AI culinary thinking.', 'Find a recipe and scale it to your table.')
  .replace('Powered by Chefly AI for deep multi-criteria meal recommendations, dynamic portion scaling, and custom recipe formulation.', 'Find meals by ingredient, adjust portions, and save your own recipes.')
  .replace('Chefly &middot; Powered by Chefly AI', 'Chefly')
  .replace('<html ', '<html data-browser-only ')
  .replace(/  <section class="panel food-database"[\s\S]*?<\/section>/, '')
  .replace('<script type="module" src="food-search.js"></script>', '');
await writeFile(dir + '/index.html', html);
