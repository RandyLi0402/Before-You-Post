/** Genuine, local ML inference. No photo, text or detections are sent to a server. */
const asset = path => new URL(path,import.meta.url).href;
let ocrWorkerPromise=null,faceDetectorPromise=null;
let serial=Promise.resolve();
let logger=()=>{};

export function normalizeBox(box,width,height,pad=0){
  if(!box||![box.x,box.y,box.w,box.h,width,height,pad].every(Number.isFinite)||width<=0||height<=0||box.w<=0||box.h<=0||pad<0)return null;
  if(![box.x-pad,box.y-pad,box.x+box.w+pad,box.y+box.h+pad].every(Number.isFinite))return null;
  const x=Math.max(0,(box.x-pad)/width),y=Math.max(0,(box.y-pad)/height);
  const right=Math.min(1,(box.x+box.w+pad)/width),bottom=Math.min(1,(box.y+box.h+pad)/height);
  return right>x&&bottom>y?{x,y,w:right-x,h:bottom-y}:null;
}

export function regionsFromOCR(data,width,height){
  const lines=[];
  for(const block of data?.blocks||[])for(const paragraph of block.paragraphs||[])for(const line of paragraph.lines||[]){
    const b=line.bbox;
    const text=typeof line.text==='string'?line.text.trim():'';
    if(!text||text.length>1500||!b)continue;
    const bbox=normalizeBox({x:b.x0,y:b.y0,w:b.x1-b.x0,h:b.y1-b.y0},width,height,3);
    if(bbox)lines.push({id:`text-${lines.length}`,kind:'text',text,confidence:Number.isFinite(line.confidence)?Math.max(0,Math.min(1,line.confidence/100)):null,bbox});
  }
  return lines.slice(0,400);
}

export function regionsFromFaces(result,width,height){
  return (result?.detections||[]).slice(0,50).flatMap((d,index)=>{
    const b=d.boundingBox;if(!b)return [];
    const pad=Math.max(b.width,b.height)*.15;
    const bbox=normalizeBox({x:b.originX,y:b.originY,w:b.width,h:b.height},width,height,pad);
    const score=d.categories?.[0]?.score;
    const confidence=typeof score==='number'&&Number.isFinite(score)?Math.max(0,Math.min(1,score)):null;
    return bbox?[{id:`face-${index}`,kind:'face',text:'Face detected',confidence,bbox}]:[];
  });
}

function aborted(signal){if(signal?.aborted)throw new DOMException('Scan cancelled.','AbortError');}
async function ocr(){
  if(!ocrWorkerPromise){
    ocrWorkerPromise=(async()=>{
      const {default:Tesseract}=await import('./vendor/tesseract/tesseract.esm.min.js');
      const {createWorker}=Tesseract;
      const worker=await createWorker('eng',1,{
        workerPath:asset('./vendor/tesseract/worker.min.js'),
        corePath:asset('./vendor/tesseract-core'),
        langPath:asset('./models'),gzip:true,cacheMethod:'none',workerBlobURL:false,
        logger:message=>logger(message)
      });
      await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
      return worker;
    })().catch(error=>{ocrWorkerPromise=null;throw error;});
  }
  return ocrWorkerPromise;
}
async function faces(){
  if(!faceDetectorPromise){
    faceDetectorPromise=(async()=>{
      const {FilesetResolver,FaceDetector}=await import('./vendor/mediapipe/vision_bundle.mjs');
      const files=await FilesetResolver.forVisionTasks(asset('./vendor/mediapipe/wasm'));
      return FaceDetector.createFromOptions(files,{
        baseOptions:{modelAssetPath:asset('./models/blaze_face_short_range.tflite'),delegate:'CPU'},
        runningMode:'IMAGE',minDetectionConfidence:.45
      });
    })().catch(error=>{faceDetectorPromise=null;throw error;});
  }
  return faceDetectorPromise;
}

export async function analyzeImage(image,onProgress=()=>{},{signal}={}){
  aborted(signal);
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width*height>40_000_000)throw new Error('Choose an image under 40 megapixels.');
  // Snapshot pixels before awaiting, so replacing the upload cannot change an in-flight scan.
  const scale=Math.min(1,1800/Math.max(width,height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('This browser does not support image analysis.');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const run=async()=>{
    aborted(signal);const start=performance.now();const regions=[],engines=[];
    const progress=(message,value)=>{if(!signal?.aborted)onProgress({message,status:message,progress:value});};
    logger=m=>progress(m.status==='recognizing text'?'Reading visible text…':'Loading local text model…',m.progress??0);
    try{
      progress('Reading visible text…',0);const worker=await ocr();aborted(signal);
      const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});aborted(signal);
      regions.push(...regionsFromOCR(data,canvas.width,canvas.height));
      engines.push({name:'Text recognition',status:'ready',model:'Tesseract LSTM English',count:regions.length});
    }catch(error){if(signal?.aborted)throw error;engines.push({name:'Text recognition',status:'error',error:'Text recognition could not run. Reload and try again; manual redaction remains available.'});}
    try{
      progress('Looking for faces…',.85);aborted(signal);const detector=await faces();aborted(signal);
      const detected=regionsFromFaces(detector.detect(canvas),canvas.width,canvas.height);
      regions.push(...detected);engines.push({name:'Face detection',status:'ready',model:'MediaPipe BlazeFace',count:detected.length});
    }catch(error){if(signal?.aborted)throw error;engines.push({name:'Face detection',status:'error',error:'Face detection could not run. Review people in the photo and add masks manually.'});}
    aborted(signal);logger=()=>{};progress(engines.some(e=>e.status==='error')?'Review incomplete':'Review ready',1);
    return {width:canvas.width,height:canvas.height,regions,engines,elapsedMs:Math.round(performance.now()-start),
      coverage:'Local English text recognition and face detection. Visual-only landmarks, handwriting, non-English text, hidden metadata and many contextual clues may be missed.'};
  };
  const result=serial.catch(()=>{}).then(run);serial=result.catch(()=>{});return result;
}
