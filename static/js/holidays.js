/**
 * holidays.js — 中国法定节假日数据
 *
 * 本文件供 EPD Dashboard 日历功能使用，判断日期是否为法定假日（红色标注）
 * 以及调休上班日（周末变工作日）。
 *
 * ════════════════════════════════════════════════════════
 * 修改规则（供 AI 及维护者参考）：
 *
 * 1. 每年 WHOLE_NATION_HOLIDAYS 对象追加一个新 key，以年份为键（如 2027）。
 * 2. 数据来源：国务院办公厅发布的该年放假安排通知。
 * 3. 每个事件包含：
 *    - name       — 节日中文名称
 *    - nameEn     — 节日英文名称（可选，无则填空字符串）
 *    - start      — 假期起始日期 "YYYY-MM-DD"（包含）
 *    - end        — 假期结束日期 "YYYY-MM-DD"（包含）
 *    - lunar      — 农历信息（春节可选填写，其余填空字符串）
 * 4. workdays 数组列出因调休需要上班的周末日期 "YYYY-MM-DD"。
 * 5. 日期格式统一为 YYYY-MM-DD，不补零。
 * 6. 每年按年份升序排列。
 * 7. 不要删除往年的数据，留作历史对照。
 * ════════════════════════════════════════════════════════
 */
const WHOLE_NATION_HOLIDAYS = {
  2026: {
    events: [
      {
        name: '元旦',
        nameEn: "New Year's Day",
        start: '2026-01-01',
        end: '2026-01-03',
        lunar: '',
      },
      {
        name: '春节',
        nameEn: 'Spring Festival',
        start: '2026-02-15',
        end: '2026-02-23',
        lunar: '腊月二十八至正月初七',
      },
      {
        name: '清明节',
        nameEn: 'Qingming Festival',
        start: '2026-04-04',
        end: '2026-04-06',
        lunar: '',
      },
      {
        name: '劳动节',
        nameEn: 'Labor Day',
        start: '2026-05-01',
        end: '2026-05-05',
        lunar: '',
      },
      {
        name: '端午节',
        nameEn: 'Dragon Boat Festival',
        start: '2026-06-19',
        end: '2026-06-21',
        lunar: '',
      },
      {
        name: '中秋节',
        nameEn: 'Mid-Autumn Festival',
        start: '2026-09-25',
        end: '2026-09-27',
        lunar: '',
      },
      {
        name: '国庆节',
        nameEn: 'National Day',
        start: '2026-10-01',
        end: '2026-10-07',
        lunar: '',
      },
    ],
    // 调休上班日（周末需上班的日期）
    workdays: [
      '2026-01-04',
      '2026-02-14',
      '2026-02-28',
      '2026-05-09',
      '2026-09-20',
      '2026-10-10',
    ],
  },
  // 2027: {
  //   events: [ ... ],
  //   workdays: [ ... ],
  // },
};
