# 0.1.0 封裝與驗證

## 發行內容

- Windows x64 獨立執行檔：`release/0.1.0/Chat Codex Switch.exe`。
- 內附 Node.js 26.13.1、cloudflared 2026.11.2、服務程式與卡片資源。
- 原生 Windows 視窗提供啟動、複製 Server URL 與停止；啟動不需要選擇專案。
- 目標專案由每次交接選填；留空時連結不帶 `path`，讓使用者在 Codex 選擇。服務可持續處理多個對話，交接內容與專案不跨對話保存。
- 程式使用隨機本機埠，自動取得臨時網址並更新精確 Host 限制，不使用來源專案的 `.env`。
- 每位使用者的解包資源保存在 `%LOCALAPPDATA%/ChatCodexSwitch`；不包含打包者的專案路徑、設定或帳號憑證，也不再載入舊版保存的預設專案。
- 透過 Windows Job Object 管理服務與通道程序，關閉主程式時一併結束。
- 使用 Windows 內建的 .NET Framework 4.x。此包只提供 x64，未製作 ARM64 原生版本。

## 重建

在 Windows x64、Node.js 26 環境中，將 cloudflared 2026.11.2 放在專案根目錄，再執行：

```powershell
npm ci
npm run package:windows
```

封裝腳本使用 .NET Framework C# 編譯器，將執行環境與程式資源嵌入 EXE，並提供 SHA-256 校驗碼與第三方授權文字。`release` 及解包驗證資料不納入原始碼。

## 驗證狀態

- 卡片建置、MCP HTTP 整合與按鈕行為測試通過，共 6 項；包含選填或清除專案、同一服務的多對話交接、新通道 Host 允許與舊 Host 拒絕。
- 封裝 EXE 自我檢查通過：執行內附 Node.js、取得 cloudflared 版本、完成本機 MCP 握手及產生 Codex 模式交接連結。
- 從非專案工作目錄啟動、移除系統 PATH 中的 Node/npm、使用含空白與繁體中文的路徑，自我檢查通過；確認不依賴來源專案目錄或外部 Node.js 安裝。
- 公開通道自我檢查通過：封裝 EXE 在未指定專案的情況下自動取得 Cloudflare 網址，於同一服務連續完成兩份不同摘要的公開 MCP 交接檢查，確認連結不帶專案路徑，然後停止服務及通道。
- 首次公開通道檢查曾遇到 Cloudflare `429`（限制建立新通道），稍後重試成功。遇到此情況時程式會顯示失敗並結束服務，不會回報已連線。
- 圖形視窗的自動開啟操作因工具核准逾時未執行，版面及按鈕操作仍待實機確認。
- Windows ChatGPT App 到 Codex 的實際模式切換、未帶專案時選擇專案後仍保留摘要、全新 Windows 環境、其他使用者帳號與簽章驗證尚未完成。

自我檢查可使用 `Chat Codex Switch.exe --self-test --data-dir <驗證資料夾>`，不需要 `--project`；結果寫入驗證資料夾的 `self-test.txt`。檢查會在同一服務連續交接兩個不同摘要，確認未指定專案時不帶路徑。若要另驗證指定專案，可加入 `--project <絕對專案路徑>`。`--check-tunnel` 會另建一條臨時公開通道，檢查完成後關閉。驗證資料不包含於發行檔。
