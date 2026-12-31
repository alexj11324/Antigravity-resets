// Pure offline reference. Inputs are confirmed archive records, never a live API.
const DAY = 86400000;
const dayIndex = ms => Math.floor(ms / DAY);
const isoDay = d => new Date(d * DAY).toISOString().slice(0,10);
const utc = (y,m,d) => dayIndex(Date.UTC(y,m-1,d));
const weekday = d => new Date(d * DAY).getUTCDay();
const nthMonday = (year,month,n) => {const d=utc(year,month,1);return d+(8-weekday(d))%7+7*(n-1)};
const nthThursday = (year,month,n) => {const d=utc(year,month,1);return d+(11-weekday(d))%7+7*(n-1)};
const lastMonday = (year,month) => {const d=utc(year,month+1,0);return d-(weekday(d)+6)%7};
const observed = d => weekday(d)===6?d-1:weekday(d)===0?d+1:d;
// Source: https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/
// Nationwide recurring U.S. federal holidays. Excludes DC-only inauguration and ad-hoc closures.
export function federalHolidayDates(year){
 if(!Number.isInteger(year)||year<1900||year>9998)throw new RangeError('Unsupported calendar year');
 const fixed=[utc(year,1,1),...(year>=2021?[utc(year,6,19)]:[]),utc(year,7,4),utc(year,11,11),utc(year,12,25)];
 const floating=[...(year>=1986?[nthMonday(year,1,3)]:[]),nthMonday(year,2,3),lastMonday(year,5),nthMonday(year,9,1),nthMonday(year,10,2),nthThursday(year,11,4)];
 return [...new Set([...fixed,...fixed.map(observed),...floating])].sort((a,b)=>a-b).map(isoDay);
}
function calendar(d){const y=new Date(d*DAY).getUTCFullYear();return new Set([y-1,y,y+1].flatMap(federalHolidayDates).map(s=>dayIndex(Date.parse(s))));}
function holidayWindow(d,h){return h.has(d-1)||h.has(d)||h.has(d+1);}
export function isHolidayWindow(d){return holidayWindow(d,calendar(d));}
function calendarForRange(start,end){const dates=new Set();for(let y=new Date(start*DAY).getUTCFullYear()-1;y<=new Date(end*DAY).getUTCFullYear()+1;y++)for(const s of federalHolidayDates(y))dates.add(dayIndex(Date.parse(s)));return dates;}
function strictTimestamp(s){
 if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z$/.test(s))return null;
 const t=Date.parse(s);if(!Number.isFinite(t))return null;
 // Prevent Date.parse normalizing impossible dates or 24:00 into next day.
 if(new Date(t).toISOString().slice(0,16)!==s.slice(0,16))return null;
 return t;
}
// Caller passes the existing owner validatedRegularEventTimes() result: nondecreasing
// epoch milliseconds; distinct genuine records may share an exact timestamp.
// Validation of raw record status/type belongs to owner.
export function prepareArchive(validatedTimes,asOf){
 const now=strictTimestamp(asOf);if(now===null)throw new TypeError('asOf must be a valid UTC timestamp');
 if(!Array.isArray(validatedTimes))throw new TypeError('validatedTimes must be a sorted epoch-ms array');
 const today=dayIndex(now), dates=new Set();let previous=-Infinity,currentOrFuture=0,todayKnown=false,archiveRecords=0;
 for(const t of validatedTimes){
  if(!Number.isSafeInteger(t)||!Number.isFinite(new Date(t).getTime())||t<previous)throw new TypeError('validatedTimes must contain nondecreasing valid epoch milliseconds');
  previous=t;if(t<=now)archiveRecords++;const d=dayIndex(t);if(d>=today){currentOrFuture++;if(d===today&&t<=now)todayKnown=true;continue;}
  dates.add(d);
 }
 const sorted=[...dates], earliest=sorted[0];
 if(earliest===undefined)return {today,rows:[],last:null,currentOrFuture,todayKnown,archiveRecords,uniqueCompletedEventDays:dates.size};
 // Left censor: first date only initializes age. At most 365 completed days.
 const start=Math.max(today-365,earliest+1);
 let last=earliest;for(const d of sorted){if(d<start)last=d;else break;}
 const anchor=last, holidays=calendarForRange(start,today+7);
 const rows=[];for(let d=start;d<today;d++){const y=dates.has(d)?1:0;rows.push({d,age:d-last,y,holiday:holidayWindow(d,holidays)});if(y)last=d;}
 return {today,rows,last,anchor,holidays,currentOrFuture,todayKnown,archiveRecords,uniqueCompletedEventDays:dates.size};
}
const sigmoid=z=>1/(1+Math.exp(-Math.max(-50,Math.min(50,z))));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const features=(d,age,m,holiday)=>[1,Math.log1p(age)-Math.log(8),Number([0,6].includes(weekday(d))),...(m===2?[Number(holiday)]:[])];
function solve(A,b){
 const a=A.map((r,i)=>[...r,b[i]]), n=b.length;
 for(let i=0;i<n;i++){
  let j=i;for(let k=i+1;k<n;k++)if(Math.abs(a[k][i])>Math.abs(a[j][i]))j=k;
  [a[i],a[j]]=[a[j],a[i]];const z=a[i][i];if(!Number.isFinite(z)||Math.abs(z)<1e-14)throw Error('Singular fit');a[i]=a[i].map(v=>v/z);
  for(j=0;j<n;j++)if(j!==i){const z=a[j][i];a[j]=a[j].map((v,k)=>v-z*a[i][k]);}
 }
 return a.map(r=>r[n]);
}
function fit(rows,m){
 const p=(rows.reduce((s,r)=>s+r.y,0)+1)/(rows.length+2), intercept=Math.log(p/(1-p));if(m===0)return [intercept];
 const X=rows.map(r=>features(r.d,r.age,m,r.holiday)), ys=rows.map(r=>r.y), k=X[0].length;
 let beta=[intercept,...Array(k-1).fill(0)];
 const objective=b=>X.reduce((s,t,i)=>{const z=dot(t,b);return s+Math.max(z,0)+Math.log1p(Math.exp(-Math.abs(z)))-ys[i]*z},0)+.5*b.slice(1).reduce((s,v)=>s+v*v,0);
 for(let it=0;it<80;it++){
  const ps=X.map(t=>sigmoid(dot(t,beta)));
  const g=Array.from({length:k},(_,j)=>X.reduce((s,t,i)=>s+t[j]*(ys[i]-ps[i]),0)-(j?beta[j]:0));
  const H=Array.from({length:k},(_,i)=>Array.from({length:k},(_,j)=>X.reduce((s,t,k)=>s+t[i]*t[j]*ps[k]*(1-ps[k]),0)+(i===j&&i>0?1:0)));
  const delta=solve(H,g), old=objective(beta);let step=1,b,accepted=false;
  while(step>1e-9){b=beta.map((v,i)=>v+step*delta[i]);if(b.every(Number.isFinite)&&objective(b)<=old+1e-10){accepted=true;break;}step*=.5;}
  if(!accepted)throw Error("Fit line search failed");
  beta=b;if(Math.max(...delta.map(v=>Math.abs(step*v)))<1e-8)return beta;
 }
 throw Error('Fit failed to converge');
}
const predict=(b,d,age,m,holiday)=>sigmoid(m===0?b[0]:dot(b,features(d,age,m,holiday)));
// Marginal daily probabilities and probability of any in the 7 full days.
// The incomplete current UTC day is marginalized, not treated as a completed non-event.
function future(today,last,b,m,todayKnown,holidays){
 let states=new Map([[todayKnown?1:today-last,1]]), no=todayKnown?new Map(states):null;const days=[];
 for(let d=today+(todayKnown?1:0);d<=today+7;d++){
  let p=0;const next=new Map(),holiday=holidayWindow(d,holidays);
  for(const [age,w] of states){const q=predict(b,d,age,m,holiday);p+=w*q;next.set(age+1,(next.get(age+1)||0)+w*(1-q));}
  next.set(1,p);
  if(d===today)no=new Map(next);
  else{
   const n=new Map();for(const [age,w] of no)n.set(age+1,w*(1-predict(b,d,age,m,holiday)));no=n;
   days.push({date:isoDay(d),holidayWindow:holiday,probability:p});
  }
  states=next;
 }
 return {daily:days,probabilityAny:1-[...no.values()].reduce((s,v)=>s+v,0)};
}
const insufficient = (rows) => rows.length<60||rows.reduce((s,r)=>s+r.y,0)<5||rows.filter(r=>!r.y).length<10;
export const FORECAST_MODEL_VERSION = "2026-12-31-v1";
function sampleFor(a){return {days:a.rows.length,positives:a.rows.reduce((s,r)=>s+r.y,0),archiveRecords:a.archiveRecords,uniqueCompletedEventDays:a.uniqueCompletedEventDays,currentOrFuture:a.currentOrFuture,todayKnown:a.todayKnown,start:a.rows.length?isoDay(a.rows[0].d):null,end:isoDay(a.today-1)};}
function fitForecast(a){
 if(insufficient(a.rows))return {status:'insufficient-history'};
 try {
  const coefficients=[0,1,2].map(m=>fit(a.rows,m));
  if(!coefficients.flat().every(Number.isFinite))throw Error("Nonfinite coefficients");
  const [baseline,ageWeekend,holidayWeighted]=coefficients.map((b,m)=>future(a.today,a.last,b,m,a.todayKnown,a.holidays));
  const valid=p=>Number.isFinite(p)&&p>=0&&p<=1;
  if(![baseline,ageWeekend,holidayWeighted].every(f=>valid(f.probabilityAny)&&f.daily.length===7&&f.daily.every((d,i)=>d.date===isoDay(a.today+i+1)&&valid(d.probability))))throw Error("Invalid forecast");
  return {status:'experimental',baseline,ageWeekend,holidayWeighted,coefficients};
 }catch{return {status:'fit-unavailable'};}
}
export function forecast(validatedTimes,asOf){
 const a=prepareArchive(validatedTimes,asOf);
 return {...fitForecast(a),sample:sampleFor(a),asOf};
}
// At most one retained fit, keyed by completed UTC day observations and anchor.
// Seconds, record multiplicity and snapshot *labels* must never invalidate/cache the fit.
let memo;
export function memoizedForecast(validatedTimes,asOf){
 const a=prepareArchive(validatedTimes,asOf),sample=sampleFor(a);
 const key=JSON.stringify([FORECAST_MODEL_VERSION,a.today,a.rows[0]?.d??null,a.anchor??null,a.rows.filter(r=>r.y).map(r=>r.d),a.todayKnown]);
 let fitted=memo?.key===key?memo.value:undefined;
 if(!fitted){fitted=fitForecast(a);if(fitted.status!=="fit-unavailable")memo={key,value:fitted};}
 // Existing snapshot can change within the day without changing probability values.
 return {...fitted,sample,asOf};
}
// Expanding one-day-ahead backtest; initial 60 days, no future or incomplete day.
export function backtest(validatedTimes,asOf){
 const a=prepareArchive(validatedTimes,asOf), scores=Array.from({length:3},()=>[0,0]);let count=0,positives=0;
 for(let i=60;i<a.rows.length;i++){
  const train=a.rows.slice(0,i);if(insufficient(train))continue;
  const r=a.rows[i];for(let m=0;m<3;m++){
   const p=predict(fit(train,m),r.d,r.age,m,r.holiday);scores[m][0]+=(p-r.y)**2;scores[m][1]-=r.y*Math.log(p)+(1-r.y)*Math.log1p(-p);
  }count++;positives+=r.y;
 }
 return {days:count,positives,scores:count?scores.map(s=>s.map(v=>v/count)):null};
}
