# lancy.site

Lancy（兰心）AI 实验室个人作品站。首页由 3D 工作台、全息人物介绍、项目列表和联系区组成，右上角「数字星球」进入 [我的小宇宙](design/digital-planet/)。

## 项目介绍

目前仅开放简历工作台，其余项目入口已隐藏。

| 项目 | 链接 | 说明 |
|------|------|------|
| 📄 简历工作台 | [resume.lancy.site](https://resume.lancy.site) | 简历编辑、本地关键词与 ATS 检查 |

## SEO / AI 搜索优化

### 已配置
- `robots.txt` — 允许所有爬虫抓取
- `sitemap.xml` — 主域名的首页与数字星球；子域名由各自站点地图提交
- `index.html` — 完整 meta 标签 + Open Graph + Twitter Card + JSON-LD 结构化数据
- 语义化 HTML、主导航和静态项目链接，WebGL 不可用时展示预渲染画面

### JSON-LD 结构化数据
- `WebSite` 类型（站点和作者）
- `ItemList` 类型（列出所有 AI 工具，利于 AI 搜索索引）

## 技术栈

- 纯静态 HTML + CSS + JavaScript
- Three.js 工作台、人物骨骼动画和滚动扫描效果
- 无构建步骤，部署在 GitHub Pages

## 部署

- 主域名 `lancy.site` → GitHub Pages
- 各子域名对应不同项目独立部署

本地可在站点目录运行 `python -m http.server 3000 --bind 127.0.0.1` 并访问 `http://127.0.0.1:3000/`。直接打开 HTML 时浏览器可能禁止 ES 模块和 GLB 加载。

## 首页场景

- `home.css` 和 `js/home.js` 控制响应式布局、导航、项目卡片和滚动进度。
- `js/studio.js` 生成工作台。三个场景共用 `js/scenes.js` 中的渲染器和人物，使用 `models/lancy-head.glb` 与挥手骨骼模型。头像绑定逻辑由首页和艺廊共用，位于 `js/portrait.js`。
- 首屏和全息介绍共用固定画布。滚动进度控制转椅、坐立姿势和镜头，反向滚动可回到坐姿。首页在加载头像后单独调整后颈与发际线，原始 GLB 和艺廊比例保持不变。系统开启减少动态效果时跳过转场。
- 调整模型和镜头时，同步更新 `images/home-*.webp` 静态预览。Urbanist 字体及其许可证位于 `vendor/`。

## 数字星球

- 首页与站点地图使用 `/design/digital-planet/`。`planet.html` 仅用于兼容旧链接，脚本跳转时保留查询参数和章节锚点。
- 底部切换五幕，右上角菜单提供自由探索、艺廊、简历工作台、显示与声音以及视角控制。左上角品牌链接返回首页。
- `design/digital-planet/controls.js` 统一管理实时和静态版的章节操作，`sample.js` 负责镜头和探索。可通过 `?detail=static#act-4` 检查静态版第四幕。详见[验收记录](design/digital-planet/design-qa.md)。

## 添加新项目

在 `js/projects.js` 中新增项目配置，首页据此生成项目卡片。数字星球中的作品链接在 `design/digital-planet/index.html` 单独维护。

添加后同步更新：
1. 新项目所在子站的 sitemap；主站 `sitemap.xml` 仅列出主域名页面
2. `README.md` — 更新项目表格
3. `index.html` — 更新 JSON-LD 的 `ItemList` 与静态链接

旧版星球的设计稿与脚本仍在仓库中，当前页面不再加载 `js/planet.js` 和 `js/app.js`。

## License

MIT
