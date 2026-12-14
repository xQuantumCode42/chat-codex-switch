# Chat Codex Switch 0.2.0

在 Windows ChatGPT App 中，用 `@Chat Codex Switch` 將目前討論整理成摘要，再交給 Codex 繼續。

## 安裝

1. 安裝 [Node.js 26 或更新版本](https://nodejs.org/en/download)，保留加入 PATH 的預設選項。
2. 安裝並登入 [Tailscale](https://tailscale.com/download/windows)。
3. 下載 `Chat-Codex-Switch-0.2.0-windows-x64.zip`，按右鍵選「全部解壓縮」。
4. 開啟 **Chat Codex Switch.exe**。

## 首次設定連線

已用 Tailscale 固定網址成功呼叫插件的人，可直接跳到「使用」。

1. 確認 Tailscale 已連線，並在 Tailscale 管理頁的 DNS 設定啟用 MagicDNS。
2. 開啟 PowerShell，查看現有服務：

   ```powershell
   tailscale serve status
   tailscale funnel status
   ```

   若 443 埠已有其他服務，先停止設定，不要覆蓋或執行 reset。Funnel 會讓該埠的私人服務一起公開。

3. 以系統管理員身分開啟 PowerShell，執行：

   ```powershell
   tailscale funnel --bg --https=443 http://127.0.0.1:3210
   ```

4. 依提示完成 HTTPS 與 Funnel 啟用，再回 App 按「啟動」。

此設定只需做一次；使用期間保持 Tailscale 已連線。

## 首次安裝 ChatGPT 插件

1. 在 App 按「啟動」，等固定網址出現後按「複製網址」。
2. 在 ChatGPT 的 **Plugins／插件** 按 **＋ → Add custom MCP server**。
3. 填入以下欄位：

   | 欄位 | 填寫內容 |
   | --- | --- |
   | 名稱 | Chat Codex Switch |
   | Connection | Server URL |
   | Server URL | 貼上剛才複製的完整網址 |
   | Authentication | No authentication |

4. 確認提示並選 **Create as a plugin**，再到 **Personal／個人** 列表安裝。

Windows App 找不到新增入口時，用同一帳號開啟 [ChatGPT 插件頁](https://chatgpt.com/plugins) 完成安裝，再回 Windows App。

## 使用

1. 保持 Tailscale 已連線，開啟 App 並按「啟動」。
2. 在想交接的 ChatGPT 對話中，用 `@Chat Codex Switch` 送出「把目前討論交給 Codex 繼續」。
3. 檢查卡片上的摘要。「目標專案」可留空，或填入本機專案的完整路徑。
4. 按「在 Codex 繼續」，確認摘要已帶入 Codex，選好專案後按送出。

App 保持開啟即可交接多個對話。按「停止」或關閉 App 後，重新啟動就能恢復服務；一般重開機不需重裝插件。

摘要只包含 ChatGPT 當時可見的對話內容，不會搬移完整逐字稿或附件。

## 更新

關閉舊版 App，再開啟新版 EXE。已安裝固定網址插件的人直接沿用；仍用 `trycloudflare.com` 網址的人，依上方步驟改裝固定網址插件。

## 遇到問題

| 畫面或問題 | 處理方式 |
| --- | --- |
| 需要 Node.js 26 或更新版本 | 安裝或更新 Node.js，關閉並重開 App；仍找不到時重新登入 Windows。 |
| PowerShell 顯示 Node 26，App 卻說找不到 | 關閉舊版並換用最新版 App；已支援偵測 fnm 安裝的 Node.js，不需重設 Tailscale。 |
| 找不到 Tailscale／尚未登入 | 開啟 Tailscale 並登入。 |
| 尚未設定固定連線 | 完成「首次設定連線」。 |
| 網址指向其他服務 | 保留現有設定，確認該服務用途後再處理。 |
| 3210 埠已被使用 | 關閉舊版交接服務，再啟動 App。 |
| 固定網址已變更 | 確認是否改過 Tailscale 裝置名稱或帳號。更新插件後按「已更新插件」。 |
| 找不到 MCP 端點 | 確認 Tailscale 已連線、App 已啟動，且插件網址與 App 顯示的網址一致。 |
| 按鈕只開啟一般 Chat | 交接未成功；回報此問題及當時畫面。 |

## 檢查是否正常

- 停止後重新啟動，原插件仍能呼叫。
- 電腦重開機後，啟動 Tailscale 和 App，原插件仍能呼叫。
- 不同對話帶入各自的摘要，目標專案留空也能交接。
- 按鈕進入 Codex，且摘要正確帶入。

回報問題時，提供操作步驟與畫面訊息。
