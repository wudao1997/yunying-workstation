// 只保留内存中的最后可显示视频帧，不保存摄像头录像；定格前调用以避免SDK释放后出现黑图。
export function freezeVideo(video){
  if(!video||video.readyState<2||!video.videoWidth||!video.videoHeight)return null;
  try{
    const canvas=document.createElement('canvas');canvas.width=Math.min(1920,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.88);
    if(data.length>2*1024*1024)data=canvas.toDataURL('image/jpeg',.6);
    return data.length<=2*1024*1024?data:null;
  }catch{return null;}
}
