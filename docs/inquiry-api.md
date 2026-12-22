# 문의 접수와 관리자 조회

기존 Vercel 사이트와 Supabase 프로젝트 `pcpvfwmsrorquiidzyeu`를 사용합니다. 새 환경변수, 서버 비밀키, 유료 프로젝트, 외부 메일 발송 서비스가 필요하지 않습니다.

## 배포 순서

1. `supabase/portfolio-inquiries.sql`을 기존 프로젝트에 적용합니다.
2. pg_cron이 활성화된 프로젝트에서 `supabase/portfolio-inquiries-cron.sql`을 적용합니다. 만료 데이터는 매시 17분에 삭제하며, 조회 API는 만료 시점부터 해당 문의를 제외합니다.
3. `supabase/portfolio-inquiries-smoke.sql`로 실제 데이터베이스 동작을 검증합니다. 가상 정보만 쓰고 전체 트랜잭션을 rollback합니다.
4. `node --test tests/inquiries.test.js`를 실행합니다.
5. API와 문의·관리자 화면을 함께 배포합니다.

## 접수 API

같은 사이트에서 `POST /api/inquiries`에 JSON을 전송합니다. 응답은 모두 `Cache-Control: private, no-store`입니다. 요청 본문 최대 크기는 26,000바이트입니다.

### 접수 준비

사용자가 문의 입력을 시작했을 때 한 번 요청합니다. 모든 페이지 방문 시 자동 호출하지 않습니다.

```json
{"op":"prepare"}
```

성공 응답:

```json
{"ok":true,"token":"64자리 소문자 16진수 토큰","expiresAt":"ISO 일시"}
```

준비 토큰은 발급 2초 후부터 2시간 동안 사용할 수 있으며, 새 문의를 한 번만 접수합니다. 서버에는 토큰 원문 대신 표준 SHA-256 다이제스트만 저장합니다.

### 접수

```json
{
  "op":"submit",
  "requestId":"crypto.randomUUID()로 생성한 UUID",
  "token":"prepare에서 받은 토큰",
  "name":"가상 담당자",
  "email":"contact@example.invalid",
  "company":"가상 기업",
  "service":"전시 지도와 릴스 3편",
  "message":"문의 내용은 10자 이상 입력합니다.",
  "schedule":"일정 미정",
  "budget":"협의",
  "selections":["map","three"],
  "reference":{"id":"sample","title":"참고 프로젝트","url":"/"},
  "consent":true,
  "consentVersion":"2026-12-22",
  "website":""
}
```

| 필드 | 기준 |
| --- | --- |
| name | 필수, 1~80자 |
| email | 필수, 이메일 형식, 254자 이하 |
| message | 필수, 10~5,000자 |
| company, service | 선택, 각각 80자 이하 |
| schedule, budget | 선택, 각각 160자 이하 |
| selections | 선택, 0~6개의 카탈로그 코드. 중복이나 같은 라디오 그룹 내 복수 선택은 거절 |
| reference | 선택. id 64자, title 160자, url 2,048자 이하. 사이트 내부 상대경로나 운영 사이트 URL만 허용 |
| consent | 정확히 boolean true. 선택적 기업 분석 동의와 별개 |
| consentVersion | `2026-12-22` |
| website | 숨김 스팸 방지 필드. 비어 있어야 함 |

최초 저장은 HTTP 201, 동일한 요청의 재시도는 HTTP 200으로 같은 접수번호를 돌려줍니다.

```json
{
  "ok":true,
  "receiptId":"저장된 문의의 UUID",
  "receivedAt":"ISO 일시",
  "duplicate":false,
  "quote":{"currency":"KRW","total":3850000,"items":[],"pricingVersion":"2026-12-22"}
}
```

화면은 **2xx 응답 + `ok === true` + 유효한 접수번호**를 확인한 경우에만 완료를 표시해야 합니다. 서버도 DB의 `saved: true` 및 접수번호를 확인한 뒤 성공 응답을 보냅니다. 네트워크 오류나 시간 초과로 결과가 불확실하면 기존 입력, `requestId`, `token`을 그대로 보존해서 재시도합니다. 같은 ID로 내용을 바꾸면 409, 관리자가 삭제한 접수를 다시 보내면 410입니다. 신규 문의로 전환할 때는 새 ID와 토큰이 필요합니다.

클라이언트가 보낸 금액·견적 객체는 쓰지 않습니다. DB의 카탈로그로 합계와 패키지를 다시 산출하여 저장합니다. 12개 선택 항목의 금액은 홈페이지 견적 항목과 자동 검증합니다. 선택한 항목이 없으면 `quote`는 null이며, 고객이 직접 쓴 희망 예산은 별도 텍스트로 보존합니다.

오류는 `{ok:false,code,message,field?}`로 반환합니다. 입력 400, 접근 401/403, 없는 문의 404, 변경된 재시도 409, 삭제된 접수 410, 크기 413, 형식 415, 빈도·최소시간 429, 저장 결과 불확실 503입니다. 429는 `Retry-After` 헤더를 포함합니다. 실패 응답은 제출 내용·DB 진단·이메일·세션을 되돌려주지 않습니다.

## 관리자

기존 `/admin.html` 로그인과 HttpOnly `__Host-gdadmin` 세션 쿠키를 재사용합니다. 기존 관리자 코드나 로그인 RPC는 바꾸지 않습니다. 본문에 넣은 session 필드는 인증으로 인정하지 않습니다.

| op | 요청 | 동작 |
| --- | --- | --- |
| list | status 선택, limit 1~50, cursor 선택 | 최근 문의부터 조회. 상태별 건수와 nextCursor 포함 |
| get | id | 문의 본문, 연락처, 선택 견적, 동의 일시 조회 |
| update | id, status | 신규(new), 검토 중(reviewing), 연락 완료(contacted), 종료(closed) |
| delete | id | 연락처·본문을 물리 삭제. HTTP 204 |

조회 화면은 브라우저 저장소에 문의를 저장하지 않으며, 로그아웃·페이지 이탈 시 메모리와 DOM에 표시된 문의를 지웁니다. 텍스트는 `textContent`로 렌더링합니다. 이메일 주소를 누르면 사용자의 메일 앱을 여는 것만 수행하며 자동으로 메일을 보내지 않습니다. 상태 저장 역시 답장을 발송하지 않습니다.

## 데이터와 운영 한도

네 가지 테이블은 API에 노출되지 않는 `gd_private` 스키마에 있으며 RLS와 테이블 권한 철회를 적용합니다. 공개 `portfolio_inquiries_request`는 SECURITY INVOKER입니다. 빈 search_path를 가진 private SECURITY DEFINER 함수가 필요한 연산만 수행하고, 관리자 연산마다 기존 세션의 만료를 검사합니다. 직접 공개 RPC를 호출해도 동일한 검증, 동의, 빈도 제한과 가격 계산을 거칩니다.

문의 본문과 접수 기록은 90일 보관합니다. 관리자가 먼저 삭제하면 본문·연락처·본문 다이제스트·견적이 지워지고, 같은 요청의 재생성을 막기 위한 최소 접수 식별 기록은 원래 만료일까지 남습니다. 준비 토큰은 2시간, 빈도 카운터는 해당 시간·일 구간이 끝날 때 만료합니다. 스케줄 작업과 다음 준비 요청이 만료 데이터를 삭제합니다.

DB 트랜잭션에 적용하는 한도는 다음과 같습니다.

| 구분 | 시간당 | 일당 |
| --- | ---: | ---: |
| 준비 요청 전체 | 120 | 500 |
| 새 문의 전체 | 20 | 80 |
| 정규화한 이메일별 새 문의 | 3 | 8 |

IP 주소는 저장하지 않습니다. 이 한도와 숨김 필드는 스팸 유입량을 줄이는 기본 방어이며 사람 인증을 제공하지 않습니다. 정상 트래픽에 맞게 한도를 바꾸려면 SQL 상수를 수정하고 마이그레이션을 다시 적용해야 합니다. 애플리케이션은 본문·연락처·관리 세션을 로그로 출력하지 않습니다. 인프라 제공자의 보안·요청 로그 정책까지 변경하는 기능은 아닙니다.
