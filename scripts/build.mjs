import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const modules = ['grading', 'icons', 'demo', 'marks-storage', 'workspace', 'app'];

const [html, css, ...sources] = await Promise.all([
  read('index.html'),
  read('styles.css'),
  ...modules.map((name) => read(`src/${name}.js`)),
]);

const js = sources.map((source) => source
  .replace(/^import [\s\S]*?;\n/gm, '')
  .replace(/^export /gm, '')
  .trim()
).join('\n\n');

const standalone = html
  .replace('<link rel="stylesheet" href="./styles.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="./src/app.js"></script>', () => `<script type="module">\n${js}\n</script>`);

await writeFile(process.argv[2] ?? 'Gradebook.html', standalone);
