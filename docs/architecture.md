# 技术架构与功能规划

面向 Java 开发岗位的招聘方。作品集承担快速了解项目经历的任务，表达式工作台提供可立即试用的工程样例。面试演示可以从键盘输入、看步骤、Java 核算三个动作展开。

## 结构

沿用研迹的目录习惯，把前端放在 `frontend/`、Java 放在 `src/`、工程资料放在 `docs/`、操作脚本放在 `scripts/`。两套引擎共用 `contracts/` 的测试数据。

```mermaid
flowchart LR
    A[用户输入] --> B[Vue 3 工作台]
    B --> C[TypeScript 递归下降解析]
    C --> D[decimal.js 求值与步骤]
    D --> B
    B --> E[本地历史]
    B -->|点击 Java 核算| F[Spring Boot API]
    F --> G[Java 递归下降解析]
    G --> H[BigDecimal 求值与步骤]
    H --> F
    F --> B
```

| 层 | 实现 | 取舍 |
| --- | --- | --- |
| 页面 | Vue 3.5.48、TypeScript 6.0.3、Vite 8.4.6 | 保留模板类型检查和浏览器即时反馈。实测 TypeScript 7.1.2 与 vue-tsc 3.4.5 的编译入口不兼容。 |
| 服务 | JDK 25、Spring Boot 4.2.1、Actuator | 只提供计算与健康检查接口，方便运行、演示和复现。 |
| 算法 | 双端递归下降、显式运算符、十进制字符串结果 | 明确结合性和舍入时机，比较结果及计算步骤。 |
| 状态 | 浏览器本地历史、查询参数保存分享算式 | 首版的历史只需要在一台设备上复用。 |
| 发布 | GitHub Actions、Pages、全栈 Docker 镜像 | 主页能独立运行。Java 核算通过同源服务启用。 |

精度定义为 34 位有效数字，使用 HALF_EVEN。每个数字和每次二元运算按此规则舍入。整数幂先求正幂再舍入，负整数幂取倒数后再舍入。取余采用向零截断商，因此余数的符号跟随被除数。API 用字符串表达十进制结果，避免 JSON 客户端自动还原成二进制浮点数。

运算规则可从下列例子复现。

| 表达式 | 结果 | 行为 |
| --- | --- | --- |
| `0.1 + 0.2` | `0.3` | 十进制加法 |
| `-2^2` | `-4` | 幂优先于一元负号 |
| `2^3^2` | `512` | 幂从右侧结合 |
| `2^-3` | `0.125` | 负整数指数 |
| `1/3` | `0.3333333333333333333333333333333333` | 34 位有效数字 |
| `1/0` | `DIVIDE_BY_ZERO` | 提供运算符位置 |

## 开源参考

- [Once UI Magic Portfolio](https://github.com/once-ui-system/magic-portfolio) 用项目案例组织内容。本项目把计算器放进首屏，可以在阅读项目经历前操作。
- [Microsoft Calculator](https://github.com/microsoft/calculator) 有标准计算、键盘使用和历史。本项目增加了逐步求值、可分享的算式和 Java 核算。
- [math.js](https://github.com/josdejong/mathjs) 把表达式解析和数值类型作为独立能力。本项目控制算式语法范围，用相同契约检验两种独立实现。
- [Vue Releases](https://github.com/vuejs/core/releases)、[Vite Releases](https://github.com/vitejs/vite/releases)、[Spring Boot Releases](https://github.com/spring-projects/spring-boot/releases) 提供版本依据。部署流程参考 [Vite 的静态发布文档](https://vite.dev/guide/static-deploy.html)。

## 后续迭代

1. 完善公开的项目案例。每个案例补上本人负责的部分、一个具体技术决定、一项可复验的结果和对应证据。
2. 部署 Java 到有 HTTPS 的同源站点。运行固定数据集和固定并发的测量，记录设备、版本、样本量、p50、p95 与失败率。如果有多实例的限流需求，再引入 Redis。
3. 需要跨设备保存时，再做用户登录、云端历史和内容后台。基于实际需求再决定 MySQL、身份认证和数据看板。

## 简历表达

实践和复现后，可以按本人负责的范围改写这段描述。

> 实现基于 TypeScript 与 Java BigDecimal 的双端十进制计算工作台。为运算符优先级、结合性、舍入与错误位置定义共享测试用例，并从页面演示结果与求值步骤的逐项核对。通过 GitHub Actions 构建和发布作品集。

压测数据应从实际部署测量取得。
