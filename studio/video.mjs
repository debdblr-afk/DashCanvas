export class VideoStudio {
  camStream=null; recStream=null; recorder=null; chunks=[]; started=0; timer=null;
  constructor(mode,onStatus){this.mode=mode;this.onStatus=onStatus;}
  async toggleWebcam(){
    const existing=this.mode.querySelector('.webcam-overlay');
    if(this.camStream){
      this.camStream.getTracks().forEach(t=>t.stop());
      this.camStream=null;existing?.remove();this.onStatus('Webcam off');return false;
    }
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Webcam is not supported in this browser.');
    this.camStream=await navigator.mediaDevices.getUserMedia({video:{width:480,height:480,facingMode:'user'},audio:false});
    const wrap=document.createElement('div');
    wrap.className='webcam-overlay';
    wrap.innerHTML='<video autoplay muted playsinline></video><button type="button" class="btn icon-only ghost webcam-pos" title="Move corner" aria-label="Move webcam corner">⇄</button>';
    const video=wrap.querySelector('video');video.srcObject=this.camStream;
    let corner=0;const corners=['br','bl','tr','tl'];
    wrap.querySelector('.webcam-pos').addEventListener('click',()=>{corner=(corner+1)%4;wrap.dataset.corner=corners[corner];});
    this.mode.append(wrap);this.onStatus('Webcam active');return true;
  }
  async toggleRecording(title='presentation'){
    if(this.recorder&&this.recorder.state!=='inactive'){
      this.recorder.stop();return false;
    }
    if(!navigator.mediaDevices?.getDisplayMedia||typeof MediaRecorder==='undefined')throw new Error('Screen recording is not supported in this browser.');
    this.recStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30},audio:true});
    this.chunks=[];
    const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m))||'';
    this.recorder=mime?new MediaRecorder(this.recStream,{mimeType:mime}):new MediaRecorder(this.recStream);
    this.recorder.ondataavailable=e=>{if(e.data?.size)this.chunks.push(e.data);};
    this.recorder.onstop=()=>{
      clearInterval(this.timer);
      this.recStream?.getTracks().forEach(t=>t.stop());this.recStream=null;
      const blob=new Blob(this.chunks,{type:this.recorder.mimeType||'video/webm'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=`${title.replace(/[^\w-]+/g,'-')||'presentation'}.webm`;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
      this.onStatus('Recording downloaded (.webm)');
    };
    this.recStream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(this.recorder?.state==='recording')this.recorder.stop();});
    this.recorder.start(1000);this.started=Date.now();
    this.timer=setInterval(()=>{
      const s=Math.floor((Date.now()-this.started)/1000);
      this.onStatus(`REC ${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`);
    },1000);
    this.onStatus('REC 00:00');return true;
  }
  destroy(){
    clearInterval(this.timer);
    if(this.recorder?.state==='recording')this.recorder.stop();
    this.camStream?.getTracks().forEach(t=>t.stop());
    this.recStream?.getTracks().forEach(t=>t.stop());
    this.mode.querySelector('.webcam-overlay')?.remove();
  }
}
