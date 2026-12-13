# Tailscale 固定連線 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 插件只安裝一次；重開 EXE 或電腦後，以同一個 Tailscale Funnel 網址繼續交接。

**Architecture:** 第一次設定持續保存的 Funnel 路由，轉送到固定的本機 MCP 埠。EXE 平常只管理本機服務，沿用 Tailscale 裝置的 HTTPS 網址，不再建立 Cloudflare Quick Tunnel。

**Tech Stack:** 現有 Node.js/MCP Apps 服務、Windows C# 啟動器、已安裝的 Tailscale CLI。

**Spec:** `docs/superpowers/specs/2026-12-13-tailscale-funnel-design.md`

## 執行結果（2026-12-14）

使用者回報固定網址插件成功後明確授權改程式。Task 2 已完成；Task 3 的建置、15 項測試、EXE 本機與同機固定網址停止重啟檢查、設定不變檢查、原生視窗狀態及顯示檢查均通過。獨立審查發現已修正。Task 1／3 的實際電腦重啟、修改後 Windows ChatGPT 到 Codex 完整操作仍待使用者驗收。同機固定網址檢查不證明外部入口。

## Global Constraints

- 版本維持 0.1.0；專案選填；同一服務可交接多個不同對話。
- 使用現有免費 Tailscale 帳號，使用者不需購買網域。
- 不修改或停止其他 Tailscale 服務，不執行 reset、down 或 logout。
- 既有 443 根路由衝突時停止，不覆蓋。不自動改用臨時網址。
- EXE 使用固定 127.0.0.1:3210；不廣泛開放 Host 或 Origin。
- 目前工作只提供計畫。第一階段驗證通過後，才執行第二階段產品改動。

## Review Focus

1. 已有 Serve/Funnel 路由：不得覆蓋、停用或變更公開性（Task 1、2）。
2. 更名／切換 tailnet：偵測網址變更，不誤稱原插件仍可使用（Task 2）。
3. 未安裝或未登入 Tailscale：可理解的設定指引，不進入無限重試（Task 2）。
4. 本機埠被占用或 CLI 輸出無效：失敗時清理自己的服務，不影響其他程序（Task 2）。
5. 停止與重啟：固定網址不變、多對話不混用摘要／專案（Task 1、3）。

## Task 1：一次性可行性驗證

此階段不改產品程式，暫時使用原始碼服務，不使用目前仍會建立 Cloudflare 通道的 EXE。

- [ ] 在 PowerShell 查看 `tailscale status`、`tailscale serve status`、`tailscale funnel status`。確認登入及 443 根路由未供其他服務使用。若已有設定，停止後續指令並先決定共存方式，不執行 reset。
- [ ] 在專案資料夾的管理員 PowerShell 執行 `tailscale funnel --bg --https=443 http://127.0.0.1:3210`。依 Tailscale 提示完成一次性 HTTPS/Funnel 啟用。這會讓該本機服務可從公網存取。
- [ ] 複製 CLI 顯示的 HTTPS origin。驗證期間在啟動本機服務的 PowerShell 設定 `$env:PUBLIC_ORIGIN='https://CLI顯示的主機名稱'`、`$env:PORT='3210'`，再執行 `npm start`。origin 不含 /mcp 或結尾斜線。
- [ ] 確認本機與公開網址的 `/health` 均回應目前版本。再用官方 MCP client 驗證 initialize、tools/list、prepare_codex_handoff 及 resources/read；GET /mcp 不是驗證方法，405 不代表端點失效。
- [ ] 用固定 origin 加 `/mcp` 建立一個 Tailscale 測試插件，保留舊插件直到新連線通過。在 Windows ChatGPT 原本的普通 Chat 用 @ 叫用卡片，再於另一個對話交接，確認摘要互不混用。
- [ ] 停止並重啟 Node 服務，用同一個已安裝插件再呼叫，不重新建立插件。之後由使用者重啟電腦、確認 Tailscale 已登入，重新執行相同本機服務，重測同一插件。
- [ ] 記錄完整結果：固定 Server URL 是否相同、MCP 是否可呼叫、卡片是否顯示、重啟後是否免重裝。若公開 HTTP 通但 ChatGPT 失敗，保留錯誤並定位，不先進入 EXE 改造。

**通過條件：** 公開 MCP 與 Windows 普通 Chat 呼叫成功，服務及電腦重啟後仍用同一插件，不靠刪除重裝。

## Task 2：改造 EXE 啟動流程

**Files:**
- Create: `src/tailscale-connection.mjs`
- Modify: `src/desktop-worker.mjs`, `desktop/Launcher.cs`, `src/server.mjs`（僅必要的啟動介面）
- Test: `test/tailscale-connection.test.mjs`, `test/desktop-worker.test.mjs`

**Interfaces:**
- `probeTailscale(executablePath): Promise<{backendState, dnsName, origin, serverUrl, routeMatches}>`：以 execFile 讀取 status/serve/funnel JSON，不改設定；路由應匹配 HTTPS 443 根路由到 http://127.0.0.1:3210。
- `startLocalHandoff({widgetHtml, origin, port:3210}): Promise<{listener, serverUrl, stop}>`：只啟動本機服務，先套用精確 origin；沿用目前 JSON 狀態事件與多對話工具。
- 首次設定指引可提供需使用者執行的管理員命令，日常啟動不以管理員身分執行整個 MCP 服務。

- [x] 先寫失敗測試，涵蓋缺少 CLI、未登入、空 DNSName、結尾句點、無效 HTTPS origin、既有不同路由、Funnel 未啟用、主機更名；確認不會呼叫任何修改路由或 reset 命令。
- [x] 執行 `node --test test/tailscale-connection.test.mjs`，確認新增行為的測試先失敗。
- [x] 實作 `probeTailscale`，只從已安裝的 CLI 讀狀態；自動搜尋標準安裝位置，找不到時顯示安裝指引。將上一個成功 origin 存於每位使用者自己的設定，用於偵測變更，不保存專案或摘要。
- [x] 為 `startLocalHandoff` 寫測試：固定埠、埠被占用、啟動中途失敗的清理、停止後可重啟、兩個 client 交接不混用資料。確認測試先失敗後，移除 worker 的 Cloudflare 建立通道、等待隨機網址與子程序管理，改成呼叫新介面。
- [x] 修改 Launcher：顯示「設定連線／啟動／停止／複製固定網址」，將未登入、未設定路由、路由衝突及網址變更顯示為明確狀態。不要默默切換 provider。
- [x] 確認停止僅關閉本 App 的 MCP 服務，Funnel 持續設定仍保留；不刪除其他路由。固定 URL 暫時離線時，重啟 App 可恢復。
- [x] 執行新增測試與 `npm test`，保留目前摘要、專案選填及 Codex 模式的所有測試。
- [x] 只提交此任務涉及的檔案；保留使用者現有未追蹤的 `config.yml`。

## Task 3：封裝、使用說明與最終驗收

**Files:**
- Modify: `scripts/package-windows.mjs`, `README.md`, `docs/release-0.1.0.md`
- Update generated artifacts: `release/0.1.0/`

**Interfaces:**
- EXE 仍內附 Node.js 與卡片，不內附或重新安裝整套 Tailscale。
- 既有 `--self-test` 驗證本機服務；公開 Tailscale 驗證只使用事先確認屬於本 App 的路由，不新增或覆蓋全域路由。

- [ ] 封裝移除對 cloudflared.exe 與其固定版本的必要依賴，更新授權清單，維持版本 0.1.0。
- [ ] README 改成使用者操作流程：第一次 Tailscale/Funnel 設定及安裝插件一次；之後開 EXE 啟動即可。保留專案選填與多對話說明。
- [ ] 執行 `npm run build`、`npm test`、`npm run package:windows`，確認成功；從非專案目錄啟動封裝 EXE，不依賴外部 Node/npm。
- [ ] 驗證啟動→公開 MCP→Windows ChatGPT 卡片→停止→重啟→同一插件再呼叫。再由使用者重啟電腦，重測一次。記錄未驗證項目，不把 unit test 當成 ChatGPT 實機驗收。
- [ ] 確認不同對話可交接不同專案或不指定專案；不需要重啟 EXE 或重裝插件。
- [ ] 核對包內不含私人 DNS 名稱、機器身分、設定或摘要；重新產生 SHA-256。只提交相關原始碼與文件，不提交本機驗證資料或使用者設定。

## 官方參考

- https://tailscale.com/docs/features/tailscale-funnel
- https://tailscale.com/docs/reference/tailscale-cli/funnel
- https://tailscale.com/docs/features/magicdns

## 2026-12-14 使用者更新

本次發行改為 0.2.0，取代前述維持 0.1.0 的要求。產物位於 release/0.2.0/，整個 release/ 不進版控。分支、commit 與 GitHub Release 均由使用者自行處理。
