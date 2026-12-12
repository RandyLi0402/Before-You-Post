// Bundle pinned libraries and model weights so user photos never need a cloud call.
import { mkdir, copyFile, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = join(root,'dist/vendor');
const models = join(root,'dist/models');
await mkdir(vendor,{recursive:true});await mkdir(models,{recursive:true});
async function cp(source,target){await mkdir(join(vendor,target,'..'),{recursive:true});await copyFile(join(root,'node_modules',source),join(vendor,target));}
await cp('tesseract.js/dist/tesseract.esm.min.js','tesseract/tesseract.esm.min.js');
await cp('tesseract.js/dist/worker.min.js','tesseract/worker.min.js');
await cp('tesseract.js/LICENSE.md','tesseract/LICENSE.md');
await cp('tesseract.js/dist/worker.min.js.LICENSE.txt','tesseract/worker.LICENSE.txt');
await cp('tesseract.js-core/LICENSE','tesseract-core/LICENSE');
for(const name of ['tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js','tesseract-core-relaxedsimd-lstm.wasm.js'])await cp('tesseract.js-core/'+name,'tesseract-core/'+name);
await copyFile(join(root,'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),join(models,'eng.traineddata.gz'));
for (const name of ['vision_bundle.mjs','LICENSE','NOTICE']) await cp('@mediapipe/tasks-vision/'+name,'mediapipe/'+name);
for (const name of await readdir(join(root,'node_modules/@mediapipe/tasks-vision/wasm'))) {
  if (name.endsWith('.wasm')||name.endsWith('.js')) await cp('@mediapipe/tasks-vision/wasm/'+name,'mediapipe/wasm/'+name);
}
const modelName='blaze_face_short_range.tflite';
const modelURL='https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
try {await readFile(join(models,modelName));} catch {
  const response=await fetch(modelURL,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error('Could not download the face model: HTTP '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length<10000||bytes.length>5_000_000)throw new Error('Unexpected face-model size.');
  await writeFile(join(models,modelName),bytes);
}
const files=[];
async function walk(path,prefix){for(const item of await readdir(path,{withFileTypes:true})){if(item.isDirectory())await walk(join(path,item.name),prefix+item.name+'/');else {const bytes=await readFile(join(path,item.name));files.push({file:prefix+item.name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}}}
await walk(vendor,'vendor/');await walk(models,'models/');
await writeFile(join(root,'docs/vendor-manifest.json'),JSON.stringify({libraries:{'tesseract.js':'7.0.0','@mediapipe/tasks-vision':'1.4.0','@tesseract.js-data/eng':'1.0.0'},faceModelSource:modelURL,files},null,2)+'\n');
console.log(`Bundled ${files.length} library/model files; ${(files.reduce((sum,x)=>sum+x.bytes,0)/1048576).toFixed(1)} MiB.`);
