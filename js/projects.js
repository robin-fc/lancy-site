export const projects = [
  {
    id: "resume", lab: "01", short: "RESUME", title: "简历工作台",
    kicker: "CAREER INTELLIGENCE",
    description: "在浏览器编辑简历，按本地规则检查岗位关键词与 ATS 清单，导出备份、Markdown 或打印 PDF。",
    url: "https://resume.lancy.site", image: "images/resume.svg",
    capabilities: ["简历编辑", "关键词检查", "本地保存", "打印 PDF"],
    lat: 30, lon: -38, size: 64
  },
  {
    id: "ecommerce", lab: "02", short: "COMMERCE", title: "商品视频制作台",
    kicker: "GENERATIVE COMMERCE",
    description: "整理商品脚本与镜头素材，导出本地静音 WebM 或素材包；可选自配 Vidu 服务生成单镜头片段。",
    url: "https://ecommerce.lancy.site", image: "images/generated_image_1773826864_0.jpg",
    capabilities: ["脚本编辑", "镜头编排", "静音 WebM", "项目备份"],
    lat: 38, lon: 14, size: 50
  },
  {
    id: "blog", lab: "03", short: "BLOG", title: "墨刻公众号排版",
    kicker: "CONTENT INTELLIGENCE",
    description: "导入 Markdown 或编辑富文本，选择五套版式并检查手机预览，复制到公众号或导出文章备份。",
    url: "https://blog.lancy.site", image: "images/generated_image_1773826890_0.jpg",
    capabilities: ["文章排版", "手机预览", "微信复制", "草稿备份"],
    lat: 18, lon: 47, size: 42
  },
  {
    id: "stock", lab: "04", short: "STOCK", title: "A 股研究台",
    kicker: "SIGNAL INTELLIGENCE",
    description: "获取或导入历史日线，核对技术指标与筛选条件，保存比较、研究笔记及可恢复的本地备份。",
    url: "https://stock.lancy.site", image: "images/stock.jpg",
    capabilities: ["历史日线", "技术指标", "自选比较", "研究笔记"],
    lat: -18, lon: -11, size: 78
  },
  {
    id: "poster", lab: "05", short: "POSTER", title: "拾光海报",
    kicker: "VISUAL SYNTHESIS",
    description: "用三种模板编辑活动文案、配色与背景，预览多种尺寸并导出高清 PNG 或可编辑 SVG。",
    url: "https://poster.lancy.site", image: "images/poster.png",
    capabilities: ["模板排版", "背景编辑", "多种尺寸", "高清导出"],
    lat: -7, lon: -50, size: 58
  },
  {
    id: "quant", lab: "06", short: "QUANT", title: "量化研究与回测",
    kicker: "QUANTITATIVE SYSTEMS",
    description: "用规则与历史 OHLCV 检验现货做多策略，计入手续费和滑点，比较回测并导出完整研究快照。",
    url: "https://quant.lancy.site", image: "images/quant.png",
    capabilities: ["规则校验", "本地回测", "成本设置", "复现导出"],
    lat: 5, lon: 25, size: 70
  }
];
