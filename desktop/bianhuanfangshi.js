// Xmax变换条件统一入口：开播和中途切换使用相同提示词；换装时显式恢复原人物脸部。
export function transformation(task){
  if(task==='clothing')return {prompt:'视频中人物衣服替换成参考图中衣服，保持原人物面部、头部、发型、动作及原视频背景不变',faceRestoration:true,label:'只换服装'};
  if(task==='character')return {prompt:'视频中角色替换成参考图中角色，人物外貌、发型和服装参考图片，跟随原人物动作和表情，保持原视频背景不变',faceRestoration:false,label:'人物＋服装'};
  throw Error('无效的变换方式');
}
