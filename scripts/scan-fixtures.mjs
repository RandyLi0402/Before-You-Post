// Runs the real OCR neural network, not prepared recognition output.
import {createWorker} from 'tesseract.js';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {regionsFromOCR} from '../dist/vision.js';
import {reviewRegions} from '../dist/engine.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const worker=await createWorker('eng',1,{langPath:resolve(root,'dist/models'),cacheMethod:'none'});
try{
  await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
  const reports=[];
  for(const [name,width,height] of [['workday',1536,1024],['weekend',1536,1024]]){
    const start=performance.now();
    const {data}=await worker.recognize(resolve(root,`dist/assets/${name}.png`),{}, {text:true,blocks:true});
    const regions=regionsFromOCR(data,width,height);
    const review=reviewRegions(regions,{width,height});
    reports.push({sample:name,mode:'actual_local_OCR_model_run',elapsedMs:Math.round(performance.now()-start),recognizedText:data.text,
      regions,clues:review.clues,connections:review.connections});
    console.log(`${name}: ${regions.length} text regions, ${review.clues.length} review clues, ${review.connections.length} connections.`);
    console.log(data.text);
  }
  if(process.argv.includes('--save')){
    const report=reports.find(item=>item.sample==='workday');
    await writeFile(resolve(root,'tests/fixtures/workday-ocr.json'),JSON.stringify({sample:'workday',mode:report.mode,engine:'Tesseract.js 7.0.0, English LSTM',scope:'Normalized OCR output from a fictional sample for regression testing, not an accuracy benchmark.',regions:report.regions},null,2)+'\n');
  }
}finally{await worker.terminate();}
