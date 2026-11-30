import {createWorker} from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import modelPath from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';

export async function readMatrix(photo){
 const langPath=new URL('.',new URL(modelPath,window.location.href)).href;
 const worker=await createWorker('eng',1,{workerPath,corePath,langPath});
 try{
   const result=await worker.recognize(photo);
   return result.data.text.trim().replace(/\s+/g,' ').slice(0,180);
 }finally{await worker.terminate()}
}
