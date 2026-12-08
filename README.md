# 三国酒令（Sanguo Drinking Cards）

本项目已统一整理至 `sanguo-drinking-cards/` 目录。

## 目录结构

```text
sanguo-drinking-cards/
├── README.md                  # 项目说明
├── start.command              # macOS 双击启动脚本
├── server/
│   └── sanguo-server.rb       # 本地 HTTP 与数据同步服务（端口 8765）
├── data/
│   └── cards.json             # 40 张武将定稿技能与立绘配置
├── web/
│   ├── mobile.html            # 移动端抽卡主界面（/ 与 /mobile）
│   ├── workbench.html         # 桌面配置与立绘评审工作台（/workbench）
│   └── ui/                    # 共享样式、卡面脚本与设置页（/settings）
├── assets/
│   └── portraits/             # 全部角色立绘、缩略图与卡框贴图
└── docs/
    ├── design-card-mockup.html     # 卡面视觉设计示意图
    ├── design-mobile-prototype.html# iPhone 17 抽卡交互原型
    └── design-notes.md             # 策划与技能迭代文档
```

## 设计稿与原画

- [打开卡面模板](docs/card-template/卡面模板预览.html)。同目录存放桌面、手机预览和参考样稿。
- [界面样图](docs/interface/)收录抽卡结果与技能设置。
- [立绘原稿](artwork/portraits/)与网页素材使用相同的角色和版本名。周泰和貂蝉的局部修订另存脸部原图。
- [卡面分层素材](artwork/card-template/)包括金框、技能题签、四阵营姓名旗和双耳杯卡背。

## 启动与访问

- **双击启动**：直接双击 `start.command`，或在终端运行：
  ```bash
  /usr/bin/ruby ./server/sanguo-server.rb
  ```
- **抽卡主界面（手机 / 电脑）**：`http://127.0.0.1:8765/` 或 `http://127.0.0.1:8765/mobile`
- **牌库与技能设置页**：`http://127.0.0.1:8765/settings`
- **全量配置与立绘评审工作台**：`http://127.0.0.1:8765/workbench`
