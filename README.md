# Chat Codex Switch 0.2.0

在 Windows ChatGPT App 裡討論想法，用 `@Chat Codex Switch` 準備摘要，再點「在 Codex 繼續」，讓 Codex 接手。

使用 Tailscale Funnel 的固定網址。完成第一次設定後，重開程式或電腦不需要重新安裝插件。

## 啟動前

- 電腦已安裝並登入 Tailscale，保持連線。免費方案可使用 Funnel。
- 已依下方步驟完成一次 Funnel 設定。
- 若還有舊版 EXE 或以 `npm start` 啟動的交接服務，先停止舊服務，再開新版。

## 第一次設定連線

如果你已用 Tailscale 網址成功使用插件，可以跳過這節，直接啟動新版。

1. 確認 Tailscale 已登入，並啟用 MagicDNS。
2. 在 PowerShell 查看現有服務：

   ```powershell
   tailscale serve status
   tailscale funnel status
   ```

3. 如果 443 埠已有其他服務（包括私人子路徑或 TCP 服務），先保留設定，不要覆蓋或執行 `reset`。Funnel 會公開該埠的服務，原本的私人子路徑也可能一起公開。
4. 確認沒有衝突後，在管理員 PowerShell 執行：

   ```powershell
   tailscale funnel --bg --https=443 http://127.0.0.1:3210
   ```

5. 依提示完成 HTTPS 與 Funnel 啟用。這會讓本機交接服務可從公網連接。
6. 回到 **Chat Codex Switch.exe**，點「啟動」。

這份設定會保存。以後不用重複執行上面的命令。[Tailscale 官方說明](https://tailscale.com/docs/reference/tailscale-cli/funnel#effects-of-rebooting-and-restarting)

## 第一次安裝插件

1. 開啟 `release/0.2.0/Chat Codex Switch.exe`，點「啟動」，等待顯示已連線。
2. 點「複製網址」。程式會自動讀取這台電腦的固定網址，不需手動填設定檔。
3. 在 ChatGPT 的 **Plugins／插件** 點 `+`，選 **Add custom MCP server**。
4. 填入：
   - 名稱：`Chat Codex Switch`。
   - **Connection**：選 **Server URL**。
   - **Server URL**：貼上程式複製的完整網址，已包含 `/mcp`。
   - **Authentication**：選 **No authentication**。
5. 閱讀並確認提示，選 **Create as a plugin**，再到 **Personal／個人** 列表安裝。

Windows App 沒有新增入口時，可用同一帳號從 [ChatGPT 插件頁](https://chatgpt.com/plugins) 完成設定，再回 Windows App 使用。

## 之後每次使用

1. 保持 Tailscale 已登入。
2. 雙擊 **Chat Codex Switch.exe**，點「啟動」。
3. 直接使用原本的插件，不必換網址或重新安裝。
4. 回到已經聊過的普通 Chat，用 `@Chat Codex Switch` 送出「把目前討論交給 Codex 繼續」。
5. 展開卡片的完整摘要，確認目標、已定案需求、限制、未決事項及下一步。
6. 「目標專案」是選填；可以填本機完整路徑，也可以留空，到 Codex 再選擇。
7. 點「在 Codex 繼續」，確認進入 Codex 模式並帶入摘要，選好專案後按送出。

保持程式執行，即可交接多個不同對話。無需每次重新開 EXE。摘要依 ChatGPT 當時可見的對話整理，不包含完整逐字稿或附件。

## 停止與重新啟動

- 點「停止」或關閉視窗，只停止本程式的交接服務。
- Tailscale 的固定連線設定保留，不會停止你其他的 Tailscale 服務。
- 服務停止時，固定網址暫時無法交接；重新開啟程式並啟動後恢復。
- 不要為了本程式執行 `tailscale down`、`logout` 或 `reset`。

## 如果無法啟動

- **找不到 Tailscale／尚未登入**：開啟 Tailscale 並確認登入。
- **尚未設定固定連線**：點「設定連線」查看一次性步驟。
- **網址指向其他服務**：保留既有路由，先確認用途；本程式不會覆蓋。
- **3210 埠已被使用**：先關閉舊版交接服務或開發時的 `npm start` 視窗，再啟動新版。
- **固定網址已變更**：確認是否更改了裝置名稱、Tailscale 網路或裝置身分。更新插件後，按「已更新插件」保存確認；確認前會持續提醒。一般重啟不會產生新網址。

## 從舊版切換

1. 關閉舊 EXE 或終端機中的交接服務。
2. 開啟更新後的 `0.2.0` 執行檔，點「啟動」。
3. 已經安裝 Tailscale 固定網址插件的人，直接沿用。
4. 還使用 `trycloudflare.com` 臨時網址的人，第一次改裝為固定網址插件；之後不再反覆重裝。

## 檢驗與回報

- 服務停止後再啟動，固定 Server URL 相同，原插件仍可呼叫。
- 電腦重啟後，Tailscale 已登入，啟動 EXE 即可使用原插件。
- 不同對話的摘要及專案互不混用，專案欄位留空也可交接。
- 按鈕應進入 Codex 模式並帶入摘要；只開一般 Chat 新對話代表交接未通過。

若有問題，請回報停在哪一步及畫面訊息。完整逐字稿／附件轉移、電腦重啟驗收及未指定專案時的實際 Codex 選擇流程，仍需分別確認。
