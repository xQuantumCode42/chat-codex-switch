# 0.2.0 Tailscale 固定連線

## 實作

- 本版更新為 0.2.0，改用使用者已設定的 Tailscale Funnel，不再建立 Cloudflare Quick Tunnel。
- `tailscale-connection.mjs` 只執行 status / serve status / funnel status 的 JSON 查詢，從 Self.DNSName 取得 HTTPS origin，驗證 443 根路由轉送至 127.0.0.1:3210，並確認 AllowFunnel。
- `local-handoff.mjs` 負責固定本機埠與服務生命週期。埠衝突時不殺程序、不改埠；停止只關閉自己的 MCP 服務。
- 固定網址健康檢查確認本次服務的 instanceId，避免誤將其他服務或快取回應當作啟動成功。同機 MagicDNS 可能直接連至裝置，因此這不是外部公網入口驗證。
- 每位使用者只保存首次成功或使用者明確確認的 origin，用於偵測主機名稱或 tailnet 變更，不保存專案或摘要。變更提醒持續到使用者確認；診斷模式不修改保存的網址。
- Launcher 提供一次性設定說明、啟動／停止與複製固定網址；不自動修改 Tailscale 權限或覆蓋路由。
- EXE 不內附 Node.js、cloudflared 或 Tailscale。使用者自行安裝 Node.js 26 或更新版本；啟動器搜尋標準安裝目錄、使用者／系統 PATH 與 fnm 固定安裝目錄，驗證版本後使用該執行環境。fnm 不依賴 PowerShell 或臨時 multishell 路徑，支援 default alias 及已安裝版本回退。缺少或版本過舊會顯示安裝指引。使用 Windows 內建 .NET Framework 4.x；提供 Windows x64。

## 重建與驗證

在 Windows x64、Node.js 26 或更新版本的環境：

```powershell
npm ci
npm run build
npm test
npm run package:windows
```

產物位於 `release/0.2.0`，包含 EXE、使用說明、版本說明、第三方授權、`Chat-Codex-Switch-0.2.0-windows-x64.zip` 及 `SHA256SUMS.txt`。ZIP 內含 EXE 與上述說明、授權文件；SHA 清單涵蓋 EXE、ZIP 與各份文件。封裝會檢查 EXE 與 ZIP 皆嚴格小於 25,000,000 bytes。release/ 已忽略，不加入版控；GitHub Release 由維護者自行建立。

上傳附件時選擇 **EXE、ZIP 與 SHA256SUMS.txt**。使用者可選擇下載單獨 EXE，或從 ZIP 解壓縮取得相同 EXE 與說明文件。改為外部 Node.js 後不再需要 7z 格式。

- `--self-test --data-dir <驗證資料夾>`：不使用 Tailscale 或公開通道，以臨時本機埠測試交接、多對話與服務重啟，避免碰觸使用者路由。
- `--check-tunnel --data-dir <驗證資料夾>`：只讀取已存在的固定路由，在 3210 埠啟動服務，從本裝置以固定網址檢查 MCP、UI resource、多對話與停止後重啟；不建立或刪除路由，也不修改保存的網址。原本的交接服務須先停止。ChatGPT 外部呼叫需另外驗收。
- 自我檢查的結果寫入指定驗證資料夾，不放入發行包。

## 驗證紀錄

- 使用者已回報 Tailscale 固定網址插件成功呼叫。
- 此次修改前，既有 6 項測試通過。
- 新增狀態解析、只讀 CLI、Host／路由驗證、網址變更保存、服務停止重啟與埠衝突測試後，完整測試共 15 項通過。
- 獨立審查後修正：443 私人服務衝突檢查、網址變更持續提醒、診斷不改設定、同機驗證範圍說明，以及缺少 origin 時綁定埠的問題。
- 電腦實際重啟、全新 Windows／其他使用者帳號、GUI 實機操作、Windows ChatGPT 到 Codex 的實際模式切換與未指定專案時的摘要保留，未因單元測試通過而視為驗收通過。

Funnel 官方說明：https://tailscale.com/docs/features/tailscale-funnel 。它對公網開放服務，受官方頻寬限制；不承諾無限制或持續可用性。

- 最終 EXE：本機自我檢查及同機固定網址 MCP 檢查皆通過，包含停止後重啟與兩份獨立交接。驗證前後 Funnel 設定及預存網址未改變。原生視窗狀態測試與顯示檢查通過。這些結果不代替實際重新開機及 ChatGPT 外部驗收。

## 精簡版驗證

移除內附 Node.js 後，完整 16 項測試通過，涵蓋已安裝 Node.js 探測、缺少／版本過舊提示。已從 ZIP 解壓縮啟動 EXE，在全新資料目錄完成交接與停止重啟檢查，確認不解出 node.exe；ZIP 各檔內容及 SHA 均已核對。實際重新開機與 ChatGPT 外部驗收仍由使用者確認。
