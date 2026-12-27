# 精度实验室 · 软件工程作品集

[在线试用](https://liu826041.github.io/precision-portfolio/) · [接口文档](docs/api.md) · [架构与取舍](docs/architecture.md) · [面试演示](docs/interview.md)

[![验证和发布状态](https://github.com/liu826041/precision-portfolio/actions/workflows/verify.yml/badge.svg)](https://github.com/liu826041/precision-portfolio/actions/workflows/verify.yml)

输入 `sqrt(2) + pct(25)` 可以看到每个函数和运算符的求值结果。全栈版默认使用 Java 计算，页面显示与浏览器引擎的核对结果和每次 Java 求值耗时。Java 请求失败时，浏览器继续计算，并提供重试入口。

多步算式可以逐步回放。按 Enter 保存计算，历史中可以恢复算式和舍入设置，或导出最近 12 条记录为 CSV 和 JSON。JSON 保留原始字符串，CSV 会为可能被电子表格当作公式的字段添加文本前缀。

```mermaid
flowchart LR
    U[浏览器] --> P[Vue / TypeScript 页面]
    P -->|配置了 Java 入口| N[Nginx 反向代理与限流]
    N --> A[Spring Boot API]
    A --> J[Java 解析器 / BigDecimal]
    P -->|本地计算或故障降级| D[TypeScript 解析器 / decimal.js]
    J --> R[结果、操作数、求值步骤与耗时]
    D --> R
    P --> H[本地历史和可分享算式]
```

## 当前部署

| 环境 | 计算方式 |
| --- | --- |
| GitHub Pages 公开演示 | 浏览器引擎 |
| Docker Compose 全栈 | Java 优先，超时或不可用时切到浏览器 |
| 配置 Java HTTPS 地址的 Pages | Java 优先，连接故障时切到浏览器 |

本地 Spring Boot 实测。图中的求值耗时和请求编号来自实际的同源 HTTP 响应。

<img src="frontend/public/evidence/java-calculation.png" width="550" alt="Java 结果为 3，与浏览器核对一致，页面显示实际求值耗时和请求编号。">

## 全栈运行

在仓库根目录执行，打开 `http://127.0.0.1:8080`。

```sh
docker compose up --build -d
```

Nginx 代理页面和 `/api/calc/evaluate`。默认只绑定本机，Java 容器的端口由 Nginx 在容器网络内访问。

```sh
curl http://127.0.0.1:8080/api/calc/evaluate \
  -H 'Content-Type: application/json' \
  -d '{"expression":"sqrt(4)+pct(25)","format":{"scale":1,"rounding":"HALF_UP"}}'
```

响应结果为 `"2.3"`，并附带每步操作数、34 位计算精度和实际服务端求值耗时。OpenAPI 文件位于 `/api/openapi.yaml`。健康检查位于 `/actuator/health`。

## 本地开发与测试

打开两个终端，均在仓库根目录运行。使用 [JDK 25 LTS](https://www.oracle.com/java/technologies/java-se-support-roadmap.html)、Maven 和 Node.js 24。

```sh
mvn spring-boot:run
```

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Vite 开发服务代理 `/api` 到本机的 Spring Boot。Windows 可用 `mvn.cmd` 与 `npm.cmd`。

```sh
npm --prefix frontend test
npm --prefix frontend run build
mvn -B clean verify
node scripts/smoke-test.mjs
npm --prefix frontend exec -- playwright install --only-shell chromium
npm --prefix frontend run test:e2e
```

Maven 将构建后的前端静态文件和 Java API 打进同一个 JAR。TypeScript 和 Java 各跑 51 项测试，共用 [表达式契约](contracts/calculation-cases.json)。Playwright 用真实的 Spring Boot 服务验证分享链接、历史导出、回放和 Java 断线恢复，另用固定种子生成 96 条算式比较两端结果和全部步骤。GitHub Actions 同时运行 HTTP 冒烟测试与 Nginx 容器验证，验证通过后发布 Pages。

2026 年 12 月 27 日通过 Lighthouse 13.9.1 的默认移动端配置对 Pages 生产构建做了一次本地审计。性能、无障碍、最佳实践、SEO 四项均为 100 分。

## 将 Pages 接到线上 Java

1. 将 Compose 服务部署到自己的服务器或容器平台，通过 HTTPS 网关转发到 Nginx。可通过 `PORTFOLIO_BIND` 与 `PORTFOLIO_PORT` 控制绑定地址和端口。
2. 如果 Java 和页面位于不同的 origin，设置 `CALC_ALLOWED_ORIGINS=https://liu826041.github.io`。也可以用逗号分隔多个完整 origin。
3. 将 GitHub 仓库变量 `PUBLIC_CALC_API_ORIGIN` 指向 Java 服务的 HTTPS origin，不包含 `/api` 路径。重新运行验证发布工作流后，确认页面默认显示「Java 引擎」并可查看请求编号。
4. 若前面还有反代或负载均衡器，在 Nginx 中按实际网络配置可信代理的真实客户端地址，否则网关会按前置代理共享限额。限流的当前规则是每个客户端地址每秒 10 次，允许 15 次突发。

## 目录

```text
frontend/     Vue、TypeScript 解析器和个人主页
src/          Spring Boot 计算接口、Java 解析器和 JUnit 测试
contracts/    双端共享的表达式契约
deploy/       Nginx 网关配置
docs/         架构、接口、公开部署方式
scripts/      全栈 HTTP 冒烟验证
.github/      GitHub Actions 验证和 Pages 发布
```

公开姓名、简历、联系方式可在 [个人资料配置](frontend/src/content/profile.ts) 中填写。项目经历使用适合公开的文字简介。
