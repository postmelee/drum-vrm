import { compareDrums } from './adtof';
import type { AnalysisPreview } from './recording-analysis';
import { ONSET_RATE } from './recording-sync';
import { MAX_MIDI_SECONDS } from './studio-time';

const rate=44100;

// The last section is exactly the mono f32le input of the model. No codec
// delay or additional alignment. The cacheable result owns no views of it.
export function unpackComparison(payload:ArrayBuffer,featureBytes:number,videoId:string) {
  if (!Number.isInteger(featureBytes) || featureBytes<4 || featureBytes%4 || featureBytes>payload.byteLength)
    throw Error('Invalid feature size');
  const data=compareDrums(payload.slice(0,featureBytes));
  let preview:AnalysisPreview|undefined;
  if (featureBytes<payload.byteLength) {
    const samples=new Float32Array(payload,featureBytes);
    const frames=new DataView(payload).getUint32(0,true)/4;
    if (samples.length>MAX_MIDI_SECONDS*rate || Math.abs(samples.length/rate-frames/ONSET_RATE)>.006 ||
        !samples.every(Number.isFinite)) throw Error('Recording and analysis do not match');
    const buffer=new AudioBuffer({numberOfChannels:1,sampleRate:rate,length:samples.length});
    buffer.copyToChannel(samples,0);
    preview={recording:{videoId,delay:0,buffer}};
  }
  return {data,preview};
}
