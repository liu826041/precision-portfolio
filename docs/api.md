# Java 计算 API

`POST /api/calc/evaluate` 接受 UTF-8 JSON。也可以导入 [OpenAPI 定义](../src/main/resources/static/api/openapi.yaml)。

```json
{
  "expression": "0.1 + 0.2",
  "format": {"scale": 2, "rounding": "HALF_EVEN"}
}
```

示例成功响应如下。示例中的耗时仅用于展示字段格式。

```json
{
  "result": "0.30",
  "steps": [
    {"operation": "0.1 + 0.2", "result": "0.3", "operator": "+", "operands": ["0.1", "0.2"]}
  ],
  "precision": {
    "significantDigits": 34,
    "arithmeticRounding": "HALF_EVEN",
    "outputFormat": {"scale": 2, "rounding": "HALF_EVEN"}
  },
  "elapsedMicros": 156
}
```

十进制结果与操作数使用字符串。省略 `format` 得到自动格式的结果。有效的固定小数位是 0 到 34，最终格式支持 HALF_EVEN 和 HALF_UP。中间求值使用 34 位有效数字和 HALF_EVEN，步骤是解析过程中产生的求值记录。

响应头 `X-Trace-Id` 对应服务端同次请求的日志。日志记录状态和请求耗时。响应的 `elapsedMicros` 是 Java 解析和求值耗时，测量不包含网络往返和响应序列化。

## 表达式语法

- ASCII 运算符 `+ - * / % ^`、括号和逗号。也接受 `× ÷ −`。
- 幂从右侧结合，指数必须为 −32 至 32 的整数。`-2^2 = -4`，`0^0 = 1`。
- 支持 `sqrt(x)`、`abs(x)`、`pct(x)`、`round(x, n)`、`min(a, b)`、`max(a, b)` 与常量 `pi`、`e`。
- `pct(25) = 0.25`。`%` 表示向零截断商的余数。`round(x,n)` 对函数结果使用 HALF_EVEN，`n` 必须为 0 到 34 的整数。
- 算式长度 256 个 UTF-16 单元，单个数值字面量最多 64 个字符，括号最多 32 层。非零中间结果的十进制调整指数最大绝对值为 200。

## 错误

表达式错误返回 HTTP 422。位置从零开始，以 UTF-16 单元计数。

```json
{"code":"DIVIDE_BY_ZERO","position":1}
```

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | INVALID_REQUEST / INVALID_FORMAT | JSON、算式字段类型或输出格式无效 |
| 413 | BODY_LIMIT | 请求体超过 4096 字节。网关也可直接返回 413。 |
| 422 | DIVIDE_BY_ZERO / POWER_LIMIT / RESULT_LIMIT | 算术定义域或范围超出限制 |
| 422 | EXPRESSION_LIMIT / NUMBER_LIMIT / DEPTH_LIMIT | 长度或嵌套深度超出限制 |
| 422 | INVALID_CHARACTER / UNEXPECTED_TOKEN / EXPECTED_NUMBER / MISSING_PAREN | 表达式语法无效 |
| 422 | EXPECTED_PAREN / FUNCTION_ARITY / FUNCTION_DOMAIN / SCALE_LIMIT | 函数调用不完整或参数无效 |
| 429 | 网关 HTTP 状态 | 网关限流。页面用浏览器继续计算。 |
