"""现场脸部纹理迁移：提取参考脸，按实时面网格形变，仅修改原帧脸部区域。

这是轻量几何换脸预览，不是生成式身份克隆；不替换头发、服装或身体。
"""
import cv2
import mediapipe as mp
import numpy as np

class SceneFace:
    def __init__(self, source):
        cv2.setNumThreads(2)
        self.reference=cv2.imdecode(np.fromfile(str(source),dtype=np.uint8),cv2.IMREAD_COLOR)
        if self.reference is None:
            raise ValueError('参考图片无法读取')
        h,w=self.reference.shape[:2]
        scale=min(1,960/max(h,w))
        self.reference=cv2.resize(self.reference,(round(w*scale),round(h*scale)))
        self.mesh=mp.solutions.face_mesh.FaceMesh(static_image_mode=False,max_num_faces=2,
            refine_landmarks=False,min_detection_confidence=.6,min_tracking_confidence=.6)
        with mp.solutions.face_mesh.FaceMesh(static_image_mode=True,max_num_faces=2) as detector:
            faces=detector.process(cv2.cvtColor(self.reference,cv2.COLOR_BGR2RGB)).multi_face_landmarks
        if not faces or len(faces)!=1:
            raise ValueError('参考图需要包含一张清晰、正面的人脸')
        self.points=self.coordinates(faces[0],self.reference.shape)
        h,w=self.reference.shape[:2]
        subdivision=cv2.Subdiv2D((0,0,w,h))
        # 保留轮廓、五官和鼻/颊支撑点，减少冗余小三角形的CPU调用。
        keypoints={i for edge in mp.solutions.face_mesh.FACEMESH_CONTOURS for i in edge}
        keypoints.update([1,2,4,5,6,19,94,97,98,168,195,197,326,327,50,101,118,205,280,330,347,425])
        for point in self.points[sorted(keypoints)]:
            subdivision.insert(tuple(map(float,point)))
        self.triangles=[]
        for triangle in subdivision.getTriangleList().reshape(-1,3,2):
            indices=[int(np.argmin(np.sum((self.points-point)**2,axis=1))) for point in triangle]
            if len(set(indices))==3 and all(np.linalg.norm(self.points[i]-p)<1 for i,p in zip(indices,triangle)):
                self.triangles.append(indices)
        self.oval=sorted({i for edge in mp.solutions.face_mesh.FACEMESH_FACE_OVAL for i in edge})
        self.last_reason=''

    @staticmethod
    def coordinates(face,shape):
        h,w=shape[:2]
        return np.array([[np.clip(p.x*w,0,w-1.01),np.clip(p.y*h,0,h-1.01)] for p in face.landmark],dtype=np.float32)

    def apply(self,frame):
        result=self.mesh.process(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB))
        faces=result.multi_face_landmarks
        if not faces or len(faces)!=1:
            self.last_reason='未检测到人脸' if not faces else '检测到多人，已暂停换脸以免替换错人'
            return None,None
        target=self.coordinates(faces[0],frame.shape)
        # 人脸过小不贴合；侧脸和遮挡仍是当前几何预览的限制。
        eye_distance=np.linalg.norm(target[33]-target[263])
        if eye_distance<20:
            self.last_reason='人脸太小，请靠近摄像头'
            return None,None
        h,w=frame.shape[:2]
        warped=np.zeros_like(frame)
        for indices in self.triangles:
            src=self.points[indices];dst=target[indices]
            sx,sy,sw,sh=cv2.boundingRect(src);dx,dy,dw,dh=cv2.boundingRect(dst)
            if min(sw,sh,dw,dh)<1 or dw*dh>w*h//3:
                continue
            a=src-np.array([sx,sy],np.float32);b=dst-np.array([dx,dy],np.float32)
            matrix=cv2.getAffineTransform(a,b)
            tile=cv2.warpAffine(self.reference[sy:sy+sh,sx:sx+sw],matrix,(dw,dh),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT_101)
            mask=np.zeros((dh,dw),np.uint8);cv2.fillConvexPoly(mask,np.int32(np.round(b)),255)
            region=warped[dy:dy+dh,dx:dx+dw]
            region[mask>0]=tile[mask>0]
        face_mask=np.zeros((h,w),np.uint8)
        cv2.fillConvexPoly(face_mask,cv2.convexHull(np.int32(target[self.oval])),255)
        # 只在脸内羽化，脸外像素不参与混合。
        radius=max(3,int(eye_distance*.08)|1)
        inner=cv2.erode(face_mask,np.ones((radius,radius),np.uint8))
        alpha=cv2.GaussianBlur(inner,(radius*2+1,radius*2+1),0).astype(np.float32)/255
        alpha[face_mask==0]=0
        valid=(alpha>.8)&np.any(warped>0,axis=2)
        if valid.any():
            shift=frame[valid].mean(axis=0)-warped[valid].mean(axis=0)
            warped=np.clip(warped.astype(np.float32)+shift*.65,0,255).astype(np.uint8)
        # 保留口腔内部，让张嘴动作不被静态参考照片堵住。
        mouth=[78,95,88,178,87,14,317,402,318,324,308,415,310,311,312,13,82,81,80,191]
        cv2.fillPoly(alpha,[np.int32(target[mouth])],0)
        output=(warped.astype(np.float32)*alpha[:,:,None]+frame.astype(np.float32)*(1-alpha[:,:,None])).astype(np.uint8)
        output[alpha==0]=frame[alpha==0]
        return output,alpha

    def close(self):
        self.mesh.close()
