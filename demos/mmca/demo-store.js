/* Portfolio-only seed data. No production records, accounts, APIs or credentials. */
(() => {
  "use strict";

  const DATABASE = "game-digger22-mmca-portfolio-demo-v1";
  const SEED_VERSION = "synthetic-20261222-v1";
  const DATE = "2026-12-20";
  const TIME = "2026-12-20T03:00:00.000Z";
  const fields = [
    { id: "facility", name: "시설", description: "시연용 휴게 공간과 시설 안내", department: "시연 시설팀", checks: [["rest", "휴게 공간"], ["sign", "시설 안내 표지"]] },
    { id: "guide", name: "안내", description: "시연용 관람 정보와 현장 안내", department: "시연 안내팀", checks: [["info", "관람 정보"], ["reception", "현장 안내"]] },
    { id: "accessibility", name: "접근성", description: "시연용 이동 경로와 정보 접근", department: "시연 접근성팀", checks: [["route", "이동 경로"], ["text", "정보 가독성"]] }
  ];

  const makeEntry = (id, category, checkpoint, positive, improvement, zone) => ({
    id, category, checkpoint, positive, improvement, zone, photos: [], urgent: false
  });

  const examples = [
    ["demo-a", "facility", "rest", "시연용 휴게 공간의 의자가 이동 통로와 구분되어 있습니다.", "시연용 휴게 공간의 위치를 입구 안내판에도 표시하면 좋겠습니다.", "demo-rest"],
    ["demo-a", "guide", "info", "시연용 전시 A의 관람 순서가 간단한 문장으로 안내되어 있습니다.", "시연용 안내문에 예상 관람 시간을 함께 적으면 좋겠습니다.", "demo-guide"],
    ["demo-a", "accessibility", "route", "시연용 이동 통로가 넓어 이동 경로를 쉽게 확인할 수 있습니다.", "시연용 통로의 방향 표지를 한 번 더 표시하면 좋겠습니다.", "demo-route"],
    ["demo-b", "facility", "sign", "시연용 전시 B의 시설 표지에 그림과 글자가 함께 표시되어 있습니다.", "시연용 휴게 공간 표지를 관람 동선에서도 볼 수 있도록 배치하면 좋겠습니다.", "demo-rest"],
    ["demo-b", "accessibility", "text", "시연용 안내문의 제목과 본문이 구분되어 있습니다.", "시연용 안내문 본문의 글자 크기를 조금 키우면 읽기 편하겠습니다.", "demo-guide"]
  ];

  const records = examples.map(([exhibitionId, category, checkpoint, positive, improvement, zone], index) => ({
    schema: 3,
    id: `portfolio-example-report-${index + 1}`,
    exhibitionId,
    author: `예시 작성자 ${String(index + 1).padStart(2, "0")}`,
    date: DATE,
    createdAt: TIME,
    updatedAt: TIME,
    coverage: Object.fromEntries(fields.map(field => [field.id, field.id === category ? "의견 작성" : "특이사항 없음"])),
    entries: [makeEntry(`portfolio-example-entry-${index + 1}`, category, checkpoint, positive, improvement, zone)]
  }));

  const configFor = exhibitionId => ({
    departments: fields.map(field => field.department),
    routes: Object.fromEntries(fields.map(field => [field.id, field.department])),
    assignments: Object.fromEntries(records.filter(record => record.exhibitionId === exhibitionId).map((record, index) => [record.entries[0].id, {
      status: ["접수", "검토 중", "조치 완료"][index % 3],
      memo: index === 1 ? "예시 검토 메모입니다. 실제 처리 내역이 아닙니다." : ""
    }]))
  });

  const exhibitions = ["demo-a", "demo-b"].map((id, index) => ({
    id,
    title: `시연용 전시 ${index === 0 ? "A" : "B"}`,
    venue: "가상 전시장",
    start: "",
    end: "",
    status: "진행 중",
    fields: structuredClone(fields),
    brochure: false,
    config: configFor(id)
  }));

  const draftFor = () => ({
    author: "시연 작성자",
    date: DATE,
    coverage: { facility: "의견 작성", guide: "특이사항 없음", accessibility: "특이사항 없음" },
    entries: [makeEntry("portfolio-example-draft", "facility", "rest", "시연용 휴게 공간을 쉽게 찾을 수 있었습니다.", "시연용 안내판에 휴게 공간의 위치를 추가하면 좋겠습니다.", "demo-rest")]
  });

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("reviews")) database.createObjectStore("reviews", { keyPath: "id" });
        if (!database.objectStoreNames.contains("settings")) database.createObjectStore("settings");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function readVersion(database) {
    return new Promise((resolve, reject) => {
      const request = database.transaction("settings", "readonly").objectStore("settings").get("portfolio-demo-seed");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function writeSeed(database) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(["reviews", "settings"], "readwrite");
      const reviews = transaction.objectStore("reviews");
      const settings = transaction.objectStore("settings");
      reviews.clear();
      settings.clear();
      records.forEach(record => reviews.put(structuredClone(record)));
      settings.put(structuredClone(exhibitions), "exhibitions");
      for (const exhibition of exhibitions) {
        const keyPrefix = exhibition.id === "demo-a" ? "" : `exhibition:${exhibition.id}:`;
        settings.put(configFor(exhibition.id), `${keyPrefix}voc-config`);
        settings.put(draftFor(), `${keyPrefix}voc-draft`);
      }
      settings.put(SEED_VERSION, "portfolio-demo-seed");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  let ready;
  function initialize() {
    if (!ready) ready = (async () => {
      const database = await openDatabase();
      try {
        if (await readVersion(database) !== SEED_VERSION) await writeSeed(database);
      } finally {
        database.close();
      }
    })();
    return ready;
  }

  async function reset() {
    const button = document.getElementById("reset-demo");
    const status = document.getElementById("demo-status");
    button.disabled = true;
    status.textContent = "예시 데이터를 다시 준비하고 있습니다.";
    try {
      const database = await openDatabase();
      try { await writeSeed(database); } finally { database.close(); }
      location.reload();
    } catch {
      button.disabled = false;
      status.textContent = "초기화하지 못했습니다. 브라우저의 저장 공간 권한을 확인해 주세요.";
    }
  }

  window.MMCA_PORTFOLIO_DEMO = Object.freeze({ initialize, reset, databaseName: DATABASE, seedVersion: SEED_VERSION });
  document.getElementById("reset-demo").addEventListener("click", reset);
  const banner = document.getElementById("portfolio-demo-note");
  const resizeBanner = () => document.documentElement.style.setProperty("--portfolio-demo-banner-height", `${Math.ceil(banner.getBoundingClientRect().height)}px`);
  resizeBanner();
  new ResizeObserver(resizeBanner).observe(banner);
  initialize().catch(() => {
    document.getElementById("demo-status").textContent = "시연용 저장 공간을 열지 못했습니다. 브라우저 저장 권한을 확인해 주세요.";
  });
})();
