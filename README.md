# 學生作業同儕互評平台 — 部署說明

技術架構：**Cloudflare Pages**（靜態前端 + Functions API）+ **D1**（資料庫）。
全部免費額度即可運作（D1 / Pages 都有慷慨的 free tier，一個班 70 人完全夠用）。

> 作業只支援「文字」與「網址」兩種上傳形式（不支援圖片上傳，因此不需要用到 Cloudflare R2）。

---

## 你需要的東西

1. 一個 Cloudflare 帳號（[dash.cloudflare.com](https://dash.cloudflare.com) 免費註冊）
2. 電腦上安裝 Node.js（18 以上），或直接用 **Claude Code** 幫你跑指令

---

## 部署步驟（複製貼上即可）

在專案資料夾（也就是這個 README 所在的資料夾）打開終端機，依序執行：

```bash
# 1. 安裝 wrangler（Cloudflare 的部署工具）
npm install -g wrangler

# 2. 登入你的 Cloudflare 帳號（會開瀏覽器要你授權）
wrangler login

# 3. 建立資料庫，並把輸出的 database_id 複製起來
wrangler d1 create peer-review-db
```

執行完第 3 步後，終端機會印出類似這樣的東西：

```
[[d1_databases]]
binding = "DB"
database_name = "peer-review-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

把 `database_id` 的值，貼到專案根目錄的 `wrangler.toml` 裡，取代 `REPLACE_WITH_YOUR_D1_DATABASE_ID`。

接著繼續：

```bash
# 4. 把資料表結構寫進資料庫
wrangler d1 execute peer-review-db --remote --file=./migrations/schema.sql

# 5. 部署！
wrangler pages deploy public --project-name=peer-review-platform
```

第一次執行 `wrangler pages deploy` 時，它會問你要不要建立新專案，選「是」即可。部署完成後，終端機會給你一個網址，例如：

```
https://peer-review-platform.pages.dev
```

## 重要：綁定 D1 / R2 到 Pages 專案

`wrangler.toml` 裡雖然寫好了 binding，但 **Pages 專案的正式環境需要在 Cloudflare 後台手動綁定一次**（這是 Cloudflare Pages 的機制限制）：

1. 到 [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → 點進 `peer-review-platform` 專案
2. **Settings → Functions**
3. 在 **D1 database bindings**：新增一筆，Variable name 填 `DB`，選擇 `peer-review-db`
4. 儲存後，回到 **Deployments** 分頁，對最新的部署點「Retry deployment」讓綁定生效

之後每次改程式碼要更新，只要重新執行 `wrangler pages deploy public --project-name=peer-review-platform` 即可，不需要重新綁定。

---

## 部署完成後

- **學生上傳/互評網址**：`https://peer-review-platform.pages.dev`
- **老師後台網址**：`https://peer-review-platform.pages.dev/admin.html`

學生首頁右上角也有一個「教師登入」按鈕，直接連到後台頁面，不用另外記網址。

登入後台後，在「課程設定」區塊可以隨時修改：學期、課程名稱、班級人數、上傳密碼、教師帳號、教師密碼、每人需互評份數。

### 使用流程

1. 老師先到後台把帳密、學期、課程名稱改成自己的
2. 把「學生網址」+「上傳密碼」發給學生，學生輸入學號姓名後即可上傳作業（文字或網址）
3. 所有人交完後，老師到後台按「產生 / 更新互評分配」，系統會自動隨機分配（排除自己、不重複），每人預設要評 4 份，可在設定調整
4. 學生回到同一個網址，會看到被分配到的作業（完全匿名），進行 1-5 星評分 + 留言
5. 老師隨時到後台看「成績與回饋統計」表格，看每份作業的平均星等、評論數與留言內容

---

## 本機測試（選用）

如果想在正式部署前先在自己電腦測試：

```bash
wrangler pages dev public --d1=DB
```

會在 `http://localhost:8788` 開一個本機版本，資料庫是本機模擬的，不會影響正式資料。

---

## 之後要套用新的資料庫更動（migration）

`migrations/` 資料夾每次新增功能、調整資料表結構時，會多一個編號的 `.sql` 檔（例如 `0005_groupstu_integration.sql`）。這些檔案**不會自動套用到正式環境**，需要手動執行一次：

```bash
# 建議先備份正式資料庫（以防萬一）
wrangler d1 export peer-review-db --remote --output=backup-$(date +%Y%m%d).sql

# 套用新的 migration 檔（把檔名換成最新那個，例如下面是 0006）
wrangler d1 execute peer-review-db --remote --file=./migrations/0006_backfill_course_names.sql
```

套用完可以用下面指令確認欄位有加上去：

```bash
wrangler d1 execute peer-review-db --remote --command="PRAGMA table_info(courses);"
```

> **為什麼不用 `wrangler d1 migrations apply`？**
> 那是 wrangler 內建的「migrations 追蹤系統」，它會在資料庫裡建立一個 `d1_migrations` 表記錄已經套用過哪些檔案。但這個專案從一開始就是用上面「手動 `d1 execute --file=...`」的方式套用 schema（`schema.sql` 以及之後 `0002`～`0004` 的改動），正式環境裡沒有建立那個追蹤表。如果直接執行 `wrangler d1 migrations apply`，它會把 `migrations/` 資料夾裡**所有**檔案（包含早就套用過的 `0002`～`0004`）都當成「尚未套用」重新執行一次，很可能因為欄位或表已存在而報錯，甚至中途失敗。
> 所以目前的慣例是：每次新增 migration 後，用上面的 `d1 execute --remote --file=./migrations/新檔名.sql` 單獨套用那一個檔案即可，不需要也不要用 `migrations apply`。

---

## 疑難排解

- **打開網頁是空白/API 出錯**：通常是還沒完成上面「綁定 D1 / R2」那一步，或是忘了改 `wrangler.toml` 裡的 `database_id`。
- **想重設所有資料**：重新執行一次 `wrangler d1 execute peer-review-db --remote --file=./migrations/schema.sql` 會失敗（因為表已存在），如果要清空重來，先在 Cloudflare Dashboard 的 D1 頁面手動刪除資料表，或建立一個新的 D1 資料庫。
- **想請人代勞整個部署過程**：把這整個資料夾丟給 **Claude Code**（桌面版或 CLI），跟它說「幫我照 README 部署到 Cloudflare」，它可以直接連網執行上面所有指令。
