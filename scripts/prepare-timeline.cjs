const { copyFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const output = process.argv[2] || 'frontend/assets/vendor';
mkdirSync(output, { recursive: true });
copyFileSync('node_modules/chart.js/dist/chart.umd.min.js', join(output, 'chart.umd.min.js'));
copyFileSync('node_modules/chart.js/LICENSE.md', join(output, 'chart.LICENSE.md'));
