# 精度实验室 · 软件工程作品集

[打开在线作品集](https://liu826041.github.io/precision-portfolio/)

在表达式工作台输入 `(0.1 + 0.2) × 10`。页面会给出结果 `3`，同时展示 `0.1 + 0.2 = 0.3` 和 `0.3 × 10 = 3`。启动 Java 服务后，点击「Java 核算」可用独立实现核对结果和步骤。

## 功能

- 主页介绍软件工程背景和项目经历。公开姓名、邮箱、简历和项目链接在 [profile.ts](frontend/src/content/profile.ts) 集中配置。
- 工作台支持键盘、按钮、括号、一元正负号、整数幂与取余，提供即时结果、求值步骤及错误位置。
- 点「计算」或按 Enter 保存历史。历史只存在当前浏览器，最多保留 12 条。分享链接携带本次算式。
- 浏览器使用 decimal.js，服务端使用 Java BigDecimal。按 34 位有效数字和 HALF_EVEN 策略舍入。
- GitHub Pages 运行浏览器版。全栈版在同一个源上提供页面与 Java API。两种方式使用同一套前端代码。

## 本地运行

需要 Node.js 24、JDK 25 和 Maven。Windows 可直接运行 `mvn.cmd` 和 `npm.cmd`。

终端一，在仓库根目录启动 Java 服务。

```sh
mvn spring-boot:run
```

终端二，在仓库根目录启动开发版。

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

打开终端给出的地址。Vite 把 `/api` 请求代理到 `127.0.0.1:8080`。Java 服务的健康检查是 `GET /actuator/health`。

## 测试与部署

```sh
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
mvn -B verify
```

共享用例放在 [contracts/calculation-cases.json](contracts/calculation-cases.json)，覆盖运算优先级、舍入、异常输入和错误位置。GitHub Actions 同时检查两套引擎，并给主分支发布静态站点。

全栈容器构建并启动后，打开 `http://localhost:8080`。

```sh
docker build -t precision-portfolio .
docker run --rm -p 127.0.0.1:8080:8080 precision-portfolio
```

## 目录

```text
frontend/     Vue 组件、TypeScript 表达式引擎和主页内容
src/          Spring Boot API、BigDecimal 表达式引擎和 Java 测试
contracts/    双端共享的计算契约
docs/         架构、API、开源参考和后续规划
scripts/      全栈 HTTP 冒烟验证
.github/      自动验证和 Pages 工作流
```

[技术架构与功能规划](docs/architecture.md) · [接口说明](docs/api.md)
