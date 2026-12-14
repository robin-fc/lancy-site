# lancy.site

Lancy（兰心）AI 实验室个人作品站。首页由 3D 工作台、全息人物介绍、项目列表和联系区组成，原数字星球与艺廊保留在 `planet.html`。

## 项目介绍

展示多个 AI 工作流项目：

| 项目 | 链接 | 说明 |
|------|------|------|
| 📄 AI 简历助手 | [resume.lancy.site](https://resume.lancy.site) | JD 匹配、ATS 检查与简历改写 |
| 🛒 电商生视频 | [ecommerce.lancy.site](https://ecommerce.lancy.site) | 商品短视频 AI 生成 |
| 📝 公众号优化 | [blog.lancy.site](https://blog.lancy.site) | 公众号内容创作工具 |
| 📈 AI 选股器 | [stock.lancy.site](https://stock.lancy.site) | AI 驱动的智能选股平台 |
| 🎨 AI 海报生成 | [poster.lancy.site](https://poster.lancy.site) | 输入文案自动生成精美海报 |
| 📈 AI 量化交易 | [quant.lancy.site](https://quant.lancy.site) | 基于 AI 的量化交易系统 |

## SEO / AI 搜索优化

### 已配置
- `robots.txt` — 允许所有爬虫抓取
- `sitemap.xml` — XML 站点地图（包含所有子站点）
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

## 添加新项目

在 `js/projects.js` 中新增项目配置，包括名称、链接、缩略图、功能、星球坐标和地点圈尺寸。页面会自动生成首页卡片、星球地点与底部实验索引。

添加后同步更新：
1. `sitemap.xml` — 新增 `<url>` 条目
2. `README.md` — 更新项目表格
3. `index.html` 和 `planet.html` — 更新 JSON-LD 的 `ItemList` 与静态链接

设计稿保存在 `design/lancy-lab-ui-concept.svg`，Three.js 渲染逻辑位于 `js/planet.js`，项目面板与背景图切换位于 `js/app.js`。

## License

MIT
