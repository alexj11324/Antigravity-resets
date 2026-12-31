import test from "node:test";
import assert from "node:assert/strict";
import { computeRegularHistoryStats, validatedRegularEventTimes, SEED_RESETS } from "../src/seed-data.mjs";
import { regularHistoryPresentation, renderRegularHistorySummary, renderRegularHistoryMarkdown } from "../src/regular-history-view.mjs";

const end = "2026-12-31T12:00:00Z";
const event = (id, timestamp, extra = {}) => ({id,timestamp,type:"regular",...extra});
const d = (day, hour = "12:00:00") => `2026-12-${String(day).padStart(2, "0")}T${hour}Z`;

test("regular history uses exact left-open 30*24h UTC window and explicit zone", () => {
  const rows=[
    event("boundary","2026-12-01T12:00:00.000Z"),
    event("inside","2026-12-01T12:00:00.001Z"),
    event("offset","2026-12-15T23:00:00+05:30"),
    event("end",end),
    event("future","2026-12-31T12:00:00.001Z"),
    event("old","2026-11-30T00:00:00Z"),
    event("banked",d(10),{type:"banked"}),
    event("unknown",d(11),{type:"unknown"}),
    event("expected",d(12),{status:"expected"}),
    event("possible",d(13),{status:"possible"}),
    {id:"ann",type:"regular",announcedAt:d(14),status:"confirmed"},
    event("date-only","2026-12-20"),
    event("naive","2026-12-20T12:00:00"),
    event("rollover","2026-02-30T12:00:00Z"),
    event("hour","2026-12-20T24:00:00Z"),
    event("bad-offset","2026-12-20T12:00:00+24:00"),
    event("invalid","invalid"),
    {type:"regular",timestamp:d(21)},
  ];
  const before=JSON.stringify(rows);
  const stats=computeRegularHistoryStats(Object.freeze(rows.map(Object.freeze)),end);
  assert.equal(JSON.stringify(rows),before);
  assert.equal(stats.asOf,"2026-12-31T12:00:00.000Z");
  assert.equal(stats.windowStart,"2026-12-01T12:00:00.000Z");
  assert.equal(stats.count30d,3);
  assert.equal(stats.sampleCount,5);
  assert.equal(stats.gapCount,4);
  assert.equal(stats.hourCounts.length,24);
  assert.equal(stats.hourCounts[0],1);
  assert.equal(stats.hourCounts[12],3);
  assert.equal(stats.hourCounts[17],1);
  assert.equal(stats.hourCounts.reduce((a,b)=>a+b,0),stats.sampleCount);
  assert.deepEqual(computeRegularHistoryStats([...rows].reverse(),new Date(end)),stats);
  assert.throws(()=>computeRegularHistoryStats(rows,"2026-12-31"),RangeError);
});

test("duplicate identity groups fail closed on conflict without discarding independent equal-time events", () => {
  const rows=[
    event("x-123",d(2),{tweetId:"123",source:"verified"}),
    event("alias-123","2026-12-02T07:00:00-05:00",{tweetId:"123",source:"joint_ai"}),
    event("x-123",d(2),{source:"admin-approved"}),
    event("equal-distinct",d(2)),
    event("conflict",d(3),{tweetId:"456"}),
    event("conflict",d(4),{tweetId:"456"}),
    event("aliased-conflict",d(3),{tweetId:"456"}),
    event("type-conflict",d(5)),
    event("type-conflict",d(5),{type:"banked"}),
    event("invalid-conflict",d(6)),
    event("invalid-conflict","bad date"),
    event("tweet-conflict",d(7),{tweetId:"789"}),
    event("tweet-conflict",d(7),{tweetId:"790"}),
    event("x-555",d(8),{tweetId:"556"}),
    event("joint",d(10),{source:"joint_ai"}),
    event("manual",d(12),{source:"admin_approved"}),
  ];
  const stats=computeRegularHistoryStats(rows,end);
  assert.deepEqual(validatedRegularEventTimes(rows,end),[Date.parse(d(2)),Date.parse(d(2)),Date.parse(d(10)),Date.parse(d(12))]);
  assert.equal(stats.sampleCount,4);
  assert.equal(stats.count30d,4);
  assert.equal(stats.gapCount,3);
  assert.equal(stats.medianGapDays,2); // 0, 2, 8
  assert.deepEqual(computeRegularHistoryStats([...rows].reverse(),end),stats);
});

test("zero, one, two, odd and even gap samples are exact; equal timestamps can validly yield zero",()=>{
  for(const rows of [[],[event("one",d(2))]]){
    const s=computeRegularHistoryStats(rows,end);
    assert.equal(s.medianGapDays,null);assert.equal(s.gapCount,0);assert.equal(s.sampleCount,rows.length);
    assert.equal(s.hourCounts.reduce((a,b)=>a+b,0),rows.length);
  }
  const equal=computeRegularHistoryStats([event("a",d(2)),event("b",d(2))],end);
  assert.equal(equal.medianGapDays,0);
  const even=computeRegularHistoryStats([event("a",d(1)),event("b",d(3)),event("c",d(8))],end);
  assert.equal(even.medianGapDays,3.5);
  const odd=computeRegularHistoryStats([event("a",d(1)),event("b",d(3)),event("c",d(8)),event("d",d(9))],end);
  assert.equal(odd.medianGapDays,2);
  const rounding=computeRegularHistoryStats([event("a",d(1)),event("b",d(2,"13:00:00"))],end);
  assert.ok(Math.abs(rounding.medianGapDays-(25/24))<1e-10);
  assert.match(regularHistoryPresentation(rounding,"en").median,/1\.0 days/);
});

test("five localized summary and full historical views share precise snapshot and all 24 labels",()=>{
  const stats=computeRegularHistoryStats(SEED_RESETS,end);
  assert.equal(stats.sampleCount,17); // exact archived seed, not a production assumption
  assert.equal(stats.gapCount,16);
  for(const lang of ["en","zh-CN","zh-TW","ja","ko"]){
    const p=regularHistoryPresentation(stats,lang);
    const home=renderRegularHistorySummary(stats,lang);
    const full=renderRegularHistorySummary(stats,lang,{full:true});
    const md=renderRegularHistoryMarkdown(stats,lang,{full:true});
    const homeMd=renderRegularHistoryMarkdown(stats,lang);
    for(const content of [home,full,md,homeMd]){
      assert.ok(content.includes(p.count),lang);
      assert.ok(content.includes(p.interval),lang);
      assert.ok(content.includes(p.median),lang);
      assert.ok(content.includes(p.snapshot),lang);
    }
    assert.ok(home.includes(`href="${p.historyPath}"`),lang);
    assert.ok(homeMd.includes(p.historyPath),lang);
    assert.equal((full.match(/scope="row"/g)||[]).length,24,lang);
    assert.equal((full.match(/<caption>/g)||[]).length,2,lang);
    assert.ok(full.includes(p.explanation),lang);
    for(const b of p.buckets){
      assert.ok(md.includes(`| ${b.hour} | ${b.count} |`),lang);
      assert.ok(full.includes(`<th scope="row">${b.hour}</th><td>${b.count}</td>`),lang);
    }
    assert.ok(!home.includes("regular-hour-table"));
    assert.ok(!homeMd.includes("| 00:00 |"));
  }
});
