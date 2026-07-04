
// ===================== IndexedDB Layer =====================
const DB_NAME = 'KitchenDB', DB_VER = 1;
let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('recipes')) d.createObjectStore('recipes', {keyPath:'id'});
      if (!d.objectStoreNames.contains('meals')) d.createObjectStore('meals', {keyPath:'id'});
      if (!d.objectStoreNames.contains('shopping')) d.createObjectStore('shopping', {keyPath:'id'});
      if (!d.objectStoreNames.contains('fridge')) d.createObjectStore('fridge', {keyPath:'id'});
    };
    req.onsuccess = (e) => { db = e.target.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

function dbPut(store, obj) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(obj);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function dbGetAll(store) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbDelete(store, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }

// ===================== Settings (localStorage) =====================
function loadSettings() {
  try { return JSON.parse(localStorage.getItem('kitchen_settings')) || {}; } catch(e) { return {}; }
}
function saveSettings(s) { localStorage.setItem('kitchen_settings', JSON.stringify(s)); }

function applySettings() {
  const s = loadSettings();
  document.documentElement.setAttribute('data-theme', s.theme || 'light');
  document.documentElement.setAttribute('data-font', s.fontSize || 'm');
  document.querySelectorAll('.theme-dot').forEach((d,i) => d.classList.toggle('sel', (i===0?'light':'dark')===(s.theme||'light')));
  ['s','m','l'].forEach(f => {
    const el = document.getElementById('font-'+f);
    if (el) el.classList.toggle('btn-pri', (s.fontSize||'m')===f);
    if (el) el.classList.toggle('btn-outline', (s.fontSize||'m')!==f);
  });
}

function setTheme(t, el) {
  const s = loadSettings(); s.theme = t; saveSettings(s);
  applySettings();
}
function setFont(f) {
  const s = loadSettings(); s.fontSize = f; saveSettings(s);
  applySettings();
}

// ===================== App Navigation =====================
let currentTab = 'cal';
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('act'));
  document.getElementById('page-'+tab).classList.add('active');
  document.querySelector('[data-tab="'+tab+'"]').classList.add('act');
  if (tab === 'cal') renderCalendar();
  if (tab === 'rec') renderRecipeList();
  if (tab === 'shop') renderShoppingList();
  if (tab === 'tools') renderFridge();
}

document.querySelectorAll('.tab-item').forEach(el => {
  el.addEventListener('click', () => switchTab(el.dataset.tab));
});

// ===================== Calendar Module =====================
let calYear, calMonth;
function initCal() {
  const now = new Date();
  calYear = now.getFullYear();
  calMonth = now.getMonth() + 1;
}

function calPrevMonth() { calMonth--; if(calMonth<1){calMonth=12;calYear--;} renderCalendar(); }
function calNextMonth() { calMonth++; if(calMonth>12){calMonth=1;calYear++;} renderCalendar(); }

function renderCalendar() {
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const firstDay = new Date(calYear, calMonth-1, 1).getDay(); // 0=Sun
  const today = new Date();
  document.getElementById('cal-month-label').textContent = calYear+'年'+calMonth+'月';

  let html = '';
  ['日','一','二','三','四','五','六'].forEach(d => html += '<div class="cal-day-name">'+d+'</div>');

  // Days from previous month
  const prevDays = firstDay;
  const prevMonthDays = new Date(calYear, calMonth-1, 0).getDate();
  for (let i = prevDays-1; i >= 0; i--) {
    html += '<div class="cal-day other">'+(prevMonthDays-i)+'</div>';
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    let cls = 'cal-day';
    if (today.getFullYear()===calYear && today.getMonth()+1===calMonth && today.getDate()===d) cls += ' today';
    html += '<div class="'+cls+'" data-day="'+d+'" onclick="openDayModal('+d+')">'+d+'<div class="dots" id="dots-'+d+'"></div></div>';
  }

  // Fill remaining cells
  const totalCells = prevDays + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let i = 1; i <= remaining; i++) { html += '<div class="cal-day other">'+i+'</div>'; }

  document.getElementById('cal-grid').innerHTML = html;
  loadMealDots();
}

async function loadMealDots() {
  const meals = await dbGetAll('meals');
  const mealMap = {};
  meals.forEach(m => {
    const [y, mon, d] = (m.date||'').split('-').map(Number);
    if (y===calYear && mon===calMonth) {
      if (!mealMap[d]) mealMap[d] = {bf:0,lu:0,di:0};
      if (m.type==='breakfast') mealMap[d].bf++;
      if (m.type==='lunch') mealMap[d].lu++;
      if (m.type==='dinner') mealMap[d].di++;
    }
  });
  Object.keys(mealMap).forEach(d => {
    const el = document.getElementById('dots-'+d);
    if (el && mealMap[d]) {
      let dots = '';
      if (mealMap[d].bf) dots += '<span class="dot bf"></span>';
      if (mealMap[d].lu) dots += '<span class="dot lu"></span>';
      if (mealMap[d].di) dots += '<span class="dot di"></span>';
      el.innerHTML = dots;
    }
  });
}

function openDayModal(day) {
  const dateStr = calYear+'-'+String(calMonth).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  loadDayMeals(dateStr);
}

async function loadDayMeals(dateStr) {
  const meals = await dbGetAll('meals');
  const dayMeals = meals.filter(m => m.date === dateStr);
  const recipes = await dbGetAll('recipes');
  const recipeMap = {};
  recipes.forEach(r => recipeMap[r.id] = r.name);

  let html = '';
  ['breakfast','lunch','dinner'].forEach(type => {
    const typeName = {breakfast:'🌅 早餐', lunch:'☀️ 午餐', dinner:'🌙 晚餐'}[type];
    const typeMeals = dayMeals.filter(m => m.type === type);
    html += '<div style="margin-bottom:14px"><strong>'+typeName+'</strong>';
    html += '<div style="margin:6px 0">';
    typeMeals.forEach(m => {
      html += '<span class="tag" style="cursor:pointer" onclick="removeMeal(\''+m.id+'\',\''+dateStr+'\')">'+escapeHtml(recipeMap[m.recipeId]||'未知')+' ✕</span> ';
    });
    html += '</div>';
    html += '<button class="btn btn-outline btn-sm" onclick="showRecipePicker(\''+dateStr+'\',\''+type+'\')">+ 添加菜品</button>';
    html += '</div>';
  });

  showModal('📅 '+dateStr, html);
}

function showRecipePicker(dateStr, type) {
  dbGetAll('recipes').then(recipes => {
    if (!recipes.length) { alert('请先添加菜谱'); return; }
    let html = '<div style="max-height:50vh;overflow-y:auto">';
    recipes.forEach(r => {
      html += '<div class="card recipe-card" onclick="addMeal(\''+dateStr+'\',\''+type+'\',\''+r.id+'\')" style="padding:12px">';
      html += '<div class="name">'+escapeHtml(r.name)+'</div>';
      html += '<div class="meta">[time] '+ (r.cookTime||'?') +'分 · '+ (r.category||'其他') +'</div>';
      html += '</div>';
    });
    html += '</div>';
    showModal('选择菜品', html);
  });
}

async function addMeal(dateStr, type, recipeId) {
  const recipes = await dbGetAll('recipes');
  const r = recipes.find(r => r.id === recipeId);
  await dbPut('meals', {id:uid(), date:dateStr, type, recipeId, recipeName: r?r.name:''});
  closeModal();
  openDayModal(parseInt(dateStr.split('-')[2]));
  renderCalendar();
}

async function removeMeal(mealId, dateStr) {
  await dbDelete('meals', mealId);
  closeModal();
  openDayModal(parseInt(dateStr.split('-')[2]));
  renderCalendar();
}

// ===================== Recipe Module =====================
let recFilterCat = null;

async function renderRecipeList() {
  const recipes = await dbGetAll('recipes');
  const search = (document.getElementById('rec-search')?.value || '').toLowerCase();
  let filtered = recipes;
  if (search) filtered = filtered.filter(r => r.name.toLowerCase().includes(search) || (r.ingredients||[]).some(i=>i.name.toLowerCase().includes(search)));
  if (recFilterCat) filtered = filtered.filter(r => r.category === recFilterCat);

  // Categories
  const cats = [...new Set(recipes.map(r => r.category || '其他'))];
  let catHtml = '<span class="tag '+(recFilterCat===null?'act':'')+'" onclick="recFilterCat=null;renderRecipeList()">全部('+recipes.length+')</span>';
  cats.forEach(c => {
    catHtml += '<span class="tag '+(recFilterCat===c?'act':'')+'" onclick="recFilterCat=\''+escapeHtml(c)+'\';renderRecipeList()">'+escapeHtml(c)+'</span>';
  });
  document.getElementById('rec-cats').innerHTML = catHtml;

  // Recipe cards
  if (!filtered.length) {
    document.getElementById('rec-list').innerHTML = '<div style="text-align:center;padding:40px;color:var(--sub)">暂无菜谱<br><button class="btn btn-pri btn-sm" style="margin-top:12px" onclick="openRecipeForm()">+ 添加第一道菜</button></div>';
    return;
  }
  let html = '';
  filtered.forEach(r => {
    html += '<div class="card recipe-card" onclick="openRecipeDetail(\''+r.id+'\')">';
    html += '<div class="name">'+escapeHtml(r.name)+' <span style="color:#f0c040">'+'*'.repeat(r.rating||0)+'</span></div>';
    html += "<div class=meta>" + "<span>T " + (r.cookTime || "?") + "min</span> " + "<span>P " + (r.servings || "?") + "ppl</span> " + "<span>C " + escapeHtml(r.category || "other") + "</span>" + "</div>";
    if (r.tags) html += '<div style="margin-top:4px">'+r.tags.split(/[,，]/).map(t=>'<span class="tag">'+escapeHtml(t.trim())+'</span>').join('')+'</div>';
    html += '</div>';
  });
  document.getElementById('rec-list').innerHTML = html;
}

function openRecipeForm(editId) {
  dbGetAll('recipes').then(async recipes => {
    const r = editId ? recipes.find(r=>r.id===editId) : null;
    let html = '<div style="margin-bottom:12px"><label>菜名</label><input class="input" id="rf-name" value="'+escapeHtml(r?r.name:'')+'"></div>';
    html += '<div style="display:flex;gap:8px"><div style="flex:1"><label>分类</label><input class="input" id="rf-cat" value="'+escapeHtml(r?r.category:'')+'" placeholder="如：荤菜/素菜/汤"></div><div style="flex:1"><label>烹饪时长(分)</label><input class="input" type="number" id="rf-time" value="'+(r?r.cookTime:'')+'"></div></div>';
    html += '<div style="display:flex;gap:8px;margin-top:8px"><div style="flex:1"><label>份量(人)</label><input class="input" type="number" id="rf-serv" value="'+(r?r.servings:'2')+'"></div><div style="flex:1"><label>评分</label><select class="select" id="rf-rating"><option value="0">未评分</option>'+[1,2,3,4,5].map(v=>'<option value="'+v+'"'+(r&&r.rating===v?' selected':'')+'>'+'*'.repeat(v)+'</option>').join('')+'</select></div></div>';
    html += '<div style="margin-top:8px"><label>口味标签（逗号分隔）</label><input class="input" id="rf-tags" value="'+escapeHtml(r?r.tags||'':'')+'" placeholder="如：麻辣,快手,下饭"></div>';

    // Ingredients
    html += '<div style="margin-top:14px"><label>🥬 食材清单</label><div id="rf-ings">';
    const ings = r ? r.ingredients : [{name:'',amount:'',unit:'克'}];
    ings.forEach((ing,i) => {
      html += '<div class="ing-row"><input class="input" placeholder="食材名" value="'+escapeHtml(ing.name||'')+'" data-ing="name"><input class="input" placeholder="用量" value="'+escapeHtml(ing.amount||'')+'" data-ing="amount" style="max-width:70px"><select class="select" data-ing="unit" style="max-width:75px">'+['克','斤','个','勺','汤匙','毫升','杯','适量','片','根'].map(u=>'<option'+(ing.unit===u?' selected':'')+'>'+u+'</option>').join('')+'</select>';
      if (i>0) html += '<button class="btn btn-outline btn-sm" onclick="this.parentElement.remove()">✕</button>';
      html += '</div>';
    });
    html += '</div><button class="btn btn-outline btn-sm" style="margin-top:4px" onclick="addIngRow()">+ 添加食材</button></div>';

    // Steps
    html += '<div style="margin-top:14px"><label>📝 做法步骤</label><div id="rf-steps">';
    const steps = r ? r.steps : [''];
    steps.forEach((s,i) => {
      html += '<div class="ing-row"><span style="min-width:24px;color:var(--sub)">'+(i+1)+'.</span><input class="input" placeholder="步骤描述" value="'+escapeHtml(s||'')+'" data-step="text">';
      if (i>0) html += '<button class="btn btn-outline btn-sm" onclick="this.parentElement.remove();renumberSteps()">✕</button>';
      html += '</div>';
    });
    html += '</div><button class="btn btn-outline btn-sm" style="margin-top:4px" onclick="addStepRow()">+ 添加步骤</button></div>';

    html += '<button class="btn btn-pri" style="width:100%;margin-top:16px" onclick="saveRecipe(\''+(r?r.id:'')+'\')">💾 保存菜谱</button>';
    if (r) html += '<button class="btn btn-outline" style="width:100%;margin-top:8px;color:var(--err);border-color:var(--err)" onclick="deleteRecipe(\''+r.id+'\')">🗑 删除此菜谱</button>';

    showModal(r?'✏️ 编辑菜谱':'➕ 添加菜谱', html);
  });
}

function addIngRow() {
  const div = document.createElement('div');
  div.className = 'ing-row';
  div.innerHTML = '<input class="input" placeholder="食材名" data-ing="name"><input class="input" placeholder="用量" data-ing="amount" style="max-width:70px"><select class="select" data-ing="unit" style="max-width:75px">'+['克','斤','个','勺','汤匙','毫升','杯','适量','片','根'].map(u=>'<option>'+u+'</option>').join('')+'</select><button class="btn btn-outline btn-sm" onclick="this.parentElement.remove()">✕</button>';
  document.getElementById('rf-ings').appendChild(div);
}

function addStepRow() {
  const div = document.createElement('div');
  div.className = 'ing-row';
  const n = document.querySelectorAll('#rf-steps .ing-row').length + 1;
  div.innerHTML = '<span style="min-width:24px;color:var(--sub)">'+n+'.</span><input class="input" placeholder="步骤描述" data-step="text"><button class="btn btn-outline btn-sm" onclick="this.parentElement.remove();renumberSteps()">✕</button>';
  document.getElementById('rf-steps').appendChild(div);
}

function renumberSteps() {
  document.querySelectorAll('#rf-steps .ing-row').forEach((row,i) => {
    row.querySelector('span').textContent = (i+1)+'.';
  });
}

async function saveRecipe(editId) {
  const name = document.getElementById('rf-name').value.trim();
  if (!name) { alert('请输入菜名'); return; }
  const ings = [];
  document.querySelectorAll('#rf-ings .ing-row').forEach(row => {
    const nameEl = row.querySelector('[data-ing="name"]');
    const amtEl = row.querySelector('[data-ing="amount"]');
    const unitEl = row.querySelector('[data-ing="unit"]');
    if (nameEl && nameEl.value.trim()) {
      ings.push({name:nameEl.value.trim(), amount:amtEl?amtEl.value.trim():'', unit:unitEl?unitEl.value:'克'});
    }
  });
  const steps = [];
  document.querySelectorAll('#rf-steps [data-step="text"]').forEach(el => {
    if (el.value.trim()) steps.push(el.value.trim());
  });

  const recipe = {
    id: editId || uid(),
    name,
    category: document.getElementById('rf-cat').value.trim() || '其他',
    cookTime: parseInt(document.getElementById('rf-time').value) || 0,
    servings: parseInt(document.getElementById('rf-serv').value) || 2,
    rating: parseInt(document.getElementById('rf-rating').value) || 0,
    tags: document.getElementById('rf-tags').value.trim(),
    ingredients: ings,
    steps,
    createdAt: editId ? (await dbGetAll('recipes')).find(r=>r.id===editId)?.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await dbPut('recipes', recipe);
  closeModal();
  renderRecipeList();
}

async function deleteRecipe(id) {
  if (!confirm('确定删除此菜谱？')) return;
  await dbDelete('recipes', id);
  closeModal();
  renderRecipeList();
}

async function openRecipeDetail(id) {
  const recipes = await dbGetAll('recipes');
  const r = recipes.find(r => r.id === id);
  if (!r) return;
  let html = '<h2 style="margin-bottom:8px">'+escapeHtml(r.name)+' ' + '*'.repeat(r.rating||0) + '</h2>';
  html += '<div class="meta" style="margin-bottom:12px">[time] '+(r.cookTime||'?')+'分 · [ppl] '+(r.servings||'?')+'人 · [folder] '+escapeHtml(r.category||'其他')+'</div>';
  if (r.ingredients && r.ingredients.length) {
    html += '<div class="card"><strong>🥬 食材</strong><ul style="margin:8px 0 0 18px">';
    r.ingredients.forEach(i => html += '<li>'+escapeHtml(i.name)+' '+escapeHtml(i.amount||'')+escapeHtml(i.unit||'')+'</li>');
    html += '</ul></div>';
  }
  if (r.steps && r.steps.length) {
    html += '<div class="card"><strong>📝 做法</strong><ol style="margin:8px 0 0 18px">';
    r.steps.forEach(s => html += '<li style="margin-bottom:6px">'+escapeHtml(s)+'</li>');
    html += '</ol></div>';
  }
  html += '<div style="display:flex;gap:8px;margin-top:12px">';
  html += '<button class="btn btn-outline btn-sm" style="flex:1" onclick="closeModal();setTimeout(()=>openRecipeForm(\''+r.id+'\'),200)">✏️ 编辑</button>';
  html += '<button class="btn btn-pri btn-sm" style="flex:1" onclick="addToShopping(\''+r.id+'\')">🛒 加入购物清单</button>';
  html += '</div>';
  showModal('📖 菜谱详情', html);
}

async function addToShopping(recipeId) {
  const recipes = await dbGetAll('recipes');
  const r = recipes.find(r => r.id === recipeId);
  if (!r || !r.ingredients) return;
  for (const ing of r.ingredients) {
    await dbPut('shopping', {
      id: uid(), name: ing.name, amount: ing.amount, unit: ing.unit,
      category: guessCategory(ing.name), checked: false, source: r.name
    });
  }
  closeModal();
  alert('已加入购物清单！');
}

function guessCategory(name) {
  if (/肉|鸡|鸭|鱼|虾|牛|猪|羊|排骨|五花|里脊/.test(name)) return '肉类';
  if (/菜|瓜|菇|豆|茄|椒|葱|姜|蒜|笋|藕|萝卜|土豆|番茄|白菜|生菜|菠菜/.test(name)) return '生鲜';
  if (/酱油|醋|盐|糖|料酒|蚝油|生抽|老抽|味精|鸡精|胡椒|花椒|辣椒|豆瓣|八角|桂皮|淀粉/.test(name)) return '调料';
  return '其他';
}

// ===================== Shopping Module =====================
async function renderShoppingList() {
  const items = await dbGetAll('shopping');
  const cats = ['生鲜','肉类','调料','其他'];
  if (!items.length) {
    document.getElementById('shop-list').innerHTML = '';
    document.getElementById('shop-empty').style.display = 'block';
    return;
  }
  document.getElementById('shop-empty').style.display = 'none';
  let html = '';
  cats.forEach(cat => {
    const catItems = items.filter(i => (i.category||'其他') === cat);
    if (!catItems.length) return;
    html += '<div style="margin-bottom:12px"><strong style="color:var(--pri)">'+cat+'</strong></div>';
    catItems.forEach(item => {
      html += '<div class="shop-item '+(item.checked?'checked':'')+'">';
      html += '<input type="checkbox" '+(item.checked?'checked':'')+' onchange="toggleShopItem(\''+item.id+'\')" style="width:20px;height:20px">';
      html += '<span class="shop-name">'+escapeHtml(item.name)+' '+(item.amount||'')+escapeHtml(item.unit||'')+'</span>';
      html += '<span style="font-size:var(--fs-sm);color:var(--sub)">'+escapeHtml(item.source||'')+'</span>';
      html += '<span style="cursor:pointer;color:var(--err)" onclick="dbDelete(\'shopping\',\''+item.id+'\');renderShoppingList()">✕</span>';
      html += '</div>';
    });
  });
  document.getElementById('shop-list').innerHTML = html;
}

async function toggleShopItem(id) {
  const items = await dbGetAll('shopping');
  const item = items.find(i => i.id === id);
  if (item) { item.checked = !item.checked; await dbPut('shopping', item); }
  renderShoppingList();
}

async function importShoppingFromMeals() {
  const meals = await dbGetAll('meals');
  const recipes = await dbGetAll('recipes');
  const recipeMap = {};
  recipes.forEach(r => recipeMap[r.id] = r);
  let count = 0;
  for (const meal of meals) {
    const r = recipeMap[meal.recipeId];
    if (r && r.ingredients) {
      for (const ing of r.ingredients) {
        await dbPut('shopping', {
          id: uid(), name: ing.name, amount: ing.amount, unit: ing.unit,
          category: guessCategory(ing.name), checked: false, source: r.name
        });
        count++;
      }
    }
  }
  renderShoppingList();
  alert('已从排班导入 '+count+' 项食材！');
}

// ===================== Tools Module =====================
// Timer
let timerInterval = null;
let timerSeconds = 0;

function setTimer(min) {
  timerSeconds = min * 60;
  startTimer();
}

function startCustomTimer() {
  const min = parseInt(document.getElementById('timer-minutes').value);
  if (!min || min <= 0) { alert('请输入有效分钟数'); return; }
  timerSeconds = min * 60;
  startTimer();
}

function startTimer() {
  stopTimer();
  updateTimerDisplay();
  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerDisplay();
    if (timerSeconds <= 0) { stopTimer(); alarm(); }
  }, 1000);
}

function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

function updateTimerDisplay() {
  const m = Math.floor(timerSeconds / 60);
  const s = timerSeconds % 60;
  document.getElementById('timer-display').textContent = String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}

function alarm() {
  try { document.getElementById('timer-alarm').play(); } catch(e) {}
  alert('⏰ 时间到！');
}

// Fridge
async function renderFridge() {
  const items = await dbGetAll('fridge');
  if (!items.length) {
    document.getElementById('fridge-list').innerHTML = '<div style="color:var(--sub);text-align:center;padding:20px">冰箱空空如也</div>';
    return;
  }
  let html = '';
  items.forEach(item => {
    const expSoon = item.expiryDate && new Date(item.expiryDate) <= new Date(Date.now()+3*86400000);
    html += '<div class="fridge-item">';
    html += '<div><strong>'+escapeHtml(item.name)+'</strong> '+escapeHtml(item.amount||'')+escapeHtml(item.unit||'')+'</div>';
    html += '<div>';
    if (item.expiryDate) html += '<span class="'+(expSoon?'exp-warn':'')+'" style="font-size:var(--fs-sm)">📅 '+item.expiryDate+'</span> ';
    html += '<span style="cursor:pointer;color:var(--err)" onclick="dbDelete(\'fridge\',\''+item.id+'\');renderFridge()">✕</span></div>';
    html += '</div>';
  });
  document.getElementById('fridge-list').innerHTML = html;
}

function openFridgeForm() {
  let html = '<div style="margin-bottom:8px"><label>食材名称</label><input class="input" id="ff-name"></div>';
  html += '<div style="display:flex;gap:8px"><div style="flex:1"><label>数量</label><input class="input" type="number" id="ff-amount"></div><div style="flex:1"><label>单位</label><select class="select" id="ff-unit">'+['克','斤','个','盒','瓶','包','升'].map(u=>'<option>'+u+'</option>').join('')+'</select></div></div>';
  html += '<div style="margin-top:8px"><label>保质期</label><input class="input" type="date" id="ff-expiry"></div>';
  html += '<button class="btn btn-pri" style="width:100%;margin-top:12px" onclick="saveFridgeItem()">保存</button>';
  showModal('❄️ 添加食材', html);
}

async function saveFridgeItem() {
  const name = document.getElementById('ff-name').value.trim();
  if (!name) { alert('请输入食材名'); return; }
  await dbPut('fridge', {
    id: uid(),
    name,
    amount: document.getElementById('ff-amount').value,
    unit: document.getElementById('ff-unit').value,
    expiryDate: document.getElementById('ff-expiry').value,
    addedAt: new Date().toISOString()
  });
  closeModal();
  renderFridge();
}

// ===================== Data Export/Import =====================
async function exportData() {
  const data = {
    recipes: await dbGetAll('recipes'),
    meals: await dbGetAll('meals'),
    shopping: await dbGetAll('shopping'),
    fridge: await dbGetAll('fridge'),
    settings: loadSettings(),
    exportedAt: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = '厨房菜谱-备份-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();
  URL.revokeObjectURL(url);
}

function importData(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.recipes && !data.meals) { alert('无效的备份文件'); return; }
      if (confirm('导入将覆盖当前数据，确定继续？\n\n备份时间：'+(data.exportedAt||'未知'))) {
        // Clear existing data
        const stores = ['recipes','meals','shopping','fridge'];
        for (const store of stores) {
          const items = await dbGetAll(store);
          for (const item of items) await dbDelete(store, item.id);
        }
        // Import
        for (const store of stores) {
          if (data[store]) {
            for (const item of data[store]) await dbPut(store, item);
          }
        }
        if (data.settings) saveSettings(data.settings);
        applySettings();
        alert('数据导入成功！');
        location.reload();
      }
    } catch(err) { alert('文件解析失败：'+err.message); }
  };
  reader.readAsText(file);
  input.value = '';
}

// ===================== Modal =====================
function showModal(title, body) {
  // Check if we're already in a modal (day picker scenario)
  const existing = document.getElementById('modal-container').querySelector('.modal-mask.show');
  const html = '<div class="modal-mask show"><div class="modal"><span class="modal-close" onclick="closeModal()">✕</span><h3>'+title+'</h3><div>'+body+'</div></div></div>';
  document.getElementById('modal-container').innerHTML = html;
}

function closeModal() {
  document.getElementById('modal-container').innerHTML = '';
  // Refresh current view
  if (currentTab === 'cal') renderCalendar();
  if (currentTab === 'rec') renderRecipeList();
  if (currentTab === 'shop') renderShoppingList();
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ===================== Init =====================
(async function init() {
  await openDB();
  applySettings();
  initCal();
  switchTab('cal');
  // Add some sample recipes if empty
  const recipes = await dbGetAll('recipes');
  if (!recipes.length) {
    await dbPut('recipes', {
      id: uid(), name:'番茄炒蛋', category:'素菜', cookTime:15, servings:2, rating:4, tags:'快手,下饭',
      ingredients: [
        {name:'番茄',amount:'2',unit:'个'},{name:'鸡蛋',amount:'3',unit:'个'},
        {name:'盐',amount:'适量',unit:'适量'},{name:'糖',amount:'1',unit:'勺'}
      ],
      steps: ['番茄切块备用','鸡蛋打散加少许盐','热油炒蛋至凝固盛出','炒番茄出汁后加蛋回锅','加盐糖调味出锅'],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    });
    await dbPut('recipes', {
      id: uid(), name:'青椒肉丝', category:'荤菜', cookTime:20, servings:2, rating:5, tags:'下饭,家常',
      ingredients: [
        {name:'猪里脊',amount:'200',unit:'克'},{name:'青椒',amount:'3',unit:'个'},
        {name:'生抽',amount:'1',unit:'汤匙'},{name:'淀粉',amount:'1',unit:'勺'},
        {name:'姜',amount:'2',unit:'片'},{name:'蒜',amount:'2',unit:'瓣'}
      ],
      steps: ['猪肉切丝，加生抽淀粉腌制10分钟','青椒切丝','热油滑炒肉丝至变色盛出','爆香姜蒜，下青椒翻炒','肉丝回锅，调味出锅'],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    });
    renderRecipeList();
  }
})();

