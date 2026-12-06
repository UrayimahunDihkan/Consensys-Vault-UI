- visit url:
  - https://5173-fec2cde5782c6096.monkeycode-ai.online/

npm run build 就会有 dist/

## 部署与跨域（重要）

前端是纯静态产物，社区帖子接口（`/wallet/*`）与前端**不同源**，浏览器会拦跨域请求。

默认约定：**同源 + 反向代理**，前端只请求 `/wallet/*`（不写死后端域名）。

1. `npm run build` 生成 `dist/`
2. nginx 托管 `dist/`，并把 `/wallet/` 转发给后端：

```nginx
server {
    listen 5173;
    server_name 111.170.33.3;
    root /var/www/smart-wallet-ui/dist;
    index index.html;

    # 关键：同源反代，浏览器视角没有跨域
    location /wallet/ {
        proxy_pass http://127.0.0.1:7999;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 30s;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

3. 重新加载 nginx：`sudo nginx -t && sudo nginx -s reload`

### 环境变量

| `VITE_WALLET_API_URL` | 构建产物行为 |
| --- | --- |
| 留空（默认） | 请求同源 `/wallet/*`，配合上面的 nginx 反代，无跨域 |
| 完整地址，如 `http://111.170.33.3:7999` | 直连后端，**必须**由后端返回 CORS 头 |
| 未设置 | 回退到代码内的 `DEFAULT_API_BASE` |

开发环境（`npm run dev`）始终走 vite 的 `/wallet` 代理，代理目标取 `VITE_WALLET_API_URL`，留空时用默认地址。
