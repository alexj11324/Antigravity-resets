import { test } from 'node:test';
import assert from 'node:assert/strict';
import {forecast,backtest,prepareArchive,memoizedForecast,federalHolidayDates,isHolidayWindow} from '../src/reset-forecast.mjs';
const dateIndex=s=>Date.parse(s+'T00:00:00Z')/86400000;
const record=s=>Date.parse(s);
const ordered=(...xs)=>xs.sort((a,b)=>a-b);
// Public history archive snapshot (21 regular announcements, minute precision), 2026-12-31.
const rows=["2026-05-21T05:25Z", "2026-05-22T02:55Z", "2026-05-22T19:44Z", "2026-05-25T02:43Z", "2026-06-02T23:59Z", "2026-06-11T19:47Z", "2026-06-19T19:31Z", "2026-07-21T18:34Z", "2026-09-03T17:42Z", "2026-09-16T05:03Z", "2026-10-16T22:18Z", "2026-11-06T23:57Z", "2026-11-13T23:13Z", "2026-11-17T23:38Z", "2026-11-21T09:18Z", "2026-11-23T20:16Z", "2026-11-26T07:19Z", "2026-12-01T06:19Z", "2026-12-05T22:05Z", "2026-12-24T22:51Z", "2026-12-28T21:11Z"].map(record);
// Independent Python expanding-origin reference (test-only numeric fixtures).
const py={"score":{"baseline":[0.07907507721499474,0.2969016511879573],"age_weekend":[0.07951150102854042,0.30084732842074896],"age_weekend_holiday":[0.0795896661089373,0.3018609892575664]},"forecasts":{"baseline":{"beta":[-2.327277705584417],"daily":[{"date":"2027-01-01","holiday":1,"p":0.08888888888888889},{"date":"2027-01-02","holiday":1,"p":0.08888888888888888},{"date":"2027-01-03","holiday":0,"p":0.08888888888888889},{"date":"2027-01-04","holiday":0,"p":0.08888888888888889},{"date":"2027-01-05","holiday":0,"p":0.08888888888888889},{"date":"2027-01-06","holiday":0,"p":0.08888888888888888},{"date":"2027-01-07","holiday":0,"p":0.08888888888888889}],"p_any_7d":0.4788060082185772},"age_weekend":{"beta":[-2.163599821568508,-0.11853292392067252,-0.8910475438583916],"daily":[{"date":"2027-01-01","holiday":1,"p":0.10954651863388153},{"date":"2027-01-02","holiday":1,"p":0.04754690293776856},{"date":"2027-01-03","holiday":0,"p":0.046784715651925685},{"date":"2027-01-04","holiday":0,"p":0.10557066465061718},{"date":"2027-01-05","holiday":0,"p":0.10543783695646217},{"date":"2027-01-06","holiday":0,"p":0.1052430991750421},{"date":"2027-01-07","holiday":0,"p":0.10504262896155686}],"p_any_7d":0.4729240160644478},"age_weekend_holiday":{"beta":[-2.2505664073133813,-0.08428580924198717,-0.885887786678153,0.5833509833758014],"daily":[{"date":"2027-01-01","holiday":1,"p":0.16597251381132305},{"date":"2027-01-02","holiday":1,"p":0.07551718911631328},{"date":"2027-01-03","holiday":0,"p":0.043117550914400844},{"date":"2027-01-04","holiday":0,"p":0.09745920957184401},{"date":"2027-01-05","holiday":0,"p":0.09715650741389832},{"date":"2027-01-06","holiday":0,"p":0.09688010894699571},{"date":"2027-01-07","holiday":0,"p":0.09663969923557342}],"p_any_7d":0.5032544959797769}}};
const asOf='2026-12-31T23:45:00Z';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test('OPM actual/observed holidays, cross-year and weekend',()=>{
 const h=federalHolidayDates(2026);assert.ok(h.includes('2026-07-03')&&h.includes('2026-07-04'));assert.ok(h.includes('2026-05-25')&&h.includes('2026-11-26'));
 const next=federalHolidayDates(2027);assert.ok(next.includes('2027-12-24')&&next.includes('2027-12-25')&&federalHolidayDates(2028).includes('2027-12-31'));
 for(const day of ['2026-07-02','2026-07-05','2026-12-31','2027-01-02','2027-12-30','2028-01-02'])assert.equal(isHolidayWindow(dateIndex(day)),true,day);
 assert.equal(isHolidayWindow(dateIndex('2027-01-03')),false);assert.equal(isHolidayWindow(dateIndex('2026-07-06')),false);
});
test('validated owner timestamps: dedupe by UTC day, current day and future do not train; reject malformed interface',()=>{
 const a=prepareArchive(ordered(...rows,record('2026-12-30T00:00Z'),record('2026-12-30T12:00Z'),record('2026-12-31T01:00Z'),record('2026-12-31T23:59Z'),record('2027-01-03T12:00Z')),asOf);
 assert.equal(a.rows.length,223);assert.equal(a.rows.reduce((s,r)=>s+r.y,0),20);assert.equal(a.currentOrFuture,3);assert.equal(a.todayKnown,true);assert.equal(a.rows.at(-1).d,dateIndex('2026-12-30'));assert.equal(a.rows.at(-1).y,1);
 for(const bad of [[NaN],[1.5],[2,1],[{type:'banked'}]])assert.throws(()=>prepareArchive(bad,asOf),TypeError);
});
test('distinct records sharing exact epoch time preserve actual archive count but never double-count event days or affect forecasts',()=>{
 const f=forecast(rows,asOf),g=forecast(ordered(...rows,rows[1]),asOf);
 assert.equal(f.sample.archiveRecords,21);assert.equal(g.sample.archiveRecords,22);assert.equal(f.sample.uniqueCompletedEventDays,20);assert.equal(g.sample.uniqueCompletedEventDays,20);assert.equal(f.sample.positives,19);assert.equal(g.sample.positives,19);
 for(const key of ['coefficients','baseline','ageWeekend','holidayWeighted'])assert.deepEqual(f[key],g[key]);
});
test('insufficient days and positives return no number; archive capped 365 completed days',()=>{
 assert.equal(forecast(rows.slice(0,2),asOf).status,'insufficient-history');assert.equal(forecast([],asOf).status,'insufficient-history');assert.equal(prepareArchive([record('2024-01-01T01:00Z'),...rows],asOf).rows.length,365);
});
test('forecast and backtest reproduce Python exactly; aggregate any is trajectory not sum',()=>{
 const f=forecast(rows,asOf);assert.equal(f.status,'experimental');assert.equal(f.sample.days,223);assert.equal(f.sample.positives,19);assert.equal(f.sample.todayKnown,false);
 for(const [i,model,key] of [[0,'baseline','baseline'],[1,'ageWeekend','age_weekend'],[2,'holidayWeighted','age_weekend_holiday']]){
  const p=py.forecasts[key];for(const [j,d] of f[model].daily.entries()){assert.equal(d.date,p.daily[j].date);near(d.probability,p.daily[j].p);}
  f.coefficients[i].forEach((v,j)=>near(v,p.beta[j]));near(f[model].probabilityAny,p.p_any_7d);
 }
 const base=f.baseline;near(base.probabilityAny,1-(1-base.daily[0].probability)**7);
 // Marginal events are dependent for age-dependent logistic models; product of marginal complements is incorrect.
 const h=f.holidayWeighted;assert.ok(Math.abs(h.probabilityAny-(1-h.daily.reduce((p,d)=>p*(1-d.probability),1)))>1e-5);
 const bt=backtest(rows,asOf);assert.equal(bt.days,163);assert.equal(bt.positives,14);for(const [i,key] of ['baseline','age_weekend','age_weekend_holiday'].entries())bt.scores[i].forEach((v,j)=>near(v,py.score[key][j]));
});
test('a confirmed event already today conditions tomorrow age=1 but never trains on today; future same-day timestamp ignored',()=>{
 const f=forecast(rows,asOf),g=forecast([...rows,record('2026-12-31T10:00Z')],asOf),h=forecast([...rows,record('2026-12-31T23:59Z')],asOf);
 assert.deepEqual(f.coefficients,g.coefficients);assert.equal(g.sample.todayKnown,true);assert.equal(g.sample.days,223);assert.equal(h.sample.todayKnown,false);assert.deepEqual(h.holidayWeighted,f.holidayWeighted);
 const b=g.coefficients[2], expected=1/(1+Math.exp(-(b[0]+b[1]*(Math.log(2)-Math.log(8))+b[3])));near(g.holidayWeighted.daily[0].probability,expected);
 assert.notEqual(g.holidayWeighted.daily[0].probability,f.holidayWeighted.daily[0].probability);near(g.baseline.probabilityAny,f.baseline.probabilityAny);
});

import {renderResetForecast,renderResetForecastMarkdown,forecastPresentation} from '../src/reset-forecast-view.mjs';
import {validatedRegularEventTimes} from '../src/seed-data.mjs';
test('existing archive owner, memo hit retains fresh labels/sample and invalidates on UTC rollover/known event/backfill',()=>{
 const raw=rows.map((ms,i)=>({id:`regular-${i}`,type:'regular',timestamp:new Date(ms).toISOString()}));
 const a=validatedRegularEventTimes([...raw,{id:'banked',type:'banked',timestamp:asOf},{id:'bad',type:'regular',timestamp:'invalid'},{id:'future',type:'regular',timestamp:'2027-01-02T12:00Z'}],asOf);
 assert.deepEqual(a,rows);
 const f=memoizedForecast(a,asOf),newTime='2026-12-31T23:46:00Z',same=memoizedForecast(ordered(...a,a[1]),newTime);
 assert.equal(same.asOf,newTime);assert.equal(same.sample.archiveRecords,22);assert.equal(same.holidayWeighted,f.holidayWeighted);assert.equal(same.baseline,f.baseline);
 const latest=memoizedForecast(ordered(...a,record('2026-12-31T10:00Z')),newTime);assert.notEqual(latest.holidayWeighted,f.holidayWeighted);assert.equal(latest.sample.todayKnown,true);
 const next=memoizedForecast(a,'2027-01-01T00:01:00Z');assert.equal(next.holidayWeighted.daily[0].date,'2027-01-02');assert.equal(next.sample.end,'2026-12-31');
 const inserted=memoizedForecast(ordered(...a,record('2026-11-14T10:00Z')),asOf);assert.equal(inserted.sample.positives,20);assert.notDeepEqual(inserted.coefficients,f.coefficients);
});
test('five locales HTML and Markdown agree on date, weighted and baseline, warning and insufficient fallback',()=>{
 const f=forecast(rows,asOf);const headings=['Reset Forecast','预测','預測','リセット予測','리셋 예측'];
 for(const [i,lang] of ['en','zh-CN','zh-TW','ja','ko'].entries()){
  const p=forecastPresentation(f,lang),h=renderResetForecast(f,lang),m=renderResetForecastMarkdown(f,lang);
  assert.equal(p.heading,headings[i]);assert.equal(p.rows.length,7);for(const text of [h,m]){
   for(const x of [p.heading,p.intro,p.anyWeighted,p.anyBaseline,p.snapshot,p.sample,p.validation])assert.ok(text.includes(x),lang);
   for(const r of p.rows)for(const x of Object.values(r))assert.ok(text.includes(x),lang);
  }
  const [front,method]=h.split('<details class="reset-forecast-method">');
  assert.ok(method,lang);assert.ok(front.includes(p.frontAny));assert.ok(front.includes(p.frontWarning));assert.ok(front.includes(p.frontDaily));
  assert.equal((front.match(/class="reset-forecast-day"/g)||[]).length,7,lang);
  assert.ok(!front.includes("<table"));assert.ok(!front.includes(p.sample));assert.ok(!front.includes(p.snapshot));assert.ok(!front.includes(p.baseline));
  assert.ok(method.includes(p.sample));assert.ok(method.includes(p.snapshot));assert.ok(method.includes(p.anyBaseline));assert.ok(method.includes(p.opm));
  for(const [i,r] of p.rows.entries()){assert.ok(front.includes(`datetime="${r.date}"`));assert.ok(front.includes(r.weighted));assert.ok(front.includes(`style="width:${f.holidayWeighted.daily[i].probability*100}%"`));}
  const insufficient=forecast([],asOf), ih=renderResetForecast(insufficient,lang),im=renderResetForecastMarkdown(insufficient,lang);
  assert.ok(ih.includes(forecastPresentation(insufficient,lang).message));assert.ok(im.includes(forecastPresentation(insufficient,lang).message));assert.ok(!ih.includes('%'));
 }
});

test('sparse events with century-old anchor produce only finite bounded seven-date forecast or fail closed',()=>{
 const long=ordered(record('1901-01-01T00:00Z'),...['2026-01-01','2026-01-02','2026-01-03','2026-01-04','2026-01-05'].map(d=>record(d+'T00:00Z')));
 const f=forecast(long,asOf);assert.ok(['experimental','fit-unavailable'].includes(f.status));if(f.status==='experimental'){
  for(const model of [f.baseline,f.ageWeekend,f.holidayWeighted]){assert.equal(model.daily.length,7);assert.ok(model.daily.every(r=>Number.isFinite(r.probability)&&r.probability>=0&&r.probability<=1));assert.ok(model.probabilityAny>=0&&model.probabilityAny<=1);}
 }else assert.equal(f.holidayWeighted,undefined);
});


test('forecast visual tracks are absolute percentages including zero, tiny and full values',()=>{
 const f=forecast(rows,asOf);
 const values=[0,0.0001,0.001,0.25,0.5,0.9999,1];
 const synthetic={...f,holidayWeighted:{...f.holidayWeighted,daily:f.holidayWeighted.daily.map((row,i)=>({...row,probability:values[i]}))}};
 const p=forecastPresentation(synthetic,'en'),front=renderResetForecast(synthetic,'en').split('<details')[0];
 const labels=["0.0%","&lt;0.1%","0.1%","25.0%","50.0%","&gt;99.9%","100.0%"];
 for(const [i,row] of p.rows.entries()){assert.ok(front.includes(`style="width:${values[i]*100}%"`));assert.ok(front.includes(`<strong>${labels[i]}</strong>`));}
});
