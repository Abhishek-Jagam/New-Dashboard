/**
 * =============================================
 *  SOS Student Performance Dashboard — script.js
 *  Features: Overview, Group Analysis, School Analysis,
 *            Growth & Trends, Student Records
 * =============================================
 */

// -----------------------------------------------
// GLOBAL STATE
// -----------------------------------------------
let allData      = [];
let filteredData = [];

// Chart instances
const charts = {};

let sortColumn = '';
let sortAsc    = true;

const YEARS = ['2023', '2024', '2025'];
const GROUP_COLORS = {
  'Aryabhata':  'rgba(59,91,219,',
  'Brahmagupta':'rgba(112,72,232,',
  'Bhaskara':   'rgba(47,158,68,',
  'Mahavira':   'rgba(247,103,7,',
  'Ramanujam':  'rgba(230,73,128,',
};

// -----------------------------------------------
// PALETTE HELPERS
// -----------------------------------------------
const BASE_COLORS = [
  'rgba(59,91,219,',
  'rgba(112,72,232,',
  'rgba(116,143,252,',
  'rgba(247,103,7,',
  'rgba(47,158,68,',
  'rgba(230,73,128,',
  'rgba(23,162,184,',
  'rgba(255,169,77,',
  'rgba(148,63,210,',
  'rgba(32,178,170,',
];

function palette(n, alpha = 0.85) {
  return Array.from({ length: n }, (_, i) => BASE_COLORS[i % BASE_COLORS.length] + alpha + ')');
}

function groupColor(group, alpha = 0.85) {
  const base = GROUP_COLORS[group] || BASE_COLORS[0];
  return base + alpha + ')';
}

// -----------------------------------------------
// CSV PARSER — handles quoted fields
// -----------------------------------------------
function parseCSV(text) {
  const lines = text.trim().split('\n');

  function parseLine(line) {
    const result = [];
    let cur = '', inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else { inQuotes = !inQuotes; }
      } else if (ch === ',' && !inQuotes) {
        result.push(cur.trim()); cur = '';
      } else { cur += ch; }
    }
    result.push(cur.trim());
    return result;
  }

  const headers = parseLine(lines[0]);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : '';
    });

    row['Score']       = parseFloat(row['Score'])        || 0;
    row['Rank']        = parseFloat(row['Rank'])          || 0;
    row['School Rank'] = parseFloat(row['School Rank'])   || 0;
    row['Standard']    = row['Standard'] ? row['Standard'].toString() : '';
    row['Year']        = row['Year']     ? row['Year'].toString()     : '';

    rows.push(row);
  }
  return rows;
}

// -----------------------------------------------
// LOAD CSV
// -----------------------------------------------
async function loadCSV() {
  try {
    const response = await fetch('data.csv');
    if (!response.ok) throw new Error('Could not load data.csv');
    const text = await response.text();
    allData      = parseCSV(text);
    filteredData = [...allData];
    populateFilters();
    updateAll();
    buildStudentGrowthTable();
    hideLoading();
  } catch (err) {
    console.error('Error loading CSV:', err);
    document.getElementById('loadingOverlay').innerHTML =
      `<p style="color:#e03131;font-family:sans-serif;padding:20px">
         ⚠️ Could not load data.csv.<br>
         Make sure it is in the same folder as index.html<br>
         and you are serving via a local server (e.g. VS Code Live Server).
       </p>`;
  }
}

// -----------------------------------------------
// POPULATE FILTER DROPDOWNS
// -----------------------------------------------
function populateFilters() {
  const cities    = [...new Set(allData.map(r => r['School City']))].filter(Boolean).sort();
  const standards = [...new Set(allData.map(r => r['Standard']))].filter(Boolean)
                      .filter(s => s !== '0').sort((a, b) => +a - +b);
  const groups    = [...new Set(allData.map(r => r['Group']))].filter(Boolean).sort();
  const years     = [...new Set(allData.map(r => r['Year']))].filter(Boolean).sort().reverse();
  const genders   = [...new Set(allData.map(r => (r['Gender'] || '').toLowerCase()))].filter(Boolean).sort();

  fillSelect('filterCity',     cities,    'All Cities');
  fillSelect('filterStandard', standards, 'All Standards');
  fillSelect('filterGroup',    groups,    'All Groups');
  fillSelect('filterYear',     years,     'All Years');
  fillSelect('filterGender',   genders,   'All');

  // School picker
  const schools = [...new Set(allData.map(r => r['School Name']))].filter(Boolean).sort();
  const sp = document.getElementById('schoolPicker');
  schools.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s; opt.textContent = s;
    sp.appendChild(opt);
  });
}

function fillSelect(id, values, placeholder) {
  const sel = document.getElementById(id);
  sel.innerHTML = `<option value="">${placeholder}</option>`;
  values.forEach(v => {
    const opt = document.createElement('option');
    opt.value = v; opt.textContent = v;
    sel.appendChild(opt);
  });
}

// -----------------------------------------------
// FILTER DATA
// -----------------------------------------------
function filterData() {
  const city     = document.getElementById('filterCity').value;
  const standard = document.getElementById('filterStandard').value;
  const group    = document.getElementById('filterGroup').value;
  const year     = document.getElementById('filterYear').value;
  const gender   = document.getElementById('filterGender').value;

  filteredData = allData.filter(row => {
    const matchCity   = !city     || row['School City'] === city;
    const matchStd    = !standard || row['Standard']    === standard;
    const matchGroup  = !group    || row['Group']       === group;
    const matchYear   = !year     || row['Year']        === year;
    const matchGender = !gender   || (row['Gender'] || '').toLowerCase() === gender;
    return matchCity && matchStd && matchGroup && matchYear && matchGender;
  });
}

// -----------------------------------------------
// METRICS
// -----------------------------------------------
function calculateMetrics(data) {
  if (!data.length) return { total: 0, avgScore: '0.0', topScore: 0, totalSchools: 0 };
  const total        = data.length;
  const avgScore     = (data.reduce((s, r) => s + r['Score'], 0) / total).toFixed(1);
  const topScore     = Math.max(...data.map(r => r['Score']));
  const totalSchools = new Set(data.map(r => r['School Name'])).size;
  return { total, avgScore, topScore, totalSchools };
}

function updateKPIs(metrics) {
  document.getElementById('kpiStudents').textContent = metrics.total.toLocaleString();
  document.getElementById('kpiAvgScore').textContent = metrics.avgScore;
  document.getElementById('kpiTopScore').textContent = metrics.topScore;
  document.getElementById('kpiSchools').textContent  = metrics.totalSchools;
}

// -----------------------------------------------
// CHART HELPERS
// -----------------------------------------------
function destroyChart(key) {
  if (charts[key]) { charts[key].destroy(); delete charts[key]; }
}

function setChartDefaults() {
  Chart.defaults.font.family = "'DM Sans', sans-serif";
  Chart.defaults.font.size   = 12;
  Chart.defaults.color       = '#5c6080';
  Chart.defaults.plugins.legend.labels.boxWidth = 12;
  Chart.defaults.plugins.legend.labels.padding  = 16;
}

function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function groupBy(data, key) {
  const map = {};
  data.forEach(r => {
    const k = r[key];
    if (!k) return;
    if (!map[k]) map[k] = [];
    map[k].push(r);
  });
  return map;
}

function barOpts(maxY, horizontal = false) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: horizontal ? 'y' : 'x',
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#1a1d2e', padding: 10,
        titleFont: { weight: '600', family: "'Sora', sans-serif" },
        callbacks: { label: ctx => ` Score: ${ctx.raw}` }
      }
    },
    scales: {
      x: {
        grid: horizontal ? { color: 'rgba(0,0,0,0.04)' } : { display: false },
        beginAtZero: horizontal,
        max: horizontal ? undefined : undefined,
        ticks: { maxRotation: horizontal ? 0 : 30, font: { size: 11 } }
      },
      y: {
        beginAtZero: !horizontal,
        grid: horizontal ? { display: false } : { color: 'rgba(0,0,0,0.04)' },
        ticks: { font: { size: 11 },
          callback: horizontal ? function(val) {
            const label = this.getLabelForValue(val);
            return label && label.length > 28 ? label.slice(0, 27) + '…' : label;
          } : undefined
        }
      }
    }
  };
}

// -----------------------------------------------
// TAB 1: OVERVIEW CHARTS
// -----------------------------------------------
function updateOverviewCharts(data) {
  // Chart 1: Avg Score by City
  const cityMap = groupBy(data, 'School City');
  const cityLabels = Object.keys(cityMap).sort();
  destroyChart('city');
  charts['city'] = new Chart(document.getElementById('chartCity'), {
    type: 'bar',
    data: {
      labels: cityLabels,
      datasets: [{ label: 'Avg Score', data: cityLabels.map(c => +avg(cityMap[c].map(r => r['Score'])).toFixed(1)),
        backgroundColor: palette(cityLabels.length, 0.8), borderRadius: 6, borderSkipped: false }]
    },
    options: barOpts(100)
  });

  // Chart 2: Top 10 Schools
  const schoolMap = groupBy(data, 'School Name');
  const schoolEntries = Object.entries(schoolMap)
    .map(([name, rows]) => ({ name, avg: avg(rows.map(r => r['Score'])), count: rows.length }))
    .filter(e => e.count >= 3)
    .sort((a, b) => b.avg - a.avg).slice(0, 10);

  destroyChart('school');
  charts['school'] = new Chart(document.getElementById('chartSchool'), {
    type: 'bar',
    data: {
      labels: schoolEntries.map(e => e.name),
      datasets: [{ label: 'Avg Score', data: schoolEntries.map(e => +e.avg.toFixed(1)),
        backgroundColor: palette(schoolEntries.length, 0.82), borderRadius: 6, borderSkipped: false }]
    },
    options: barOpts(null, true)
  });

  // Chart 3: Achievement Doughnut
  const achvMap = {};
  data.forEach(r => { const a = r['Achievement'] || 'Participant'; achvMap[a] = (achvMap[a] || 0) + 1; });
  const achvLabels = Object.keys(achvMap);
  destroyChart('rank');
  charts['rank'] = new Chart(document.getElementById('chartRank'), {
    type: 'doughnut',
    data: {
      labels: achvLabels,
      datasets: [{ data: Object.values(achvMap), backgroundColor: palette(achvLabels.length, 0.88),
        borderWidth: 2, borderColor: '#fff', hoverOffset: 8 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '62%',
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 10 } } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.raw.toLocaleString()} students` } }
      }
    }
  });

  // Chart 4: Standard-wise
  const stdMap = groupBy(data, 'Standard');
  const stdLabels = Object.keys(stdMap).filter(s => s && s !== '0').sort((a, b) => +a - +b);
  destroyChart('standard');
  charts['standard'] = new Chart(document.getElementById('chartStandard'), {
    type: 'bar',
    data: {
      labels: stdLabels.map(s => `Std ${s}`),
      datasets: [{ label: 'Avg Score', data: stdLabels.map(s => +avg(stdMap[s].map(r => r['Score'])).toFixed(1)),
        backgroundColor: palette(stdLabels.length, 0.8), borderRadius: 6, borderSkipped: false }]
    },
    options: barOpts(null)
  });
}

// -----------------------------------------------
// TAB 2: GROUP ANALYSIS
// -----------------------------------------------
function updateGroupAnalysis(data) {
  const groupMap = groupBy(data, 'Group');
  const groups = Object.keys(groupMap).sort();

  // Group KPI cards
  const grid = document.getElementById('groupKpiGrid');
  grid.innerHTML = '';
  const colorVars = ['--primary', '--purple', '--success', '--accent', 'var(--danger)'];
  groups.forEach((g, i) => {
    const rows = groupMap[g];
    const avgScore = avg(rows.map(r => r['Score'])).toFixed(1);
    const topScore = Math.max(...rows.map(r => r['Score']));
    const females  = rows.filter(r => (r['Gender'] || '').toLowerCase() === 'female').length;
    const color = Object.keys(GROUP_COLORS).includes(g) ? GROUP_COLORS[g] + '1)' : BASE_COLORS[i % BASE_COLORS.length] + '1)';

    const card = document.createElement('div');
    card.className = 'group-kpi-card';
    card.style.borderTopColor = color;
    card.innerHTML = `
      <div class="group-kpi-name" style="color:${color}">${g}</div>
      <div class="group-kpi-stat"><span class="group-kpi-stat-label">Students</span><span class="group-kpi-stat-val">${rows.length.toLocaleString()}</span></div>
      <div class="group-kpi-stat"><span class="group-kpi-stat-label">Avg Score</span><span class="group-kpi-stat-val">${avgScore}</span></div>
      <div class="group-kpi-stat"><span class="group-kpi-stat-label">Top Score</span><span class="group-kpi-stat-val">${topScore}</span></div>
      <div class="group-kpi-stat"><span class="group-kpi-stat-label">Female %</span><span class="group-kpi-stat-val">${rows.length ? Math.round(females / rows.length * 100) : 0}%</span></div>
    `;
    grid.appendChild(card);
  });

  // Chart: Avg Score by Group
  destroyChart('groupAvg');
  charts['groupAvg'] = new Chart(document.getElementById('chartGroupAvg'), {
    type: 'bar',
    data: {
      labels: groups,
      datasets: [{ label: 'Avg Score', data: groups.map(g => +avg(groupMap[g].map(r => r['Score'])).toFixed(1)),
        backgroundColor: groups.map(g => groupColor(g, 0.85)), borderRadius: 8, borderSkipped: false }]
    },
    options: barOpts(null)
  });

  // Chart: Student Count Doughnut
  destroyChart('groupDist');
  charts['groupDist'] = new Chart(document.getElementById('chartGroupDist'), {
    type: 'doughnut',
    data: {
      labels: groups,
      datasets: [{ data: groups.map(g => groupMap[g].length),
        backgroundColor: groups.map(g => groupColor(g, 0.88)),
        borderWidth: 2, borderColor: '#fff', hoverOffset: 8 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '55%',
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 } } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.raw.toLocaleString()} students` } }
      }
    }
  });

  // Chart: Group Performance Over Years (line)
  const availableYears = YEARS.filter(y => data.some(r => r['Year'] === y));
  const datasets = groups.map(g => {
    const color = groupColor(g, 1);
    return {
      label: g,
      data: availableYears.map(y => {
        const rows = data.filter(r => r['Group'] === g && r['Year'] === y);
        return rows.length ? +avg(rows.map(r => r['Score'])).toFixed(1) : null;
      }),
      borderColor: color,
      backgroundColor: groupColor(g, 0.1),
      fill: false, tension: 0.4,
      pointRadius: 5, pointHoverRadius: 7,
      borderWidth: 2.5,
    };
  });

  destroyChart('groupYearly');
  charts['groupYearly'] = new Chart(document.getElementById('chartGroupYearly'), {
    type: 'line',
    data: { labels: availableYears, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 } } },
        tooltip: { backgroundColor: '#1a1d2e', padding: 10,
          callbacks: { label: ctx => ` ${ctx.dataset.label}: ${ctx.raw}` } }
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: false, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });

  // Chart: Gender Split by Group (stacked bar)
  destroyChart('groupGender');
  charts['groupGender'] = new Chart(document.getElementById('chartGroupGender'), {
    type: 'bar',
    data: {
      labels: groups,
      datasets: [
        {
          label: 'Female',
          data: groups.map(g => groupMap[g].filter(r => (r['Gender'] || '').toLowerCase() === 'female').length),
          backgroundColor: 'rgba(230,73,128,0.82)', borderRadius: 4, borderSkipped: false,
        },
        {
          label: 'Male',
          data: groups.map(g => groupMap[g].filter(r => (r['Gender'] || '').toLowerCase() === 'male').length),
          backgroundColor: 'rgba(59,91,219,0.82)', borderRadius: 4, borderSkipped: false,
        }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
        tooltip: { backgroundColor: '#1a1d2e' }
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });
}

// -----------------------------------------------
// TAB 3: SCHOOL ANALYSIS
// -----------------------------------------------
function updateSchoolAnalysis(data) {
  const schoolMap = groupBy(data, 'School Name');
  const schools = Object.keys(schoolMap).sort();

  // All Schools Avg Score (horizontal bar, top 20)
  const schoolStats = schools.map(s => ({
    name: s,
    avg: avg(schoolMap[s].map(r => r['Score'])),
    count: schoolMap[s].length,
    city: schoolMap[s][0]?.['School City'] || ''
  })).sort((a, b) => b.avg - a.avg);

  const top20 = schoolStats.slice(0, 20);

  destroyChart('allSchools');
  charts['allSchools'] = new Chart(document.getElementById('chartAllSchools'), {
    type: 'bar',
    data: {
      labels: top20.map(s => s.name),
      datasets: [{
        label: 'Avg Score', data: top20.map(s => +s.avg.toFixed(1)),
        backgroundColor: palette(top20.length, 0.82), borderRadius: 5, borderSkipped: false
      }]
    },
    options: { ...barOpts(null, true), plugins: { ...barOpts(null, true).plugins,
      tooltip: { backgroundColor: '#1a1d2e', callbacks: { label: ctx => ` Avg: ${ctx.raw} (${top20[ctx.dataIndex].count} students)` } }
    }}
  });

  // School leaderboard table
  buildSchoolLeaderboard(schoolStats, data);

  // Render selected school charts
  const selected = document.getElementById('schoolPicker').value;
  renderSchoolDetail(selected, data);
}

function renderSchoolDetail(schoolName, data) {
  const title = document.getElementById('schoolDetailTitle');
  const kpiMini = document.getElementById('schoolKpiMini');

  if (!schoolName) {
    title.textContent = 'School Detail — select a school above';
    kpiMini.innerHTML = '';
    ['schoolDetail', 'schoolGroup', 'schoolStd'].forEach(k => destroyChart(k));
    return;
  }

  const schoolData = data.filter(r => r['School Name'] === schoolName);
  title.textContent = schoolName;

  // Mini KPIs
  const avgS = avg(schoolData.map(r => r['Score'])).toFixed(1);
  const top   = Math.max(...schoolData.map(r => r['Score']));
  const yearsIn = [...new Set(schoolData.map(r => r['Year']))].sort().join(', ');
  kpiMini.innerHTML = `
    <div class="school-kpi-mini-item"><span class="school-kpi-mini-label">Students</span><span class="school-kpi-mini-val">${schoolData.length}</span></div>
    <div class="school-kpi-mini-item"><span class="school-kpi-mini-label">Avg Score</span><span class="school-kpi-mini-val">${avgS}</span></div>
    <div class="school-kpi-mini-item"><span class="school-kpi-mini-label">Top Score</span><span class="school-kpi-mini-val">${top}</span></div>
    <div class="school-kpi-mini-item"><span class="school-kpi-mini-label">Years</span><span class="school-kpi-mini-val" style="font-size:13px">${yearsIn}</span></div>
  `;

  // Line chart: avg score per year
  const availableYears = YEARS.filter(y => schoolData.some(r => r['Year'] === y));
  const yearAvgs = availableYears.map(y => {
    const rows = schoolData.filter(r => r['Year'] === y);
    return rows.length ? +avg(rows.map(r => r['Score'])).toFixed(1) : null;
  });

  destroyChart('schoolDetail');
  charts['schoolDetail'] = new Chart(document.getElementById('chartSchoolDetail'), {
    type: 'line',
    data: {
      labels: availableYears,
      datasets: [{
        label: 'Avg Score', data: yearAvgs,
        borderColor: 'rgba(59,91,219,1)', backgroundColor: 'rgba(59,91,219,0.08)',
        fill: true, tension: 0.4, pointRadius: 6, pointHoverRadius: 8, borderWidth: 2.5
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1d2e',
        callbacks: { label: ctx => ` Avg Score: ${ctx.raw}` } } },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: false, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });

  // Group breakdown
  const gMap = groupBy(schoolData, 'Group');
  const gs = Object.keys(gMap).sort();
  destroyChart('schoolGroup');
  charts['schoolGroup'] = new Chart(document.getElementById('chartSchoolGroup'), {
    type: 'bar',
    data: {
      labels: gs,
      datasets: [{ label: 'Avg Score', data: gs.map(g => +avg(gMap[g].map(r => r['Score'])).toFixed(1)),
        backgroundColor: gs.map(g => groupColor(g, 0.85)), borderRadius: 6, borderSkipped: false }]
    },
    options: barOpts(null)
  });

  // Standard breakdown
  const stMap = groupBy(schoolData, 'Standard');
  const stds = Object.keys(stMap).filter(s => s && s !== '0').sort((a, b) => +a - +b);
  destroyChart('schoolStd');
  charts['schoolStd'] = new Chart(document.getElementById('chartSchoolStd'), {
    type: 'bar',
    data: {
      labels: stds.map(s => `Std ${s}`),
      datasets: [{ label: 'Avg Score', data: stds.map(s => +avg(stMap[s].map(r => r['Score'])).toFixed(1)),
        backgroundColor: palette(stds.length, 0.8), borderRadius: 6, borderSkipped: false }]
    },
    options: barOpts(null)
  });
}

function buildSchoolLeaderboard(schoolStats, data) {
  const searchVal = (document.getElementById('schoolSearch').value || '').toLowerCase();

  const filtered = schoolStats.filter(s => !searchVal || s.name.toLowerCase().includes(searchVal) || s.city.toLowerCase().includes(searchVal));

  document.getElementById('schoolTableCount').textContent = `${filtered.length} schools`;

  const tbody = document.getElementById('schoolTableBody');
  tbody.innerHTML = '';

  filtered.slice(0, 100).forEach((s, idx) => {
    const rows = data.filter(r => r['School Name'] === s.name);
    const avg23 = avg(rows.filter(r => r['Year'] === '2023').map(r => r['Score']));
    const avg24 = avg(rows.filter(r => r['Year'] === '2024').map(r => r['Score']));
    const avg25 = avg(rows.filter(r => r['Year'] === '2025').map(r => r['Score']));

    // Growth: 2023→2025 (or last available)
    const growthVal = avg25 && avg23 ? (avg25 - avg23) : (avg25 && avg24 ? (avg25 - avg24) : null);
    const growthStr = growthVal === null ? '—' :
      (growthVal > 0 ? `<span class="growth-up">▲ ${Math.abs(growthVal).toFixed(1)}</span>` :
       growthVal < 0 ? `<span class="growth-down">▼ ${Math.abs(growthVal).toFixed(1)}</span>` :
       `<span class="growth-flat">→ 0.0</span>`);

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="rank-badge ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : 'rank-other'}">${idx + 1}</span></td>
      <td style="font-weight:500">${s.name}</td>
      <td><span class="city-tag">${s.city}</span></td>
      <td>${s.count}</td>
      <td>${avg23 ? avg23.toFixed(1) : '—'}</td>
      <td>${avg24 ? avg24.toFixed(1) : '—'}</td>
      <td>${avg25 ? avg25.toFixed(1) : '—'}</td>
      <td><strong>${s.avg.toFixed(1)}</strong></td>
      <td>${growthStr}</td>
    `;
    tbody.appendChild(tr);
  });
}

// -----------------------------------------------
// TAB 4: GROWTH & TRENDS
// -----------------------------------------------
function updateGrowthCharts(data) {
  const availableYears = YEARS.filter(y => data.some(r => r['Year'] === y));

  // Chart 1: Overall avg score by year
  destroyChart('growthOverall');
  charts['growthOverall'] = new Chart(document.getElementById('chartGrowthOverall'), {
    type: 'line',
    data: {
      labels: availableYears,
      datasets: [{
        label: 'Avg Score',
        data: availableYears.map(y => {
          const rows = data.filter(r => r['Year'] === y);
          return rows.length ? +avg(rows.map(r => r['Score'])).toFixed(1) : null;
        }),
        borderColor: 'rgba(59,91,219,1)',
        backgroundColor: 'rgba(59,91,219,0.08)',
        fill: true, tension: 0.4, pointRadius: 6, pointHoverRadius: 8, borderWidth: 2.5
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1d2e' } },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: false, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });

  // Chart 2: Participation count per year
  destroyChart('participation');
  charts['participation'] = new Chart(document.getElementById('chartParticipation'), {
    type: 'bar',
    data: {
      labels: availableYears,
      datasets: [{
        label: 'Students',
        data: availableYears.map(y => data.filter(r => r['Year'] === y).length),
        backgroundColor: palette(availableYears.length, 0.82),
        borderRadius: 8, borderSkipped: false
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1d2e',
        callbacks: { label: ctx => ` Students: ${ctx.raw.toLocaleString()}` } } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } } }
    }
  });

  // Chart 3: City growth rate (2023→latest)
  const cities = [...new Set(data.map(r => r['School City']))].filter(Boolean).sort();
  const cityGrowth = cities.map(c => {
    const rows = data.filter(r => r['School City'] === c);
    const y23 = avg(rows.filter(r => r['Year'] === '2023').map(r => r['Score']));
    const y25 = avg(rows.filter(r => r['Year'] === '2025').map(r => r['Score']));
    const y24 = avg(rows.filter(r => r['Year'] === '2024').map(r => r['Score']));
    const from = y23 || 0;
    const to   = y25 || y24 || 0;
    return { city: c, growth: from && to ? +(to - from).toFixed(1) : 0 };
  }).sort((a, b) => b.growth - a.growth);

  destroyChart('cityGrowth');
  charts['cityGrowth'] = new Chart(document.getElementById('chartCityGrowth'), {
    type: 'bar',
    data: {
      labels: cityGrowth.map(c => c.city),
      datasets: [{
        label: 'Score Change',
        data: cityGrowth.map(c => c.growth),
        backgroundColor: cityGrowth.map(c => c.growth >= 0 ? 'rgba(47,158,68,0.82)' : 'rgba(224,49,49,0.82)'),
        borderRadius: 6, borderSkipped: false
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1d2e',
        callbacks: { label: ctx => ` Score Δ: ${ctx.raw > 0 ? '+' : ''}${ctx.raw}` } } },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: false, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });

  // Chart 4: Score Histogram
  const scores = data.map(r => r['Score']).filter(s => s > 0);
  const buckets = 10;
  const maxScore = Math.max(...scores, 1);
  const bucketSize = Math.ceil(maxScore / buckets);
  const bucketLabels = [];
  const bucketCounts = Array(buckets).fill(0);
  for (let i = 0; i < buckets; i++) {
    const lo = i * bucketSize, hi = (i + 1) * bucketSize - 1;
    bucketLabels.push(`${lo}–${hi}`);
  }
  scores.forEach(s => {
    const idx = Math.min(Math.floor(s / bucketSize), buckets - 1);
    bucketCounts[idx]++;
  });

  destroyChart('histogram');
  charts['histogram'] = new Chart(document.getElementById('chartHistogram'), {
    type: 'bar',
    data: {
      labels: bucketLabels,
      datasets: [{
        label: 'Students',
        data: bucketCounts,
        backgroundColor: palette(buckets, 0.78),
        borderRadius: 5, borderSkipped: false
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1d2e',
        callbacks: { label: ctx => ` Students: ${ctx.raw.toLocaleString()}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 } } },
        y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } }
      }
    }
  });
}

// -----------------------------------------------
// STUDENT GROWTH TABLE (built once from allData)
// -----------------------------------------------
function buildStudentGrowthTable(searchVal = '') {
  // Group by username to find multi-year students
  const userMap = {};
  allData.forEach(r => {
    const u = r['Username'];
    if (!u) return;
    if (!userMap[u]) userMap[u] = { name: r['Name'], school: r['School Name'], city: r['School City'], group: r['Group'], years: {} };
    userMap[u].years[r['Year']] = r['Score'];
    // Use most recent name
    if (r['Year'] === '2025') { userMap[u].name = r['Name']; userMap[u].school = r['School Name']; }
  });

  let multiYear = Object.values(userMap)
    .filter(u => Object.keys(u.years).length >= 2)
    .sort((a, b) => {
      // Sort by total growth
      const aKeys = Object.keys(a.years).sort();
      const bKeys = Object.keys(b.years).sort();
      const aG = a.years[aKeys[aKeys.length - 1]] - a.years[aKeys[0]];
      const bG = b.years[bKeys[bKeys.length - 1]] - b.years[bKeys[0]];
      return bG - aG;
    });

  if (searchVal) {
    const sv = searchVal.toLowerCase();
    multiYear = multiYear.filter(u =>
      (u.name || '').toLowerCase().includes(sv) ||
      (u.school || '').toLowerCase().includes(sv)
    );
  }

  const tbody = document.getElementById('studentGrowthBody');
  tbody.innerHTML = '';

  if (!multiYear.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No multi-year students found.</td></tr>`;
    return;
  }

  multiYear.slice(0, 300).forEach(u => {
    const s23 = u.years['2023'] !== undefined ? u.years['2023'] : null;
    const s24 = u.years['2024'] !== undefined ? u.years['2024'] : null;
    const s25 = u.years['2025'] !== undefined ? u.years['2025'] : null;

    const scores = [s23, s24, s25].filter(s => s !== null);
    const first = scores[0], last = scores[scores.length - 1];
    const growth = last - first;

    let trendStr = '';
    if (scores.length === 2) {
      trendStr = growth > 0 ? '📈' : growth < 0 ? '📉' : '➡️';
    } else {
      const up = scores[2] > scores[1] && scores[1] > scores[0];
      const dn = scores[2] < scores[1] && scores[1] < scores[0];
      trendStr = up ? '📈📈' : dn ? '📉📉' : '〰️';
    }

    const growthClass = growth > 0 ? 'growth-up' : growth < 0 ? 'growth-down' : 'growth-flat';
    const growthDisp  = growth > 0 ? `▲ ${Math.abs(growth).toFixed(0)}` : growth < 0 ? `▼ ${Math.abs(growth).toFixed(0)}` : `→ 0`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="font-weight:500">${u.name || '—'}</td>
      <td style="font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${u.school || '—'}</td>
      <td><span class="city-tag">${u.city || '—'}</span></td>
      <td><span class="group-tag">${u.group || '—'}</span></td>
      <td>${s23 !== null ? s23 : '—'}</td>
      <td>${s24 !== null ? s24 : '—'}</td>
      <td>${s25 !== null ? s25 : '—'}</td>
      <td><span class="${growthClass}">${growthDisp}</span></td>
      <td class="trend-spark">${trendStr}</td>
    `;
    tbody.appendChild(tr);
  });
}

// -----------------------------------------------
// STUDENT RECORDS TABLE
// -----------------------------------------------
function updateTable(data) {
  const searchVal = document.getElementById('tableSearch').value.trim().toLowerCase();

  let rows = data.filter(row => {
    if (!searchVal) return true;
    return (
      (row['School Name'] || '').toLowerCase().includes(searchVal) ||
      (row['School City'] || '').toLowerCase().includes(searchVal) ||
      (row['Name']        || '').toLowerCase().includes(searchVal) ||
      (row['Group']       || '').toLowerCase().includes(searchVal)
    );
  });

  if (sortColumn) {
    rows = [...rows].sort((a, b) => {
      let va = a[sortColumn], vb = b[sortColumn];
      if (!isNaN(va) && !isNaN(vb)) { va = +va; vb = +vb; }
      else { va = (va || '').toString().toLowerCase(); vb = (vb || '').toString().toLowerCase(); }
      if (va < vb) return sortAsc ? -1 : 1;
      if (va > vb) return sortAsc ?  1 : -1;
      return 0;
    });
  }

  const tbody = document.getElementById('tableBody');
  tbody.innerHTML = '';

  document.getElementById('rowCount').textContent =
    `${rows.length.toLocaleString()} student${rows.length !== 1 ? 's' : ''}`;

  if (!rows.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No students match the current filters.</td></tr>`;
    return;
  }

  const MAX_ROWS = 500;
  rows.slice(0, MAX_ROWS).forEach(row => {
    const rank      = Math.round(row['Rank']);
    const rankClass = rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : 'rank-other';
    const score     = row['Score'];
    const maxScore  = 165;
    const scorePct  = Math.min(100, (score / maxScore) * 100);
    const achv      = row['Achievement'] || 'Participant';
    const isAward   = achv !== 'Participant';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="font-size:12px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${row['School Name'] || '—'}</td>
      <td><span class="city-tag">${row['School City'] || '—'}</span></td>
      <td style="font-weight:500">${row['Name'] || '—'}</td>
      <td><span class="std-tag">${row['Standard'] || '—'}</span></td>
      <td><span class="group-tag">${row['Group'] || '—'}</span></td>
      <td><span class="year-tag">${row['Year'] || '—'}</span></td>
      <td>
        <div class="score-cell">
          <span class="score-num">${score}</span>
          <div class="score-bar-bg"><div class="score-bar-fill" style="width:${scorePct}%"></div></div>
        </div>
      </td>
      <td><span class="rank-badge ${rankClass}">${rank}</span></td>
      <td>${isAward ? `<span class="achv-tag">${achv}</span>` : `<span style="color:var(--text-muted);font-size:12px">—</span>`}</td>
    `;
    tbody.appendChild(tr);
  });

  if (rows.length > MAX_ROWS) {
    const note = document.createElement('tr');
    note.innerHTML = `<td colspan="9" style="text-align:center;padding:12px 16px;color:#9ea3bc;font-size:12px">
      Showing ${MAX_ROWS.toLocaleString()} of ${rows.length.toLocaleString()} rows — use filters or search to narrow results.
    </td>`;
    tbody.appendChild(note);
  }
}

// -----------------------------------------------
// TABLE SORTING
// -----------------------------------------------
function setupTableSorting() {
  const headers = document.querySelectorAll('#dataTable thead th[data-col]');
  headers.forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-col');
      if (sortColumn === col) { sortAsc = !sortAsc; }
      else { sortColumn = col; sortAsc = true; }
      headers.forEach(h => {
        h.classList.remove('sorted');
        h.querySelector('.sort-icon').textContent = '↕';
      });
      th.classList.add('sorted');
      th.querySelector('.sort-icon').textContent = sortAsc ? '↑' : '↓';
      updateTable(filteredData);
    });
  });
}

// -----------------------------------------------
// MASTER UPDATE
// -----------------------------------------------
function updateAll() {
  filterData();
  const metrics = calculateMetrics(filteredData);
  updateKPIs(metrics);
  updateOverviewCharts(filteredData);
  updateGroupAnalysis(filteredData);
  updateSchoolAnalysis(filteredData);
  updateGrowthCharts(filteredData);
  updateTable(filteredData);
}

// -----------------------------------------------
// LOADING OVERLAY
// -----------------------------------------------
function hideLoading() {
  const overlay = document.getElementById('loadingOverlay');
  overlay.style.opacity = '0';
  overlay.style.transition = 'opacity 0.4s';
  setTimeout(() => overlay.remove(), 400);
}

// -----------------------------------------------
// EVENT LISTENERS
// -----------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  setChartDefaults();
  setupTableSorting();

  // Filters
  ['filterCity', 'filterStandard', 'filterGroup', 'filterYear', 'filterGender'].forEach(id => {
    document.getElementById(id).addEventListener('change', updateAll);
  });

  // Reset
  document.getElementById('btnReset').addEventListener('click', () => {
    ['filterCity', 'filterStandard', 'filterGroup', 'filterYear', 'filterGender'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('tableSearch').value = '';
    document.getElementById('studentGrowthSearch').value = '';
    sortColumn = ''; sortAsc = true;
    document.querySelectorAll('#dataTable thead th[data-col]').forEach(th => {
      th.classList.remove('sorted');
      th.querySelector('.sort-icon').textContent = '↕';
    });
    updateAll();
    buildStudentGrowthTable();
  });

  // Table search
  document.getElementById('tableSearch').addEventListener('input', () => {
    updateTable(filteredData);
  });

  // Student growth search
  document.getElementById('studentGrowthSearch').addEventListener('input', e => {
    buildStudentGrowthTable(e.target.value.trim());
  });

  // School picker
  document.getElementById('schoolPicker').addEventListener('change', e => {
    renderSchoolDetail(e.target.value, filteredData);
  });

  // School search
  document.getElementById('schoolSearch').addEventListener('input', () => {
    const schoolMap = groupBy(filteredData, 'School Name');
    const schoolStats = Object.keys(schoolMap).sort().map(s => ({
      name: s, avg: avg(schoolMap[s].map(r => r['Score'])), count: schoolMap[s].length,
      city: schoolMap[s][0]?.['School City'] || ''
    })).sort((a, b) => b.avg - a.avg);
    buildSchoolLeaderboard(schoolStats, filteredData);
  });

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      // Resize charts after tab switch
      setTimeout(() => { Object.values(charts).forEach(c => c && c.resize()); }, 50);
    });
  });

  loadCSV();
});
