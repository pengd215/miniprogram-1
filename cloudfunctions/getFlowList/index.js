// cloudfunctions/getFlowList/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }); 
const db = cloud.database();
const _ = db.command;
// 【关键】引入聚合操作符，用于在数据库内部处理数据
const $ = db.command.aggregate; 

const DAY_MS = 24 * 60 * 60 * 1000;

// 日期字符串按中国时区解析，避免 new Date('YYYY-MM-DD') 被当成 UTC 零点
function parseChinaDay(value) {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00+08:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// 返回 [start, end) 半开区间，endDate 当天完整包含
function resolveTimeRange(startValue, endValue) {
  const start = parseChinaDay(startValue);
  if (!start) return null;
  const endDay = parseChinaDay(endValue) || start;
  if (endDay.getTime() < start.getTime()) return { invalid: true };
  return { start, end: new Date(endDay.getTime() + DAY_MS) };
}

exports.main = async (event, context) => {
  const { oe_no, dateStr, startDate, endDate, type, page = 1, pageSize = 20 } = event;
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safePageSize = Math.min(Math.max(Number.parseInt(pageSize, 10) || 20, 1), 50);

  // 获取当前操作人身份，用于数据范围控制
  const wxContext = cloud.getWXContext();
  const currentOpenId = wxContext.OPENID;

// 1. 构建筛选条件：收集各子条件后用 _.and() 组合，避免条件互相覆盖
  const conditions = [];
  // 正则转义工具：防止用户输入注入正则元字符（ReDoS）
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (oe_no) {
    const re = new RegExp(escapeRegExp(oe_no), 'i');
    conditions.push(_.or([{ oe_no: re }, { remark: re }]));
  }
  if (type && type !== 'all') {
    conditions.push({ type: type });
  }
  // 支持新的 startDate/endDate 区间；保留 dateStr 兼容旧调用
  const rangeStart = startDate || dateStr;
  const rangeEnd = endDate || startDate || dateStr;
  if (rangeStart) {
    const range = resolveTimeRange(rangeStart, rangeEnd);
    if (!range) return { success: false, msg: '日期格式不正确' };
    if (range.invalid) return { success: false, msg: '结束日期不能早于开始日期' };
    conditions.push({ create_time: _.gte(range.start).and(_.lt(range.end)) });
  }
  // ----- 数据范围控制 -----
  // 管理员看所有数据；其他角色只能看自己经手的数据
  const currentRole = await getUserRole(currentOpenId);
  if (currentRole !== 'admin') {
    // 非管理员：只返回自己经手的流水（_openid === 自己）
    conditions.push({ _openid: currentOpenId });
  }
  const queryCondition = conditions.length > 0 ? _.and(conditions) : {};

  try {
    // --- 第一步：获取总数  ---
    const countRes = await db.collection('transaction_logs')
      .where(queryCondition)
      .count();

    // --- 第二步：使用聚合管道查询 ---
    const res = await db.collection('transaction_logs')
      .aggregate()
      .match(queryCondition) // A. 筛选数据
      .sort({ create_time: -1 }) // B. 按时间倒序
      .skip((safePage - 1) * safePageSize)     // C. 分页处理
      .limit(safePageSize)
      // D. 连表查询：去 employees 表找名字
      .lookup({
        from: 'employees',            // 关联的集合名 
        localField: '_openid',       // 当前流水表的字段 
        foreignField: '_openid',       // 员工表的字段 
        as: 'empInfo'         // 关联后的结果存放在这个临时字段里
      })
      // E. 【关键】数据清洗：提取名字 & 格式化时间
      .addFields({
        _openid_name: $.cond({
          if: $.gt([$.size('$empInfo'), 0]),
          then: $.arrayElemAt(['$empInfo.name', 0]),
          else: '已离职/非员工'
        }),
        // 2. 格式化时间：转为 "YYYY-MM-DD HH:mm:ss" 并修正时区为上海
        formatted_time: $.dateToString({
          date: '$create_time',
          format: '%Y-%m-%d %H:%M:%S',
          timezone: 'Asia/Shanghai' 
        })
      })
      //投影：隐藏不需要的原始数据
      .project({
        empInfo: 0, // 隐藏刚才连表查出来的原始数组
        create_time: 0,     // 隐藏原始的 Date 对象 (前端直接用 formatted_time)
        _openid: 0          // 隐藏用户的 _openid
      })
      // G. 结束管道
      .end();
    return {
      success: true,
      data: res.list,      // 注意：聚合查询返回的数据在 list 字段里
      total: countRes.total
    };

  } catch (err) {
    console.error('查询流水失败:',err);
    return { success: false, msg: err.message };
  }
};

// 根据 openid 查员工角色（数据范围控制用）
async function getUserRole(openid) {
  if (!openid) return null;
  const res = await db.collection('employees')
    .where({ _openid: openid })
    .limit(1)
    .get();
  if (res.data.length === 0) return null;
  return res.data[0].role || 'guest';
}
