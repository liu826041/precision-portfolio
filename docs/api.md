# Java 计算接口

`POST /api/calc/evaluate` 接受 UTF-8 JSON。

```json
{"expression":"(0.1 + 0.2) × 10"}
```

成功时返回 HTTP 200。计算步骤依求值顺序排列。十进制数用字符串表示。

```json
{
  "result": "3",
  "steps": [
    {"operation": "0.1 + 0.2", "result": "0.3"},
    {"operation": "0.3 × 10", "result": "3"}
  ]
}
```

表达式错误返回 HTTP 422，`position` 是 UTF-16 字符位置，从 0 开始。

```json
{"code":"DIVIDE_BY_ZERO","position":1}
```

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | INVALID_REQUEST | JSON 无效，或 expression 不是字符串 |
| 413 | BODY_LIMIT | 请求体超过 4096 字节 |
| 422 | EXPRESSION_LIMIT | 算式超过 256 个字符 |
| 422 | NUMBER_LIMIT | 单个数字超过 64 个字符 |
| 422 | INVALID_CHARACTER | 包含未支持的字符 |
| 422 | UNEXPECTED_TOKEN | 意外的数字、运算符或括号 |
| 422 | EXPECTED_NUMBER | 缺少数字或括号表达式 |
| 422 | MISSING_PAREN | 缺少右括号 |
| 422 | DIVIDE_BY_ZERO | 除零、对零取余或零的负幂 |
| 422 | POWER_LIMIT | 指数不是 −32 至 32 的整数 |
| 422 | RESULT_LIMIT | 非零中间结果或最终结果的十进制调整指数超出 ±200 |

ASCII 运算符 `+ - * / % ^` 和括号可用。页面同时接受 `× ÷ −`。科学计数法、隐式乘法、函数和变量留在当前语法范围之外。约定 `0^0 = 1`。
