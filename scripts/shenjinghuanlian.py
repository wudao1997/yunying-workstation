"""神经换脸研究适配器：ArcFace身份特征→CrossFace→GHOST生成；保留目标现场。

遵循FaceFusion公开模型输入/归一化约定，独立实现适配；未导入其应用代码。
ArcFace预训练权重限制商业用途，本适配器先用于本地研究验证。
"""
from pathlib import Path
import cv2
import numpy as np
import mediapipe as mp

class NeuralFace:
    def __init__(self,source,backend='ghost'):
        if backend not in ['ghost','inswapper']:raise ValueError('未知神经换脸模型')
        self.backend=backend
        import torch  # 先加载PyTorch内的CUDA/cuDNN DLL。
        import onnxruntime as ort
        if not torch.cuda.is_available():raise RuntimeError('神经换脸研究模式需要可用CUDA')
        cv2.setNumThreads(2)
        self.mesh=mp.solutions.face_mesh.FaceMesh(static_image_mode=False,max_num_faces=2,min_detection_confidence=.6,min_tracking_confidence=.6)
        self.oval=sorted({i for edge in mp.solutions.face_mesh.FACEMESH_FACE_OVAL for i in edge})
        self.last_reason=''
        folder=Path(__file__).resolve().parents[1]/'models/shenjing'
        options=ort.SessionOptions();options.intra_op_num_threads=2;options.inter_op_num_threads=1
        def session(name):
            s=ort.InferenceSession(str(folder/(name+'.onnx')),sess_options=options,providers=['CUDAExecutionProvider','CPUExecutionProvider'])
            if 'CUDAExecutionProvider' not in s.get_providers():raise RuntimeError(name+' 未成功启用CUDA')
            return s
        self.recognizer=session('arcface_w600k_r50')
        self.converter=session('crossface_ghost') if backend=='ghost' else None
        self.generator=session('ghost_1_256' if backend=='ghost' else 'inswapper_128_fp16')
        image=cv2.imdecode(np.fromfile(str(source),dtype=np.uint8),cv2.IMREAD_COLOR)
        if image is None:raise RuntimeError('参考图片无法读取')
        h,w=image.shape[:2]
        if max(h,w)>1200:image=cv2.resize(image,(int(w*1200/max(h,w)),int(h*1200/max(h,w))))
        with mp.solutions.face_mesh.FaceMesh(static_image_mode=True,max_num_faces=2) as detector:
            faces=detector.process(cv2.cvtColor(image,cv2.COLOR_BGR2RGB)).multi_face_landmarks
        if not faces or len(faces)!=1:raise RuntimeError('参考图片需要一张清晰正面的人脸')
        points=self.points(faces[0],image.shape)
        crop,_=self.align(image,points,112,'recognizer')
        tensor=self.tensor(crop)
        embedding=self.recognizer.run(None,{self.recognizer.get_inputs()[0].name:tensor})[0].reshape(1,512)
        if backend=='ghost':
            self.identity=self.converter.run(None,{self.converter.get_inputs()[0].name:embedding})[0].reshape(1,512).astype(np.float32)
        else:
            import onnx
            model=onnx.load(str(folder/'inswapper_128_fp16.onnx'))
            projection=onnx.numpy_helper.to_array(model.graph.initializer[-1]).astype(np.float32)
            if projection.shape!=(512,512):raise RuntimeError('INSwapper身份映射矩阵不符')
            self.identity=embedding@projection
            self.identity=(self.identity/np.linalg.norm(self.identity)).astype(np.float32)
        self.providers={n:s.get_providers() for n,s in [('recognizer',self.recognizer),('converter',self.converter),('generator',self.generator)] if s is not None}

    @staticmethod
    def points(face,shape):
        h,w=shape[:2]
        return np.array([[p.x*w,p.y*h] for p in face.landmark],np.float32)

    @staticmethod
    def tensor(crop):
        return ((crop[:,:,::-1].astype(np.float32)/255-.5)/.5).transpose(2,0,1)[None].copy()

    @staticmethod
    def align(image,points,size,kind):
        five=np.array([(points[33]+points[133])/2,(points[362]+points[263])/2,points[1],points[61],points[291]],np.float32)
        if kind=='recognizer':
            template=np.array([[.34191607,.46157411],[.65653393,.45983393],[.500225,.64050536],[.37097589,.82469196],[.63151696,.82325089]],np.float32)
        elif kind=='inswapper':
            template=np.array([[.36167656,.40387734],[.63696719,.40235469],[.50019687,.56044219],[.38710391,.72160547],[.61507734,.72034453]],np.float32)
        else:
            template=np.array([[.35473214,.45658929],[.64526786,.45658929],[.5,.61154464],[.37913393,.776875],[.62086607,.776875]],np.float32)
        matrix,_=cv2.estimateAffinePartial2D(five,template*size,method=cv2.LMEDS)
        if matrix is None:raise RuntimeError('人脸对齐失败')
        return cv2.warpAffine(image,matrix,(size,size),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE),matrix

    def apply(self,frame):
        faces=self.mesh.process(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB)).multi_face_landmarks
        if not faces or len(faces)!=1:
            self.last_reason='未检测到人脸' if not faces else '检测到多人，暂停替换以免选错人'
            return None,None
        points=self.points(faces[0],frame.shape)
        crop,matrix=self.align(frame,points,128 if self.backend=='inswapper' else 256,self.backend if self.backend=='inswapper' else 'generator')
        if self.backend=='inswapper':
            tensor=(crop[:,:,::-1].astype(np.float32)/255).transpose(2,0,1)[None].copy()
            values=[tensor,self.identity]
            feeds={item.name: value.astype(np.float16 if item.type=='tensor(float16)' else np.float32) for item,value in zip(self.generator.get_inputs(),values)}
            output=self.generator.run(None,feeds)[0][0].transpose(1,2,0)
        else:
            output=self.generator.run(None,{'source':self.identity,'target':self.tensor(crop)})[0][0].transpose(1,2,0)*.5+.5
        output=np.clip(output*255,0,255).astype(np.uint8)[:,:,::-1]
        h,w=frame.shape[:2]
        inverse=cv2.invertAffineTransform(matrix)
        generated=cv2.warpAffine(output,inverse,(w,h),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        mask=np.zeros((h,w),np.uint8)
        cv2.fillConvexPoly(mask,cv2.convexHull(np.int32(points[self.oval])),255)
        radius=max(5,int(np.linalg.norm(points[33]-points[263])*.1)|1)
        alpha=cv2.GaussianBlur(cv2.erode(mask,np.ones((radius,radius),np.uint8)),(radius*2+1,radius*2+1),0).astype(np.float32)/255
        alpha[mask==0]=0
        result=(generated.astype(np.float32)*alpha[:,:,None]+frame.astype(np.float32)*(1-alpha[:,:,None])).astype(np.uint8)
        result[alpha==0]=frame[alpha==0]
        return result,alpha

    def close(self):self.mesh.close()
