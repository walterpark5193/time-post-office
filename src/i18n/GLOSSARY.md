# 시간 우체국 i18n 용어집 (GLOSSARY)

1차 출시 7개 언어: `ko`(원문·기본) · `en` · `zh-CN` · `ja` · `ru` · `es` · `pt-BR`.
번역 톤: **짧은 게임 UI 말투, 자연스럽고 과장 없이**. 한국어 원문은 과장·밈 없이 담담한 말투(예: "배달원 선택 · 잠긴 배달원은 기념 우표로 해금").
문장부호는 언어 관례를 따른다(중국어·일본어 `。`/`！`, 러시아어 `…`, 스페인어 `¿…?`/`¡…!`).

## 세계관 핵심 용어

| 한국어 (키) | en | zh-CN | ja | ru | es | pt-BR |
| --- | --- | --- | --- | --- | --- | --- |
| 시간 우체국 | Time Post Office | 时间邮局 | 時間郵便局 | Почта времени | Oficina Postal del Tiempo | Correio do Tempo |
| 배달원 | Courier | 邮差 | 配達員 | Курьер | Cartero | Carteiro |
| 우표 | Stamps | 邮票 | 切手 | Марки | Sellos | Selos |
| 기념 우표 | Commemorative Stamps | 纪念邮票 | 記念切手 | Памятные марки | Sellos Conmemorativos | Selos Comemorativos |
| 승급 | Promotion | 晋升 | 昇格 | Повышение | Ascenso | Promoção |
| 융합 | Fusion | 融合 | 融合 | Слияние | Fusión | Fusão |
| 궁극기 | Ultimate | 终极技能 | アルティメット | Ультимейт | Definitiva | Suprema |
| 도감 | Codex | 图鉴 | 図鑑 | Кодекс | Códice | Códice |
| 특급 배달 | Express Delivery | 特快配送 | 特急便 | Экспресс-доставка | Entrega Exprés | Entrega Expressa |
| 정규(배달) | Standard | 标准 | 通常 | Обычная | Normal | Normal |
| 근무지 | Post office / Station | 网点 | 配達先 | Отделение | Oficina | Unidade |
| 반송 · 반송장 | Return · Return Slip | 退回 · 退回单 | 返送 · 返送票 | Возврат | Devolución | Devolução |
| 연장 근무 | Overtime | 加班 | 残業 | Сверхурочные | Horas extra | Hora extra |
| 야간 할증 | Night Surcharge | 夜间加价 | 夜間割増 | Ночная надбавка | Recargo nocturno | Adicional noturno |
| 오늘의 특급 | Daily Express | 今日特快 | 今日の特急便 | Экспресс дня | Exprés del día | Expressa do dia |
| 소포 · 소포 상자 | Parcel · Parcel Box | 包裹 · 包裹箱 | 小包 · 小包ボックス | Посылка · Коробка посылки | Paquete · Caja de paquete | Encomenda · Caixa de encomenda |
| 보조 장비 | Support Gear | 辅助装备 | 補助装備 | Снаряжение | Equipo de apoyo | Equipamento de apoio |
| 적 · 보스 · 엘리트 | Enemy · Boss · Elite | 敌人 · 首领 · 精英 | 敵 · ボス · エリート | Враг · Босс · Элита | Enemigo · Jefe · Élite | Inimigo · Chefe · Elite |
| 편지 | Letters | 信件 | 手紙 | Письма | Cartas | Cartas |
| 기록 · 업적 | Records & Achievements | 记录 · 成就 | 記録 · 実績 | Рекорды · Достижения | Registros · Logros | Registros · Conquistas |
| 숙련 의뢰 | Mastery Quests | 熟练委托 | 熟練依頼 | Задания мастерства | Encargos de maestría | Pedidos de maestria |
| 영구 강화 | Upgrades | 永久强化 | 永久強化 | Улучшения | Mejoras | Melhorias |

## 레벨업 · 조작 용어

| 한국어 (키) | en | zh-CN | ja | ru | es | pt-BR |
| --- | --- | --- | --- | --- | --- | --- |
| 다시 뽑기 (리롤) | Reroll | 重抽 | 引き直し | Реролл | Relanzar | Rerrolar |
| 건너뛰기 | Skip | 跳过 | スキップ | Пропустить | Saltar | Pular |
| 잠금 (카드 고정) | Pin | 固定 | 固定 | Закрепить | Fijar | Fixar |
| 제외 | Exclude | 排除 | 除外 | Исключить | Excluir | Excluir |
| 폭발 · 연쇄 · 방어 | Blast · Chain · Guard | 爆破 · 连锁 · 防御 | 爆発 · 連鎖 · 防御 | Взрыв · Цепь · Защита | Explosión · Cadena · Defensa | Explosão · Corrente · Defesa |
| 피버 | Fever | 狂热 | フィーバー | Ярость | Fiebre | Febre |
| 대시 | Dash | 冲刺 | ダッシュ | Рывок | Esquiva | Esquiva |
| 승급·융합 조합표 | Promotion & Fusion Chart | 晋升·融合配方表 | 昇格・融合レシピ表 | Таблица повышений и слияний | Tabla de ascensos y fusiones | Tabela de promoções e fusões |

## 표기 규칙

- **키는 한국어 원문 그대로** — `t('설정')`. 자리표시자는 `{name}` (예: `t('레벨 {level}', { level: 3 })`).
  한국어에서는 키가 그대로 반환되고(자리표시자만 치환), 번역이 없는 키는 한국어로 자연 폴백한다.
- 정적 HTML 문구는 `data-i18n="한국어 원문"` · `data-i18n-aria-label` · `data-i18n-title` · `data-i18n-placeholder`.
- 숫자·단위: `{m}분 {s}초` 처럼 단위까지 번역문으로 옮긴다(en `{m}m {s}s`, ja `{m}分{s}秒`).
- 축약 표기는 짧게: `Lv.` 대신 각 언어 관례(`Ур.`, `Nivel`, `Nível`, `等级`, `レベル`).
- 고유명사 — 제작사 `Summer Gleam`은 모든 언어에서 그대로. 배달원 이름(민준·한결·제시·엘리자베스·레코·노바)은 다음 번역 배치에서 음역/번역 방침을 정한다.
- 새 용어를 추가하면 이 표와 6개 사전에 함께 넣는다. `node scripts/i18n-extract.mjs --check` 가 키 누락을 잡는다.
