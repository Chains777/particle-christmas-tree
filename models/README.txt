可选离线/国内加速手势模型目录（models/）

默认情况下，点击「开启 AI 手势」会从 Google 官方 CDN 下载 hand_landmarker.task（约 7.5 MB）。
若你计划将项目部署到 GitHub Pages 分享给无代理环境的朋友顺畅使用手势，可预先下载模型文件：

  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task

将其放到此目录下命名为：

  models/hand_landmarker.task

程序会自动优先读取此本地文件；若不存在则会回退使用官方在线模型地址。
（即使无法加载手势模型，所有 3D 粒子树展示与鼠标拖拽/缩放/按钮交互均完全可用。）
