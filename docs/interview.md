# 面试演示与追问

1. 打开在线作品集，计算 `sqrt(4) + pct(25)`。开始逐步回放，将结果小数位设成 1，分别用舍入到偶数和四舍五入比较 `2.2` 与 `2.3`。
2. 按 Enter 保存结果。恢复历史条目，下载 JSON 查看算式、结果和舍入设置。复制分享链接，在新的浏览器标签页打开。
3. 启动 [全栈版](../README.md#全栈运行)，展开「与浏览器核对一致」，查看 Java 求值耗时及请求编号。在浏览器开发者工具中屏蔽 `/api/calc/evaluate`，修改一道算式，观察浏览器降级。解除屏蔽后点「重试 Java」。

| 追问 | 对照实现或验证 |
| --- | --- |
| 一元负号与乘方谁先计算？为什么 `-2^2` 是 `-4`，而 `2^3^2` 是 `512`？ | 对照 [Java 解析器](../src/main/java/dev/precision/portfolio/ExpressionEngine.java) 和[共享契约](../contracts/calculation-cases.json)，按递归调用顺序手算。 |
| 34 位有效数字与保留两位小数分别在哪一步生效？ | 用 `1 ÷ 3 × 3` 与 `2.5` 演示中间精度和输出格式，解释选择字符串作为 API 数值表示的原因。 |
| Java 超时、输入错误和请求被取消时，界面分别怎么更新？ | 对照[请求处理](../frontend/src/features/calculator/java-api.ts)与[浏览器用例](../frontend/e2e/calculator.spec.ts)，说明 HTTP 422 与连接故障的不同处理。 |
| 独立实现如何验证一致？固定种子有什么用？ | 对照[差分测试](../frontend/e2e/engine-agreement.spec.ts)，比较输出、操作数、算符和中间结果。种子让失败表达式可复现。 |
| 网关怎么限制突发请求？多实例部署时如何处理限额？ | 展示 [Nginx 配置](../deploy/nginx.conf)和 [HTTP 测试](../scripts/smoke-test.mjs)，说明当前按客户端地址限流以及引入共享限额的条件。 |
| 如何从浏览器定位服务端一次计算？ | 从浏览器响应头找到 `X-Trace-Id`，在 Java 日志中搜索同一个编号。说明求值耗时和端到端请求延迟的区别。 |

公开 GitHub Pages 运行 TypeScript 引擎。Java 优先、请求追踪和 Nginx 限流请用全栈启动命令演示。
