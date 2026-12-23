# AI Connect — 快速入门（简体中文）

> 本文档是 [README.md](./README.md) 快速入门部分的简体中文译文。英文版为权威版本；如有出入，以英文版为准。

## 这是什么？

AI Connect 让你的网站访客使用他们自己的 AI 账户——ChatGPT、Claude、Gemini 或 OpenRouter——来驱动你网站上的 AI 聊天、搜索栏或“AI 模式”，因此你无需为每一次请求支付推理费用。访客通过 AI Wallet 浏览器扩展或 TensorPass 移动应用进行连接。

## 安装

```bash
npm install @tensorpass/aiconnect
```

## 快速开始（Web Component）

1. 将组件添加到你的页面，并填入你的可发布密钥（publishable key）：

```html
<script type="module" src="https://cdn.tensorpass.dev/aiconnect.js"></script>

<aiconnect-chat publishable-key="pk_live_..."></aiconnect-chat>
```

2. 或者从 JavaScript 调用 SDK：

```js
import { createClient } from '@tensorpass/aiconnect';

const client = createClient({ publishableKey: 'pk_live_...' });
const reply = await client.chat({ messages: [{ role: 'user', content: '你好！' }] });
console.log(reply.text);
```

## 下一步

- 在 https://tensorpass.dev 获取可发布密钥。
- 完整 API 参考与框架指南（React、MCP、OpenAI/Anthropic/Vercel AI SDK）见英文版 README.md。
- 遇到问题？请提交 issue，并附上浏览器控制台输出。
