# Tailscale 固定連線設計

狀態：使用者同意先驗證 Tailscale Funnel，並要求執行／實作步驟；目前不變更現有服務、Tailscale 設定或插件。

## 目標與範圍

- 第一次設定一次插件；之後重新啟動 EXE 或電腦，不必刪除重裝插件。
- 使用現有 Tailscale 免費帳號，不購買網域、不部署付費伺服器。
- 啟動不要求專案；交接專案選填，同一次啟動可處理多個對話。
- 版本維持 0.1.0。普通 Chat 內嵌卡片與 Codex 模式連結沿用目前實作。
- 先完成公開 MCP、插件呼叫及重啟驗證，再整合 EXE；不能只憑 /health 成功宣稱插件可用。

## 方案選擇

- Cloudflare Quick Tunnel 每次建立網址會改變，不能達成目標。
- Cloudflare Named Tunnel 需要可管理網域；使用者沒有網域。
- ngrok 免費方案有月流量與請求額度，使用者已表示不理想。
- 採 Tailscale Funnel 驗證：使用既有帳號及裝置的 ts.net 網址。網址依賴裝置身分、機器名稱及 tailnet DNS 名稱；重新登入不同網路、重新建立裝置或更名，不能保證舊網址繼續使用。

## 連線方式

ChatGPT → 固定 HTTPS ts.net 網址 /mcp → Tailscale Funnel → 127.0.0.1:3210 → MCP 服務。

- 使用者第一次設定 MagicDNS、HTTPS 與 Funnel 權限，必要時在管理員 PowerShell 操作。
- 第一次使用 --bg 保存 Funnel 設定。平常 EXE 只啟停自己的本機 MCP 服務，不需反覆修改 Funnel、全域 Tailscale 設定或取得管理員權限。
- 本機連接埠固定為 3210；被其他程序占用時顯示錯誤，不殺掉該程序或默默改埠。
- EXE 從 Tailscale 的 Self.DNSName 取得主機名稱並移除結尾句點，設定服務的精確 HTTPS origin，不允許任意 Host。
- 停止 EXE 後，本機 MCP 停止，固定網址暫時無法交接；Funnel 設定保留，下次啟動恢復服務。
- 不執行 tailscale down、logout、serve reset 或 funnel reset；不覆蓋使用者既有 Serve/Funnel 路由。
- 初次設定前先檢查既有路由。443 的根路由已被其他服務使用時，暫停設定，另行決定專用路由／連接埠，不直接覆蓋。

## 使用者看到的流程

第一次：開啟 EXE →「設定 Tailscale 連線」→ 確認固定網址 → 安裝一次插件。

之後：Tailscale 保持登入 → 開啟 EXE →「啟動」→ 原插件繼續使用。

畫面顯示固定 Server URL、服務狀態與「複製網址」。說明「同一次連線可交接多個對話」。未登入、路由未設定、主機名稱變更、3210 被占用時顯示具體原因，不自動退回臨時 Cloudflare 網址。

## 待實機確認

- 本機 Tailscale 版本已確認為 1.106.5；尚未讀取或更動現有路由、啟用 Funnel。
- MagicDNS／HTTPS／Funnel 權限是否可啟用，以及是否有既有 Serve 路由。
- 公開 MCP 握手、UI resource 與 Windows ChatGPT 原對話插件呼叫。
- 重啟服務及電腦後，同一插件是否恢復；電腦重啟由使用者自行操作。
- 停止本機服務時失敗狀態正確，重新啟動後恢復。

## 官方依據

- https://tailscale.com/docs/features/tailscale-funnel
- https://tailscale.com/docs/reference/tailscale-cli/funnel
- https://tailscale.com/docs/features/magicdns

Funnel 對公網公開服務，並有官方所述的頻寬限制；不承諾完全無限制。保持使用者既有免費方案。

## 2026-12-14 使用者更新

本次發行改為 0.2.0，取代前述維持 0.1.0 的要求。產物位於 release/0.2.0/，整個 release/ 不進版控。分支、commit 與 GitHub Release 均由使用者自行處理。
