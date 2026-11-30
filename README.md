# Chat Codex Switch 0.1.0

在 Windows ChatGPT App 裡討論想法，用 `@Chat Codex Switch` 準備交接摘要，再點「在 Codex 繼續」，讓 Codex 在指定的本機專案接手。

交接內容包含目標、已定案需求、重要限制、未決事項與下一步，不包含完整逐字稿或附件。

## 第一次啟動

1. 開啟 `release/0.1.0` 資料夾，雙擊 **Chat Codex Switch.exe**。這一版適用於 Windows 10／11 的 x64 電腦。
2. 直接點「啟動」，等待狀態顯示「已連線」。首次連線可能需要一分鐘，不需要先選專案。
3. 點「複製網址」，接著依下一節把插件加入 ChatGPT。

不需要安裝 Node.js、npm 或 cloudflared，也不需要開啟終端機、進入專案資料夾或修改設定檔。程式已內附需要的啟動工具。

使用期間請保留程式視窗。同一次啟動可以持續交接多個不同對話，不需要為每個對話重開程式或重新安裝插件。

## 在 ChatGPT 安裝插件

1. 開啟 Windows ChatGPT App 的 **Plugins／插件**。
2. 點 `+`，選擇 **Add custom MCP server**。
3. 填入以下資料：
   - **Connection**：選 **Server URL**。
   - 名稱：`Chat Codex Switch`。
   - **Server URL**：貼上剛才從程式複製的完整網址，已包含 `/mcp`。
   - **Authentication**：選 **No authentication**。
4. 閱讀提示，確認後選 **I understand and want to continue**，再選 **Create as a plugin**。
5. 到 **Personal／個人** 插件列表，開啟 **Chat Codex Switch** 並安裝。

若 Windows App 沒有新增入口，可從 [ChatGPT 插件頁](https://chatgpt.com/plugins) 使用同一帳號完成設定，再回 Windows App 使用。[官方安裝指南](https://developers.openai.com/api/docs/guides/custom-mcp-server)

這裡使用 **Server URL**，不需要選 Tunnel、填通道 ID 或執行 tunnel-client。

## 每次使用

1. 如果程式尚未啟動，雙擊 **Chat Codex Switch.exe** 並點「啟動」。已顯示「已連線」時，直接使用，不必重新啟動。
2. 只有重新啟動服務後，才需確認 ChatGPT 插件的 **Server URL** 是否改變；若不同，更新後再使用。若插件介面不能修改網址，使用新網址重新建立並安裝插件。
3. 回到 Windows ChatGPT App 中已經聊過的普通 Chat。
4. 用 `@` 選取 **Chat Codex Switch**，送出「把目前討論交給 Codex 繼續」。
5. 展開「查看完整交接內容」檢查摘要；有遺漏時，在原對話補充並請插件重新準備。
6. 卡片的「目標專案」是**選填**。可填入這次要開發的本機完整路徑，也可留空，到 Codex 再選擇。
7. 點「在 Codex 繼續」，確認進入 **Codex 模式**，且已帶入摘要。未指定專案時，在 Codex 選擇要開發的專案。
8. 確認專案與摘要後按送出，開始接手。
9. 要交接另一個 ChatGPT 對話，直接在該對話用 `@Chat Codex Switch` 再準備一次。保持服務連線即可，無需重開執行檔、換網址或重新安裝插件。

程式使用的臨時連線不需要 Cloudflare 帳號，但每次重新建立連線通常會換網址。程式會自動取得新網址；ChatGPT 裡的插件網址仍需由你更新。[Cloudflare 說明](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## 停止服務與選擇專案

- 結束使用時，點「停止」或關閉視窗，程式會一併停止本機服務與連線。
- 專案由每次交接決定。更換或清空卡片上的專案，不需要停止或重新啟動服務。
- 未指定專案時，工具不會自動帶入執行檔所在資料夾或上一個對話的專案。
- 不需要使用者各自下載 cloudflared；每個人的連線網址各自獨立。

## 從先前的終端機版本切換

1. 在原本的兩個終端機視窗各按 `Ctrl+C`，停止舊服務與連線。
2. 依「第一次啟動」開啟執行檔。
3. 將 ChatGPT 插件的 **Server URL** 更新為程式顯示的網址，並重新整理插件工具。
4. 回到原對話重新用 `@` 叫用插件，使用新產生的卡片。

## 檢驗與回報

- 在原本的普通 Chat 裡能顯示交接卡片，全程不需切到 Work。
- 卡片摘要符合目前討論，保留已定案需求、限制及未決事項。
- 專案欄位留空也能交接：進入 **Codex 模式**後，摘要仍在，可選擇要開發的專案。
- 有填專案時，點按後進入 **Codex 模式**，使用該專案，並完整帶入摘要。
- 在另一個對話再次交接時，不必重啟程式，不會沿用上一個對話的專案或摘要。
- 點「停止」後，程式清空網址並顯示已停止。

只開啟一般 Chat 新對話，或沒有帶入摘要，都代表交接未通過。若有問題，請回報停在哪一步，以及畫面上的訊息。Windows App 的實際模式切換仍需確認。

## 若仍以原始碼啟動

在專案資料夾執行 `npm start` 即可啟動服務，但仍須另行處理連線。一般使用請優先使用上方的執行檔。

`npm start` 與 `npm.cmd start` 執行相同的啟動工作。在 Windows PowerShell 中，`npm` 可能使用 `npm.ps1`；如果遇到禁止執行腳本的錯誤，可改用 `npm.cmd start`。兩種都能用時，使用 `npm start` 即可。
