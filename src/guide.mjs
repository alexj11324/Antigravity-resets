// Long-form guide page: how Antigravity quota actually works, what a "reset"
// is, and how this tracker decides what counts. Server-rendered per locale so
// each language is independently indexable, which a client-side toggle is not.

import { copyFor, escapeHtml, jsonForScript, langUrl, SITE_ORIGIN, SITE_NAME } from "./seo-data.mjs";
import { HISTORY_PATH } from "./history.mjs";
import { buildOrganizationNode } from "./seo-jsonld.mjs";
import { RESET_POLICY_SOURCES } from "../public/assets/i18n.js";

// Bumped when the guide copy below changes. Kept next to the copy so a content
// edit and its schema date are one diff.
export const GUIDE_MODIFIED = "2026-12-31";

const PLANS_URL = "https://antigravity.google/docs/plans/#baseline-quota";
const CLI_USAGE_URL = "https://antigravity.google/docs/cli/commands/usage/";

const OG_LOCALE = { en: "en_US", "zh-CN": "zh_CN", "zh-TW": "zh_TW", ja: "ja_JP", ko: "ko_KR" };

const GUIDE_PATH = {
  en: "/guide",
  "zh-CN": "/zh-CN/guide",
  "zh-TW": "/zh-TW/guide",
  ja: "/ja/guide",
  ko: "/ko/guide",
};

const COPY = {
  en: {
    title: "How Antigravity quota and resets actually work",
    description:
      "See when Google Antigravity quota refreshes by plan, how weekly limits work, and which official reset announcements this tracker records.",
    intro:
      "How often your Antigravity quota refreshes depends on your Google AI plan. The Antigravity team also announces extra quota resets from time to time. This guide explains both so you can interpret the tracker and check your own quota.",
    quickAnswer:
      "For personal Google Accounts, Google AI Ultra quota refreshes every five hours. Paid Google AI Pro quota refreshes every five hours until the weekly limit is reached. Free and Google AI Plus get a weekly refresh. This tracker records extra quota resets announced by the Antigravity team on X.",
    sections: [
      {
        h: "Quota refreshes by plan",
        p: "For personal Google Accounts, Google documents a five-hour refresh for Google AI Ultra and for paid Google AI Pro. Eligible premium device trials receive the paid Pro quota. Standard free and promotional Pro trials have lower entitlements. Free accounts and Google AI Plus get a weekly refresh.",
        source: { label: "Google Antigravity plans", url: PLANS_URL },
      },
      {
        h: "Weekly usage limits",
        p: "Free and Google AI Plus plans have a weekly usage limit. Paid Pro and Ultra have higher weekly limits. On paid Pro, the five-hour refresh applies until you reach the weekly limit. Google says that more complex agent tasks can consume more quota.",
      },
      {
        h: "What an official reset is",
        p: "This tracker calls a broad, extra quota reset an official reset when it is announced by an Antigravity team account on X. Each verified entry includes the original post, its timestamp, and the affected models when known.",
      },
      {
        h: "Does an extra reset change the weekly refresh time?",
        p: "On December 24, 2026, Varun Mohan explained that the extra Gemini quota reset for all Antigravity users would leave the existing weekly refresh time unchanged. He confirmed the same rule for the December 28 extra Gemini reset. Those announcements concern regular extra resets, not the launch of banked resets.",
        source: { label: "December 24 announcement on X", url: RESET_POLICY_SOURCES.dec24 },
      },
      {
        h: "Banked resets",
        p: "On November 23, 2026, Varun Mohan said the team was working on banked resets. The idea is to save a reset for later. No release date, claim process, eligibility or expiry rules have been announced. The tracker marks a drop as banked only after the team confirms availability. These regular December resets do not establish that banked resets have launched.",
        source: { label: "Varun Mohan’s announcement on X", url: RESET_POLICY_SOURCES.banked },
      },
      {
        h: "Checking your own remaining quota",
        p: "In the Antigravity app, open Settings to view baseline quota by model. In the CLI, run /usage or /quota to open the Models & Quota panel.",
        source: { label: "Google’s CLI quota guide", url: CLI_USAGE_URL },
      },
      {
        h: "How the tracker verifies an announcement",
        p: "The tracker checks the official account, the post, and any surrounding context. It can show a scheduled reset as expected and a hint as possible. Those entries stay out of the confirmed archive until a live reset is verified. Ambiguous candidates can be sent for further review.",
      },
      {
        h: "A worked example",
        p: "If you are on paid Pro and have reached your weekly limit, check your own quota panel for the current status. The fact that five hours have passed does not mean you have quota available again. A verified extra reset announcement will appear in the tracker with the original post and its scope. For example, suppose your weekly refresh is scheduled for Thursday and an extra reset arrives on Tuesday under the announced rule. Thursday remains scheduled; this is an illustration, not your actual account schedule. Verify the date in your quota panel.",
        source: { label: "December 28 confirmation on X", url: RESET_POLICY_SOURCES.dec28 },
      },
      {
        h: "What counts toward the archive",
        p: "The confirmed archive records broad resets that official Antigravity accounts report as live. A routine five-hour or weekly refresh is part of your plan. A poll, a teaser, a change to the quota ceiling, or a reply about one user’s account does not establish that a broad reset happened.",
        source: { label: "Browse confirmed resets", url: `${SITE_ORIGIN}${HISTORY_PATH.en}` },
      },
      {
        h: "How the statistics are computed",
        p: "Average interval is the mean number of days between consecutive confirmed announcements, not between your personal refills. Longest wait is the largest gap on record. Both are computed from the verified archive only: rejected candidates and automatic refreshes never enter the calculation, so the numbers describe how often the team grants extra capacity, not how often your meter moves.",
      },
      {
        h: "Why your personal quota is not shown",
        p: "This tracker uses public X posts and does not connect to your Google account. The quota panel in Antigravity is where you can see your account’s remaining usage.",
      },
    ],
    back: "Back to the live tracker",
  },
  "zh-CN": {
    title: "Antigravity 配额与重置机制说明",
    description:
      "了解各 Google Antigravity 套餐的配额刷新周期、每周用量上限，以及本追踪器记录的官方重置公告。",
    intro:
      "Antigravity 的配额刷新周期取决于你的 Google AI 套餐。Antigravity 团队也会偶尔宣布额外重置。本指南说明这两种情况，并介绍如何查看自己的配额。",
    quickAnswer:
      "对于个人 Google 账号，Google AI Ultra 配额每 5 小时刷新一次。付费 Google AI Pro 也是每 5 小时刷新一次，直到达到每周上限。免费账号和 Google AI Plus 每周刷新一次。本追踪器记录 Antigravity 团队在 X 上宣布的额外配额重置。",
    sections: [
      {
        h: "各套餐的配额刷新周期",
        p: "对于个人 Google 账号，Google 说明 Google AI Ultra 和付费 Google AI Pro 的配额每 5 小时刷新一次。符合条件的高端设备附赠试用享受付费 Pro 配额。普通免费试用和促销版 Pro 试用的配额较低。免费账号和 Google AI Plus 每周刷新一次。",
        source: { label: "Google Antigravity 官方套餐说明", url: PLANS_URL },
      },
      {
        h: "每周用量上限",
        p: "免费账号和 Google AI Plus 有每周用量上限。付费 Pro 和 Ultra 的每周上限更高。付费 Pro 达到每周上限后，5 小时刷新停止。Google 说明，更复杂的智能体任务可能消耗更多配额。",
      },
      {
        h: "什么算官方重置",
        p: "Antigravity 团队账号在 X 上宣布的、面向广泛用户的额外配额重置，就是本追踪器所说的官方重置。每条已核实的记录都附有原帖、发布时间，以及已知的受影响模型。",
      },
      {
        h: "额外重置会改变每周刷新时间吗？",
        p: "2026 年 12 月 24 日，Varun Mohan 说明面向 Antigravity 全体用户的 Gemini 额外配额重置不会改变原定每周刷新时间。12 月 28 日的 Gemini 额外重置再次确认同一规则。这两次是常规额外重置，并非留存重置上线公告。",
        source: { label: "12 月 24 日 X 原帖", url: RESET_POLICY_SOURCES.dec24 },
      },
      {
        h: "可留待以后领取的重置（banked reset）",
        p: "2026 年 11 月 23 日，Varun Mohan 表示团队正在开发 banked reset。这个名称指的是先保留一次重置，留待日后使用。上线日期、领取方式、适用资格及失效规则尚未公布。只有团队确认可领取后，追踪器才会将其标为 banked。12 月的常规额外重置不能证明留存重置已经上线。",
        source: { label: "Varun Mohan 在 X 上的说明", url: RESET_POLICY_SOURCES.banked },
      },
      {
        h: "如何查看自己的剩余配额",
        p: "在 Antigravity 应用中打开设置，可以按模型查看基础配额。在 CLI 中运行 /usage 或 /quota，可以打开 Models & Quota 面板。",
        source: { label: "Google 官方 CLI 配额指南", url: CLI_USAGE_URL },
      },
      {
        h: "追踪器如何核实公告",
        p: "追踪器会检查发帖账号、原帖和上下文。明确排期的重置可标为预计发生，暗示可标为可能发生。只有核实重置已生效后，才会收入已确认档案。不明确的帖子可能需要复核。",
      },
      {
        h: "一个具体例子",
        p: "如果你使用付费 Pro 并已达到每周上限，请在自己的配额面板查看当前状态。即使已经过去 5 小时，配额也未必已经恢复。追踪器会为已核实的额外重置附上原帖，并注明适用范围。例如，假设原定周四刷新，按公告规则在周二收到额外重置，周四仍按原计划刷新。这只是示例，不代表你的个人账户安排；请在配额面板核对日期。",
        source: { label: "12 月 28 日 X 确认公告", url: RESET_POLICY_SOURCES.dec28 },
      },
      {
        h: "哪些事件会进入已确认档案",
        p: "已确认档案收录官方账号已宣布生效、面向广泛用户的重置。常规的 5 小时或每周刷新属于套餐本身。投票、预告、配额上限调整和针对单个账号的回复，都不能证明已发生面向广泛用户的重置。",
        source: { label: "查看已确认的重置历史", url: `${SITE_ORIGIN}${HISTORY_PATH["zh-CN"]}` },
      },
      {
        h: "统计口径",
        p: "平均间隔是相邻两次已确认公告之间的平均天数，不是你自己额度恢复的间隔。最长等待是记录中最大的空档。两者都只基于已核实的档案计算：被拒绝的候选和自动刷新从不进入计算，所以这些数字描述的是团队额外发放额度的频率，而不是你的额度条多久动一次。",
      },
      {
        h: "为什么不显示你的个人配额",
        p: "本追踪器使用公开的 X 帖文，无法连接你的 Google 账号。请在 Antigravity 的配额面板查看个人剩余配额。",
      },
    ],
    back: "返回实时追踪页",
  },
  "zh-TW": {
    title: "Antigravity 配額與重置機制說明",
    description:
      "了解各 Google Antigravity 方案的配額更新週期、每週用量上限，以及本追蹤器記錄的官方重置公告。",
    intro:
      "Antigravity 的配額更新週期取決於你的 Google AI 方案。Antigravity 團隊也會偶爾宣布額外重置。本指南說明這兩種情況，並介紹如何查看自己的配額。",
    quickAnswer:
      "對於個人 Google 帳號，Google AI Ultra 配額每 5 小時更新一次。付費 Google AI Pro 也是每 5 小時更新一次，直到達到每週上限。免費帳號和 Google AI Plus 每週更新一次。本追蹤器記錄 Antigravity 團隊在 X 上宣布的額外配額重置。",
    sections: [
      {
        h: "各方案的配額更新週期",
        p: "對於個人 Google 帳號，Google 說明 Google AI Ultra 和付費 Google AI Pro 的配額每 5 小時更新一次。符合資格的高階裝置隨附試用享有付費 Pro 配額。一般免費和促銷版 Pro 試用的配額較低。免費帳號和 Google AI Plus 每週更新一次。",
        source: { label: "Google Antigravity 官方方案說明", url: PLANS_URL },
      },
      {
        h: "每週用量上限",
        p: "免費帳號和 Google AI Plus 有每週用量上限。付費 Pro 和 Ultra 的每週上限較高。付費 Pro 達到每週上限後，5 小時更新停止。Google 說明，更複雜的代理程式工作可能消耗更多配額。",
      },
      {
        h: "什麼算官方重置",
        p: "Antigravity 團隊帳號在 X 上宣布的、適用於廣泛使用者的額外配額重置，就是本追蹤器所說的官方重置。每筆已查證的紀錄都附有原始貼文、發布時間和已知的受影響模型。",
      },
      {
        h: "額外重置會改變每週更新時間嗎？",
        p: "2026 年 12 月 24 日，Varun Mohan 說明面向 Antigravity 全體使用者的 Gemini 額外配額重置不會改變原訂每週更新時間。12 月 28 日的 Gemini 額外重置再次確認同一規則。這兩次是一般額外重置，並非留存重置上線公告。",
        source: { label: "12 月 24 日 X 原始貼文", url: RESET_POLICY_SOURCES.dec24 },
      },
      {
        h: "可留待日後領取的重置（banked reset）",
        p: "2026 年 11 月 23 日，Varun Mohan 表示團隊正在開發 banked reset。這個名稱指的是先保留一次重置，留待日後使用。上線日期、領取方式、適用資格及失效規則尚未公布。只有團隊確認可領取後，追蹤器才會將其標為 banked。12 月的一般額外重置不能證明留存重置已上線。",
        source: { label: "Varun Mohan 在 X 上的說明", url: RESET_POLICY_SOURCES.banked },
      },
      {
        h: "如何查看自己的剩餘配額",
        p: "在 Antigravity 應用程式中開啟設定，就能按模型查看基本配額。在 CLI 中執行 /usage 或 /quota，可以開啟 Models & Quota 面板。",
        source: { label: "Google 官方 CLI 配額指南", url: CLI_USAGE_URL },
      },
      {
        h: "追蹤器如何查證公告",
        p: "追蹤器會檢查發文帳號、原始貼文與上下文。明確排程的重置可標為預計發生，暗示可標為可能發生。重置經查證已生效後，才會列入已確認紀錄。不明確的貼文可能需要複核。",
      },
      {
        h: "一個具體例子",
        p: "如果你使用付費 Pro 並已達到每週上限，請在自己的配額面板查看當前狀態。即使已經過了 5 小時，配額也未必已恢復。追蹤器會為已查證的額外重置附上原始貼文，並註明適用範圍。例如，假設原訂週四更新，依公告規則在週二收到額外重置，週四仍按原計畫更新。這只是範例，不代表你的個人帳號安排；請在配額面板確認日期。",
        source: { label: "12 月 28 日 X 確認公告", url: RESET_POLICY_SOURCES.dec28 },
      },
      {
        h: "哪些事件會列入已確認紀錄",
        p: "已確認紀錄收錄官方帳號已宣布生效、適用於廣泛使用者的重置。例行的 5 小時或每週更新屬於方案本身。投票、預告、配額上限調整和針對單一帳號的回覆，都無法證明已發生適用於廣泛使用者的重置。",
        source: { label: "查看已確認的重置歷史", url: `${SITE_ORIGIN}${HISTORY_PATH["zh-TW"]}` },
      },
      {
        h: "統計口徑",
        p: "平均間隔是相鄰兩次已確認公告之間的平均天數，不是你自己額度恢復的間隔。最長等待是紀錄中最大的空檔。兩者都只基於已核實的檔案計算：被拒絕的候選和自動刷新從不進入計算，所以這些數字描述的是團隊額外發放額度的頻率，而不是你的額度條多久動一次。",
      },
      {
        h: "為什麼不顯示你的個人配額",
        p: "本追蹤器使用公開的 X 貼文，無法連接你的 Google 帳號。請在 Antigravity 的配額面板查看個人剩餘配額。",
      },
    ],
    back: "返回即時追蹤頁",
  },
  ja: {
    title: "Antigravity のクォータとリセットの仕組み",
    description:
      "Google Antigravity のプラン別のクォータ更新周期、週ごとの上限、このサイトが記録する公式リセットを説明します。",
    intro:
      "Antigravity のクォータが更新される周期は、Google AI のプランによって異なります。Antigravity チームは追加のリセットを告知することもあります。このガイドではクォータの仕組みと、自分の残量の確認方法を説明します。",
    quickAnswer:
      "個人の Google アカウントでは、Google AI Ultra のクォータは 5 時間ごとに更新されます。有料の Google AI Pro も週ごとの上限に達するまでは 5 時間ごとに更新されます。無料プランと Google AI Plus は週ごとに更新されます。このサイトは Antigravity チームが X で告知する追加のクォータリセットを記録します。",
    sections: [
      {
        h: "プラン別のクォータ更新周期",
        p: "個人の Google アカウントでは、Google AI Ultra と有料の Google AI Pro のクォータが 5 時間ごとに更新されます。対象のプレミアムデバイスに付属するトライアルには、有料 Pro のクォータが適用されます。通常の無料トライアルやキャンペーンの Pro トライアルはクォータが少なくなります。無料プランと Google AI Plus は週ごとに更新されます。",
        source: { label: "Google Antigravity の公式プラン案内", url: PLANS_URL },
      },
      {
        h: "週ごとの使用上限",
        p: "無料プランと Google AI Plus には週ごとの使用上限があります。有料 Pro と Ultra の週上限はそれより高く設定されています。有料 Pro の 5 時間ごとの更新は週上限に達するまでです。Google によると、複雑なタスクほどクォータの消費が多くなる場合があります。",
      },
      {
        h: "公式リセットとは",
        p: "このサイトでは、Antigravity チームのアカウントが X で告知した、広い範囲のユーザーに適用される追加のクォータリセットを公式リセットと呼びます。確認済みの記録には、投稿へのリンクと投稿時刻、判明している対象モデルを掲載します。",
      },
      {
        h: "追加リセットで週間更新時刻は変わりますか？",
        p: "2026 年 12 月 24 日に Varun Mohan は、Antigravity の全ユーザーを対象とした Gemini の追加クォータリセットでは既存の週間更新時刻が変わらないと説明しました。12 月 28 日の Gemini 追加リセットでも同じルールを確認しました。これらは通常の追加リセットであり、banked reset の提供開始ではありません。",
        source: { label: "12 月 24 日の X 告知", url: RESET_POLICY_SOURCES.dec24 },
      },
      {
        h: "後から受け取るリセット（banked reset）",
        p: "2026 年 11 月 23 日に Varun Mohan は、チームが banked reset に取り組んでいると述べました。リセットを取っておいて後で使うという構想です。提供開始日、受け取り方、対象条件、有効期限のルールは未発表です。受け取り可能になったとチームが確認した場合にのみ、このサイトでは banked と表示します。12 月の通常の追加リセットは banked reset の提供開始を示すものではありません。",
        source: { label: "Varun Mohan の X での発表", url: RESET_POLICY_SOURCES.banked },
      },
      {
        h: "自分のクォータ残量を確認する方法",
        p: "Antigravity アプリの設定画面では、モデル別の基本クォータを確認できます。CLI では /usage または /quota を実行すると、Models & Quota パネルが開きます。",
        source: { label: "Google 公式の CLI クォータガイド", url: CLI_USAGE_URL },
      },
      {
        h: "告知の確認方法",
        p: "追跡サイトは、投稿したアカウントと投稿内容、前後の文脈を確認します。日程が示されたものは予定、可能性が示唆されたものは可能性ありと表示することがあります。実施を確認したリセットは確認済み記録に加えます。曖昧な投稿は追加確認に回すことがあります。",
      },
      {
        h: "具体例",
        p: "有料 Pro で週ごとの上限に達した場合は、自分のクォータパネルで現在の状態を確認してください。5 時間が経過した時点でクォータが使えるようになるとは限りません。確認済みの追加リセットは、元の投稿と適用範囲を添えて掲載します。例えば、週間更新が木曜の予定で、発表されたルールに従って火曜に追加リセットがあっても、木曜の予定は維持されます。これは例であり、個人のアカウント予定ではありません。クォータパネルで日付を確認してください。",
        source: { label: "12 月 28 日の X 確認告知", url: RESET_POLICY_SOURCES.dec28 },
      },
      {
        h: "確認済みとして記録する条件",
        p: "確認済みの記録には、広い範囲のユーザーを対象とし、すでに有効になったと公式アカウントが発表したリセットを掲載します。通常の 5 時間ごと、または週ごとの更新は各プランに含まれます。投票、予告、上限の変更や個別アカウントへの返信だけでは、広く適用されるリセットの実施は確認できません。",
        source: { label: "確認済みのリセット履歴を見る", url: `${SITE_ORIGIN}${HISTORY_PATH.ja}` },
      },
      {
        h: "統計の算出方法",
        p: "平均間隔は、連続する確認済み告知の間の平均日数であり、あなた個人の回復間隔ではありません。最長待機は記録上の最大の空白です。どちらも検証済みのアーカイブだけから計算します。却下された候補や自動更新は計算に入らないため、これらの数字はチームが追加容量を付与する頻度を表し、あなたのメーターが動く頻度ではありません。",
      },
      {
        h: "個人のクォータ残量を表示しない理由",
        p: "このサイトは公開されている X の投稿を参照し、個人の Google アカウントには接続しません。自分の残量は Antigravity のクォータパネルで確認できます。",
      },
    ],
    back: "ライブ追跡ページへ戻る",
  },
  ko: {
    title: "Antigravity 할당량과 리셋의 동작 방식",
    description:
      "Google Antigravity 요금제별 할당량 갱신 주기와 주간 한도, 이 사이트에서 기록하는 공식 리셋을 설명합니다.",
    intro:
      "Antigravity 할당량 갱신 주기는 Google AI 요금제에 따라 다릅니다. Antigravity 팀은 때때로 추가 리셋을 공지합니다. 이 가이드에서는 할당량이 갱신되는 방식과 남은 할당량을 확인하는 방법을 설명합니다.",
    quickAnswer:
      "개인 Google 계정에서 Google AI Ultra 할당량은 5시간마다 갱신됩니다. 유료 Google AI Pro는 주간 한도에 도달할 때까지 5시간마다 갱신됩니다. 무료 계정과 Google AI Plus는 매주 갱신됩니다. 이 사이트는 Antigravity 팀이 X에서 공지한 추가 할당량 리셋을 기록합니다.",
    sections: [
      {
        h: "요금제별 할당량 갱신 주기",
        p: "개인 Google 계정에 대해 Google은 Google AI Ultra와 유료 Google AI Pro 할당량이 5시간마다 갱신된다고 안내합니다. 대상 프리미엄 기기에 포함된 체험판은 유료 Pro 할당량을 받습니다. 일반 무료 체험판과 프로모션 Pro 체험판의 할당량은 더 적습니다. 무료 계정과 Google AI Plus는 매주 갱신됩니다.",
        source: { label: "Google Antigravity 공식 요금제 안내", url: PLANS_URL },
      },
      {
        h: "주간 사용 한도",
        p: "무료 계정과 Google AI Plus에는 주간 사용 한도가 있습니다. 유료 Pro와 Ultra의 주간 한도는 더 높습니다. 유료 Pro의 5시간 갱신은 주간 한도에 도달할 때까지 적용됩니다. Google에 따르면 복잡한 에이전트 작업은 더 많은 할당량을 소모할 수 있습니다.",
      },
      {
        h: "공식 리셋이란",
        p: "이 사이트에서 공식 리셋은 Antigravity 팀 계정이 X에서 공지한 추가 할당량 리셋으로, 여러 사용자에게 폭넓게 적용되는 경우를 말합니다. 확인된 기록에는 원문 링크와 게시 시각, 확인 가능한 대상 모델이 포함됩니다.",
      },
      {
        h: "추가 리셋으로 주간 갱신 시간이 바뀌나요?",
        p: "2026년 12월 24일 Varun Mohan은 모든 Antigravity 사용자를 대상으로 한 Gemini 추가 할당량 리셋에서 기존 주간 갱신 시간이 바뀌지 않는다고 설명했습니다. 12월 28일 Gemini 추가 리셋에서도 같은 규칙을 확인했습니다. 이 공지들은 일반 추가 리셋에 관한 것이며 적립 리셋 출시 발표가 아닙니다.",
        source: { label: "12월 24일 X 공지", url: RESET_POLICY_SOURCES.dec24 },
      },
      {
        h: "나중에 받을 수 있는 리셋(banked reset)",
        p: "2026년 11월 23일, Varun Mohan은 팀이 banked reset을 개발하고 있다고 밝혔습니다. 리셋을 보관했다가 나중에 사용한다는 구상입니다. 출시일, 받는 방법, 대상 조건, 만료 규칙은 발표되지 않았습니다. 팀이 실제로 받을 수 있다고 확인한 경우에만 banked로 표시합니다. 12월의 일반 추가 리셋은 적립 리셋 출시를 의미하지 않습니다.",
        source: { label: "Varun Mohan의 X 공지", url: RESET_POLICY_SOURCES.banked },
      },
      {
        h: "내 남은 할당량 확인",
        p: "Antigravity 앱 설정에서 모델별 기본 할당량을 확인할 수 있습니다. CLI에서 /usage 또는 /quota를 실행하면 Models & Quota 패널이 열립니다.",
        source: { label: "Google 공식 CLI 할당량 가이드", url: CLI_USAGE_URL },
      },
      {
        h: "공지를 확인하는 방법",
        p: "이 사이트는 게시한 계정과 게시물 내용, 관련 맥락을 확인합니다. 일정이 공개된 리셋은 예정으로, 가능성이 언급된 리셋은 가능으로 표시할 수 있습니다. 리셋이 적용된 사실을 확인하면 기록에 추가합니다. 모호한 게시물은 추가로 검토할 수 있습니다.",
      },
      {
        h: "구체적인 예",
        p: "유료 Pro에서 주간 한도에 도달했다면 할당량 패널에서 현재 상태를 확인하세요. 5시간이 지났더라도 할당량을 다시 사용할 수 있다는 보장은 없습니다. 추가 리셋이 확인되면 이 사이트에서 원문 게시물과 적용 범위를 확인할 수 있습니다. 예를 들어 목요일에 주간 갱신이 예정되어 있고 발표된 규칙에 따라 화요일에 추가 리셋을 받더라도 목요일 일정은 유지됩니다. 이는 예시일 뿐 개인 계정 일정이 아닙니다. 할당량 패널에서 날짜를 확인하세요.",
        source: { label: "12월 28일 X 확인 공지", url: RESET_POLICY_SOURCES.dec28 },
      },
      {
        h: "확인된 기록에 포함되는 기준",
        p: "확인된 기록에는 여러 사용자에게 폭넓게 적용되며 공식 계정이 적용 완료를 알린 리셋이 포함됩니다. 정기적인 5시간 갱신과 주간 갱신은 각각 요금제에 포함됩니다. 투표, 예고, 할당량 상한 변경, 개별 계정에 관한 답변만으로는 폭넓게 적용되는 리셋을 확인할 수 없습니다.",
        source: { label: "확인된 리셋 기록 보기", url: `${SITE_ORIGIN}${HISTORY_PATH.ko}` },
      },
      {
        h: "통계 계산 방식",
        p: "평균 간격은 연속된 확인된 공지 사이의 평균 일수이며, 개인의 회복 간격이 아닙니다. 최장 대기는 기록상 가장 큰 공백입니다. 둘 다 검증된 아카이브만으로 계산합니다. 거부된 후보와 자동 갱신은 계산에 들어가지 않으므로, 이 숫자는 팀이 추가 용량을 지급하는 빈도를 뜻하며 미터가 움직이는 빈도가 아닙니다.",
      },
      {
        h: "개인 할당량을 표시하지 않는 이유",
        p: "이 사이트는 X의 공개 게시물을 사용하며 개인 Google 계정에 연결하지 않습니다. 남은 할당량은 Antigravity의 할당량 패널에서 확인할 수 있습니다.",
      },
    ],
    back: "실시간 추적 페이지로 돌아가기",
  },
};

/**
 * Markdown mirror of a guide page, so an agent that asks for the alternates
 * gets this page's own content instead of the homepage mirror.
 * @param {string} lang
 * @returns {string}
 */
export function renderGuideMarkdown(lang) {
  const copy = COPY[lang] || COPY.en;
  const home = langUrl(lang);
  return [
    `# ${copy.title}`,
    "",
    copy.intro,
    "",
    `> ${copy.quickAnswer}`,
    "",
    ...copy.sections.flatMap(({ h, p, source }) => [
      `## ${h}`,
      "",
      p,
      "",
      ...(source ? [`[${source.label}](${source.url})`, ""] : []),
    ]),
    `[${copy.back}](${home})`,
    "",
  ].join("\n");
}

/**
 * @param {string} pathname
 * @returns {string} locale code for a guide path
 */
function guideLang(pathname) {
  for (const [code, path] of Object.entries(GUIDE_PATH)) {
    if (path === pathname) return code;
  }
  return "en";
}

function alternates() {
  return [
    ...Object.entries(GUIDE_PATH).map(
      ([code, path]) => `<link rel="alternate" hreflang="${code}" href="${SITE_ORIGIN}${path}" />`,
    ),
    `<link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/guide" />`,
  ].join("");
}

/**
 * @param {Request} request
 * @param {object} env
 * @param {string} pathname
 */
export function handleGuideRequest(request, env, pathname) {
  const lang = guideLang(pathname);
  const copy = COPY[lang] || COPY.en;
  const canonical = `${SITE_ORIGIN}${GUIDE_PATH[lang]}`;
  const home = langUrl(lang);

  const body = copy.sections
    .map(({ h, p, source }) => {
      const link = source
        ? ` <a class="text-link" href="${escapeHtml(source.url)}">${escapeHtml(source.label)}</a>`
        : "";
      return `<section class="section-block"><h2 class="section-title">${escapeHtml(h)}</h2><p class="section-sub">${escapeHtml(p)}${link}</p></section>`;
    })
    .join("");

  const article = {
    "@context": "https://schema.org",
    "@graph": [
      buildOrganizationNode(),
      {
        "@type": "Article",
        "@id": `${canonical}#article`,
        headline: copy.title,
        description: copy.description,
        inLanguage: lang,
        url: canonical,
        mainEntityOfPage: canonical,
        image: `${SITE_ORIGIN}/og-image.jpg`,
        datePublished: "2026-11-26",
        dateModified: GUIDE_MODIFIED,
        isAccessibleForFree: true,
        author: { "@id": `${SITE_ORIGIN}/#organization` },
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: SITE_NAME,
            item: `${SITE_ORIGIN}${lang === "en" ? "/" : `/${lang}`}`,
          },
          { "@type": "ListItem", position: 2, name: copy.title, item: canonical },
        ],
      },
    ],
  };

  const html = `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <title>${escapeHtml(copy.title)} &mdash; ${escapeHtml(SITE_NAME)}</title>
    <meta name="description" content="${escapeHtml(copy.description)}" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <link rel="canonical" href="${canonical}" />
    ${alternates()}
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtml(copy.title)}" />
    <meta property="og:description" content="${escapeHtml(copy.description)}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:image" content="${SITE_ORIGIN}/og-image.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:locale" content="${OG_LOCALE[lang] || "en_US"}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${SITE_ORIGIN}/og-image.jpg" />
    <link rel="icon" type="image/png" sizes="256x256" href="/favicon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.json" />
    <script type="application/ld+json">${jsonForScript(article)}</script>
    <link rel="alternate" type="application/rss+xml" title="Antigravity Resets RSS" href="${SITE_ORIGIN}/feed.xml" />
    <link rel="alternate" type="text/markdown" title="Markdown" href="${SITE_ORIGIN}${lang === "en" ? "/guide.md" : `/${lang}/guide.md`}" />
    <link rel="preload" href="/fonts/fredoka-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <div class="page">
      <header class="top-header">
        <div class="brand-group">
          <div class="avatar-ring">
            <img src="/assets/varun-avatar.webp" alt="Varun Mohan" width="52" height="52" />
          </div>
          <a class="brand-title" href="${home}" style="text-decoration:none;color:inherit">${escapeHtml(SITE_NAME)}</a>
        </div>
      </header>
      <main>
        <h1 class="section-title" style="font-size:2rem;margin:18px 0 12px">${escapeHtml(copy.title)}</h1>
        <p class="section-sub" style="font-size:1.0625rem">${escapeHtml(copy.intro)}</p>
        <p class="guide-answer">${escapeHtml(copy.quickAnswer)}</p>
        ${body}
        <p><a class="text-link" href="${home}">${escapeHtml(copy.back)} &rarr;</a></p>
      </main>
      <footer class="site-footer">
        <p class="footer-disclaimer">${escapeHtml(copyFor(lang).footerDisclaimer || "")}</p>
        <nav class="footer-links" aria-label="Related pages">
          <a class="text-link" href="${home}">${escapeHtml(SITE_NAME)}</a>
          <span aria-hidden="true">&middot;</span>
          <a class="text-link" href="/api-docs">API</a>
          <span aria-hidden="true">&middot;</span>
          <a class="text-link" href="/llms.txt">llms.txt</a>
          <span aria-hidden="true">&middot;</span>
          <a class="text-link" href="/about">About</a>
          <span aria-hidden="true">&middot;</span>
          <a class="text-link" href="/privacy">Privacy</a>
        </nav>
      </footer>
    </div>
  </body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Language": lang,
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}

/**
 * Serve the Markdown mirror of a guide page.
 * @param {string} lang
 * @returns {Response}
 */
export function handleGuideMarkdownRequest(lang) {
  const resolved = GUIDE_PATH[lang] ? lang : "en";
  return new Response(renderGuideMarkdown(resolved), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Language": resolved,
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}

export { GUIDE_PATH };
