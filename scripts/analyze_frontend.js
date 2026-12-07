const fs = require('fs');
const path = require('path');

function getFiles(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        results = results.concat(getFiles(full));
      }
    } else if (full.endsWith('.js') || full.endsWith('.jsx')) {
      results.push(full);
    }
  }
  return results;
}

const files = [...getFiles('frontend/pages'), ...getFiles('frontend/src')];
console.log(`Scanning ${files.length} frontend JS/JSX files...\n`);

const issues = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  // 1. Check for useToast() destructuring showToast vs addToast
  if (content.includes('useToast()')) {
    if (content.includes('showToast') && !content.includes('addToast')) {
      // Wait: check if ToastContext exports showToast!
      issues.push({ file, type: 'TOAST_MISMATCH', detail: 'Uses showToast from useToast()' });
    }
  }

  // 2. Check for undefined handleToggleFavorite or isFav
  if (content.includes('handleToggleFavorite') || /\bisFav\b/.test(content)) {
    issues.push({ file, type: 'UNDEFINED_FAV', detail: 'References handleToggleFavorite or isFav' });
  }

  // 3. Check for synchronous submissionService.getSubmissions without await
  lines.forEach((line, idx) => {
    if (line.includes('submissionService.getSubmissions(') && !line.includes('await ') && !line.includes('async ')) {
      issues.push({ file, line: idx + 1, type: 'SYNC_GET_SUBMISSIONS', detail: line.trim() });
    }
  });

  // 4. Check for broken relative imports (e.g. import ... from '../...')
  const importRegex = /import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g;
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    const imp = match[1];
    if (imp.startsWith('.')) {
      const dir = path.dirname(file);
      const resolved = path.resolve(dir, imp);
      const candidates = [
        resolved,
        resolved + '.js',
        resolved + '.jsx',
        resolved + '.json',
        path.join(resolved, 'index.js'),
        path.join(resolved, 'index.jsx')
      ];
      if (!candidates.some(c => fs.existsSync(c))) {
        issues.push({ file, type: 'BROKEN_IMPORT', detail: `Missing import target: ${imp}` });
      }
    }
  }

  // 5. Check for router.push/replace without useRouter or missing React hooks imports
  if ((content.includes('useState(') && !content.includes('useState')) ||
      (content.includes('useEffect(') && !/\buseEffect\b/.test(content.split('\n').slice(0, 15).join('\n')))) {
    issues.push({ file, type: 'MISSING_HOOK_IMPORT', detail: 'Hook may not be imported at top' });
  }

  // 6. Check for JSX syntax / compilation via Next babel
  try {
    const babel = require('../frontend/node_modules/next/dist/compiled/babel/core');
    babel.transformSync(content, {
      filename: file,
      presets: [require.resolve('../frontend/node_modules/next/babel')],
      ast: false,
      code: false
    });
  } catch (err) {
    issues.push({ file, type: 'BABEL_PARSE_ERROR', detail: err.message.split('\n')[0] });
  }
}

console.log(`Found ${issues.length} potential issues:\n`);
for (const iss of issues) {
  console.log(`[${iss.type}] ${iss.file}${iss.line ? ':' + iss.line : ''} -> ${iss.detail}`);
}
