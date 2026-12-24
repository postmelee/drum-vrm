import { analyseStrokes, type StrokeNote } from './stroke-analysis';

self.onmessage=({data}:{data:{samples:Float32Array;hits:StrokeNote[];duration:number}})=>{
  self.postMessage(analyseStrokes(data.samples,data.hits,data.duration));
};
