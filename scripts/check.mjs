import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const html=await readFile(resolve(root,'dist/index.html'),'utf8');
const js=await readFile(resolve(root,'dist/app.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const missing=[...new Set([...js.matchAll(/\$\("([^"\n]+)"\)/g)].map(m=>m[1]))].filter(id=>!ids.includes(id));
const duplicate=ids.filter((id,index)=>ids.indexOf(id)!==index);
if(missing.length||duplicate.length)throw new Error('DOM contract failed: '+JSON.stringify({missing,duplicate}));
const manifest=JSON.parse(await readFile(resolve(root,'docs/vendor-manifest.json'),'utf8'));
for(const entry of manifest.files){const bytes=await readFile(resolve(root,'dist',entry.file));if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Asset changed: '+entry.file);}
for(const path of ['dist/index.html','dist/app.js','dist/styles.css','dist/engine.js','dist/vision.js','dist/assets/workday.png','dist/assets/weekend.png','README.md','LICENSE'])if(!(await stat(resolve(root,path))).isFile())throw new Error('Missing '+path);
console.log(`DOM contract passed; ${manifest.files.length} pinned library/model hashes verified.`);
