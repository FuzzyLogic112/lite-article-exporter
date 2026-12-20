# <img src="store/icon-128.png" width="38" alt=""> 净页 · Clean Page

把网页正文或一段选文保存为 **Word、PDF、Markdown 或 TXT**。导出前可逐段删改，图片随文保存。支持 Edge 和 Chrome，中英文界面，无需账号。

[项目官网](https://fuzzylogic112.github.io/lite-article-exporter/) · [下载 v1.2.1 安装包](https://github.com/FuzzyLogic112/lite-article-exporter/releases/download/v1.2.1/CleanPage-1.2.1.zip) · [安装步骤](#安装) · [隐私说明](#隐私) · [验收记录](1.2.1-验收.md) · [MIT 许可](LICENSE)

![净页正文预览窗口，右侧的删除按钮可以去掉不需要的段落](store/01.png)

## 安装

先下载上方的扩展 ZIP，解压到一个可以长期保留的文件夹。两个浏览器使用同一份安装包。GitHub 的 Source code 压缩包需要先构建。

1. 在 Edge 地址栏输入 `edge://extensions`，在 Chrome 输入 `chrome://extensions`。
2. 打开“开发者模式”，点击“加载已解压的扩展程序”，选择直接包含 `manifest.json` 的文件夹。
3. 在扩展菜单里固定净页。打开一篇网页文章，点击净页图标。浏览器内部页和部分商店页面无法使用扩展。

## 导出整篇文章

点击段落旁的 × 删除多余内容，点“撤销删除”恢复。预览中的修改只影响导出的文件。选择格式后点击“导出文档”，文件名默认为 `文章标题_YYYY-MM-DD`。

| 使用场景 | 选择格式 | 保存内容 |
| --- | --- | --- |
| 继续编辑 | Word | 标题层级、段落及内嵌图片 |
| 打印或传阅 | PDF | 中文字体子集和正文图片 |
| 作为笔记单文件归档 | Markdown · Base64 | 图片写入 .md 文件，阅读器需支持 data URI |
| 单独管理图片 | Markdown · ZIP | 解压后将 .md 和 images 文件夹放在一起 |
| 断网摘录 | TXT | 已打开网页的纯文字 |

![在预览窗口选择 Markdown ZIP，文章与图片一起打包](store/02.png)

## 只保存选中的文字

在原网页选中一段文字，右键选择“导出所选内容”。文章标题仅用于文件命名，摘录正文不附加标题或来源。

![右键导出选区后的预览，只显示选中的内容](store/03.png)

## 排版和快捷键

- **排版**　Word 指定微软雅黑，未安装时由系统替代。PDF 内嵌由思源黑体简体中文版本生成的静态字体子集。正文 12 pt、1.5 倍行距。保留标题层级。罕见字符和 emoji 覆盖取决于字体。
- **快捷键**　Alt + Shift + D 自动按上次格式导出整篇，首次为 Word。若被占用，在 `chrome://extensions/shortcuts` 或 `edge://extensions/shortcuts` 重新绑定。设置页可改默认格式，点 English 切换语言。
- **离线**　已打开的网页可离线导出 TXT，保存前无需下载字体。图片建议联网导出。

## 图片与访问限制

使用通用正文和懒加载属性识别规则。建议等待网页载入后再导出，并保持源标签页可见。扩展会读取原图，若跨域策略阻止读取，会尝试在原页面短暂单独展示图片，通过浏览器截取当前可见区域，在内存核对边框并裁出图片。此时清晰度受视口限制，动图保存为静态画面。完整画面不会写入文件或上传。

登录限制、已过期链接、跨域子框架、受保护页面和未加载的内容可能无法读取。识别到图片但无法嵌入时，会提示数量，可取消或保留缺图标记。页面背景图、视频和动态画布不属于正文 img 图片。请在预览中核对正文，尤其是长文和复杂布局。

## 隐私

净页不收集任何用户数据，不上传网页、选区、截图或导出文件。无账号、遥测、广告和分析服务。只在浏览器本机保存语言和格式偏好。预览和嵌图可能向原网页引用的图片地址发起正常读取请求。下载记录由浏览器管理。

只申请 activeTab、scripting、contextMenus、downloads、storage，分别用于临时访问当前页、执行提取、选区菜单、本机下载与偏好设置。没有常驻网站权限。不会在后台遍历浏览历史。

## 从源码构建

```sh
git clone https://github.com/FuzzyLogic112/lite-article-exporter.git
cd lite-article-exporter
npm ci
npm run lint
npm run package
```

加载生成的 `dist` 文件夹即可调试。源码入口包括 [页面提取](src/read.ts)、[预览与导出](src/popup/main.ts)、[图片处理](src/popup/images.ts) 和 [文档转换](src/utils/exporters.ts)。

### 构建环境与测试

使用 Node.js 20.19 或更新版本，执行 `npm ci`、`npm run lint`、`npm run package`。dist 为扩展文件，packages 下的两个 ZIP 分别供 Chrome 和 Edge 提交，商店截图、图标和文案在 store 目录。两个 ZIP 使用相同的 MV3 文件。

安装 Chrome 和 Edge 后运行 `npm test` 和 `node tests/check.mjs msedge`。测试使用隔离的临时用户目录。可在浏览器名后追加公开文章 URL 和格式（docx、pdf、md、zip、txt）进行实站测试。验收记录见 [验收.md](验收.md)。

## 来源与授权

基于 [Imd11/lite-article-exporter](https://github.com/Imd11/lite-article-exporter) 的 1e09a94 修改，保留原 MIT [LICENSE](LICENSE) 和 Copyright (c) 2026 Yang。复用 Vite / TypeScript 工程、Readability、PDF 字体加载和断行逻辑及打包流程。改为用户主动触发，新增双语预览、删段、选区、图片内嵌与 ZIP、中文排版和快捷导出。

[Adobe 思源黑体](https://github.com/adobe-fonts/source-han-sans) 使用 SIL OFL 1.1。由 SourceHanSansCN-VF.ttf 固定为 400 字重，派生字体更名 CleanHan，授权见 public/assets/fonts/OFL.txt。扩展包内附 LICENSE.txt、THIRD_PARTY.txt 及字体授权。
