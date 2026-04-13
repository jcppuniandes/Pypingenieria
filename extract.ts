import fs from 'fs';
import path from 'path';

const content = fs.readFileSync(path.join(process.cwd(), 'public/knowledgeBase.json'), 'utf8');

// Evaluate the array string as JavaScript
const array = eval(content);

// Write it back as valid JSON
fs.writeFileSync(path.join(process.cwd(), 'public/knowledgeBase.json'), JSON.stringify(array, null, 2));
console.log('Successfully converted to valid JSON');
