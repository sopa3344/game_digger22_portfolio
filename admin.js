'use strict';
(() => {
  const api = window.diggerAdmin;
  const $ = id => document.getElementById(id);
  const products = {popup:'30초 제품 체험 게임', reel:'개발자 인터뷰 릴스', expo:'전시 지도와 릴스 3편', custom:'맞춤 제작'};
  const sources = {link:'제안 링크', named:'직접 입력', anonymous:'익명'};
  const actions = {detail:'상세 열기', quote:'견적 선택', brief:'소개서 클릭', pdf:'견적서 생성', mail:'메일 초안', copy:'문의 복사'};
  const codes = Object.keys(actions);
  const format = n => n.toLocaleString('ko-KR');
  const clean = value => String(value || '').normalize('NFKC').toLowerCase().trim();
  const kstDay = () => new Date(Date.now() + 32400000).toISOString().slice(0,10);
  const firstDay = (last, days) => new Date(Date.parse(last) - (days - 1) * 86400000).toISOString().slice(0,10);
  const node = (tag,text,cls) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  };
  const btn = (label,handler) => {
    const el = node('button',label);
    el.type = 'button';
    el.addEventListener('click',handler);
    return el;
  };
  let rows = [], links = [], filtered = [], groups = [], days = 30, limit = 20;
  let metric = 'detail', generation = 0, lastLoad = '', busy = false;
  const totals = Object.fromEntries(codes.map(code => {
    const button = btn('',() => {metric = code; render();});
    const num = node('strong','0');
    button.append(node('span',actions[code]),num);
    $('totals').append(button);
    const th = node('th',actions[code]);
    th.scope = 'col';
    $('companies').closest('table').querySelector('thead tr').append(th);
    return [code,{button,num,th}];
  }));
  for (const [key,name] of Object.entries(products)) {
    $('product').add(new Option(name,key));
    if (key !== 'custom') $('target').add(new Option(name,key));
  }
  function filtersDefault() {
    days = 30;
    $('product').value = $('source').value = $('search').value = '';
    $('order').value = 'recent';
    metric = 'detail';
  }
  function renderList() {
    const byLatest = (a,b) => b.day.localeCompare(a.day);
    const byCount = (a,b) => b[metric] - a[metric];
    const recent = $('order').value === 'recent';
    groups.sort((a,b) => (recent ? byLatest(a,b) || byCount(a,b) : byCount(a,b) || byLatest(a,b))
      || a.company.localeCompare(b.company,'ko'));
    const content = document.createDocumentFragment();
    for (const g of groups.slice(0,limit)) {
      const line = node('tr');
      const who = node('th',g.company || '익명');
      who.scope = 'row';
      if (g.company) who.append(node('small',sources[g.source]));
      const day = node('td',g.day,'date');
      line.append(who,node('td',products[g.product],'product'),day);
      for (const c of codes) {
        const td = node('td',format(g[c]),c === metric ? 'focus' : '');
        td.dataset.label = actions[c];
        line.append(td);
      }
      content.append(line);
    }
    $('companies').replaceChildren(content);
    $('count').textContent = format(groups.length);
    $('more').hidden = groups.length <= limit;
    $('export').disabled = !filtered.length;
    document.querySelector('.records').hidden = !groups.length;
  }
  function render() {
    const query = clean($('search').value);
    const product = $('product').value, source = $('source').value;
    const end = kstDay(), start = firstDay(end,days);
    $('period').textContent = start + ' – ' + end + '  /  한국 시간  /  ' + lastLoad + ' 갱신';
    document.querySelectorAll('[data-days]').forEach(b => b.setAttribute('aria-pressed',String(Number(b.dataset.days) === days)));
    filtered = rows.filter(r => r.day >= start && r.day <= end && (!product || product === r.product)
      && (!source || r.source === source) && (!query || clean(r.company).includes(query)));
    const index = new Map();
    const summary = Object.fromEntries(codes.map(key => [key,0]));
    const byProduct = Object.fromEntries(Object.keys(products).filter(k=>!product || k===product).map(k=>[k,0]));
    for (const r of filtered) {
      const key = JSON.stringify([r.source,clean(r.company),r.product]);
      if (!index.has(key)) index.set(key,{
        company:r.company, product:r.product, source:r.source, day:r.day,
        ...Object.fromEntries(codes.map(c=>[c,0]))
      });
      const group = index.get(key);
      group[r.action] += r.count;
      if (r.day > group.day) group.day = r.day;
      summary[r.action] += r.count;
      if (r.action === metric) byProduct[r.product] += r.count;
    }
    groups = [...index.values()];
    for (const code of codes) {
      const {button,num,th} = totals[code];
      button.setAttribute('aria-pressed',String(code === metric));
      num.textContent = format(summary[code]);
      th.classList.toggle('focus',code === metric);
    }
    $('comparison-title').textContent = '상품별 ' + actions[metric];
    $('chart').replaceChildren();
    const max = Math.max(1,...Object.values(byProduct));
    for (const [key,count] of Object.entries(byProduct).sort((a,b)=>b[1]-a[1])) {
      const line = node('div');
      const track = node('div',undefined,'track');
      const bar = node('div');
      bar.style.width = (count/max * 100) + '%';
      track.append(bar);
      line.append(node('span',products[key]),track,node('b',format(count)+'회'));
      $('chart').append(line);
    }
    $('comparison').hidden = !groups.length;
    $('empty').hidden = !!groups.length;
    $('empty-title').textContent = rows.length ? '조건에 맞는 기록이 없습니다' : '아직 집계된 활동이 없습니다';
    $('empty-info').textContent = rows.length ? '기간이나 검색 조건을 바꿔 보세요.' :
      '위에서 기업별 제안 링크를 만들어 전달하세요. 링크에서 발생한 활동이 이곳에 표시됩니다.';
    $('reset').hidden = !rows.length;
    limit = 20;
    renderList();
  }
  function exportRows() {
    if (!filtered.length) return;
    const quote = value => {
      let s = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g,' ');
      if (/^[=+@-]/.test(s.normalize('NFKC').trimStart())) s = "'" + s;
      return '"' + s.replaceAll('"','""') + '"';
    };
    const table = [['날짜 (한국 시간)','기업','구분','상품','활동','횟수']];
    for (const r of filtered) table.push([r.day,r.company,sources[r.source],products[r.product],actions[r.action],r.count]);
    const csv = '\ufeff' + table.map(row=>row.map(quote).join(',')).join('\r\n');
    const anchor = node('a');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    anchor.href = url;
    anchor.download = 'game_digger22_상품관심_'+kstDay()+'_'+days+'일.csv';
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function signedOut(message='',retry=false) {
    generation++;
    window.diggerInquiries.clear();
    rows = []; links = []; groups = []; filtered = []; lastLoad = '';
    if ($('links').open) $('links').close();
    $('dashboard').hidden = $('tools').hidden = $('loading').hidden = true;
    $('gate').hidden = false;
    $('login').reset(); $('create').reset(); filtersDefault();
    $('notice').textContent = $('link-status').textContent = '';
    $('link-list').replaceChildren();
    render();
    $('login-message').textContent = message;
    $('retry').hidden = !retry;
    $('key').focus();
  }
  function setBusy(value) {
    busy = value;
    document.querySelectorAll('#login button,#retry,#refresh,#logout,#links-open,#links button:not(#links-close)').forEach(el=>el.disabled=value);
  }
  async function refresh(login=false) {
    if (busy) return;
    const id = ++generation;
    const wasOpen = !$('dashboard').hidden;
    setBusy(true);
    $('login-message').textContent = login ? '확인하고 있습니다.' : '';
    $('notice').textContent = '';
    try {
      if (login) await api.login($('key').value.trim());
      const state = await api.load();
      if (id !== generation) return;
      rows = state.rows.filter(r=>Object.hasOwn(products,r.product) && Object.hasOwn(sources,r.source)
        && Object.hasOwn(actions,r.action) && Number(r.count)>0)
        .map(r=>({...r,company:r.source==='anonymous' ? '' : String(r.company||''),count:Number(r.count)}));
      links = state.links;
      lastLoad = new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Seoul'}).format(new Date());
      render(); renderLinks();
      $('gate').hidden = $('loading').hidden = true;
      $('dashboard').hidden = $('tools').hidden = false;
      window.diggerInquiries.connect(()=>signedOut('다시 로그인해 주세요.'));
      if (!wasOpen) $('title').focus();
    } catch (error) {
      if (id !== generation) return;
      if (error?.status===401 || error?.status===403) {
        signedOut(login ? '접속 코드를 확인해 주세요.' : wasOpen ? '다시 로그인해 주세요.' : '');
      } else if (wasOpen) {
        $('notice').textContent = '새 기록을 불러오지 못했습니다. 마지막으로 조회한 데이터를 표시합니다.';
      } else {
        signedOut('연결에 실패했습니다. 잠시 후 다시 시도해 주세요.',true);
      }
    } finally {
      $('key').value = '';
      setBusy(false);
    }
  }
  function renderLinks() {
    const list = $('link-list');
    list.replaceChildren();
    if (!links.length) list.append(node('p','만든 제안 링크가 여기에 표시됩니다.'));
    for (const link of links) {
      const item = node('div',undefined,'link');
      const url = node('input');
      url.readOnly = true;
      url.value = link.url;
      url.setAttribute('aria-label',link.company + ' 공유 주소');
      url.addEventListener('focus',()=>url.select());
      const copy = btn('복사',async()=>{
        try {
          await navigator.clipboard.writeText(link.url);
          $('link-status').textContent = '제안 링크를 복사했습니다.';
        } catch {
          $('link-status').textContent = '선택된 주소를 복사해 주세요.';
          url.focus(); url.select();
        }
      });
      const remove = btn('삭제',()=>changeLink(link));
      const caption = node('div',undefined,'row');
      caption.append(node('strong',link.company),node('small',link.created));
      item.append(caption,node('p',products[link.product]),url,copy,remove);
      list.append(item);
    }
  }
  async function changeLink(link) {
    const company = $('org').value.trim(), product = $('target').value;
    if (busy) return;
    if (link && !window.confirm(link.company+' / '+products[link.product]+'\n이 제안 링크와 이 링크로 집계한 기록을 삭제할까요? 삭제 후 되돌릴 수 없습니다.')) return;
    if (!link && !company) {
      $('link-status').textContent = '기업명을 입력해 주세요.'; $('org').focus(); return;
    }
    setBusy(true);
    $('link-status').textContent = link ? '삭제 중입니다.' : '링크를 만들고 있습니다.';
    let removed = false;
    try {
      if (link) {
        await api.remove(link.id);
        links = links.filter(x=>x.id!==link.id);
        removed = true;
        $('link-status').textContent = '제안 링크와 관련 기록을 삭제했습니다.';
      } else {
        const created = await api.create(company,product);
        links = [created,...links.filter(x=>x.id!==created.id)];
        $('org').value = '';
        $('link-status').textContent = '아래 주소를 복사해 제안할 기업에 전달하세요.';
      }
      renderLinks();
    } catch(error) {
      if (error?.status===401 || error?.status===403) signedOut('다시 로그인해 주세요.');
      else $('link-status').textContent = error?.status===400 ? '입력한 기업명과 상품을 확인해 주세요.' : '처리 결과를 확인할 수 없습니다. 새로고침 후 목록을 확인해 주세요.';
    } finally { setBusy(false); }
    if (removed) {
      rows = []; render();
      await refresh();
    }
  }
  $('login').addEventListener('submit',e=>{e.preventDefault(); refresh(true);});
  $('retry').onclick = $('refresh').onclick = ()=>refresh();
  $('logout').onclick = async()=>{
    signedOut('로그아웃하고 있습니다.');
    setBusy(true);
    try {await api.logout(); $('login-message').textContent='로그아웃했습니다.';}
    catch {signedOut('화면은 잠겼지만 서버에서 로그아웃을 확인하지 못했습니다. 다시 시도해 주세요.');$('logout-retry').hidden=false;}
    finally {setBusy(false);}
  };
  $('logout-retry').onclick = ()=>{$('logout-retry').hidden=true;$('logout').click();};
  $('search').oninput = render;
  $('product').onchange = $('source').onchange = render;
  $('order').onchange = ()=>{limit=20;renderList();};
  $('more').onclick = ()=>{limit+=20;renderList();};
  $('export').onclick = exportRows;
  $('reset').onclick = ()=>{filtersDefault();render();};
  document.querySelectorAll('[data-days]').forEach(btn=>btn.onclick=()=>{days=Number(btn.dataset.days);render();});
  $('links-open').onclick = ()=>{
    $('link-status').textContent = '';
    $('links').showModal(); $('links').scrollTop=0; $('org').focus();
  };
  $('links-close').onclick = ()=>$('links').close();
  $('create').onsubmit = e=>{e.preventDefault();changeLink(null);};
  window.addEventListener('pagehide',()=>signedOut());
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  refresh();
})();
