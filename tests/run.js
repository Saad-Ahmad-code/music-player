import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function runTests() {
  const testFiles = fs.readdirSync(__dirname)
    .filter(f => f.endsWith('.test.js'))
    .map(f => 'file://' + resolve(__dirname, f).replace(/\\/g, '/'));
  
  let passed = 0;
  let failed = 0;
  
  for (const file of testFiles) {
    try {
      await import(file);
      console.log(`✓ ${file}`);
      passed++;
    } catch (err) {
      console.error(`✗ ${file}:`, err.message);
      failed++;
    }
  }
  
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();