// Same forecast values in server-rendered HTML and Markdown mirrors.
import { escapeHtml } from './seo-data.mjs';
const OPM='https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/';
const COPY={
 en:{heading:'Reset Forecast',intro:'Estimated chance of a confirmed regular reset announcement appearing in the public archive, not an official schedule or personal quota prediction. Small sample; no guarantee.',daily:'Next 7 complete UTC dates',date:'Date (UTC)',weighted:'Holiday-weighted',baseline:'Historical rate',any:'At least one announcement in 7 days',snapshot:(end,at)=>`Training cutoff: ${end} (last complete UTC day); archive snapshot ${at}.`,sample:(d,n,r)=>`Training: ${d} days, ${n} days with a recorded announcement; archive: ${r} announcements.`,method:'Model: historical rate, days since the last known announcement, weekend and U.S. federal holidays (actual/observed dates ±1 day). Holidays are a calendar proxy, not Google’s schedule. No record does not prove no reset occurred.',validation:'Rolling daily backtest, July 21–December 30, 2026 (163 days, 14 event-days): the historical rate was slightly more accurate than the holiday-weighted model (Brier 0.0791 vs 0.0796; lower is better).',none:'Not enough usable history for a forecast yet.',unavailable:'Forecast unavailable at this snapshot.',methodHeading:'Method and backtest',opm:'U.S. federal holidays (OPM)'},
 'zh-CN':{heading:'预测',intro:'估算公开档案记录到已确认常规重置公告的概率，并非官方计划或个人配额预测。样本较少，不作保证。',daily:'未来 7 个完整 UTC 日期',date:'日期（UTC）',weighted:'节日加权',baseline:'历史概率',any:'7 天内至少一条公告',snapshot:(end,at)=>`训练截至 ${end}（最后一个完整 UTC 日）；档案快照 ${at}。`,sample:(d,n,r)=>`训练样本：${d} 天，其中 ${n} 天有公告记录；档案共 ${r} 条公告。`,method:'模型考虑历史概率、距最近已知公告的天数、周末及美国联邦节日（法定与调休日期前后各一天）。节日只是日历参考，并非 Google 的安排。无记录不代表未重置。',validation:'逐日回测：2026 年 7 月 21 日至 12 月 30 日（163 天，14 天有公告）。历史概率略优于节日加权模型（Brier 分数 0.0791 对 0.0796，越低越好）。',none:'可用历史样本不足，暂无法预测。',unavailable:'此档案快照暂无法生成预测。',methodHeading:'方法与回测',opm:'美国联邦节日（OPM）'},
 'zh-TW':{heading:'預測',intro:'估算公開檔案記錄到已確認一般重置公告的機率，並非官方計畫或個人配額預測。樣本較少，不作保證。',daily:'未來 7 個完整 UTC 日期',date:'日期（UTC）',weighted:'節日加權',baseline:'歷史機率',any:'7 天內至少一則公告',snapshot:(end,at)=>`訓練截至 ${end}（最後一個完整 UTC 日）；檔案快照 ${at}。`,sample:(d,n,r)=>`訓練樣本：${d} 天，其中 ${n} 天有公告記錄；檔案共 ${r} 則公告。`,method:'模型考慮歷史機率、距最近已知公告的天數、週末及美國聯邦節日（法定與補假日期前後各一天）。節日只是日曆參考，並非 Google 的安排。無記錄不代表未重置。',validation:'逐日回測：2026 年 7 月 21 日至 12 月 30 日（163 天，14 天有公告）。歷史機率略優於節日加權模型（Brier 分數 0.0791 對 0.0796，越低越好）。',none:'可用歷史樣本不足，暫無法預測。',unavailable:'此檔案快照暫無法產生預測。',methodHeading:'方法與回測',opm:'美國聯邦節日（OPM）'},
 ja:{heading:'リセット予測',intro:'公開記録に確認済みの通常リセット告知が掲載される確率の推定です。公式予定や個人クォータの予測ではありません。サンプルが少なく、保証はありません。',daily:'今後7日間（完全なUTC日）',date:'日付（UTC）',weighted:'祝日を考慮',baseline:'過去の発生率',any:'7日間に1件以上の告知',snapshot:(end,at)=>`学習対象は ${end}（最後の完全なUTC日）まで。記録の取得時刻 ${at}。`,sample:(d,n,r)=>`学習期間：${d} 日（告知の記録 ${n} 日）。全記録：${r} 件。`,method:'過去の発生率、直近の告知からの日数、週末、米国の連邦祝日（実日・振替日の前後1日）を使用します。祝日は暦の参考であり、Google の予定ではありません。記録がなくてもリセットがなかったとは限りません。',validation:'日次バックテスト：2026年7月21日〜12月30日（163日、告知14日）。過去の発生率の方がわずかに良好でした（Brier 0.0791 対 0.0796、低いほど良い）。',none:'利用可能な履歴が不足しているため、まだ予測できません。',unavailable:'この時点の記録では予測を生成できません。',methodHeading:'手法とバックテスト',opm:'米国の連邦祝日（OPM）'},
 ko:{heading:'리셋 예측',intro:'공개 기록에 확인된 일반 리셋 공지가 기록될 확률의 추정치입니다. 공식 일정이나 개인 할당량 예측이 아닙니다. 표본이 적으며 보장할 수 없습니다.',daily:'향후 완전한 UTC 날짜 7일',date:'날짜(UTC)',weighted:'공휴일 가중',baseline:'과거 발생률',any:'7일 내 하나 이상의 공지',snapshot:(end,at)=>`학습 마감: ${end}(마지막 완전한 UTC 날짜). 기록 스냅샷: ${at}.`,sample:(d,n,r)=>`학습 기간 ${d}일 중 공지 기록 ${n}일, 전체 공지 ${r}건.`,method:'과거 발생률, 마지막 공지 이후 경과일, 주말 및 미국 연방 공휴일(실제·대체 날짜 전후 1일)을 반영합니다. 공휴일은 달력상의 참고이며 Google 일정이 아닙니다. 기록이 없다고 리셋이 없었다는 뜻은 아닙니다.',validation:'일별 백테스트: 2026년 7월 21일~12월 30일(163일, 공지 14일). 과거 발생률이 공휴일 가중 모델보다 조금 더 정확했습니다(Brier 0.0791 대 0.0796, 낮을수록 좋음).',none:'아직 예측에 필요한 기록이 부족합니다.',unavailable:'현재 기록 스냅샷에서 예측을 생성할 수 없습니다.',methodHeading:'방법 및 백테스트',opm:'미국 연방 공휴일(OPM)'},
};
const FRONT={"en":{"frontAny":"At least one regular reset announcement in the next 7 days","frontWarning":"Unofficial forecast; follow official announcements.","frontDaily":"UTC · Holiday-weighted"},"zh-CN":{"frontAny":"未来7天至少一次常规重置公告","frontWarning":"非官方预测，实际以官方公告为准。","frontDaily":"UTC · 节日加权"},"zh-TW":{"frontAny":"未來7天至少一次一般重置公告","frontWarning":"非官方預測，實際以官方公告為準。","frontDaily":"UTC · 節日加權"},"ja":{"frontAny":"今後7日間に1件以上の通常リセット告知","frontWarning":"非公式の予測です。実際は公式告知をご確認ください。","frontDaily":"UTC · 祝日を考慮"},"ko":{"frontAny":"향후 7일 내 일반 리셋 공지 한 번 이상","frontWarning":"비공식 예측이며 실제 내용은 공식 공지를 확인하세요.","frontDaily":"UTC · 공휴일 가중"}};
const pct=p=>(p*100).toFixed(1)+'%';
export function forecastPresentation(f,lang){
 const copy=COPY[lang]||COPY.en;
 const common={...copy,...(FRONT[lang]||FRONT.en),snapshot:copy.snapshot(f.sample.end,f.asOf),sample:copy.sample(f.sample.days,f.sample.positives,f.sample.archiveRecords)};
 if(f.status!=='experimental')return {...common,rows:[],message:f.status==='insufficient-history'?copy.none:copy.unavailable};
 return {...common,rows:f.holidayWeighted.daily.map((d,i)=>({date:d.date,weighted:pct(d.probability),baseline:pct(f.baseline.daily[i].probability)})),anyWeighted:pct(f.holidayWeighted.probabilityAny),anyBaseline:pct(f.baseline.probabilityAny)};
}
export function renderResetForecast(f,lang){
 const p=forecastPresentation(f,lang),e=escapeHtml,para=t=>`<p class="section-sub">${e(t)}</p>`;
 const comparison=p.message?"":`<p class="regular-stat-value">${e(p.any)}: ${e(p.anyWeighted)} (${e(p.weighted)}) · ${e(p.anyBaseline)} (${e(p.baseline)})</p><table class="docs-table regular-hour-table reset-forecast-table"><caption>${e(p.daily)}</caption><thead><tr><th scope="col">${e(p.date)}</th><th scope="col">${e(p.weighted)}</th><th scope="col">${e(p.baseline)}</th></tr></thead><tbody>${p.rows.map(r=>`<tr><td><time datetime="${e(r.date)}">${e(r.date)}</time></td><td>${e(r.weighted)}</td><td>${e(r.baseline)}</td></tr>`).join('')}</tbody></table>`;
 const cards=p.message?para(p.message):[
   `<p class="reset-forecast-any">${e(p.frontAny)}: <strong>${e(p.anyWeighted)}</strong></p>`,
   `<p class="reset-forecast-daily-label">${e(p.frontDaily)}</p>`,
   `<ul class="reset-forecast-days" aria-label="${e(p.daily)} · ${e(p.weighted)}">`,
   ...p.rows.map((r,i)=>{
     const probability=f.holidayWeighted.daily[i].probability;
     const label=probability>0&&probability<0.0005?"<0.1%":probability<1&&probability>0.9995?">99.9%":r.weighted;
     return `<li class="reset-forecast-day"><time datetime="${e(r.date)}" aria-label="${e(r.date)} UTC">${e(r.date.slice(5).replace('-','/'))}</time><strong>${e(label)}</strong><span class="reset-forecast-meter" aria-hidden="true"><span style="width:${e(probability*100)}%"></span></span></li>`;
   }),
   '</ul>',
 ].join('');
 return `<h2 id="resetForecastHeading" class="section-title">${e(p.heading)}</h2>${cards}${para(p.frontWarning)}<details class="reset-forecast-method"><summary>${e(p.methodHeading)}</summary>${para(p.intro)}${comparison}${para(p.sample)}${para(p.snapshot)}${para(p.method)}${para(p.validation)}<p><a class="text-link" href="${OPM}">${e(p.opm)}</a></p></details>`;
}
export function renderResetForecastMarkdown(f,lang){
 const p=forecastPresentation(f,lang);
 return [`## ${p.heading}`,'',p.intro,'',...(p.message?[p.message]:[`${p.any}: ${p.anyWeighted} (${p.weighted}) · ${p.anyBaseline} (${p.baseline})`,'',p.daily,'',`| ${p.date} | ${p.weighted} | ${p.baseline} |`,'| --- | ---: | ---: |',...p.rows.map(r=>`| ${r.date} | ${r.weighted} | ${r.baseline} |`)]),'',p.sample,'',p.snapshot,'',p.method,'',p.validation,'',`[${p.opm}](${OPM})`,''].join('\n');
}
