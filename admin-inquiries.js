'use strict';
(() => {
  const api = window.diggerAdmin;
  const $ = id => document.getElementById(id);
  const states = {new:'신규',reviewing:'검토 중',contacted:'연락 완료',closed:'종료'};
  const money = value => Number(value).toLocaleString('ko-KR') + '원';
  const date = value => {
    if (!Number.isFinite(Date.parse(value))) return '확인 필요';
    return new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(value));
  };
  const node = (tag,text,className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = String(text ?? '');
    if (className) element.className = className;
    return element;
  };
  let connected = false, epoch = 0, listSequence = 0, detailSequence = 0;
  let listBusy = false, detailBusy = false, entries = [], nextCursor = null, current = null;
  let onAuthExpired = () => {};

  function setListBusy(value) {
    listBusy = value;
    ['inquiry-filter','inquiry-refresh','inquiry-more'].forEach(id=>$(id).disabled=value);
    $('inquiry-list').setAttribute('aria-busy',String(value));
  }
  function setDetailBusy(value) {
    detailBusy = value;
    ['inquiry-state','inquiry-save','inquiry-delete','inquiry-close'].forEach(id=>$(id).disabled=value);
    $('inquiry-detail-body').setAttribute('aria-busy',String(value));
  }
  function authError(error) {
    if (error?.status !== 401 && error?.status !== 403) return false;
    onAuthExpired();
    return true;
  }
  function renderList() {
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const card = node('article',undefined,'inquiry-card');
      const heading = node('div',undefined,'inquiry-card-heading');
      const badge = node('span',states[entry.status] || '확인 필요','inquiry-badge');
      badge.dataset.state = entry.status;
      heading.append(node('h3',entry.company ? entry.company + ' · ' + entry.name : entry.name),badge);
      const service = entry.packageName || entry.service || '제작 범위 상담';
      const amount = entry.quoteTotal === null || entry.quoteTotal === undefined ? '견적 선택 없음' : '예상 시작가 ' + money(entry.quoteTotal);
      const open = node('button','상세 보기','line');
      open.type = 'button';
      open.addEventListener('click',()=>openDetail(entry.id));
      card.append(heading,node('p',date(entry.receivedAt) + ' (한국 시간) · ' + entry.email),
        node('p',service + ' · ' + amount),node('p',entry.messagePreview,'inquiry-preview'),open);
      fragment.append(card);
    }
    $('inquiry-list').replaceChildren(fragment);
    $('inquiry-more').hidden = !nextCursor;
  }
  async function refresh(more=false) {
    if (!connected || listBusy || (more && !nextCursor)) return;
    const activeEpoch = epoch, sequence = ++listSequence;
    const cursor = more ? nextCursor : null;
    const status = $('inquiry-filter').value;
    setListBusy(true);
    $('inquiry-notice').textContent = '문의 목록을 불러오고 있습니다.';
    if (!more) { entries=[]; nextCursor=null; renderList(); }
    try {
      const result = await api.inquiries(status,cursor);
      if (activeEpoch !== epoch || sequence !== listSequence) return;
      if (!Array.isArray(result.rows)) throw new Error('invalid_response');
      const combined = more ? [...entries,...result.rows] : result.rows;
      entries = [...new Map(combined.map(item=>[item.id,item])).values()];
      nextCursor = result.nextCursor || null;
      $('inquiry-count').textContent = '전체 ' + Number(result.counts?.total || 0).toLocaleString('ko-KR')
        + '건 · 신규 ' + Number(result.counts?.new || 0).toLocaleString('ko-KR') + '건';
      renderList();
      $('inquiry-notice').textContent = entries.length ? '' : status ? '선택한 상태의 문의가 없습니다.' : '아직 접수된 문의가 없습니다.';
    } catch (error) {
      if (activeEpoch !== epoch || sequence !== listSequence || authError(error)) return;
      $('inquiry-notice').textContent = more ? '추가 문의를 불러오지 못했습니다. 더 보기를 다시 눌러주세요.' : '문의를 불러오지 못했습니다. 문의 새로고침을 눌러 다시 확인해 주세요.';
    } finally {
      if (activeEpoch === epoch && sequence === listSequence) setListBusy(false);
    }
  }
  function clearDetail() {
    detailSequence++;
    current = null;
    $('inquiry-detail-body').replaceChildren();
    $('inquiry-detail-actions').hidden = true;
    $('inquiry-detail-notice').textContent = '';
    $('inquiry-state').value = 'new';
    setDetailBusy(false);
  }
  function field(list,label,value) {
    list.append(node('dt',label),node('dd',value || '입력하지 않음'));
  }
  function renderDetail(entry) {
    const list = node('dl',undefined,'inquiry-fields');
    field(list,'담당자',entry.name);
    field(list,'기업·단체',entry.company);
    const address = node('dd');
    const mail = node('a',entry.email);
    mail.href = 'mailto:' + encodeURIComponent(entry.email);
    address.append(mail);
    list.append(node('dt','답장 이메일'),address);
    field(list,'접수 일시',date(entry.receivedAt) + ' (한국 시간)');
    field(list,'조회 기한',date(entry.expiresAt) + ' (한국 시간)');
    field(list,'관심 서비스',entry.service);
    field(list,'희망 일정',entry.schedule);
    field(list,'희망 예산',entry.budget);
    if (entry.reference) {
      const reference = node('dd',entry.reference.title || entry.reference.id || '선택 프로젝트');
      try {
        const url = new URL(entry.reference.url,location.origin);
        if (entry.reference.url && url.origin === location.origin && /^https?:$/.test(url.protocol)) {
          const link = node('a',reference.textContent);
          link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
          reference.replaceChildren(link);
        }
      } catch {}
      list.append(node('dt','참고 프로젝트'),reference);
    }
    field(list,'문의 내용',entry.message);
    field(list,'접수번호',entry.id);
    field(list,'수집·이용 동의',date(entry.consentAt) + ' · 안내문 ' + entry.consentVersion);
    const content = document.createDocumentFragment();
    content.append(list);
    if (entry.quote && Array.isArray(entry.quote.items)) {
      const quote = node('section',undefined,'inquiry-quote');
      quote.append(node('h3',entry.quote.packageName || '선택한 제작 범위'));
      const items = node('ul');
      for (const item of entry.quote.items) items.append(node('li',item.label + ' · ' + money(item.amount)));
      quote.append(items,node('strong','예상 시작가 ' + money(entry.quote.total)));
      if (entry.quote.schedule) quote.append(node('p',entry.quote.schedule));
      if (entry.quote.included) quote.append(node('p',entry.quote.included));
      quote.append(node('p',entry.quote.note));
      content.append(quote);
    } else {
      content.append(node('p','선택된 견적 항목이 없습니다. 문의 내용을 바탕으로 제작 범위를 협의해 주세요.','inquiry-note'));
    }
    $('inquiry-detail-body').replaceChildren(content);
    $('inquiry-state').value = entry.status;
    $('inquiry-detail-actions').hidden = false;
  }
  async function openDetail(id) {
    if (!connected || detailBusy) return;
    clearDetail();
    const activeEpoch = epoch, sequence = ++detailSequence;
    $('inquiry-detail').showModal();
    $('inquiry-detail').scrollTop = 0;
    $('inquiry-detail-notice').textContent = '문의 내용을 불러오고 있습니다.';
    setDetailBusy(true);
    try {
      const entry = await api.inquiry(id);
      if (activeEpoch !== epoch || sequence !== detailSequence) return;
      current = entry;
      renderDetail(entry);
      $('inquiry-detail-notice').textContent = '';
    } catch (error) {
      if (activeEpoch !== epoch || sequence !== detailSequence || authError(error)) return;
      $('inquiry-detail-notice').textContent = error?.status === 404 ? '문의가 없거나 삭제되었습니다.' : '문의 내용을 불러오지 못했습니다. 닫은 뒤 다시 열어주세요.';
    } finally {
      if (activeEpoch === epoch && sequence === detailSequence) setDetailBusy(false);
    }
  }
  async function change(remove=false) {
    if (!connected || detailBusy || !current) return;
    if (remove && !window.confirm('이 문의의 이름, 이메일, 본문 등 접수 내용을 영구 삭제할까요? 삭제 후에는 복구할 수 없습니다.')) return;
    const activeEpoch = epoch, id = current.id;
    setDetailBusy(true);
    $('inquiry-detail-notice').textContent = remove ? '문의를 삭제하고 있습니다.' : '처리 상태를 저장하고 있습니다.';
    try {
      if (remove) await api.deleteInquiry(id);
      else {
        const result = await api.updateInquiry(id,$('inquiry-state').value);
        if (activeEpoch !== epoch) return;
        current.status = result.status;
        current.updatedAt = result.updatedAt;
      }
      if (activeEpoch !== epoch) return;
      if (remove) {
        setDetailBusy(false);
        $('inquiry-detail').close();
      } else {
        $('inquiry-detail-notice').textContent = '처리 상태를 저장했습니다. 답장은 별도로 보내주세요.';
      }
      await refresh();
    } catch (error) {
      if (activeEpoch !== epoch || authError(error)) return;
      $('inquiry-detail-notice').textContent = '처리 결과를 확인하지 못했습니다. 닫은 뒤 문의 목록을 새로고침해 상태를 확인해 주세요.';
    } finally {
      if (activeEpoch === epoch) setDetailBusy(false);
    }
  }
  function clear() {
    connected = false;
    epoch++; listSequence++;
    entries = []; nextCursor = null;
    if ($('inquiry-detail').open) $('inquiry-detail').close();
    clearDetail(); setListBusy(false);
    $('inquiry-list').replaceChildren();
    $('inquiry-count').textContent = $('inquiry-notice').textContent = '';
    $('inquiry-more').hidden = true;
    $('inquiry-filter').value = '';
  }
  $('inquiry-refresh').addEventListener('click',()=>refresh());
  $('inquiry-filter').addEventListener('change',()=>refresh());
  $('inquiry-more').addEventListener('click',()=>refresh(true));
  $('inquiry-close').addEventListener('click',()=>$('inquiry-detail').close());
  $('inquiry-detail').addEventListener('close',clearDetail);
  $('inquiry-detail').addEventListener('cancel',event=>{if(detailBusy)event.preventDefault();});
  $('inquiry-save').addEventListener('click',()=>change());
  $('inquiry-delete').addEventListener('click',()=>change(true));
  window.diggerInquiries = Object.freeze({
    connect:callback=>{connected=true;onAuthExpired=callback;refresh();},
    clear
  });
})();
