// Builds the static site for Vercel into public/.
//
// The page loads its code from /assets/v/<build>/…, a folder unique to each deploy (vercel.json maps it back to
// frontend/assets). Browsers can then cache code for a year, and a new deploy always loads a matching set of
// files: a cached old module can never be mixed with new ones, which would stop the app from starting.
const fs = require('node:fs');

const build = (process.env.VERCEL_DEPLOYMENT_ID || Date.now().toString(36)).replace(/[^a-zA-Z0-9_-]/g, '');
fs.cpSync('frontend/assets', 'public/frontend/assets', { recursive: true });

const page = fs.readFileSync('frontend/index.html', 'utf8');
const versioned = page.replace(/(["'])\/assets\/(js|css)\//g, `$1/assets/v/${build}/$2/`);
if (versioned === page) throw new Error('index.html has no /assets/js or /assets/css references to version.');
fs.writeFileSync('public/index.html', versioned);
console.log(`Built public/index.html with assets under /assets/v/${build}/`);
