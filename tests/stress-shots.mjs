const row = (a, b) => `<div style="display:flex;justify-content:space-between;padding:14px 0;border-bottom:1px solid #8884"><span>${a}</span><b>${b}</b></div>`;
const tile = (big, small) => `<div style="flex:1;text-align:center"><div style="font-size:30px;font-weight:800">${big}</div><div style="font-size:13px;opacity:.7">${small}</div></div>`;
const V = [{}, { font: 'serif', dpr: 2 }, { font: 'monospace', jpeg: 55, dpr: 2 }, { tilt: 2, jpeg: 70 }, { dpr: 1 }];

export const SHOTS = [
  { name: 'rows', variants: V, scope: 'day', want: { active: 617, resting: 1743, total: 2360 },
    html: `<h2>Summary</h2>${row('Active energy', '617 kcal')}${row('Resting energy', '1,743 kcal')}${row('Total energy', '2,360 kcal')}${row('Steps', '7,171')}` },
  { name: 'tiles', variants: V, bg: '#111', fg: '#eee', scope: 'day', date: '2026-12-28', want: { total: 2971 },
    html: `<h3 style="text-align:center">Mon, Dec 28</h3><div style="display:flex">${tile('11,907', 'steps')}${tile('2,971', 'calories burned')}${tile('17', 'floors')}</div>` },
  { name: 'europe', variants: V, want: { active: 1234 }, html: `<h2>Today</h2>${row('Active calories', '1.234 kcal')}${row('Distance', '7,5 km')}` },
  { name: 'kj', variants: V, want: { active: 603 }, html: `<h2>Activity</h2>${row('Active energy', '2,523 kJ')}${row('Steps', '6,001')}` },
  { name: 'sevens', variants: V, scope: 'workout', want: { plain: 1117 },
    html: `<h2>Indoor Cycling workout</h2><div style="font-family:'Arial Narrow';font-weight:900;font-size:72px">1,117</div><div>Calories</div><div style="display:flex">${tile('71:17', 'Duration')}${tile('177', 'Avg HR')}</div>` },
  { name: 'ones', variants: V, want: { active: 111, total: 1911 }, html: `<h2>Today</h2><div style="display:flex">${tile('111', 'Active calories')}${tile('1,911', 'Total calories')}</div>` },
  { name: 'intake', variants: V, want: { active: 245 },
    html: `<h2>Today</h2>${row('Calories consumed', '1,830')}${row('Calories remaining', '415')}${row('Daily goal', '2,000 cal')}${row('Exercise calories', '245')}${row('Net calories', '1,585')}` },
  { name: 'progress', variants: V, bg: '#000', fg: '#fff', want: { active: 389 },
    html: `<h1>Move</h1><div style="font-size:46px;color:#f36">389/550<small>KCAL</small></div><h1>Exercise</h1><div style="font-size:46px;color:#9f3">33/30<small>MIN</small></div><h1>Stand</h1><div style="font-size:46px;color:#3ef">9/12<small>HRS</small></div>` },
  { name: 'month', variants: V, range: true, want: {}, html: `<h3>This month</h3><div>Average active calories</div><div style="font-size:50px">533 kcal</div>` },
  { name: 'none', variants: V, want: {}, html: `<h2>Sleep</h2>${row('Time asleep', '7 h 41 min')}${row('Score', '83')}${row('Resting heart rate', '57 bpm')}${row('HRV', '66 ms')}` },
  { name: 'valueFirst', variants: V, want: { resting: 1509, active: 478, total: 1987 },
    html: `<h3>Calories</h3><div style="display:flex">${tile('1,509', 'Resting')}${tile('478', 'Active')}${tile('1,987', 'Total')}</div>` },
  { name: 'labelAbove', variants: V, bg: '#f2f2f7', want: { active: 829, total: 3086 },
    html: ['Active calories|829', 'Total calories|3,086', 'Heart points|44'].map(s => `<div style="background:#fff;border-radius:12px;padding:12px;margin:10px 0"><div style="color:#666">${s.split('|')[0]}</div><div style="font-size:40px;font-weight:700">${s.split('|')[1]}</div></div>`).join('') },
  { name: 'gradient', variants: V, bg: 'linear-gradient(160deg,#5b2a86,#e8663d)', fg: '#fff', scope: 'workout', want: { plain: 694 },
    html: `<h2>Morning Run</h2><div style="font-size:90px;font-weight:900;text-align:center">694</div><div style="text-align:center">CAL</div><div style="display:flex">${tile('8.02', 'km')}${tile("5'41", 'Avg pace')}${tile('45:36', 'Time')}</div>` },
  { name: 'thin', variants: V, bg: '#fff', fg: '#888', want: { total: 2468 }, html: `<div style="font-weight:100;font-size:64px">2,468</div><div>total calories burned today</div>` },
];
