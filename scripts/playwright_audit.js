const { chromium } = require('../frontend/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3010';

const SLUG_MAP = {
  '[slug]': {
    'advertisements': 'shree-balaji-mega-festival-electronics-sale',
    'businesses': 'shree-balaji-electronics-appliances',
    'events': 'adilabad-mega-consumer-fair-food-festival-2026',
    'categories': 'business',
    'rentals': 'sony-alpha-a7-iv-mirrorless-camera'
  },
  '[id]': {
    'admin/advertisements': '1',
    'advertisements': '1'
  }
};

function getAllPages(dir, base = '') {
  let pages = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.join(base, entry.name);
    if (entry.isDirectory()) {
      pages = pages.concat(getAllPages(full, rel));
    } else if (entry.name.endsWith('.jsx') || entry.name.endsWith('.js')) {
      if (!entry.name.startsWith('_') && !entry.name.startsWith('404')) {
        pages.push(rel.replace(/\\/g, '/'));
      }
    }
  }
  return pages;
}

function convertPageToRoute(pagePath) {
  let route = pagePath
    .replace(/\.jsx?$/, '')
    .replace(/\/index$/, '')
    .replace(/^index$/, '');
  if (!route.startsWith('/')) route = '/' + route;
  if (route.includes('[slug]')) {
    for (const [key, slug] of Object.entries(SLUG_MAP['[slug]'])) {
      if (route.includes(key)) {
        route = route.replace('[slug]', slug);
        break;
      }
    }
    route = route.replace('[slug]', 'sample-slug');
  }
  if (route.includes('[id]')) {
    for (const [key, id] of Object.entries(SLUG_MAP['[id]'])) {
      if (route.includes(key)) {
        route = route.replace('[id]', id);
        break;
      }
    }
    route = route.replace('[id]', '1');
  }
  return route;
}

async function runAudit() {
  const pages = getAllPages('frontend/pages');
  const routes = [...new Set(pages.map(convertPageToRoute))];
  console.log(`Auditing ${routes.length} routes in headless Chromium...\n`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Sign in as Admin so Admin, Owner, Staff, and Customer panels all render authenticated content!
  const loginRes = await fetch('http://localhost:5010/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@adilabadapp.com', password: 'Admin@123456' })
  }).then(r => r.json());

  if (!loginRes.success || !loginRes.token) {
    console.error('Admin login failed:', loginRes);
    process.exit(1);
  }

  await page.goto(BASE_URL + '/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate((token) => {
    localStorage.setItem('adilabad_token', token);
  }, loginRes.token);

  const report = [];

  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const pageErrors = [];
    const consoleErrors = [];
    const failedRequests = [];

    const onPageError = (err) => pageErrors.push(err.message);
    const onConsole = (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon') && !text.includes('chrome-extension')) {
          consoleErrors.push(text);
        }
      }
    };
    const onResponse = (res) => {
      if (res.status() >= 400) {
        const url = res.url();
        if (!url.includes('unsplash.com') && !url.includes('favicon')) {
          failedRequests.push(`${res.status()} ${url}`);
        }
      }
    };

    page.on('pageerror', onPageError);
    page.on('console', onConsole);
    page.on('response', onResponse);

    try {
      await page.goto(BASE_URL + route, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(700);
    } catch (e) {
      pageErrors.push('Navigation failed: ' + e.message);
    }

    page.off('pageerror', onPageError);
    page.off('console', onConsole);
    page.off('response', onResponse);

    if (pageErrors.length > 0 || consoleErrors.length > 0 || failedRequests.length > 0) {
      console.log(`[ISSUE] ${route}`);
      pageErrors.forEach(e => console.log(`   PAGEERROR: ${e}`));
      consoleErrors.forEach(e => console.log(`   CONSOLE: ${e.slice(0, 180)}`));
      failedRequests.forEach(e => console.log(`   HTTP: ${e}`));
      report.push({ route, pageErrors, consoleErrors, failedRequests });
    } else {
      process.stdout.write('.');
    }
  }

  await browser.close();

  console.log('\n\n======================================================');
  console.log(`PLAYWRIGHT AUDIT COMPLETE: ${routes.length - report.length} CLEAN, ${report.length} WITH ERRORS`);
  console.log('======================================================');

  fs.writeFileSync('scripts/playwright_audit_report.json', JSON.stringify(report, null, 2));
  process.exit(0);
}

runAudit().catch(e => { console.error(e); process.exit(1); });
