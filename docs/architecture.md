# 技术架构与功能规划

精度实验室把个人作品集和可试用的表达式工具放在一个页面。目录沿用 `frontend/` 管 Vue、`src/` 管 Java、`docs/` 管接口与规划的结构。

## 计算链路

1. TypeScript 本地引擎即时预览有效表达式。配置 Java 后，输入稳定 250 毫秒才发出请求。修改表达式、精度或引擎时，取消旧请求。
2. Nginx 转发到 Spring Boot，并约束请求体与突发速率。Java 用独立的递归下降解析器和 BigDecimal 计算。结果包含操作符、操作数、中间值、精度和求值耗时。
3. Java 响应到达后成为页面结果。浏览器同时比较结果和每一步。Java 超时、限流或服务不可达时保留浏览器结果，并允许重试。
4. 历史记录保存在本机。分享链接携带显式选定的表达式和结果格式。主页和计算 API 不接收登录凭据或比赛文件。

## 精度约定

数字和中间二元运算采用 34 位有效数字与 HALF_EVEN。整数幂先按绝对指数求精确的幂，再对正幂结果或负幂的倒数舍入。结果小数位只改变最终输出格式，`round` 函数则是算式内的明确舍入步骤。数值字符串避免把十进制结果交给 JSON 客户端的二进制浮点数。

| 算式 | 预期 | 关注点 |
| --- | --- | --- |
| `0.1 + 0.2` | `0.3` | 十进制加法 |
| `-2^2` | `-4` | 幂优先于一元负号 |
| `2^3^2` | `512` | 幂从右侧结合 |
| `sqrt(2)` | `1.414213562373095048801688724209698` | 非有理数的有限精度 |
| `2.5` 固定 0 位 | HALF_EVEN 得到 `2`，HALF_UP 得到 `3` | 结果舍入 |
| `sqrt(-1)` | `FUNCTION_DOMAIN` | 函数定义域和可定位错误 |

## 工程验证

[共享用例](../contracts/calculation-cases.json) 覆盖正常结果、逐步操作、错误类型和位置。HTTP 冒烟验证覆盖页面、API、CORS、请求追踪、健康检查及网关限流。公开 README 的工作流徽标指向真实执行结果。Java 的单次耗时来自单调时钟，压测分位数需要记录实际环境与样本。

## 开源参考

- [Once UI Magic Portfolio](https://github.com/once-ui-system/magic-portfolio) 把项目经历组织成可读的案例。
- [Microsoft Calculator](https://github.com/microsoft/calculator) 提供键盘与历史等计算交互参考。
- [math.js](https://github.com/josdejong/mathjs) 提供表达式解析和独立数值类型的参考。
- 发布与服务行为参考 [GitHub Pages](https://docs.github.com/en/pages) 和 [Nginx 限流模块](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html) 的文档。

## 后续迭代

优先接入有 HTTPS 的公网 Java 服务，并用外部浏览器记录真实请求链路。在存在跨设备历史需求后，再引入身份认证与持久化。共享限流和流量看板适合在部署多实例后用 Redis 实现。对数与三角函数需要先明确角度单位、定义域和精度契约，再补充双端用例。
